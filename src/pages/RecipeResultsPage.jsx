import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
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
import Toast from '../components/Toast.jsx';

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
      className="mk-card group flex cursor-pointer flex-col overflow-hidden transition hover:border-[var(--mk-border-strong)] hover:bg-[var(--mk-surface-hover)] active:scale-[0.98]"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--mk-surface-raised)]">
        {recipe.thumbnailUrl ? (
          <img
            src={recipe.thumbnailUrl}
            alt={titleText}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4 text-center">
            <span className="line-clamp-2 text-[14px] font-semibold text-[var(--mk-text-primary)]">
              {titleText}
            </span>
          </div>
        )}

        {durationLabel && (
          <span className="mk-chip tabular-nums absolute bottom-2 left-2 inline-flex items-center gap-1.5 bg-[var(--mk-bg)]/85 px-2 py-0.5 text-[11px] font-semibold text-[var(--mk-text-primary)]">
            <span className="inline-flex h-3.5 w-5 items-center justify-center rounded-[3px] bg-[var(--mk-status-spoilt)]">
              <Play size={8} fill="currentColor" className="text-[var(--mk-text-primary)]" />
            </span>
            {durationLabel}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="line-clamp-2 text-[15px] leading-snug font-semibold text-[var(--mk-text-primary)]">
            {titleText}
          </h3>

          <div className="mt-2 flex items-center gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--mk-surface-raised)] text-[10px] font-semibold text-[var(--mk-text-secondary)]">
              {(recipe.channelName || 'R')[0]}
            </span>
            <span className="truncate text-[12px] text-[var(--mk-text-muted)]">
              {recipe.channelName}
            </span>
          </div>
        </div>

        {/* Ingredient chips */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {recipe.expiringUsed?.length > 0 && (
            <span className="mk-chip inline-flex items-center gap-1 bg-[var(--mk-status-spoiling-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mk-status-spoiling)]">
              <AlertTriangle size={11} strokeWidth={1.75} />
              Uses expiring:{' '}
              {recipe.expiringUsed.slice(0, 2).map(formatExpiryChip).join(', ')}
            </span>
          )}

          {recipe.usedIngredients?.length > 0 && (
            <span className="mk-chip inline-flex items-center gap-1 bg-[var(--mk-status-fresh-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mk-status-fresh)]">
              <CheckCircle2 size={11} strokeWidth={1.75} />
              You have: {recipe.usedIngredients.slice(0, 3).join(', ')}
            </span>
          )}

          {recipe.missingIngredients?.length > 0 && (
            <span className="mk-chip bg-[var(--mk-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--mk-text-secondary)]">
              Missing: {recipe.missingIngredients.slice(0, 3).join(', ')}
            </span>
          )}
        </div>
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
      {/* Top search bar */}
      <div className="mk-card flex items-center gap-2.5 px-3.5 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to Food List"
          className="mk-btn-ghost flex w-10 shrink-0 cursor-pointer items-center justify-center"
        >
          <ChevronLeft size={20} strokeWidth={1.75} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate border-b border-[var(--mk-border-strong)] pb-0.5 text-[15px] font-medium text-[var(--mk-text-primary)]">
            {headerText}
          </p>
        </div>

        <button
          type="button"
          onClick={openSettings}
          aria-label="Recipe settings"
          className="mk-btn-ghost flex w-10 shrink-0 cursor-pointer items-center justify-center"
        >
          <SlidersHorizontal size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close recipe search"
          className="mk-btn-ghost flex w-10 shrink-0 cursor-pointer items-center justify-center"
        >
          <X size={20} strokeWidth={1.75} />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by meal type"
          value={mealType}
          onChange={(e) => setMealType(e.target.value)}
          className="mk-input cursor-pointer px-3.5 py-2 text-[13px] font-medium focus:outline-none"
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
          className={`min-h-[44px] cursor-pointer rounded-[12px] border px-3.5 py-2 text-[13px] font-semibold transition ${
            vegetarianOnly
              ? 'border-[var(--mk-status-fresh)] bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]'
              : 'border-[var(--mk-border)] bg-[var(--mk-surface)] text-[var(--mk-text-secondary)]'
          }`}
        >
          {vegetarianOnly ? 'Vegetarian only (On)' : 'Vegetarian only'}
        </button>

        <select
          aria-label="Maximum missing ingredients"
          value={maxMissingTotal}
          onChange={(e) => setMaxMissingTotal(Number(e.target.value))}
          className="mk-input tabular-nums cursor-pointer px-3.5 py-2 text-[13px] font-medium focus:outline-none"
        >
          <option value={1}>Max missing: 1</option>
          <option value={2}>Max missing: 2</option>
          <option value={3}>Max missing: 3</option>
        </select>
      </div>

      {availableChannels.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {availableChannels.map((ch) => {
            const active = !excludedChannels.includes(ch.key);
            return (
              <button
                key={ch.key}
                type="button"
                onClick={() => toggleChannel(ch.key)}
                className={`mk-chip min-h-[36px] cursor-pointer border px-3 py-1 text-[12px] font-medium transition ${
                  active
                    ? 'border-[var(--mk-border-strong)] bg-[var(--mk-surface)] text-[var(--mk-text-primary)]'
                    : 'border-[var(--mk-border)] bg-[var(--mk-bg)] text-[var(--mk-text-muted)] line-through'
                }`}
              >
                {ch.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Results Card */}
      <section className="mk-card space-y-6 p-5 sm:p-6">
        {indexLoading ? (
          <p className="py-10 text-center text-[13px] font-medium text-[var(--mk-text-secondary)]">
            Loading recipe index…
          </p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-[14px] font-semibold text-[var(--mk-text-secondary)]">
            Scan or add items first.
          </p>
        ) : indexNotFound || recipeIndex.length === 0 ? (
          <p className="py-10 text-center text-[14px] font-semibold text-[var(--mk-text-secondary)]">
            Run the recipe indexer first (<code>npm run recipes:index</code>).
          </p>
        ) : allTop.length === 0 ? (
          <p className="py-10 text-center text-[14px] font-semibold text-[var(--mk-text-secondary)]">
            Try adding more items or allow more missing ingredients.
          </p>
        ) : (
          <>
            {cookNow.length > 0 && (
              <div>
                <h2 className="mk-section-title">Can cook now</h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                <h2 className="mk-section-title">Almost there</h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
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

        <p className="border-t border-[var(--mk-border)] pt-3 text-center text-[12px] text-[var(--mk-text-muted)]">
          Suggestions are based on video titles and descriptions and may be
          incomplete.
        </p>
      </section>

      {/* YouTube No-Cookie Embed Player Modal */}
      {activeVideo && activeVideo.videoId && (
        <div
          className="mk-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="mk-modal mk-slide-up w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--mk-border)] px-5 py-3">
              <div className="min-w-0">
                <h3 className="truncate text-[15px] font-semibold text-[var(--mk-text-primary)]">
                  {activeVideo.title || activeVideo.dishName}
                </h3>
                <p className="text-[12px] text-[var(--mk-text-secondary)]">
                  by {activeVideo.channelName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video"
                className="mk-btn-ghost flex w-10 shrink-0 cursor-pointer items-center justify-center"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            <div className="aspect-video w-full bg-[var(--mk-bg)]">
              <iframe
                title={activeVideo.title || activeVideo.dishName}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.videoId}?autoplay=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mk-border)] bg-[var(--mk-surface-raised)] px-5 py-3">
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.videoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mk-btn-outline inline-flex items-center gap-1.5 px-4 py-2 text-[12px]"
              >
                <ExternalLink size={14} strokeWidth={1.75} />
                Open on YouTube
              </a>

              <button
                type="button"
                disabled={cookedVideoIds.includes(activeVideo.videoId)}
                onClick={() => handleCookedThis(activeVideo)}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[12px] px-5 py-2 text-[13px] font-semibold transition ${
                  cookedVideoIds.includes(activeVideo.videoId)
                    ? 'bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]'
                    : 'bg-[var(--mk-accent)] text-[var(--mk-accent-text)] hover:brightness-105'
                }`}
              >
                {cookedVideoIds.includes(activeVideo.videoId) ? (
                  <>
                    <Check size={15} strokeWidth={2} />
                    Logged to FoodNote
                  </>
                ) : (
                  <>
                    <Utensils size={15} strokeWidth={1.75} />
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
          className="mk-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => !savingSettings && setSettingsOpen(false)}
        >
          <form
            onSubmit={handleSaveSettings}
            onClick={(e) => e.stopPropagation()}
            className="mk-modal mk-slide-up w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--mk-border)] px-6 py-4">
              <h2 className="mk-section-title">Recipe Settings</h2>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="mk-btn-ghost flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px]"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5">
                <span className="text-[14px] font-medium text-[var(--mk-text-primary)]">
                  Vegetarian recipes only
                </span>
                <input
                  type="checkbox"
                  checked={vegDraft}
                  onChange={(e) => setVegDraft(e.target.checked)}
                  className="h-5 w-5 accent-[var(--mk-accent)]"
                />
              </label>

              <div>
                <label htmlFor="staples-input" className="mk-overline block">
                  My pantry staples
                </label>
                <textarea
                  id="staples-input"
                  rows={3}
                  value={staplesDraft}
                  onChange={(e) => setStaplesDraft(e.target.value)}
                  className="mk-input mt-1.5 w-full p-3 text-[13px] focus:outline-none"
                />
                <p className="mt-1 text-[12px] text-[var(--mk-text-muted)]">
                  Comma-separated items that are never counted as missing.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[var(--mk-border)] bg-[var(--mk-surface-raised)]/50 px-6 py-4">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setSettingsOpen(false)}
                className="mk-btn-outline cursor-pointer px-5 py-2 text-[13px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="mk-btn-primary cursor-pointer px-6 py-2 text-[13px]"
              >
                {savingSettings ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      <Toast message={toast} variant="success" onClose={() => setToast('')} />
    </div>
  );
}
