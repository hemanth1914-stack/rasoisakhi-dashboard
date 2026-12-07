import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const MODEL_NAME = 'gemini-3.8-flash';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
// Keep base64 payload safely under Vercel's 4.5 MB serverless body limit
const MAX_BASE64_CHARS = 4_400_000;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX = 20; // 20 identify requests per user per hour

const SYSTEM_PROMPT =
  "You are a precise food recognition assistant for an Indian household fridge. Identify ONLY the main food items clearly visible in the image. Never invent or guess items that are not clearly visible, and never guess brand names. If there is no food in the image, return an empty array []. Return ONLY valid JSON: an array of objects with: name (generic English name like 'Tomato', 'Onion', 'Curd', 'Paneer', 'Milk packet'), category (one of: Fruits & Vegetables, Dairy & Eggs, Drinks, Meat & Seafood, Cooked & Leftovers, Pantry), emoji, confidence (number from 0 to 1), estimatedShelfLifeDays (integer days for fridge storage), and box_2d ([ymin, xmin, ymax, xmax] integers from 0 to 1000).";

const userRequestHits = new Map();

function getFirebaseProjectId() {
  return process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
}

function ensureFirebaseAdmin(projectId) {
  if (!projectId) return false;
  if (!getApps().length) {
    initializeApp({ projectId });
  }
  return true;
}

function checkRateLimit(uid) {
  const now = Date.now();
  const recent = (userRequestHits.get(uid) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX) {
    return false;
  }
  recent.push(now);
  userRequestHits.set(uid, recent);
  return true;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const projectId = getFirebaseProjectId();
  try {
    if (!ensureFirebaseAdmin(projectId)) {
      return res.status(500).json({
        error: 'Server is missing FIREBASE_PROJECT_ID in environment variables.',
      });
    }
  } catch (initErr) {
    return res.status(500).json({
      error: `Firebase Admin init error: ${initErr?.message || 'Unknown error'}`,
    });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Please log in again (missing authorization token).',
    });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({
      error: 'Please log in again (empty authorization token).',
    });
  }

  let uid;
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return res.status(401).json({
      error: 'Please log in again (invalid or expired session).',
    });
  }

  if (!checkRateLimit(uid)) {
    return res.status(429).json({
      error:
        'You have reached the hourly limit of 20 food scans. Please try again later.',
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error:
        'Server is missing GEMINI_API_KEY in environment variables.',
    });
  }

  let parsedBody = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  }

  const { imageBase64, mimeType } = parsedBody || {};
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'No image data was received.' });
  }
  if (imageBase64.length > MAX_BASE64_CHARS) {
    return res.status(413).json({
      error: 'That photo is too large (must be under 4.5 MB). Please try a smaller photo.',
    });
  }

  const safeMime =
    typeof mimeType === 'string' && mimeType.startsWith('image/')
      ? mimeType
      : 'image/jpeg';

  const requestBody = {
    contents: [
      {
        parts: [
          { text: SYSTEM_PROMPT },
          {
            inlineData: {
              mimeType: safeMime,
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  };

  async function callGemini(model) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(requestBody),
    });
  }

  try {
    let geminiRes = await callGemini(MODEL_NAME);

    if (geminiRes.status === 503) {
      await new Promise((r) => setTimeout(r, 800));
      geminiRes = await callGemini(MODEL_NAME);
    }

    if (geminiRes.status === 503 && FALLBACK_MODEL_NAME !== MODEL_NAME) {
      console.warn(
        `[api/identify] ${MODEL_NAME} returned 503; falling back to ${FALLBACK_MODEL_NAME}`
      );
      geminiRes = await callGemini(FALLBACK_MODEL_NAME);
    }

    if (!geminiRes.ok) {
      const status = geminiRes.status;
      const errBody = await geminiRes.json().catch(() => null);
      const detail = errBody?.error?.message || '';
      console.error(
        `[api/identify] Gemini API returned HTTP ${status}${detail ? `: ${detail}` : ''}`
      );
      const isModelError =
        status === 404 ||
        detail.toLowerCase().includes('model') ||
        detail.toLowerCase().includes('not found');
      return res.status(status === 503 ? 503 : 502).json({
        error: isModelError
          ? `Gemini rejected MODEL_NAME ("${MODEL_NAME}"). Please update MODEL_NAME. (${detail})`
          : status === 429 || status === 503
          ? 'Gemini AI is temporarily busy right now. Please click Retry in a few seconds.'
          : `Food recognition service returned an error (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
      });
    }

    const payload = await geminiRes.json();
    const rawText =
      payload?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!rawText) {
      return res.status(502).json({
        error: 'Gemini returned an empty response. Please try again.',
      });
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      console.error('[api/identify] Failed to parse Gemini JSON output.');
      return res.status(502).json({
        error:
          'Could not understand the AI response for that photo. Please try again.',
      });
    }

    if (!Array.isArray(parsed)) {
      return res.status(502).json({
        error: 'Unexpected response format from AI. Please try again.',
      });
    }

    return res.json({
      items: parsed,
      rawJson: cleaned,
      model: MODEL_NAME,
    });
  } catch (err) {
    console.error('[api/identify] error:', err?.message || 'Unknown');
    return res.status(502).json({
      error: 'Could not reach the Gemini service. Check your internet connection.',
    });
  }
}
