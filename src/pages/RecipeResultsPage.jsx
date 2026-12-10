import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ExternalLink,
  Play,
  SlidersHorizontal,
  Utensils,
  X,
} from 'lucide-react';
import { loadRecipeIndex } from '../lib/recipeIndexLoader.js';
import { rankRecipes } from '../lib/recipeEngine.js';
import {
  logEvent,
  subscribeUserProfile,
  updateUserProfile,
} from '../lib/db.js';
import defaultStaplesData from '../data/pantryStaples.json';

function formatDuration(sec) {
  if (!sec || typeof sec !== 'number') return '';
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatExpiryChip(exp) {
  if (exp.daysLeft === null || exp.daysLeft === undefined) {
    return exp.name;
  }
  if (exp.daysLeft < 0) return `${exp.name} (expired)`;
  if (exp.daysLeft === 0) return `${exp.name} (today)`;
  return `${exp.name} (${exp.daysLeft} day${exp.daysLeft === 1 ? '' : 's'} left)`;
}

function RecipeCard({ recipe, onOpen }) {
  const durationLabel = formatDuration(recipe.durationSec);
  const titleText = recipe.title || recipe.dishName;

  return (
    <article
      onClick={() => onOpen(recipe)}
      className="group flex cursor-pointer flex-col"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#E8E8EB] shadow-sm">
        {recipe.thumbnailUrl ? (
          <img
            src={recipe.thumbnailUrl}
            alt={titleText}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#C9D7FF] to-[#DCCBFF] p-4 text-center">
            <span className="line-clamp-2 text-sm font-bold text-[#16181D]">
              {titleText}
            </span>
          </div>
        )}

        {durationLabel && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white">
            <span className="inline-flex h-3.5 w-5 items-center justify-center rounded-[3px] bg-[#FF0000]">
              <Play size={8} fill="white" className="text-white" />
            </span>
            {durationLabel}
          </span>
        )}
      </div>

      <h3 className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-semibold text-[#16181D]">
        {titleText}
      </h3>

      <div className="mt-1.5 flex items-center gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E8E8EB] text-[10px] font-bold text-[#4A5568]">
          {(recipe.channelName || 'R')[0]}
        </span>
        <span className="truncate text-xs text-[#6B7280]">
          {recipe.channelName}
        </span>
      </div>

      {/* Ingredient chips */}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {recipe.expiringUsed?.length > 0 && (
          <span className="rounded-full bg-[#FCE7D6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A4A0B]">
            Uses expiring:{' '}
            {recipe.expiringUsed.slice(0, 2).map(formatExpiryChip).join(', ')}
          </span>
        )}

        {recipe.usedIngredients?.length > 0 && (
          <span className="rounded-full bg-[#DDF0E4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D6B3A]">
            Uses: {recipe.usedIngredients.slice(0, 3).join(', ')}
          </span>
        )}

        {recipe.missingIngredients?.length > 0 && (
          <span className="rounded-full bg-[#E8E8EB] px-2.5 py-0.5 text-[11px] font-medium text-[#4A5568]">
            Missing: {recipe.missingIngredients.slice(0, 3).join(', ')}
          </span>
        )}
      </div>
    </article>
  );
}

export default function RecipeResultsPage({
  items = [],
  queryLabel = '',
  onClose,
}) {
  const [recipeIndex, setRecipeIndex] = useState([]);
  const [indexLoading, setIndexLoading] = useState(true);
  const [indexNotFound, setIndexNotFound] = useState(false);

  const [mealType, setMealType] = useState('all');
  const [vegetarianOnly, setVegetarianOnly] = useState(false);
  const [maxMissingTotal, setMaxMissingTotal] = useState(2);
  const [excludedChannels, setExcludedChannels] = useState([]);
  const [pantryStaples, setPantryStaples] = useState(defaultStaplesData);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [staplesDraft, setStaplesDraft] = useState('');
  const [vegDraft, setVegDraft] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [activeVideo, setActiveVideo] = useState(null);
  const [cookedVideoIds, setCookedVideoIds] = useState([]);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let mounted = true;
    loadRecipeIndex().then(({ recipes, notFound }) => {
      if (!mounted) return;
      setRecipeIndex(recipes);
      setIndexNotFound(notFound);
      setIndexLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeUserProfile((profile) => {
      if (!profile) return;
      if (typeof profile.vegetarianOnly === 'boolean') {
        setVegetarianOnly(profile.vegetarianOnly);
      }
      if (Array.isArray(profile.pantryStaples) && profile.pantryStaples.length > 0) {
        setPantryStaples(profile.pantryStaples);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const availableChannels = useMemo(() => {
    const map = new Map();
    for (const r of recipeIndex) {
      const key = r.channelId || r.channelName;
      if (key && !map.has(key)) {
        map.set(key, r.channelName || key);
      }
    }
    return Array.from(map.entries()).map(([key, name]) => ({ key, name }));
  }, [recipeIndex]);

  const { cookNow, almostThere, allTop } = useMemo(
    () =>
      rankRecipes(items, recipeIndex, {
        pantryStaples,
        vegetarianOnly,
        mealType,
        maxMissingTotal,
        maxMissingMain: maxMissingTotal,
        excludedChannels,
      }),
    [
      items,
      recipeIndex,
      pantryStaples,
      vegetarianOnly,
      mealType,
      maxMissingTotal,
      excludedChannels,
    ]
  );

  function toggleChannel(key) {
    setExcludedChannels((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function openSettings() {
    setStaplesDraft(pantryStaples.join(', '));
    setVegDraft(vegetarianOnly);
    setSettingsOpen(true);
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    const cleanedStaples = staplesDraft
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    setSavingSettings(true);
    try {
      await updateUserProfile({
        vegetarianOnly: vegDraft,
        pantryStaples: cleanedStaples,
      });
      setVegetarianOnly(vegDraft);
      setPantryStaples(cleanedStaples);
      setSettingsOpen(false);
      setToast('Preferences saved.');
    } catch (err) {
      setToast(err?.message || 'Could not save preferences.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCookedThis(recipe) {
    try {
      await logEvent(recipe.dishName || recipe.title, 'Cooked Recipe');
      setCookedVideoIds((prev) =>
        prev.includes(recipe.videoId) ? prev : [...prev, recipe.videoId]
      );
      setToast(`Logged "${recipe.dishName || recipe.title}" to FoodNote!`);
    } catch (err) {
      setToast(err?.message || 'Could not log cooked recipe.');
    }
  }

  const headerText =
    queryLabel ||
    (items.length > 0 ? items.map((it) => it.name).join(', ') : 'Recipes');

  return (
    <div className="space-y-4">
      {/* Top rounded search bar (08 reference) */}
      <div className="flex items-center gap-2.5 rounded-[24px] bg-[#F4F4F6] px-3.5 py-2.5 shadow-[0_6px_20px_rgba(20,38,60,0.08)] sm:px-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to Food List"
          className="flex min-h-[44px] w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#16181D] transition hover:bg-[#E8E8EB]"
        >
          <ChevronLeft size={22} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate border-b border-[#9AA4B2] pb-0.5 text-base font-medium text-[#16181D]">
            {headerText}
          </p>
        </div>

        <button
          type="button"
          onClick={openSettings}
          aria-label="Recipe settings"
          className="flex min-h-[44px] w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#16181D] transition hover:bg-[#E8E8EB]"
        >
          <SlidersHorizontal size={18} />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close recipe search"
          className="flex min-h-[44px] w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#16181D] transition hover:bg-[#E8E8EB]"
        >
          <X size={20} />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 px-1">
        <select
          aria-label="Filter by meal type"
          value={mealType}
          onChange={(e) => setMealType(e.target.value)}
          className="rs-pill-btn cursor-pointer px-3.5 py-2 text-xs text-[#16181D] shadow-xs"
        >
          <option value="all">All meals</option>
          <option value="breakfast">Breakfast</option>
          <option value="lunch">Lunch</option>
          <option value="dinner">Dinner</option>
          <option value="snack">Snack</option>
          <option value="dessert">Dessert</option>
        </select>

        <button
          type="button"
          onClick={() => setVegetarianOnly((v) => !v)}
          aria-pressed={vegetarianOnly}
          className={`min-h-[44px] cursor-pointer rounded-full px-3.5 py-2 text-xs font-semibold shadow-xs transition ${
            vegetarianOnly
              ? 'bg-[#DDF0E4] text-[#1D6B3A]'
              : 'bg-[#E8E8EB] text-[#16181D]'
          }`}
        >
          {vegetarianOnly ? '✓ Vegetarian only' : 'Vegetarian only'}
        </button>

        <select
          aria-label="Maximum missing ingredients"
          value={maxMissingTotal}
          onChange={(e) => setMaxMissingTotal(Number(e.target.value))}
          className="rs-pill-btn cursor-pointer px-3.5 py-2 text-xs text-[#16181D] shadow-xs"
        >
          <option value={1}>Max missing: 1</option>
          <option value={2}>Max missing: 2</option>
          <option value={3}>Max missing: 3</option>
        </select>
      </div>

      {availableChannels.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          {availableChannels.map((ch) => {
            const active = !excludedChannels.includes(ch.key);
            return (
              <button
                key={ch.key}
                type="button"
                onClick={() => toggleChannel(ch.key)}
                className={`min-h-[36px] cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-white text-[#16181D] shadow-xs'
                    : 'bg-[#E8E8EB]/60 text-[#6B7280] line-through'
                }`}
              >
                {ch.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Results Card */}
      <section className="rs-card space-y-6 p-5 sm:p-6">
        {indexLoading ? (
          <p className="py-10 text-center text-sm font-medium text-[#5B6472]">
            Loading recipe index…
          </p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm font-semibold text-[#5B6472]">
            Scan or add items first.
          </p>
        ) : indexNotFound || recipeIndex.length === 0 ? (
          <p className="py-10 text-center text-sm font-semibold text-[#5B6472]">
            Run the recipe indexer first (<code>npm run recipes:index</code>).
          </p>
        ) : allTop.length === 0 ? (
          <p className="py-10 text-center text-sm font-semibold text-[#5B6472]">
            Try adding more items or allow more missing ingredients.
          </p>
        ) : (
          <>
            {cookNow.length > 0 && (
              <div>
                <h2 className="text-lg font-bold text-[#16181D]">
                  You can cook now
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {cookNow.map((recipe) => (
                    <RecipeCard
                      key={recipe.videoId}
                      recipe={recipe}
                      onOpen={setActiveVideo}
                    />
                  ))}
                </div>
              </div>
            )}

            {almostThere.length > 0 && (
              <div>
                <h2 className="text-lg font-bold text-[#16181D]">
                  Almost there
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {almostThere.map((recipe) => (
                    <RecipeCard
                      key={recipe.videoId}
                      recipe={recipe}
                      onOpen={setActiveVideo}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <p className="border-t border-[#E8E8EB] pt-3 text-center text-[11px] text-[#6B7280]">
          Suggestions are based on video titles and descriptions and may be
          incomplete.
        </p>
      </section>

      {/* YouTube No-Cookie Embed Player Modal */}
      {activeVideo && activeVideo.videoId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="rs-slide-up w-full max-w-2xl overflow-hidden rounded-[28px] bg-[#16181D] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3 text-white">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold">
                  {activeVideo.title || activeVideo.dishName}
                </h3>
                <p className="text-xs text-white/70">
                  by {activeVideo.channelName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video"
                className="flex min-h-[44px] w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="aspect-video w-full bg-black">
              <iframe
                title={activeVideo.title || activeVideo.dishName}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.videoId}?autoplay=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1F242D] px-5 py-3">
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.videoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <ExternalLink size={14} />
                Open on YouTube
              </a>

              <button
                type="button"
                disabled={cookedVideoIds.includes(activeVideo.videoId)}
                onClick={() => handleCookedThis(activeVideo)}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-[#4C8DF6] px-5 py-2 text-xs font-semibold text-white transition hover:brightness-105 disabled:bg-[#1D6B3A]"
              >
                {cookedVideoIds.includes(activeVideo.videoId) ? (
                  <>
                    <Check size={14} />
                    Logged to FoodNote
                  </>
                ) : (
                  <>
                    <Utensils size={14} />
                    I cooked this
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => !savingSettings && setSettingsOpen(false)}
        >
          <form
            onSubmit={handleSaveSettings}
            onClick={(e) => e.stopPropagation()}
            className="rs-slide-up w-full max-w-md rounded-[30px] bg-white p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-[#16181D]">
              Recipe Settings
            </h2>

            <div className="mt-4 space-y-4">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#F4F4F6] p-3.5">
                <span className="text-sm font-semibold text-[#16181D]">
                  Vegetarian recipes only
                </span>
                <input
                  type="checkbox"
                  checked={vegDraft}
                  onChange={(e) => setVegDraft(e.target.checked)}
                  className="h-5 w-5 accent-[#4C8DF6]"
                />
              </label>

              <div>
                <label
                  htmlFor="staples-input"
                  className="block text-xs font-semibold text-[#4A5568]"
                >
                  My pantry staples (comma-separated, never counted as missing)
                </label>
                <textarea
                  id="staples-input"
                  rows={3}
                  value={staplesDraft}
                  onChange={(e) => setStaplesDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl bg-[#F4F4F6] p-3 text-sm text-[#16181D] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setSettingsOpen(false)}
                className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#16181D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[44px] cursor-pointer rounded-full bg-[#4C8DF6] px-6 py-2.5 text-sm font-semibold text-white"
              >
                {savingSettings ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-[#16181D]/90 px-5 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
