import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYNONYMS_FILE = path.join(__dirname, 'data', 'ingredientSynonyms.json');
const STAPLES_FILE = path.join(__dirname, 'data', 'pantryStaples.json');

function loadSynonyms() {
  const raw = JSON.parse(fs.readFileSync(SYNONYMS_FILE, 'utf8'));
  const map = new Map();
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_')) continue;
    map.set(k.trim().toLowerCase(), v.trim().toLowerCase());
  }
  return map;
}

function loadStaples() {
  const raw = JSON.parse(fs.readFileSync(STAPLES_FILE, 'utf8'));
  return new Set(raw.map((s) => s.trim().toLowerCase()));
}

function simpleSingular(word) {
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (
    word.endsWith('es') &&
    (word.endsWith('tomatoes') || word.endsWith('potatoes'))
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

export function normaliseIngredient(rawName, synonymsMap) {
  const cleaned = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (synonymsMap.has(cleaned)) return synonymsMap.get(cleaned);
  const sing = simpleSingular(cleaned);
  if (synonymsMap.has(sing)) return synonymsMap.get(sing);
  return sing;
}

export function normaliseAndDedupeRecipes(extractedPairs) {
  const synonymsMap = loadSynonyms();
  const staplesSet = loadStaples();
  const dedupeMap = new Map();

  let skippedNotRecipes = 0;

  for (const { video, extracted } of extractedPairs) {
    if (!extracted || !extracted.isRecipe) {
      skippedNotRecipes += 1;
      continue;
    }

    const normList = (arr) => {
      const seen = new Set();
      const out = [];
      for (const item of arr || []) {
        const norm = normaliseIngredient(item, synonymsMap);
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          out.push(norm);
        }
      }
      return out;
    };

    const allIngredients = normList(extracted.ingredients);
    const mainIngredients = normList(extracted.mainIngredients);
    const staples = allIngredients.filter((ing) => staplesSet.has(ing));

    const dishName = (extracted.dishName || video.title || '').trim();
    const record = {
      videoId: video.videoId,
      title: video.title,
      dishName,
      channelId: video.channelId,
      channelName: video.channelName,
      thumbnailUrl: video.thumbnailUrl,
      durationSec: video.durationSec,
      publishedAt: video.publishedAt,
      ingredients: allIngredients,
      mainIngredients,
      staples,
      mealType: extracted.mealType || 'any',
      cuisine: extracted.cuisine || 'Indian',
      vegetarian: Boolean(extracted.vegetarian),
      cookTimeMinutes:
        typeof extracted.cookTimeMinutes === 'number'
          ? extracted.cookTimeMinutes
          : null,
      confidence:
        typeof extracted.confidence === 'number' ? extracted.confidence : 0.5,
      needsReview: Boolean(extracted.needsReview),
      language: video.language || 'en',
      indexedAt: new Date().toISOString(),
    };

    // Deduplicate: same dishName from the same channelId
    const dedupeKey = `${record.channelId}::${dishName.toLowerCase()}`;
    const existing = dedupeMap.get(dedupeKey);
    if (!existing || record.confidence > existing.confidence) {
      dedupeMap.set(dedupeKey, record);
    }
  }

  return {
    recipes: Array.from(dedupeMap.values()),
    skippedNotRecipes,
  };
}
