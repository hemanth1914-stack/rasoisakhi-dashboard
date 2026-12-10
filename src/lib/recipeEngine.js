import synonymsData from '../data/ingredientSynonyms.json' with { type: 'json' };
import defaultStaplesData from '../data/pantryStaples.json' with { type: 'json' };
import { computeFreshness, getDaysLeft } from './freshness.js';

// ============================================================================
// TUNABLE SCORING WEIGHTS (adjust these to change how recipes are ranked)
// ============================================================================
export const WEIGHT_MAIN_COVERAGE = 0.45; // Share of main ingredients you have
export const WEIGHT_ALL_COVERAGE = 0.15;  // Share of total ingredients you have
export const WEIGHT_EXPIRY_BONUS = 0.25;  // Extra boost for using expiring food
export const WEIGHT_TIME_BONUS = 0.05;    // Small boost if meal fits time of day
export const WEIGHT_CONFIDENCE = 0.10;    // Reward higher AI confidence
export const PENALTY_PER_MISSING = 0.08;  // Subtracted for each missing ingredient
export const PENALTY_NEEDS_REVIEW = 0.06; // Subtracted if title/desc lacked ingredients

export const DEFAULT_MAX_MISSING_MAIN = 2;
export const MAX_RESULTS = 25;
export const MAX_PER_CHANNEL = 4;

// Build fast lookup Map once at module load (for <200ms over 5,000+ recipes)
const SYNONYM_MAP = new Map();
for (const [k, v] of Object.entries(synonymsData)) {
  if (!k.startsWith('_')) {
    SYNONYM_MAP.set(k.trim().toLowerCase(), v.trim().toLowerCase());
  }
}

function simpleSingular(word) {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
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

export function normaliseName(raw = '') {
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (SYNONYM_MAP.has(cleaned)) return SYNONYM_MAP.get(cleaned);
  const sing = simpleSingular(cleaned);
  if (SYNONYM_MAP.has(sing)) return SYNONYM_MAP.get(sing);
  return sing;
}

function getCurrentMealType(hour = new Date().getHours()) {
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 15 && hour < 18) return 'snack';
  return 'dinner';
}

function getItemUrgency(item) {
  const freshness = computeFreshness(item);
  const daysLeft = getDaysLeft(item?.expiryDate);
  if (freshness === 'spoiling' || (daysLeft !== null && daysLeft < 0)) {
    return { urgency: 1.0, daysLeft, freshness: 'spoiling' };
  }
  if (freshness === 'use-soon' || (daysLeft !== null && daysLeft <= 2)) {
    const urgency = daysLeft === 0 ? 0.95 : daysLeft === 1 ? 0.9 : 0.8;
    return { urgency, daysLeft, freshness: 'use-soon' };
  }
  if (daysLeft !== null && daysLeft <= 4) {
    return { urgency: 0.35, daysLeft, freshness: 'fresh' };
  }
  return { urgency: 0, daysLeft, freshness: 'fresh' };
}

/**
 * Ranks recipes against fridgeItems using weighted coverage, expiry urgency,
 * time-of-day fit, AI confidence, channel diversity, and dish deduplication.
 *
 * Returns { cookNow, almostThere, allTop }.
 */
export function rankRecipes(fridgeItems = [], recipeIndex = [], options = {}) {
  const {
    pantryStaples = defaultStaplesData,
    maxMissingMain = DEFAULT_MAX_MISSING_MAIN,
    maxMissingTotal = 2,
    vegetarianOnly = false,
    mealType = 'all',
    excludedChannels = [],
    currentHour = new Date().getHours(),
  } = options;

  const stapleSet = new Set(
    (pantryStaples || []).map((s) => normaliseName(s)).filter(Boolean)
  );
  const excludedChannelSet = new Set(excludedChannels || []);
  const targetMeal = getCurrentMealType(currentHour);

  // Build lookup of normalised fridge items -> best urgency metadata
  const fridgeMap = new Map();
  for (const item of fridgeItems || []) {
    const norm = normaliseName(item?.name);
    if (!norm || stapleSet.has(norm)) continue;
    const info = getItemUrgency(item);
    const prev = fridgeMap.get(norm);
    if (!prev || info.urgency > prev.urgency) {
      fridgeMap.set(norm, {
        name: norm,
        displayName: item.name || norm,
        ...info,
      });
    }
  }

  // If fridge has no non-staple items, return empty groups
  if (fridgeMap.size === 0) {
    return { cookNow: [], almostThere: [], allTop: [] };
  }

  const scored = [];

  for (const recipe of recipeIndex || []) {
    if (vegetarianOnly && recipe.vegetarian === false) continue;
    if (mealType !== 'all' && recipe.mealType && recipe.mealType !== mealType) {
      continue;
    }
    const channelKey = recipe.channelId || recipe.channelName || 'unknown';
    if (excludedChannelSet.has(channelKey)) continue;

    const rawAll = recipe.ingredients || [];
    const rawMain = recipe.mainIngredients || [];

    // Normalise recipe ingredients once
    const allIngs = [];
    const seenAll = new Set();
    for (const ing of rawAll) {
      const n = normaliseName(ing);
      if (n && !seenAll.has(n)) {
        seenAll.add(n);
        allIngs.push(n);
      }
    }
    if (allIngs.length === 0) continue;

    const mainIngs = [];
    const seenMain = new Set();
    for (const ing of rawMain) {
      const n = normaliseName(ing);
      if (n && !seenMain.has(n)) {
        seenMain.add(n);
        mainIngs.push(n);
      }
    }

    // Evaluate main ingredients
    const nonStapleMain = mainIngs.filter((n) => !stapleSet.has(n));
    let mainMatched = 0;
    let missingMainCount = 0;
    for (const ing of nonStapleMain) {
      if (fridgeMap.has(ing)) {
        mainMatched += 1;
      } else {
        missingMainCount += 1;
      }
    }

    if (missingMainCount > maxMissingMain) continue;

    // Evaluate all ingredients (staples count as available, never missing)
    const usedIngredients = [];
    const expiringUsed = [];
    const missingIngredients = [];
    let availableAllCount = 0;
    let realMatchedCount = 0;
    let bestExpiryUrgency = 0;

    for (const ing of allIngs) {
      if (stapleSet.has(ing)) {
        availableAllCount += 1;
        continue;
      }
      const match = fridgeMap.get(ing);
      if (match) {
        availableAllCount += 1;
        realMatchedCount += 1;
        if (match.urgency >= 0.8) {
          expiringUsed.push({
            name: ing,
            daysLeft: match.daysLeft,
            freshness: match.freshness,
          });
        } else {
          usedIngredients.push(ing);
        }
        if (match.urgency > bestExpiryUrgency) {
          bestExpiryUrgency = match.urgency;
        }
      } else {
        missingIngredients.push(ing);
      }
    }

    // Must use at least 1 real (non-staple) fridge item
    if (realMatchedCount === 0) continue;

    const missingCount = missingIngredients.length;
    if (missingCount > maxMissingTotal) continue;

    const mainCoverage =
      nonStapleMain.length > 0
        ? mainMatched / nonStapleMain.length
        : realMatchedCount / Math.max(1, allIngs.filter((n) => !stapleSet.has(n)).length);
    const allCoverage = availableAllCount / allIngs.length;

    const rMeal = (recipe.mealType || 'any').toLowerCase();
    const timeBonus = rMeal === targetMeal ? 1.0 : rMeal === 'any' ? 0.4 : 0;

    const conf =
      typeof recipe.confidence === 'number' ? recipe.confidence : 0.7;
    const reviewPenalty = recipe.needsReview ? PENALTY_NEEDS_REVIEW : 0;

    const rawScore =
      mainCoverage * WEIGHT_MAIN_COVERAGE +
      allCoverage * WEIGHT_ALL_COVERAGE +
      bestExpiryUrgency * WEIGHT_EXPIRY_BONUS +
      timeBonus * WEIGHT_TIME_BONUS +
      conf * WEIGHT_CONFIDENCE -
      missingCount * PENALTY_PER_MISSING -
      reviewPenalty;

    const score = Number(Math.max(0, rawScore).toFixed(4));

    scored.push({
      ...recipe,
      score,
      mainCoverage,
      allCoverage,
      missingCount,
      missingMainCount,
      missingIngredients,
      usedIngredients,
      expiringUsed: expiringUsed.sort(
        (a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)
      ),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Deduplicate near-duplicate dishName & enforce MAX_PER_CHANNEL = 4
  const seenDishes = new Set();
  const channelCounts = new Map();
  const allTop = [];

  for (const r of scored) {
    if (allTop.length >= MAX_RESULTS) break;
    const dishKey = normaliseName(r.dishName || r.title || '');
    if (dishKey && seenDishes.has(dishKey)) continue;

    const chKey = r.channelId || r.channelName || 'unknown';
    const chCount = channelCounts.get(chKey) || 0;
    if (chCount >= MAX_PER_CHANNEL) continue;

    if (dishKey) seenDishes.add(dishKey);
    channelCounts.set(chKey, chCount + 1);
    allTop.push(r);
  }

  const cookNow = allTop.filter((r) => r.missingCount <= 1);
  const almostThere = allTop.filter((r) => r.missingCount >= 2);

  return { cookNow, almostThere, allTop };
}
