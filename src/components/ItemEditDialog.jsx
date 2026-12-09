import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { addDaysToYMD, lookupShelfLife } from '../lib/db.js';
import { getDaysLeft } from '../lib/freshness.js';
import shelfLifeData from '../data/shelfLife.json';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const COMMON_FOODS = Object.entries(shelfLifeData.items).map(([key, info]) => ({
  key,
  label: key.replace(/\b\w/g, (c) => c.toUpperCase()),
  ...info,
}));

export default function ItemEditDialog({
  item,
  open,
  onCancel,
  onSave,
  onRemove,
  saving = false,
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Pantry');
  const [emoji, setEmoji] = useState('🥗');
  const [location, setLocation] = useState('Fridge');
  const [entryDate, setEntryDate] = useState(todayYMD());
  const [expiryDate, setExpiryDate] = useState('');
  const [trackExpiry, setTrackExpiry] = useState(true);
  const [showFoodPicker, setShowFoodPicker] = useState(false);

  useEffect(() => {
    if (!item || !open) return;
    const defaults = lookupShelfLife(item.name);
    const initialEntry = item.entryDate || todayYMD();
    const days = Number(
      item.shelfLifeDays ?? item.estimatedShelfLifeDays ?? defaults.days ?? 5
    );
    const initialExpiry = item.expiryDate || addDaysToYMD(initialEntry, days);

    setName(item.name || '');
    setCategory(item.category || defaults.category || 'Pantry');
    setEmoji(item.emoji || defaults.emoji || '🥗');
    setLocation(item.location || 'Fridge');
    setEntryDate(initialEntry);
    setExpiryDate(initialExpiry);
    setTrackExpiry(item.expiryDate !== null);
    setShowFoodPicker(false);
  }, [item, open]);

  const matchingFoods = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q) return COMMON_FOODS.slice(0, 8);
    return COMMON_FOODS.filter((f) => f.key.includes(q)).slice(0, 8);
  }, [name]);

  if (!open || !item) return null;

  const daysLeft = trackExpiry ? getDaysLeft(expiryDate) : null;

  let daysLeftLabel = '';
  let daysLeftColor = 'text-[#98A2B3]';
  if (daysLeft !== null) {
    if (daysLeft < 0) {
      daysLeftLabel = `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} overdue`;
      daysLeftColor = 'text-[#FF6B61] font-semibold';
    } else if (daysLeft === 0) {
      daysLeftLabel = 'Expires today';
      daysLeftColor = 'text-[#F28C28] font-semibold';
    } else if (daysLeft <= 2) {
      daysLeftLabel = `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
      daysLeftColor = 'text-[#F28C28] font-semibold';
    } else {
      daysLeftLabel = `${daysLeft} days left`;
    }
  }

  function handlePickCommonFood(food) {
    setName(food.label);
    setCategory(food.category);
    setEmoji(food.emoji);
    setExpiryDate(addDaysToYMD(entryDate, food.days));
    setShowFoodPicker(false);
  }

  function handleSave(e) {
    e.preventDefault();
    const cleanName = name.trim() || item.name || 'Food item';
    const defaults = lookupShelfLife(cleanName);

    let shelfLifeDays = item.shelfLifeDays ?? defaults.days;
    if (trackExpiry && entryDate && expiryDate) {
      const start = new Date(`${entryDate}T00:00:00`).getTime();
      const end = new Date(`${expiryDate}T00:00:00`).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        shelfLifeDays = Math.max(1, Math.round((end - start) / 86_400_000));
      }
    }

    onSave({
      ...item,
      name: cleanName,
      category: category || defaults.category,
      emoji: emoji || defaults.emoji,
      location,
      entryDate,
      expiryDate: trackExpiry ? expiryDate : null,
      shelfLifeDays,
      confirmed: true,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={() => !saving && onCancel?.()}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="rs-slide-up max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-[30px] bg-white/[0.06] p-6 shadow-[0_20px_50px_rgba(16,32,52,0.28)]"
      >
        {/* Top row: squircle thumbnail + underlined editable name */}
        <div className="flex items-center gap-4">
          <div className="rs-squircle flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden bg-[#262B36] shadow-sm">
            {item.thumbnail ? (
              <img
                src={item.thumbnail}
                alt={name || item.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-3xl" aria-hidden="true">
                {emoji || '🥗'}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="edit-item-name" className="sr-only">
              Item name
            </label>
            <input
              id="edit-item-name"
              type="text"
              value={name}
              onFocus={() => setShowFoodPicker(true)}
              onChange={(e) => {
                const val = e.target.value;
                setName(val);
                setShowFoodPicker(true);
                const match = shelfLifeData.items[val.trim().toLowerCase()];
                if (match) {
                  setCategory(match.category);
                  setEmoji(match.emoji);
                  setExpiryDate(addDaysToYMD(entryDate, match.days));
                }
              }}
              placeholder="Search or type item name"
              className="w-full border-b border-[#6F7A8C] bg-transparent pb-1.5 text-lg font-medium text-[#F3F5F9] focus:border-[#4C8DF6] focus:outline-none"
            />
          </div>
        </div>

        {/* Searchable list of common foods from shelfLife.json */}
        {showFoodPicker && matchingFoods.length > 0 && (
          <div className="mt-3 rounded-2xl bg-[#161922] p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold text-[#98A2B3]">
                Quick pick from common foods
              </span>
              <button
                type="button"
                onClick={() => setShowFoodPicker(false)}
                className="text-[11px] font-semibold text-[#4C8DF6]"
              >
                Hide
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {matchingFoods.map((food) => (
                <button
                  key={food.key}
                  type="button"
                  onClick={() => handlePickCommonFood(food)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-[#F3F5F9] shadow-xs hover:bg-[#262B36]"
                >
                  <span>{food.emoji}</span>
                  <span>{food.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Form rows */}
        <div className="mt-5 space-y-4">
          {/* Category */}
          <div>
            <label
              htmlFor="edit-item-category"
              className="block text-xs font-medium text-[#98A2B3]"
            >
              Category
            </label>
            <select
              id="edit-item-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full cursor-pointer bg-transparent text-base font-medium text-[#F3F5F9] focus:outline-none"
            >
              {shelfLifeData.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div>
            <label
              htmlFor="edit-item-location"
              className="block text-xs font-medium text-[#98A2B3]"
            >
              Location
            </label>
            <select
              id="edit-item-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 cursor-pointer bg-transparent text-base font-medium text-[#F3F5F9] focus:outline-none"
            >
              <option value="Fridge">Fridge</option>
              <option value="Freezer">Freezer</option>
              <option value="Door">Door</option>
            </select>
          </div>

          {/* Entry date */}
          <div>
            <label
              htmlFor="edit-item-entry"
              className="block text-xs font-medium text-[#98A2B3]"
            >
              Entry date
            </label>
            <input
              id="edit-item-entry"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="mt-1 cursor-pointer bg-transparent text-base font-medium text-[#F3F5F9] focus:outline-none"
            />
          </div>

          {/* Expiration date + toggle */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="edit-item-expiry"
                className="block text-xs font-medium text-[#98A2B3]"
              >
                Expiration date
              </label>
              {trackExpiry ? (
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <input
                    id="edit-item-expiry"
                    type="date"
                    value={expiryDate || ''}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="cursor-pointer bg-transparent text-base font-semibold text-[#4C8DF6] focus:outline-none"
                  />
                  {daysLeftLabel && (
                    <span className={`text-xs ${daysLeftColor}`}>
                      {daysLeftLabel}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-sm text-[#6F7A8C]">Not tracked</p>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={trackExpiry}
              aria-label="Toggle expiration tracking"
              onClick={() => setTrackExpiry((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                trackExpiry ? 'bg-[#4C8DF6]' : 'bg-[#3A4150]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white/[0.06] shadow transition-transform ${
                  trackExpiry ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Cancel / Save (+ optional Remove from batch) */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {onRemove && (
            <button
              type="button"
              disabled={saving}
              onClick={onRemove}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-[#3A1D20] px-4 py-2 text-xs font-semibold text-[#FF8A80] transition hover:brightness-95"
            >
              <Trash2 size={14} />
              Remove
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rs-pill-btn cursor-pointer px-6 py-2.5 text-sm text-[#F3F5F9] transition hover:brightness-95"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rs-pill-btn cursor-pointer px-7 py-2.5 text-sm text-[#F3F5F9] transition hover:brightness-95 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
