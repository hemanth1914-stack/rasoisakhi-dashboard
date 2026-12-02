import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MODEL_NAME = 'gemini-3.8-flash';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
const MAX_BASE64_CHARS = 5_000_000; // ~3.7 MB decoded image limit
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 15;

const SYSTEM_PROMPT =
  "You are a food recognition assistant for an Indian household fridge. Identify every distinct food item in the image. Return ONLY JSON: an array of objects with: name (common English name like 'Tomato', 'Paneer', 'Curd'), category (one of: Fruits & Vegetables, Dairy & Eggs, Drinks, Meat & Seafood, Cooked & Leftovers, Pantry), emoji, confidence (0 to 1), estimatedShelfLifeDays (for fridge storage), and box_2d ([ymin, xmin, ymax, xmax] numbers from 0 to 1000). If there is no food, return an empty array. Do not guess brand names.";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '6mb' }));

// Simple per-IP rate limiter
const requestHits = new Map();
function rateLimit(req, res, next) {
  const ip = req.ip || 'local';
  const now = Date.now();
  const recent = (requestHits.get(ip) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX) {
    return res.status(429).json({
      error: 'Too many scan requests. Please wait a minute and try again.',
    });
  }
  recent.push(now);
  requestHits.set(ip, recent);
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'rasoisakhi-server',
    model: MODEL_NAME,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/identify', rateLimit, async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error:
        'Server is missing GEMINI_API_KEY in .env. Please add it and restart npm run dev:all.',
    });
  }

  const { imageBase64, mimeType } = req.body || {};
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'No image data was received.' });
  }
  if (imageBase64.length > MAX_BASE64_CHARS) {
    return res.status(413).json({
      error: 'That photo is too large. Please try a smaller photo.',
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
      temperature: 0.2,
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

    // Retry once after a short pause on transient 503 overload
    if (geminiRes.status === 503) {
      await new Promise((r) => setTimeout(r, 800));
      geminiRes = await callGemini(MODEL_NAME);
    }

    // If still 503, fall back to the lightweight Flash model
    if (geminiRes.status === 503 && FALLBACK_MODEL_NAME !== MODEL_NAME) {
      console.warn(
        `[server] ${MODEL_NAME} returned 503; falling back to ${FALLBACK_MODEL_NAME}`
      );
      geminiRes = await callGemini(FALLBACK_MODEL_NAME);
    }

    if (!geminiRes.ok) {
      const status = geminiRes.status;
      const errBody = await geminiRes.json().catch(() => null);
      const detail = errBody?.error?.message || '';
      console.error(
        `[server] Gemini API returned HTTP ${status}${detail ? `: ${detail}` : ''}`
      );
      return res.status(status === 503 ? 503 : 502).json({
        error:
          status === 429 || status === 503
            ? 'Gemini AI is temporarily busy right now. Please click Retry in a few seconds.'
            : `Food recognition service returned an error (HTTP ${status}).`,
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
      console.error('[server] Failed to parse Gemini JSON output.');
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

    return res.json({ items: parsed });
  } catch (err) {
    console.error('[server] /api/identify error:', err?.message || 'Unknown');
    return res.status(502).json({
      error: 'Could not reach the Gemini service. Check your internet connection.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`[server] Rasoi-Sakhi API running at http://localhost:${PORT}`);
});
