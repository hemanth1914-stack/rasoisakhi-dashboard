import { useEffect, useState } from 'react';
import { addDaysToYMD, addItems, addToShopping, lookupShelfLife } from '../lib/db.js';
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

      return {
        ...raw,
        name: raw.name || 'Unknown item',
        category: raw.category || defaults.category,
        emoji: raw.emoji || defaults.emoji,
        location: raw.location || 'Fridge',
        entryDate,
        expiryDate,
        shelfLifeDays,
        source: raw.source || 'camera',
      };
    });
    setDraftItems(prepared);
    setEditingIndex(null);
    setErrorMsg('');
  }, [open, items]);

  if (!open) return null;

  const count = draftItems.length;
  const titleText =
    count === 1
      ? 'Check 1 item just put in the fridge'
      : `Check ${count} items just put in the fridge`;

  async function handleGoToFoodList() {
    if (draftItems.length === 0) {
      onClose?.();
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      await addItems(draftItems);
      onGoToFoodList?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Could not save items to Firebase.');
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
      prev.map((it, idx) => (idx === editingIndex ? updated : it))
    );
    setEditingIndex(null);
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        onClick={() => !busy && onClose?.()}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="rs-slide-up w-full max-w-lg rounded-[30px] bg-white p-6 shadow-[0_20px_50px_rgba(16,32,52,0.28)]"
        >
          <h2 className="text-xl font-bold tracking-tight text-[#16181D]">
            {titleText}
          </h2>

          {/* Horizontal scrollable squircle thumbnails */}
          <div className="mt-5 flex gap-3.5 overflow-x-auto pb-2">
            {draftItems.map((item, idx) => {
              const lowConfidence =
                typeof item.confidence === 'number' && item.confidence < 0.5;
              return (
                <button
                  key={`${item.name}-${idx}`}
                  type="button"
                  onClick={() => setEditingIndex(idx)}
                  className="group flex w-20 shrink-0 cursor-pointer flex-col items-center gap-1.5 focus:outline-none"
                >
                  <div className="rs-squircle relative flex h-20 w-20 items-center justify-center overflow-hidden bg-[#F4F4F6] shadow-sm transition-transform duration-150 group-active:scale-95">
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
                    {lowConfidence && (
                      <span className="absolute inset-x-1 bottom-1 rounded-full bg-[#F28C28] px-1.5 py-0.5 text-center text-[9px] font-bold text-white">
                        Not sure
                      </span>
                    )}
                  </div>
                  <span className="line-clamp-1 w-full text-center text-xs font-medium text-[#3A414C]">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <p className="mt-2 text-xs font-medium text-[#D92D20]">{errorMsg}</p>
          )}

          {/* Three pill buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoToFoodList}
              className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Go to food list'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleAddToShopping}
              className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95 disabled:opacity-50"
            >
              Add to shopping list
            </button>
          </div>
        </div>
      </div>

      <ItemEditDialog
        item={editingIndex !== null ? draftItems[editingIndex] : null}
        open={editingIndex !== null}
        onCancel={() => setEditingIndex(null)}
        onSave={handleSaveEditedItem}
      />
    </>
  );
}
