import { useEffect, useMemo, useState } from 'react';
import { Check, Crown, NotebookText } from 'lucide-react';
import {
  addToShopping,
  subscribeEvents,
  subscribeItems,
} from '../lib/db.js';
import { buildFoodNoteData } from '../lib/foodNote.js';
import Toast from '../components/Toast.jsx';
import recipesData from '../data/recipes.json';

export default function FoodNotePage() {
  const [events, setEvents] = useState([]);
  const [fridgeItems, setFridgeItems] = useState([]);
  const [selectedSuggestions, setSelectedSuggestions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const unsubEvents = subscribeEvents(setEvents);
    const unsubItems = subscribeItems(setFridgeItems);
    return () => {
      unsubEvents();
      unsubItems();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const data = useMemo(
    () => buildFoodNoteData(events, fridgeItems, recipesData),
    [events, fridgeItems]
  );

  function toggleSuggestion(name) {
    setSelectedSuggestions((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  }

  async function handleAddSuggestionsToShopping() {
    if (!data || selectedSuggestions.length === 0) return;
    const toAdd = data.purchaseSuggestions.filter((s) =>
      selectedSuggestions.includes(s.name)
    );
    if (toAdd.length === 0) return;

    setBusy(true);
    try {
      await addToShopping(toAdd);
      setToast(
        `Added ${toAdd.length} item${toAdd.length === 1 ? '' : 's'} to shopping list.`
      );
      setSelectedSuggestions([]);
    } catch (err) {
      setToast(err?.message || 'Could not add to shopping list.');
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="mk-page-title">FoodNote</h1>
          <p className="mt-1 text-[13px] font-medium text-[var(--mk-text-secondary)]">
            Weekly fridge insights &amp; shopping suggestions
          </p>
        </div>

        <section className="mk-card flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--mk-surface-raised)] text-[var(--mk-text-muted)]">
            <NotebookText size={28} strokeWidth={1.5} />
          </div>
          <h2 className="mk-section-title mt-4">No FoodNote activity yet</h2>
          <p className="mt-1 text-[13px] text-[var(--mk-text-secondary)]">
            Scan or add items on the Food List tab to see your weekly insights.
          </p>
        </section>
      </div>
    );
  }

  const { hero, topCategories, purchaseSuggestions, recipeSuggestions, history } =
    data;
  const maxBar = Math.max(1, ...hero.dailyBars.map((b) => b.count));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="mk-page-title">FoodNote</h1>
        <p className="mt-1 text-[13px] font-medium text-[var(--mk-text-secondary)]">
          Weekly fridge insights &amp; shopping suggestions
        </p>
      </div>

      {/* 1. HERO CARD */}
      <section
        style={{ backgroundImage: 'var(--mk-hero-gradient)' }}
        className="mk-card border-[var(--mk-accent)]/25 p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="mk-overline">{hero.weekLabel}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--mk-text-primary)]">
              {hero.itemName} enthusiast
            </h2>

            {/* 7-bar daily chart */}
            <div className="mt-5 flex max-w-[260px] items-end gap-2.5">
              {hero.dailyBars.map((bar, idx) => {
                const pct =
                  bar.count === 0
                    ? 14
                    : Math.max(24, Math.round((bar.count / maxBar) * 100));
                return (
                  <div
                    key={`${bar.dayNum}-${idx}`}
                    className="flex flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="flex h-16 w-full items-end justify-center">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-2.5 rounded-t-[4px] transition-all ${
                          bar.count > 0
                            ? 'bg-[var(--mk-accent)]'
                            : 'bg-[var(--mk-surface-raised)]'
                        }`}
                      />
                    </div>
                    <span className="tabular-nums text-[11px] font-medium text-[var(--mk-text-muted)]">
                      {bar.dayNum}
                    </span>
                  </div>
                );
              })}
            </div>

            <p className="tabular-nums mt-3 text-[13px] font-medium text-[var(--mk-text-secondary)]">
              You stored {hero.itemName.toLowerCase()} {hero.count}{' '}
              {hero.count === 1 ? 'time' : 'times'}.
            </p>
          </div>

          <div className="flex shrink-0 items-center justify-center rounded-[16px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3">
            {hero.thumbnail ? (
              <img
                src={hero.thumbnail}
                alt={hero.itemName}
                className="h-20 w-20 rounded-[12px] object-cover sm:h-24 sm:w-24"
              />
            ) : (
              <span className="text-5xl sm:text-6xl" aria-hidden="true">
                {hero.emoji}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 2. TOP STORED ITEMS */}
      <section className="mk-card p-5 sm:p-6">
        <h2 className="mk-section-title">Top stored items</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {topCategories.map((cat, idx) => (
            <div
              key={cat.category}
              className="flex flex-col items-center rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5 text-center"
            >
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[var(--mk-border)] bg-[var(--mk-surface)]">
                <span className="text-2xl" aria-hidden="true">
                  {cat.emoji}
                </span>
                {idx === 0 && (
                  <span
                    title="Top category"
                    className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--mk-accent)] text-[var(--mk-accent-text)]"
                  >
                    <Crown size={12} strokeWidth={2} />
                  </span>
                )}
              </div>
              <span className="mt-2.5 line-clamp-2 text-[13px] leading-tight font-medium text-[var(--mk-text-primary)]">
                {cat.category}
              </span>
              <span className="tabular-nums mt-0.5 text-[12px] font-medium text-[var(--mk-text-muted)]">
                {cat.count} {cat.count === 1 ? 'time' : 'times'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. PURCHASE SUGGESTIONS */}
      <section className="mk-card p-5 sm:p-6">
        <h2 className="mk-section-title">Purchase suggestions</h2>
        {purchaseSuggestions.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--mk-text-secondary)]">
            Everything you frequently store is already in your fridge.
          </p>
        ) : (
          <>
            <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
              {purchaseSuggestions.map((item) => {
                const checked = selectedSuggestions.includes(item.name);
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggleSuggestion(item.name)}
                    className="group flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1.5 focus:outline-none"
                  >
                    <div
                      className={`relative flex h-20 w-20 items-center justify-center rounded-[12px] border bg-[var(--mk-surface-raised)] transition active:scale-[0.98] ${
                        checked
                          ? 'border-[var(--mk-accent)]'
                          : 'border-[var(--mk-border)] group-hover:border-[var(--mk-border-strong)]'
                      }`}
                    >
                      <span className="text-3xl" aria-hidden="true">
                        {item.emoji}
                      </span>
                      <span
                        className={`absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-[6px] border transition-colors ${
                          checked
                            ? 'border-[var(--mk-accent)] bg-[var(--mk-accent)] text-[var(--mk-accent-text)]'
                            : 'border-[var(--mk-border-strong)] bg-[var(--mk-bg)]/80 text-transparent'
                        }`}
                      >
                        <Check size={12} strokeWidth={2.5} />
                      </span>
                    </div>
                    <span className="line-clamp-1 w-full text-center text-[12px] font-medium text-[var(--mk-text-secondary)]">
                      {item.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={busy || selectedSuggestions.length === 0}
                onClick={handleAddSuggestionsToShopping}
                className="mk-btn-primary cursor-pointer px-5 py-2.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? 'Adding…' : 'Add to Shopping List'}
              </button>
            </div>
          </>
        )}
      </section>

      {/* 4. RECIPE SUGGESTIONS */}
      <section className="mk-card p-5 sm:p-6">
        <h2 className="mk-section-title">Recipe suggestions</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {recipeSuggestions.map((recipe) => (
            <div
              key={recipe.id}
              className="flex flex-col justify-between rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-4"
            >
              <span className="text-[15px] font-semibold text-[var(--mk-text-primary)]">
                {recipe.title}
              </span>
              <span className="mk-chip mt-2 w-fit border border-[var(--mk-border)] bg-[var(--mk-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--mk-text-secondary)]">
                {recipe.cuisine} · {recipe.mealType}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 5. HISTORY */}
      {history.length > 0 && (
        <section className="mk-card p-5 sm:p-6">
          <h2 className="mk-section-title">History</h2>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
            {history.map((card, idx) => {
              const warmTints = [
                'border-[var(--mk-accent)]/25 bg-[var(--mk-accent-soft)]',
                'border-[var(--mk-status-fresh)]/25 bg-[var(--mk-status-fresh-bg)]',
                'border-[var(--mk-status-spoiling)]/25 bg-[var(--mk-status-spoiling-bg)]',
                'border-[var(--mk-border)] bg-[var(--mk-surface-raised)]',
              ];
              return (
                <div
                  key={card.weekStart}
                  className={`flex w-40 shrink-0 flex-col justify-between rounded-[16px] border p-4 ${
                    warmTints[idx % warmTints.length]
                  }`}
                >
                  <div>
                    <p className="mk-overline">{card.weekLabel}</p>
                    <h3 className="mt-1.5 text-[15px] leading-tight font-semibold text-[var(--mk-text-primary)]">
                      {card.title}
                    </h3>
                  </div>
                  <div className="mt-4 flex justify-center">
                    <span className="text-4xl" aria-hidden="true">
                      {card.emoji}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <Toast message={toast} variant="success" onClose={() => setToast('')} />
    </div>
  );
}
