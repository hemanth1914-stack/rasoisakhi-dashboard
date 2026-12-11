import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');
const QUOTA_FILE = path.join(CACHE_DIR, 'quota.json');
const CHANNELS_CACHE_FILE = path.join(CACHE_DIR, 'channels-meta.json');
const VIDEOS_CACHE_FILE = path.join(CACHE_DIR, 'videos.json');

export const MAX_DAILY_QUOTA = 8000;
const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  ensureCacheDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function loadQuotaState() {
  const today = todayKey();
  const saved = readJson(QUOTA_FILE, { date: today, unitsUsed: 0 });
  if (saved.date !== today) {
    return { date: today, unitsUsed: 0 };
  }
  return saved;
}

function saveQuotaState(state) {
  writeJson(QUOTA_FILE, state);
}

/**
 * Parses ISO 8601 duration (e.g. "PT12M34S") into total seconds.
 */
export function parseIsoDuration(iso = '') {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

async function ytFetch(endpoint, params, apiKey, quotaState, cost = 1) {
  if (quotaState.unitsUsed + cost > MAX_DAILY_QUOTA) {
    const err = new Error(
      `Daily YouTube quota safety limit reached (${quotaState.unitsUsed}/${MAX_DAILY_QUOTA} units). Progress saved—run again tomorrow.`
    );
    err.code = 'QUOTA_LIMIT';
    throw err;
  }

  const url = new URL(`${YT_API_BASE}/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  quotaState.unitsUsed += cost;
  saveQuotaState(quotaState);

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = body?.error?.message || `HTTP ${res.status}`;
    throw new Error(`YouTube API error (${endpoint}): ${msg}`);
  }
  return res.json();
}

/**
 * Collects videos for all channels in channels.json.
 * Uses channels.list (forHandle), playlistItems.list (uploads), and videos.list (batches of 50).
 */
export async function collectYouTubeVideos(
  channels,
  { apiKey, includeShorts = false, refresh = false, limit = Infinity, dryRun = false }
) {
  const quotaState = loadQuotaState();
  const startUnits = quotaState.unitsUsed;
  const channelsCache = readJson(CHANNELS_CACHE_FILE, {});
  const videosCache = readJson(VIDEOS_CACHE_FILE, {});

  const stats = {
    channelsProcessed: 0,
    channelsNotFound: 0,
    videosFound: 0,
    skippedShorts: 0,
    skippedUnavailable: 0,
    removedDeleted: 0,
    quotaUsedThisRun: 0,
    quotaUsedToday: quotaState.unitsUsed,
  };

  if (dryRun) {
    const cachedList = Object.values(videosCache);
    console.log(
      `[YouTube Dry Run] ${channels.length} channel(s) configured; ${cachedList.length} video(s) currently cached.`
    );
    if (limit === Infinity) {
      return { videos: cachedList, stats };
    }
    const perChannelCap = Math.max(1, Math.ceil(limit / Math.max(1, channels.length)));
    const balanced = [];
    const byChannel = new Map();
    for (const v of cachedList) {
      const key = v.channelId || v.channelName || 'other';
      if (!byChannel.has(key)) byChannel.set(key, []);
      const arr = byChannel.get(key);
      if (arr.length < perChannelCap) arr.push(v);
    }
    for (const arr of byChannel.values()) {
      for (const v of arr) {
        if (balanced.length >= limit) break;
        balanced.push(v);
      }
      if (balanced.length >= limit) break;
    }
    return { videos: balanced, stats };
  }

  if (!apiKey) {
    throw new Error(
      'Missing YOUTUBE_API_KEY in scripts/recipe-indexer/.env. See README.md for setup.'
    );
  }

  const collected = [];
  const perChannelCap =
    limit < Infinity
      ? Math.max(1, Math.ceil(limit / Math.max(1, channels.length)))
      : Infinity;

  try {
    for (const ch of channels) {
      if (collected.length >= limit) break;
      const handle = (ch.handle || '').trim();
      const language = ch.language || 'en';
      if (!handle) continue;

      let meta = channelsCache[handle];
      if (!meta || refresh) {
        const cleanHandle = handle.startsWith('@') ? handle.slice(1) : handle;
        const data = await ytFetch(
          'channels',
          { part: 'snippet,contentDetails', forHandle: cleanHandle },
          apiKey,
          quotaState,
          1
        );
        const item = data?.items?.[0];
        if (!item) {
          console.warn(`[YouTube] Channel not found for handle: ${handle} — skipping.`);
          stats.channelsNotFound += 1;
          continue;
        }
        meta = {
          handle,
          channelId: item.id,
          channelName: item.snippet?.title || handle,
          uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads,
          language,
          videoIds: meta?.videoIds || [],
        };
        channelsCache[handle] = meta;
        writeJson(CHANNELS_CACHE_FILE, channelsCache);
      }

      if (!meta.uploadsPlaylistId) {
        console.warn(`[YouTube] No uploads playlist for ${handle} — skipping.`);
        continue;
      }

      stats.channelsProcessed += 1;
      console.log(`[YouTube] Channel: ${meta.channelName} (${handle})`);

      // Fetch playlist video IDs (use cache unless refresh or empty)
      let videoIds = meta.videoIds || [];
      if (videoIds.length === 0 || refresh) {
        const latestIds = [];
        let pageToken = undefined;
        do {
          const page = await ytFetch(
            'playlistItems',
            {
              part: 'contentDetails',
              playlistId: meta.uploadsPlaylistId,
              maxResults: 50,
              pageToken,
            },
            apiKey,
            quotaState,
            1
          );
          for (const entry of page.items || []) {
            const vid = entry.contentDetails?.videoId;
            if (vid) latestIds.push(vid);
          }
          pageToken = page.nextPageToken;
          if (latestIds.length >= limit) break;
        } while (pageToken);

        // On refresh, remove cached videos from this channel that were deleted from uploads
        if (refresh && videoIds.length > 0) {
          const latestSet = new Set(latestIds);
          for (const oldId of videoIds) {
            if (!latestSet.has(oldId)) {
              delete videosCache[oldId];
              stats.removedDeleted += 1;
            }
          }
        }

        videoIds = latestIds;
        meta.videoIds = videoIds;
        channelsCache[handle] = meta;
        writeJson(CHANNELS_CACHE_FILE, channelsCache);
      }

      const remaining = limit - collected.length;
      const channelTake =
        limit < Infinity ? Math.min(perChannelCap, remaining) : videoIds.length;
      const targetIds =
        limit < Infinity ? videoIds.slice(0, channelTake) : videoIds;
      stats.videosFound += targetIds.length;

      // Determine which IDs need videos.list API fetch
      const idsToFetch = targetIds.filter((id) => refresh || !videosCache[id]);

      for (let i = 0; i < idsToFetch.length; i += 50) {
        const batch = idsToFetch.slice(i, i + 50);
        const details = await ytFetch(
          'videos',
          {
            part: 'snippet,contentDetails,status',
            id: batch.join(','),
          },
          apiKey,
          quotaState,
          1
        );

        const returnedSet = new Set();
        for (const v of details.items || []) {
          returnedSet.add(v.id);
          const durationSec = parseIsoDuration(v.contentDetails?.duration);
          const privacyStatus = v.status?.privacyStatus || 'public';
          const liveContent = v.snippet?.liveBroadcastContent || 'none';
          const thumbs = v.snippet?.thumbnails || {};
          const thumbnailUrl =
            thumbs.medium?.url || thumbs.high?.url || thumbs.default?.url || '';

          videosCache[v.id] = {
            videoId: v.id,
            title: v.snippet?.title || '',
            description: v.snippet?.description || '',
            durationSec,
            thumbnailUrl,
            publishedAt: v.snippet?.publishedAt || '',
            channelId: v.snippet?.channelId || meta.channelId,
            channelName: v.snippet?.channelTitle || meta.channelName,
            privacyStatus,
            liveBroadcastContent: liveContent,
            language,
          };
        }

        // Remove any IDs that YouTube no longer returns (deleted/unavailable)
        for (const id of batch) {
          if (!returnedSet.has(id) && videosCache[id]) {
            delete videosCache[id];
            stats.removedDeleted += 1;
          }
        }

        writeJson(VIDEOS_CACHE_FILE, videosCache);
      }

      for (const id of targetIds) {
        if (collected.length >= limit) break;
        const v = videosCache[id];
        if (!v || v.privacyStatus !== 'public' || v.liveBroadcastContent !== 'none') {
          stats.skippedUnavailable += 1;
          continue;
        }
        if (!includeShorts && v.durationSec < 60) {
          stats.skippedShorts += 1;
          continue;
        }
        collected.push(v);
      }
    }
  } catch (err) {
    if (err.code === 'QUOTA_LIMIT') {
      console.warn(`\n[YouTube] ${err.message}`);
    } else {
      throw err;
    }
  }

  stats.quotaUsedThisRun = quotaState.unitsUsed - startUnits;
  stats.quotaUsedToday = quotaState.unitsUsed;
  return { videos: collected, stats };
}
