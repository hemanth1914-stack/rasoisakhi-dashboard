import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rankRecipes } from '../src/lib/recipeEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PUBLIC_INDEX = path.join(PROJECT_ROOT, 'public', 'data', 'recipeIndex.json');
const FALLBACK_RECIPES = path.join(PROJECT_ROOT, 'src', 'data', 'recipes.json');

function futureDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

let dataset = [];
let sourceLabel = '';

if (fs.existsSync(PUBLIC_INDEX)) {
  const parsed = JSON.parse(fs.readFileSync(PUBLIC_INDEX, 'utf8'));
  if (Array.isArray(parsed) && parsed.length > 0) {
    dataset = parsed;
    sourceLabel = `public/data/recipeIndex.json (${dataset.length} recipes)`;
  }
}

if (dataset.length === 0) {
  const raw = JSON.parse(fs.readFileSync(FALLBACK_RECIPES, 'utf8'));
  dataset = raw.map((r) => ({
    ...r,
    videoId: r.youtubeId || r.id,
    dishName: r.title,
    mainIngredients: (r.ingredients || []).slice(0, 3),
    vegetarian: !r.ingredients.includes('eggs'),
    confidence: 0.9,
    needsReview: false,
  }));
  sourceLabel = `src/data/recipes.json (${dataset.length} recipes — run npm run recipes:index for full index)`;
}

console.log(`Testing rankRecipes against: ${sourceLabel}\n`);

const TEST_FRIDGES = [
  {
    name: '1. Tomato + Onion + Paneer + Capsicum',
    items: [
      { name: 'Tomato', expiryDate: futureDate(5) },
      { name: 'Onion', expiryDate: futureDate(14) },
      { name: 'Paneer', expiryDate: futureDate(1) }, // Expiring soon!
      { name: 'Capsicum', expiryDate: futureDate(4) },
    ],
  },
  {
    name: '2. Potato + Peas',
    items: [
      { name: 'Potato', expiryDate: futureDate(10) },
      { name: 'Peas', expiryDate: futureDate(3) },
    ],
  },
  {
    name: '3. Curd + Cucumber',
    items: [
      { name: 'Curd', expiryDate: futureDate(2) },
      { name: 'Cucumber', expiryDate: futureDate(4) },
    ],
  },
  {
    name: '4. Rice + Eggs',
    items: [
      { name: 'Cooked rice', expiryDate: futureDate(1) },
      { name: 'Eggs', expiryDate: futureDate(14) },
    ],
  },
  {
    name: '5. Empty Fridge',
    items: [],
  },
  {
    name: '6. Only Salt and Water (staples only)',
    items: [
      { name: 'Salt', expiryDate: futureDate(365) },
      { name: 'Water', expiryDate: futureDate(30) },
    ],
  },
  {
    name: '7. Spinach (expiring today) + Paneer + Tomato',
    items: [
      { name: 'Spinach', expiryDate: futureDate(0) },
      { name: 'Paneer', expiryDate: futureDate(4) },
      { name: 'Tomato', expiryDate: futureDate(6) },
    ],
  },
  {
    name: '8. Cauliflower + Potato + Onion + Tomato',
    items: [
      { name: 'Cauliflower', expiryDate: futureDate(2) },
      { name: 'Potato', expiryDate: futureDate(15) },
      { name: 'Onion', expiryDate: futureDate(15) },
      { name: 'Tomato', expiryDate: futureDate(5) },
    ],
  },
];

for (const fridge of TEST_FRIDGES) {
  const { allTop } = rankRecipes(fridge.items, dataset, { maxMissingTotal: 3 });
  console.log(`=== ${fridge.name} ===`);
  if (allTop.length === 0) {
    console.log('  (0 matches)');
  } else {
    allTop.slice(0, 5).forEach((r, idx) => {
      console.log(
        `  ${idx + 1}. ${r.dishName || r.title} — score: ${r.score} | missing: ${r.missingCount} [${r.missingIngredients.join(', ')}]${
          r.expiringUsed?.length ? ` | uses expiring: ${r.expiringUsed.map((e) => e.name).join(', ')}` : ''
        }`
      );
    });
  }
  console.log();
}

// Benchmark 5,000 recipes
const fiveThousand = [];
for (let i = 0; i < 5000; i++) {
  const base = dataset[i % dataset.length];
  fiveThousand.push({
    ...base,
    videoId: `bench_${i}`,
    dishName: `${base.dishName || base.title} #${i}`,
    channelId: `ch_${i % 20}`,
  });
}

const t0 = performance.now();
const benchResult = rankRecipes(TEST_FRIDGES[0].items, fiveThousand);
const elapsedMs = performance.now() - t0;

console.log(
  `Benchmark (5,000 recipes): ${elapsedMs.toFixed(2)} ms -> returned ${benchResult.allTop.length} top results`
);
if (elapsedMs >= 200) {
  console.error('WARNING: Benchmark exceeded 200 ms target!');
  process.exitCode = 1;
}
