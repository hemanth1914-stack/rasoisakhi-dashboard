import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { addDaysToYMD, addItems, addToShopping, lookupShelfLife } from '../lib/db.js';
import { auth } from '../lib/firebase.js';
import ItemEditDialog from './ItemEditDialog.jsx';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function CheckItemsPopup({
  open,
  items = [],
  onClose,
  onGoToFoodList,
  onAddedToShopping,
  onSaveDebug,
}) {
  const [draftItems, setDraftItems] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    const today = todayYMD();
    const prepared = items.map((raw) => {
      const defaults = lookupShelfLife(raw.name);
      const shelfLifeDays = Number(
        raw.shelfLifeDays ?? raw.estimatedShelfLifeDays ?? defaults.days ?? 5
      );
      const entryDate = raw.entryDate || today;
      const expiryDate = raw.expiryDate || addDaysToYMD(entryDate, shelfLifeDays);
      const confidence =
        typeof raw.confidence === 'number' ? raw.confidence : 1;

      return {
        ...raw,
        name: raw.name || 'Food item',
        category: raw.category || defaults.category,
        emoji: raw.emoji || defaults.emoji,
        location: raw.location || 'Fridge',
        entryDate,
        expiryDate,
        shelfLifeDays,
        confidence,
        confirmed: raw.confirmed ?? confidence >= 0.6,
        source: raw.source || 'camera',
      };
    });
    setDraftItems(prepared);
    setEditingIndex(null);
    setErrorMsg('');
  }, [open, items]);

  if (!open) return null;

  const count = draftItems.length;
  const unconfirmedCount = draftItems.filter((it) => !it.confirmed).length;
  const titleText =
    count === 1
      ? 'Check 1 item just put in the fridge'
      : `Check ${count} items just put in the fridge`;

  async function handleGoToFoodList() {
    if (draftItems.length === 0) {
      onClose?.();
      return;
    }
    if (unconfirmedCount > 0) {
      setErrorMsg(
        'Please tap each item marked "Check this" to review and confirm it before saving.'
      );
      return;
    }

    const uid = auth?.currentUser?.uid;
    const savePath = uid ? `/users/${uid}/items` : '/users/{uid}/items';

    setBusy(true);
    setErrorMsg('');
    try {
      const createdIds = await addItems(draftItems);
      onSaveDebug?.(savePath, `Saved ${createdIds.length} item(s) successfully.`);
      onGoToFoodList?.();
    } catch (err) {
      const msg = err?.message || 'Could not save items to Firebase.';
      onSaveDebug?.(savePath, `FAILED: ${msg}`);
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddToShopping() {
    if (draftItems.length === 0) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await addToShopping(draftItems);
      onAddedToShopping?.(draftItems.length);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Could not add items to shopping list.');
    } finally {
      setBusy(false);
    }
  }

  function handleSaveEditedItem(updated) {
    setDraftItems((prev) =>
      prev.map((it, idx) =>
        idx === editingIndex ? { ...updated, confirmed: true } : it
      )
    );
    setEditingIndex(null);
    setErrorMsg('');
  }

  function handleRemoveEditedItem() {
    setDraftItems((prev) => prev.filter((_, idx) => idx !== editingIndex));
    setEditingIndex(null);
    setErrorMsg('');
  }

  return (
    <>
      <div
        className="mk-backdrop fixed inset-0 z-40 flex items-center justify-center p-4"
        onClick={() => !busy && onClose?.()}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="mk-modal mk-slide-up flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[var(--mk-border)] px-6 py-4">
            <div className="min-w-0">
              <h2 className="mk-section-title">{titleText}</h2>
              <p className="mt-0.5 text-[13px] text-[var(--mk-text-secondary)]">
                Tap any item to edit its name, category, or expiry.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close popup"
              className="mk-btn-ghost flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px]"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* Horizontal scrollable thumbnails */}
          <div className="flex gap-3 overflow-x-auto pb-2">
            {draftItems.map((item, idx) => {
              const needsCheck = !item.confirmed;
              return (
                <button
                  key={`${item.name}-${idx}`}
                  type="button"
                  onClick={() => setEditingIndex(idx)}
                  className="group flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1.5 focus:outline-none"
                >
                  <div
                    className={`relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-[12px] border bg-[var(--mk-surface-raised)] transition active:scale-[0.98] ${
                      needsCheck
                        ? 'border-[var(--mk-status-spoiling)]'
                        : 'border-[var(--mk-border)] group-hover:border-[var(--mk-border-strong)]'
                    }`}
                  >
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-3xl" aria-hidden="true">
                        {item.emoji || '🥗'}
                      </span>
                    )}
                    {needsCheck && (
                      <span className="absolute inset-x-1 bottom-1 rounded-[6px] bg-[var(--mk-status-spoiling)] px-1 py-0.5 text-center text-[10px] font-semibold text-[var(--mk-accent-text)]">
                        Check this
                      </span>
                    )}
                  </div>
                  <span className="line-clamp-1 w-full text-center text-[12px] font-medium text-[var(--mk-text-primary)]">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>

          {unconfirmedCount > 0 && !errorMsg && (
            <p className="mt-2 text-[12px] font-medium text-[var(--mk-status-soon)]">
              {unconfirmedCount} item{unconfirmedCount === 1 ? '' : 's'} marked
              &ldquo;Check this&rdquo; — tap to confirm before saving.
            </p>
          )}

          {errorMsg && (
            <p
              role="alert"
              className="mt-2 rounded-[12px] border border-[var(--mk-status-spoilt)]/30 bg-[var(--mk-status-spoilt-bg)] p-2.5 text-[12px] font-medium text-[var(--mk-status-spoilt)]"
            >
              {errorMsg}
            </p>
          )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--mk-border)] bg-[var(--mk-surface-raised)]/50 px-6 py-4">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="mk-btn-ghost cursor-pointer px-4 py-2 text-[13px]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy || draftItems.length === 0}
              onClick={handleAddToShopping}
              className="mk-btn-outline cursor-pointer px-4 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add to shopping list
            </button>
            <button
              type="button"
              disabled={busy || draftItems.length === 0 || unconfirmedCount > 0}
              onClick={handleGoToFoodList}
              className="mk-btn-primary cursor-pointer px-5 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Go to food list'}
            </button>
          </div>
        </div>
      </div>

      <ItemEditDialog
        item={editingIndex !== null ? draftItems[editingIndex] : null}
        open={editingIndex !== null}
        onCancel={() => setEditingIndex(null)}
        onSave={handleSaveEditedItem}
        onRemove={handleRemoveEditedItem}
      />
    </>
  );
}
