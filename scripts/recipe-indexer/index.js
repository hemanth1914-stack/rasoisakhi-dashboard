import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIndexerEnv } from './env.js';
import { collectYouTubeVideos } from './youtube.js';
import { extractRecipesWithGemini } from './gemini.js';
import { normaliseAndDedupeRecipes } from './normalise.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const CHANNELS_FILE = path.join(__dirname, 'data', 'channels.json');
const OUTPUT_INDEX_FILE = path.join(PROJECT_ROOT, 'public', 'data', 'recipeIndex.json');
const REPORT_FILE = path.join(__dirname, 'recipes-report.txt');

function parseArgs(argv) {
  const args = new Set(argv);
  const deepLimitArg = argv.find((a) => a.startsWith('--deep-limit='));
  const limitArg = argv.find((a) => a.startsWith('--limit='));
  return {
    isTest: args.has('--test'),
    limit: limitArg ? Number(limitArg.split('=')[1]) || Infinity : Infinity,
    refresh: args.has('--refresh'),
    dryRun: args.has('--dry-run'),
    deep: args.has('--deep'),
    deepLimit: deepLimitArg ? Number(deepLimitArg.split('=')[1]) || 30 : 30,
    includeShorts: args.has('--include-shorts'),
  };
}

function buildReport({ ytStats, recipes, skippedNotRecipes, geminiCalls, deepCalls, dryRun }) {
  const lowConfidenceCount = recipes.filter(
    (r) => r.needsReview || r.confidence < 0.6
  ).length;

  const ingFreq = new Map();
  for (const r of recipes) {
    for (const ing of r.ingredients || []) {
      ingFreq.set(ing, (ingFreq.get(ing) || 0) + 1);
    }
  }
  const top20 = Array.from(ingFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([name, count], idx) => `  ${String(idx + 1).padStart(2, ' ')}. ${name} (${count})`);

  return [
    '====================================================',
    'Rasoi-Sakhi Recipe Indexer Report',
    `Generated: ${new Date().toISOString()}${dryRun ? ' [DRY RUN]' : ''}`,
    '====================================================',
    `Channels processed:       ${ytStats.channelsProcessed}`,
    `Channels not found:       ${ytStats.channelsNotFound}`,
    `Videos found:             ${ytStats.videosFound}`,
    `Recipes kept:             ${recipes.length}`,
    `Skipped (not recipes):    ${skippedNotRecipes}`,
    `Skipped (shorts <60s):    ${ytStats.skippedShorts}`,
    `Skipped (unavailable):    ${ytStats.skippedUnavailable}`,
    `Removed (deleted):        ${ytStats.removedDeleted}`,
    `Low confidence / review:  ${lowConfidenceCount}`,
    `YouTube quota this run:   ${ytStats.quotaUsedThisRun} units`,
    `YouTube quota today:      ${ytStats.quotaUsedToday} / 8000 units`,
    `Gemini text calls:        ${geminiCalls}`,
    `Gemini deep video calls:  ${deepCalls}`,
    '',
    'Top 20 Most Common Ingredients:',
    ...(top20.length > 0 ? top20 : ['  (none yet)']),
    '',
  ].join('\n');
}

async function main() {
  loadIndexerEnv();
  const flags = parseArgs(process.argv.slice(2));
  const limit = flags.isTest ? 5 : flags.limit;

  if (!fs.existsSync(CHANNELS_FILE)) {
    throw new Error(`Missing ${CHANNELS_FILE}`);
  }
  const channels = JSON.parse(fs.readFileSync(CHANNELS_FILE, 'utf8'));

  console.log('--- Rasoi-Sakhi Recipe Indexer ---');
  if (flags.isTest) console.log('Mode: TEST (limit 5 videos)');
  if (flags.refresh) console.log('Mode: REFRESH (new/changed/deleted videos)');
  if (flags.dryRun) console.log('Mode: DRY RUN (no Gemini calls)');

  const { videos, stats: ytStats } = await collectYouTubeVideos(channels, {
    apiKey: process.env.YOUTUBE_API_KEY,
    includeShorts: flags.includeShorts,
    refresh: flags.refresh,
    limit,
    dryRun: flags.dryRun,
  });

  const { results, geminiCalls, deepCalls } = await extractRecipesWithGemini(videos, {
    apiKey: process.env.GEMINI_API_KEY,
    dryRun: flags.dryRun,
    deep: flags.deep,
    deepLimit: flags.deepLimit,
  });

  const { recipes, skippedNotRecipes } = normaliseAndDedupeRecipes(results);

  if (!flags.dryRun) {
    fs.mkdirSync(path.dirname(OUTPUT_INDEX_FILE), { recursive: true });
    fs.writeFileSync(OUTPUT_INDEX_FILE, JSON.stringify(recipes, null, 2), 'utf8');
    console.log(`\nWrote ${recipes.length} recipes to public/data/recipeIndex.json`);
  } else {
    console.log(`\n[Dry Run] Would write ${recipes.length} recipes to public/data/recipeIndex.json`);
  }

  const reportText = buildReport({
    ytStats,
    recipes,
    skippedNotRecipes,
    geminiCalls,
    deepCalls,
    dryRun: flags.dryRun,
  });
  fs.writeFileSync(REPORT_FILE, reportText, 'utf8');
  console.log(`Report saved to scripts/recipe-indexer/recipes-report.txt\n`);
  console.log(reportText);
}

main().catch((err) => {
  console.error('\n[Recipe Indexer Error]', err?.message || err);
  process.exit(1);
});
