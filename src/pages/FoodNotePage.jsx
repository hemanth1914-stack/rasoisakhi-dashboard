import { useEffect, useMemo, useState } from 'react';
import { Check, Crown } from 'lucide-react';
import {
  addToShopping,
  subscribeEvents,
  subscribeItems,
} from '../lib/db.js';
import { buildFoodNoteData } from '../lib/foodNote.js';
import recipesData from '../data/recipes.json';

const HISTORY_CARD_COLORS = [
  'bg-[#FCEFA6]', // yellow
  'bg-[#C8F0D2]', // green
  'bg-[#DECFFB]', // purple
  'bg-[#FCE0C8]', // orange
];

const CATEGORY_CIRCLE_BG = [
  'bg-gradient-to-br from-[#DDF0E4] to-[#B7E1C6]',
  'bg-gradient-to-br from-[#E4E7FB] to-[#C9D2FA]',
  'bg-gradient-to-br from-[#DCEEFB] to-[#C3DDF9]',
  'bg-gradient-to-br from-[#FBE0E0] to-[#F6C5C5]',
];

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
      <section className="rs-card p-6 text-center sm:p-8">
        <h1 className="text-2xl font-bold text-[#16181D]">FoodNote</h1>
        <p className="mt-3 text-sm text-[#5B6472]">
          No FoodNote activity yet. Scan or add items—or load demo data in{' '}
          <strong>Fridge Health</strong>—to see your weekly insights.
        </p>
      </section>
    );
  }

  const { hero, topCategories, purchaseSuggestions, recipeSuggestions, history } =
    data;
  const maxBar = Math.max(1, ...hero.dailyBars.map((b) => b.count));

  return (
    <div className="space-y-4">
      <section className="rs-card space-y-6 p-5 sm:p-7">
        <h1 className="text-2xl font-bold text-[#16181D]">FoodNote</h1>

        {/* 1. HERO CARD (lavender-blue gradient, 28px corners) */}
        <div className="rs-hero-gradient rounded-[28px] p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#4A5568]">
                {hero.weekLabel}
              </p>
              <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-[#16181D]">
                {hero.itemName} enthusiast
              </h2>

              {/* 7-bar daily chart */}
              <div className="mt-4 flex max-w-[240px] items-end gap-2.5">
                {hero.dailyBars.map((bar, idx) => {
                  const pct =
                    bar.count === 0
                      ? 14
                      : Math.max(24, Math.round((bar.count / maxBar) * 100));
                  return (
                    <div
                      key={`${bar.dayNum}-${idx}`}
                      className="flex flex-1 flex-col items-center gap-1"
                    >
                      <div className="flex h-16 w-full items-end justify-center">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-2.5 rounded-t-full transition-all ${
                            bar.count > 0 ? 'bg-[#5B8DEF]' : 'bg-[#5B8DEF]/35'
                          }`}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[#4A5568]">
                        {bar.dayNum}
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="mt-3 text-xs font-medium text-[#3A414C]">
                You stored {hero.itemName.toLowerCase()} {hero.count}{' '}
                {hero.count === 1 ? 'time' : 'times'}.
              </p>
            </div>

            {/* Large item visual on the right */}
            <div className="flex shrink-0 items-center justify-center">
              {hero.thumbnail ? (
                <img
                  src={hero.thumbnail}
                  alt={hero.itemName}
                  className="rs-squircle h-24 w-24 object-cover shadow-md sm:h-28 sm:w-28"
                />
              ) : (
                <span
                  className="text-6xl drop-shadow-sm sm:text-7xl"
                  aria-hidden="true"
                >
                  {hero.emoji}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 2. TOP STORED ITEMS */}
        <div>
          <h2 className="text-base font-bold text-[#16181D]">
            Top stored items
          </h2>
          <div className="mt-3 grid grid-cols-4 gap-2.5 sm:gap-4">
            {topCategories.map((cat, idx) => (
              <div
                key={cat.category}
                className="flex flex-col items-center text-center"
              >
                <div
                  className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-xs sm:h-20 sm:w-20 ${
                    CATEGORY_CIRCLE_BG[idx % CATEGORY_CIRCLE_BG.length]
                  }`}
                >
                  <span className="text-2xl sm:text-3xl" aria-hidden="true">
                    {cat.emoji}
                  </span>
                  {idx === 0 && (
                    <span
                      title="Top category"
                      className="absolute -top-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#C99B3B] text-white ring-2 ring-white"
                    >
                      <Crown size={12} strokeWidth={2.5} />
                    </span>
                  )}
                </div>
                <span className="mt-2 line-clamp-2 text-[11px] leading-tight font-medium text-[#16181D] sm:text-xs">
                  {cat.category}
                </span>
                <span className="mt-0.5 text-[11px] font-semibold text-[#5B6472]">
                  {cat.count} {cat.count === 1 ? 'time' : 'times'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. PURCHASE SUGGESTIONS */}
        <div>
          <h2 className="text-base font-bold text-[#16181D]">
            Purchase suggestions
          </h2>
          {purchaseSuggestions.length === 0 ? (
            <p className="mt-2 text-xs text-[#5B6472]">
              Everything you frequently store is already in your fridge!
            </p>
          ) : (
            <>
              <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
                {purchaseSuggestions.map((item) => {
                  const checked = selectedSuggestions.includes(item.name);
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => toggleSuggestion(item.name)}
                      className="group flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1.5 focus:outline-none"
                    >
                      <div className="rs-squircle relative flex h-20 w-20 items-center justify-center bg-white shadow-xs transition-transform duration-150 group-active:scale-95">
                        <span className="text-3xl" aria-hidden="true">
                          {item.emoji}
                        </span>
                        <span
                          className={`absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                            checked
                              ? 'bg-white text-[#16181D] shadow-sm ring-1 ring-[#D1D5DB]'
                              : 'border-[1.5px] border-white bg-[#3A414C]/65'
                          }`}
                        >
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                      </div>
                      <span className="line-clamp-1 w-full text-center text-xs font-medium text-[#3A414C]">
                        {item.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  disabled={busy || selectedSuggestions.length === 0}
                  onClick={handleAddSuggestionsToShopping}
                  className={`rs-pill-btn cursor-pointer px-6 py-2.5 text-sm text-[#16181D] transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    selectedSuggestions.length > 0
                      ? 'bg-white shadow-[0_0_16px_rgba(76,141,246,0.55)] ring-2 ring-[#4C8DF6]/45'
                      : ''
                  }`}
                >
                  {busy ? 'Adding…' : 'Add to Shopping List'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* 4. RECIPE SUGGESTIONS */}
        <div>
          <h2 className="text-base font-bold text-[#16181D]">
            Recipe suggestions
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {recipeSuggestions.map((recipe, idx) => (
              <div key={recipe.id} className="flex flex-col">
                <div
                  className={`flex aspect-[16/10] w-full flex-col items-center justify-center rounded-[22px] p-4 text-center shadow-xs ${
                    idx === 0
                      ? 'bg-gradient-to-br from-[#C9D7FF] to-[#E4E7FB]'
                      : 'bg-gradient-to-br from-[#FCE7D6] to-[#DCCBFF]'
                  }`}
                >
                  <span className="text-base font-bold text-[#16181D]">
                    {recipe.title}
                  </span>
                  <span className="mt-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-[#4A5568]">
                    {recipe.cuisine} · {recipe.mealType}
                  </span>
                </div>
                <span className="mt-1.5 text-xs font-medium text-[#5B6472]">
                  {recipe.title}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 5. HISTORY */}
        {history.length > 0 && (
          <div>
            <h2 className="text-base font-bold text-[#16181D]">History</h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
              {history.map((card) => (
                <div
                  key={card.weekStart}
                  className={`flex w-36 shrink-0 flex-col justify-between rounded-[22px] p-4 shadow-xs ${
                    HISTORY_CARD_COLORS[card.colorIndex]
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-medium text-[#4A5568]">
                      {card.weekLabel}
                    </p>
                    <h3 className="mt-1 text-base leading-tight font-bold text-[#16181D]">
                      {card.title}
                    </h3>
                  </div>
                  <div className="mt-4 flex justify-center">
                    <span className="text-5xl" aria-hidden="true">
                      {card.emoji}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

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
