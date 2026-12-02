import { lookupShelfLife } from './db.js';
import { rankRecipes } from './recipes.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getOrdinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function getWeekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay()); // Sunday start
  return d.getTime();
}

export function getWeekLabel(weekStartTs) {
  const d = new Date(weekStartTs);
  const weekOfMonth = Math.ceil(d.getDate() / 7);
  return `${getOrdinal(weekOfMonth)} week of ${MONTHS[d.getMonth()]}`;
}

const HISTORY_TITLES = [
  (name) => `${name} lover`,
  (name) => `${name}? Yes, chef`,
  (name) => `Big fan of ${name.toLowerCase()}`,
  (name) => `${name} enthusiast`,
];

export const CATEGORY_EMOJI = {
  'Fruits & Vegetables': '🥗',
  'Dairy & Eggs': '🥛',
  Drinks: '🥤',
  'Meat & Seafood': '🍗',
  'Cooked & Leftovers': '🍲',
  Pantry: '🫙',
};

export function buildFoodNoteData(events = [], fridgeItems = [], recipes = []) {
  if (!events || events.length === 0) return null;

  // Group events by weekStart timestamp
  const weekMap = new Map();
  for (const ev of events) {
    const ts = ev.ts || Date.now();
    const weekStart = getWeekStart(ts);
    if (!weekMap.has(weekStart)) weekMap.set(weekStart, []);
    weekMap.get(weekStart).push(ev);
  }

  const sortedWeeks = Array.from(weekMap.entries()).sort((a, b) => b[0] - a[0]);
  const [heroWeekStart, heroEvents] = sortedWeeks[0];

  // Find most stored item in the hero week
  const itemCounts = new Map();
  for (const ev of heroEvents) {
    const key = (ev.itemName || '').trim();
    if (!key) continue;
    itemCounts.set(key, (itemCounts.get(key) || 0) + 1);
  }

  const topEntry = Array.from(itemCounts.entries()).sort((a, b) => b[1] - a[1])[0] || [
    'Tomato',
    heroEvents.length,
  ];
  const [topItemName, topItemCount] = topEntry;

  const matchingFridgeItem = fridgeItems.find(
    (it) => (it.name || '').trim().toLowerCase() === topItemName.toLowerCase()
  );
  const topDefaults = lookupShelfLife(topItemName);

  // Build 7-bar daily chart for the hero week
  const DAY_MS = 86_400_000;
  const dailyBars = Array.from({ length: 7 }, (_, i) => {
    const dayStart = heroWeekStart + i * DAY_MS;
    const dayEnd = dayStart + DAY_MS;
    const count = heroEvents.filter((ev) => {
      const t = ev.ts || 0;
      return (
        t >= dayStart &&
        t < dayEnd &&
        (ev.itemName || '').trim().toLowerCase() === topItemName.toLowerCase()
      );
    }).length;
    return {
      dayNum: new Date(dayStart).getDate(),
      count,
    };
  });

  // Top stored categories across all events
  const catCounts = new Map();
  for (const ev of events) {
    const cat = ev.category || lookupShelfLife(ev.itemName).category;
    catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
  }
  const topCategories = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([category, count]) => ({
      category,
      count,
      emoji: CATEGORY_EMOJI[category] || '🥗',
    }));

  // Purchase suggestions: frequently stored items not currently in the fridge
  const inFridgeSet = new Set(
    fridgeItems.map((it) => (it.name || '').trim().toLowerCase())
  );
  const allItemFreq = new Map();
  for (const ev of events) {
    const name = (ev.itemName || '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    if (inFridgeSet.has(lower)) continue;
    const prev = allItemFreq.get(lower);
    allItemFreq.set(lower, {
      name: prev?.name || name,
      category: ev.category || lookupShelfLife(name).category,
      emoji: lookupShelfLife(name).emoji,
      count: (prev?.count || 0) + 1,
    });
  }
  const purchaseSuggestions = Array.from(allItemFreq.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Recipe suggestions from top item
  const recipeSuggestions = rankRecipes([{ name: topItemName }], recipes).slice(0, 2);

  // History cards for previous weeks
  const history = sortedWeeks.slice(1).map(([wkStart, wkEvents], idx) => {
    const counts = new Map();
    for (const ev of wkEvents) {
      const n = (ev.itemName || '').trim();
      if (!n) continue;
      counts.set(n, (counts.get(n) || 0) + 1);
    }
    const [bestName] =
      Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0] || ['Produce'];
    const titleFn = HISTORY_TITLES[idx % HISTORY_TITLES.length];
    return {
      weekStart: wkStart,
      weekLabel: getWeekLabel(wkStart),
      title: titleFn(bestName),
      itemName: bestName,
      emoji: lookupShelfLife(bestName).emoji,
      colorIndex: idx % 4,
    };
  });

  return {
    hero: {
      weekLabel: getWeekLabel(heroWeekStart),
      itemName: topItemName,
      count: topItemCount,
      emoji: matchingFridgeItem?.emoji || topDefaults.emoji,
      thumbnail: matchingFridgeItem?.thumbnail || '',
      dailyBars,
    },
    topCategories,
    purchaseSuggestions,
    recipeSuggestions,
    history,
  };
}
