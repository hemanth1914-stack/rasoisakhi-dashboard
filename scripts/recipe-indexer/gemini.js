import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, 'cache');
const EXTRACT_CACHE_FILE = path.join(CACHE_DIR, 'extracted.json');

const MODEL_NAME = 'gemini-3.8-flash';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 450;

const RECIPE_PROMPT =
  "You are analysing a cooking video from an Indian cooking channel. Return ONLY JSON: isRecipe (true only if this video teaches how to cook a specific dish; false for vlogs, reviews, shopping, announcements, shorts compilations), dishName (clean English name), ingredients (array of English ingredient names as plain words like 'tomato', 'onion', 'paneer', 'curd', 'rice'; translate regional names; singular form; no quantities), mainIngredients (the 2 to 6 key ingredients that define the dish), mealType (breakfast, lunch, dinner, snack, dessert, drink or any), vegetarian (true/false), cuisine, cookTimeMinutes (only if stated, otherwise null), confidence (0 to 1 for how sure you are about the ingredients), and needsReview (true if the description does not list ingredients and you had to guess from the title). Do not invent ingredients that are not clearly in the title or description; when unsure, lower confidence.";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function readExtractCache() {
  if (!fs.existsSync(EXTRACT_CACHE_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(EXTRACT_CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeExtractCache(cache) {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  fs.writeFileSync(EXTRACT_CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
}

function contentHash(video) {
  return crypto
    .createHash('sha1')
    .update(`${video.title || ''}\n${(video.description || '').slice(0, 3000)}`)
    .digest('hex');
}

function validateExtracted(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (typeof obj.isRecipe !== 'boolean') return false;
  if (obj.isRecipe && typeof obj.dishName !== 'string') return false;
  if (!Array.isArray(obj.ingredients)) return false;
  if (!Array.isArray(obj.mainIngredients)) return false;
  return true;
}

async function callGeminiModel(model, parts, apiKey) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0,
      },
    }),
  });
  return res;
}

async function callGeminiWithRetry(parts, apiKey) {
  let activeModel = MODEL_NAME;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      let res = await callGeminiModel(activeModel, parts, apiKey);

      if ((res.status === 429 || res.status === 503) && activeModel !== FALLBACK_MODEL_NAME) {
        activeModel = FALLBACK_MODEL_NAME;
        res = await callGeminiModel(activeModel, parts, apiKey);
      }

      if (res.status === 429 || res.status === 503) {
        if (attempt === MAX_RETRIES) {
          throw new Error(`Gemini rate limit / busy (HTTP ${res.status})`);
        }
        const waitMs = BASE_DELAY_MS * Math.pow(2, attempt);
        await sleep(waitMs);
        continue;
      }

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Gemini HTTP ${res.status}`
        );
      }

      const data = await res.json();
      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);
      if (!validateExtracted(parsed)) {
        throw new Error('Gemini JSON missing required fields');
      }
      return parsed;
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        throw err;
      }
      await sleep(BASE_DELAY_MS * Math.pow(2, attempt));
    }
  }
  throw new Error('Gemini failed after max retries');
}

export async function extractRecipesWithGemini(
  videos,
  { apiKey, dryRun = false, deep = false, deepLimit = 30 }
) {
  const cache = readExtractCache();
  const results = [];
  let toProcess = 0;

  for (const v of videos) {
    const hash = contentHash(v);
    if (
      !cache[v.videoId] ||
      !cache[v.videoId].extracted ||
      cache[v.videoId].hash !== hash
    ) {
      toProcess += 1;
    }
  }

  if (dryRun) {
    console.log(
      `[Gemini Dry Run] ${videos.length} total video(s); ${toProcess} new/changed video(s) would be sent to ${MODEL_NAME} (0 API calls made).`
    );
    for (const v of videos) {
      if (cache[v.videoId]?.extracted) {
        results.push({ video: v, extracted: cache[v.videoId].extracted });
      }
    }
    return { results, geminiCalls: 0, deepCalls: 0 };
  }

  if (toProcess > 0 && !apiKey) {
    throw new Error(
      'Missing GEMINI_API_KEY in scripts/recipe-indexer/.env. See README.md for setup.'
    );
  }

  let processed = 0;
  let geminiCalls = 0;

  for (const v of videos) {
    processed += 1;
    const hash = contentHash(v);
    const cached = cache[v.videoId];

    if (cached && cached.extracted && cached.hash === hash) {
      results.push({ video: v, extracted: cached.extracted });
      if (processed % 25 === 0 || processed === videos.length) {
        console.log(`Processed ${processed} / ${videos.length} videos`);
      }
      continue;
    }

    const inputText = [
      RECIPE_PROMPT,
      '',
      `Channel: ${v.channelName}`,
      `Title: ${v.title}`,
      `Description: ${(v.description || '').slice(0, 3000)}`,
    ].join('\n');

    try {
      const extracted = await callGeminiWithRetry([{ text: inputText }], apiKey);
      if (extracted && typeof extracted.isRecipe === 'boolean') {
        geminiCalls += 1;
        cache[v.videoId] = { hash, extracted, updatedAt: Date.now() };
        results.push({ video: v, extracted });

        if (geminiCalls % 10 === 0) {
          writeExtractCache(cache);
        }
      }
    } catch (err) {
      console.warn(
        `[Gemini] Failed for video ${v.videoId} (${v.title}): ${err?.message}`
      );
    }

    console.log(`Processed ${processed} / ${videos.length} videos`);
    await sleep(BASE_DELAY_MS);
  }

  writeExtractCache(cache);

  // Optional --deep pass: send low-confidence needsReview YouTube URLs to Gemini
  let deepCalls = 0;
  if (deep && apiKey) {
    const candidates = results
      .filter(
        (r) =>
          r.extracted?.isRecipe &&
          r.extracted?.needsReview &&
          Number(r.extracted?.confidence ?? 1) < 0.5
      )
      .slice(0, deepLimit);

    if (candidates.length > 0) {
      console.warn(
        `\n[DEEP MODE WARNING] About to send ${candidates.length} YouTube video link(s) to Gemini for video understanding. Video understanding uses significantly more tokens/cost than text-only extraction.`
      );

      for (const item of candidates) {
        const ytUrl = `https://www.youtube.com/watch?v=${item.video.videoId}`;
        try {
          const improved = await callGeminiWithRetry(
            [
              { fileData: { fileUri: ytUrl } },
              {
                text: `${RECIPE_PROMPT}\n\nTitle: ${item.video.title}\nChannel: ${item.video.channelName}`,
              },
            ],
            apiKey
          );
          deepCalls += 1;
          item.extracted = improved;
          cache[item.video.videoId] = {
            hash: contentHash(item.video),
            extracted: improved,
            deepVerified: true,
            updatedAt: Date.now(),
          };
          console.log(`[Deep] Improved ${deepCalls} / ${candidates.length}: ${item.video.title}`);
        } catch (err) {
          console.warn(
            `[Deep] Failed for ${item.video.videoId}: ${err?.message}`
          );
        }
        await sleep(1000);
      }
      writeExtractCache(cache);
    }
  }

  return { results, geminiCalls, deepCalls };
}
