import { getDaysLeft } from './freshness.js';

// Named scoring weights so it's easy to tune later
export const MATCH_WEIGHT = 1.0;
export const EXPIRY_BONUS_SPOILING = 0.45; // expired (< 0 days left)
export const EXPIRY_BONUS_USE_SOON = 0.30; // 0 to 2 days left
export const EXPIRY_BONUS_SOONISH = 0.12;  // 3 to 4 days left

function normalizeName(value = '') {
  return value.trim().toLowerCase();
}

function getUrgencyBonus(item) {
  const daysLeft = getDaysLeft(item?.expiryDate);
  if (daysLeft === null) return 0;
  if (daysLeft < 0) return EXPIRY_BONUS_SPOILING;
  if (daysLeft <= 2) return EXPIRY_BONUS_USE_SOON;
  if (daysLeft <= 4) return EXPIRY_BONUS_SOONISH;
  return 0;
}

/**
 * Checks whether a fridge item matches a recipe ingredient.
 * Supports exact match and simple substring match (e.g. "cooked dal" vs "dal").
 */
function itemMatchesIngredient(itemName, ingredient) {
  const a = normalizeName(itemName);
  const b = normalizeName(ingredient);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Ranks recipes against the provided fridge items.
 *
 * Score = (matched ingredients / total ingredients) * MATCH_WEIGHT
 *       + average expiry-urgency bonus for matched items
 *
 * Recipes that use up ingredients expiring soonest float to the top.
 */
export function rankRecipes(items = [], recipes = []) {
  return recipes
    .map((recipe) => {
      const ingredients = recipe.ingredients || [];
      const matchedIngredients = [];
      const missingIngredients = [];
      let urgencySum = 0;

      for (const ing of ingredients) {
        const matchingItems = items.filter((item) =>
          itemMatchesIngredient(item.name, ing)
        );
        if (matchingItems.length > 0) {
          matchedIngredients.push(ing);
          // Take the highest urgency among matching fridge items
          const bestUrgency = Math.max(
            ...matchingItems.map((it) => getUrgencyBonus(it))
          );
          urgencySum += bestUrgency;
        } else {
          missingIngredients.push(ing);
        }
      }

      const total = ingredients.length || 1;
      const matchRatio = matchedIngredients.length / total;
      const expiryBonus =
        matchedIngredients.length > 0
          ? urgencySum / matchedIngredients.length
          : 0;

      const score = Number((matchRatio * MATCH_WEIGHT + expiryBonus).toFixed(3));

      return {
        ...recipe,
        score,
        matchRatio,
        matchedIngredients,
        missingIngredients,
      };
    })
    .sort((a, b) => b.score - a.score);
}
