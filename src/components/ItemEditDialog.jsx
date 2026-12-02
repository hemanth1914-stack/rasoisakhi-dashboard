import { useEffect, useState } from 'react';
import { addDaysToYMD, lookupShelfLife } from '../lib/db.js';
import { getDaysLeft } from '../lib/freshness.js';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function ItemEditDialog({
  item,
  open,
  onCancel,
  onSave,
  saving = false,
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Fridge');
  const [entryDate, setEntryDate] = useState(todayYMD());
  const [expiryDate, setExpiryDate] = useState('');
  const [trackExpiry, setTrackExpiry] = useState(true);

  useEffect(() => {
    if (!item || !open) return;
    const defaults = lookupShelfLife(item.name);
    const initialEntry = item.entryDate || todayYMD();
    const days = Number(item.shelfLifeDays ?? item.estimatedShelfLifeDays ?? defaults.days ?? 5);
    const initialExpiry = item.expiryDate || addDaysToYMD(initialEntry, days);

    setName(item.name || '');
    setLocation(item.location || 'Fridge');
    setEntryDate(initialEntry);
    setExpiryDate(initialExpiry);
    setTrackExpiry(item.expiryDate !== null);
  }, [item, open]);

  if (!open || !item) return null;

  const daysLeft = trackExpiry ? getDaysLeft(expiryDate) : null;

  let daysLeftLabel = '';
  let daysLeftColor = 'text-[#6B7280]';
  if (daysLeft !== null) {
    if (daysLeft < 0) {
      daysLeftLabel = `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} overdue`;
      daysLeftColor = 'text-[#D92D20] font-semibold';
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
      category: item.category || defaults.category,
      emoji: item.emoji || defaults.emoji,
      location,
      entryDate,
      expiryDate: trackExpiry ? expiryDate : null,
      shelfLifeDays,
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
        className="rs-slide-up w-full max-w-sm rounded-[30px] bg-white p-6 shadow-[0_20px_50px_rgba(16,32,52,0.28)]"
      >
        {/* Top row: squircle thumbnail + underlined editable name */}
        <div className="flex items-center gap-4">
          <div className="rs-squircle flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden bg-[#E8E8EB] shadow-sm">
            {item.thumbnail ? (
              <img
                src={item.thumbnail}
                alt={name || item.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-3xl" aria-hidden="true">
                {item.emoji || '🥗'}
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
              onChange={(e) => setName(e.target.value)}
              placeholder="Item name"
              className="w-full border-b border-[#9AA4B2] bg-transparent pb-1.5 text-lg font-medium text-[#16181D] focus:border-[#4C8DF6] focus:outline-none"
            />
          </div>
        </div>

        {/* Form rows */}
        <div className="mt-6 space-y-5">
          {/* Location */}
          <div>
            <label
              htmlFor="edit-item-location"
              className="block text-xs font-medium text-[#6B7280]"
            >
              Location
            </label>
            <select
              id="edit-item-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 cursor-pointer bg-transparent text-base font-medium text-[#16181D] focus:outline-none"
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
              className="block text-xs font-medium text-[#6B7280]"
            >
              Entry date
            </label>
            <input
              id="edit-item-entry"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="mt-1 cursor-pointer bg-transparent text-base font-medium text-[#16181D] focus:outline-none"
            />
          </div>

          {/* Expiration date + toggle */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="edit-item-expiry"
                className="block text-xs font-medium text-[#6B7280]"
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
                <p className="mt-1 text-sm text-[#9AA4B2]">Not tracked</p>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={trackExpiry}
              aria-label="Toggle expiration tracking"
              onClick={() => setTrackExpiry((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                trackExpiry ? 'bg-[#4C8DF6]' : 'bg-[#D1D5DB]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  trackExpiry ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Cancel / Save pill buttons */}
        <div className="mt-7 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rs-pill-btn cursor-pointer px-7 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rs-pill-btn cursor-pointer px-8 py-2.5 text-sm text-[#16181D] transition hover:brightness-95 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
