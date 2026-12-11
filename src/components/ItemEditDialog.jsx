import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Trash2, X } from 'lucide-react';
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
  let daysLeftColor = 'text-[var(--mk-status-fresh)]';
  let DaysIcon = CheckCircle2;
  if (daysLeft !== null) {
    if (daysLeft < 0) {
      daysLeftLabel = `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} overdue`;
      daysLeftColor = 'text-[var(--mk-status-spoilt)] font-semibold';
      DaysIcon = AlertTriangle;
    } else if (daysLeft === 0) {
      daysLeftLabel = 'Expires today';
      daysLeftColor = 'text-[var(--mk-status-soon)] font-semibold';
      DaysIcon = Clock;
    } else if (daysLeft <= 2) {
      daysLeftLabel = `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
      daysLeftColor = 'text-[var(--mk-status-soon)] font-semibold';
      DaysIcon = Clock;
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

  const dialogTitle = item.id ? 'Edit item' : item.name ? 'Review item' : 'Add item';

  return (
    <div
      className="mk-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={() => !saving && onCancel?.()}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="mk-modal mk-slide-up flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--mk-border)] px-6 py-4">
          <h2 className="mk-section-title">{dialogTitle}</h2>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            aria-label="Close dialog"
            className="mk-btn-ghost flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px]"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
        {/* Top row: thumbnail + editable name */}
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)]">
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
            <label htmlFor="edit-item-name" className="mk-overline block">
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
              className="mk-input mt-1.5 w-full px-3.5 text-[15px] font-medium"
            />
          </div>
        </div>

        {/* Searchable list of common foods */}
        {showFoodPicker && matchingFoods.length > 0 && (
          <div className="mt-3 rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="mk-overline">Quick pick</span>
              <button
                type="button"
                onClick={() => setShowFoodPicker(false)}
                className="cursor-pointer text-[12px] font-medium text-[var(--mk-accent)]"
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
                  className="mk-chip inline-flex cursor-pointer items-center gap-1 border border-[var(--mk-border)] bg-[var(--mk-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--mk-text-primary)] hover:border-[var(--mk-accent)]"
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
          <div>
            <label htmlFor="edit-item-category" className="mk-overline block">
              Category
            </label>
            <select
              id="edit-item-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mk-input mt-1.5 w-full cursor-pointer px-3 text-[14px] focus:outline-none"
            >
              {shelfLifeData.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-item-location" className="mk-overline block">
                Location
              </label>
              <select
                id="edit-item-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mk-input mt-1.5 w-full cursor-pointer px-3 text-[14px] focus:outline-none"
              >
                <option value="Fridge">Fridge</option>
                <option value="Freezer">Freezer</option>
                <option value="Door">Door</option>
              </select>
            </div>

            <div>
              <label htmlFor="edit-item-entry" className="mk-overline block">
                Entry date
              </label>
              <input
                id="edit-item-entry"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="mk-input tabular-nums mt-1.5 w-full cursor-pointer px-3 text-[13px] focus:outline-none"
              />
            </div>
          </div>

          {/* Expiration date + toggle */}
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3">
            <div className="min-w-0 flex-1">
              <label htmlFor="edit-item-expiry" className="mk-overline block">
                Expiration date
              </label>
              {trackExpiry ? (
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <input
                    id="edit-item-expiry"
                    type="date"
                    value={expiryDate || ''}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="tabular-nums cursor-pointer bg-transparent text-[14px] font-semibold text-[var(--mk-accent)] focus:outline-none"
                  />
                  {daysLeftLabel && (
                    <span className={`tabular-nums inline-flex items-center gap-1 text-[12px] ${daysLeftColor}`}>
                      <DaysIcon size={13} strokeWidth={1.75} />
                      {daysLeftLabel}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-[13px] text-[var(--mk-text-muted)]">
                  Not tracked
                </p>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={trackExpiry}
              aria-label="Toggle expiration tracking"
              onClick={() => setTrackExpiry((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                trackExpiry
                  ? 'bg-[var(--mk-accent)]'
                  : 'bg-[var(--mk-surface-hover)]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-[var(--mk-bg)] shadow transition-transform ${
                  trackExpiry ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--mk-border)] bg-[var(--mk-surface-raised)]/50 px-6 py-4">
          {onRemove && (
            <button
              type="button"
              disabled={saving}
              onClick={onRemove}
              className="mr-auto inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[12px] bg-[var(--mk-status-spoilt-bg)] px-3.5 py-2 text-[13px] font-semibold text-[var(--mk-status-spoilt)] transition hover:brightness-110"
            >
              <Trash2 size={15} strokeWidth={1.75} />
              Remove
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="mk-btn-outline cursor-pointer px-5 py-2 text-[13px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="mk-btn-primary cursor-pointer px-6 py-2 text-[13px] disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
