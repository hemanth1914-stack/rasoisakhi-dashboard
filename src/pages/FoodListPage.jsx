import { useEffect, useMemo, useState } from 'react';
import { Camera, Plus } from 'lucide-react';
import {
  addItems,
  addToShopping,
  deleteItems,
  subscribeGasBaseline,
  subscribeItems,
  subscribeLatestReadings,
  subscribeReadingsHistory,
  updateItem,
} from '../lib/db.js';
import { computeFreshness, getDaysLeft } from '../lib/freshness.js';
import FoodTile from '../components/FoodTile.jsx';
import SelectionActionBar from '../components/SelectionActionBar.jsx';
import ItemEditDialog from '../components/ItemEditDialog.jsx';
import RecipeResultsPage from '../pages/RecipeResultsPage.jsx';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function FoodListPage({ onOpenScan }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [readings, setReadings] = useState(null);
  const [history, setHistory] = useState([]);
  const [gasBaseline, setGasBaseline] = useState(null);
  const [sortBy, setSortBy] = useState('expiring'); // 'expiring' | 'recent'
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [recipeSearch, setRecipeSearch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const unsubItems = subscribeItems((list) => {
      setItems(list);
      setLoading(false);
    });
    const unsubReadings = subscribeLatestReadings(setReadings);
    const unsubHistory = subscribeReadingsHistory(setHistory);
    const unsubBaseline = subscribeGasBaseline(setGasBaseline);
    return () => {
      unsubItems();
      unsubReadings();
      unsubHistory();
      unsubBaseline();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    copy.sort((a, b) => {
      if (sortBy === 'recent') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      const da = getDaysLeft(a.expiryDate);
      const db = getDaysLeft(b.expiryDate);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    });
    return copy;
  }, [items, sortBy]);

  const selectedItems = useMemo(
    () => sortedItems.filter((item) => selectedIds.includes(item.id)),
    [sortedItems, selectedIds]
  );

  function toggleSelection(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function enterSelectionWith(item) {
    setSelectionMode(true);
    setSelectedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds([]);
  }

  function handleTileTap(item) {
    if (selectionMode) {
      toggleSelection(item.id);
    } else {
      setEditingItem(item);
    }
  }

  async function handleConfirmDelete() {
    if (selectedIds.length === 0) return;
    setBusy(true);
    try {
      const count = selectedIds.length;
      await deleteItems(selectedIds);
      setConfirmDeleteOpen(false);
      exitSelectionMode();
      setToast(`Removed ${count} item${count === 1 ? '' : 's'}.`);
    } catch (err) {
      setToast(err?.message || 'Could not delete items.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToShopping() {
    if (selectedItems.length === 0) return;
    setBusy(true);
    try {
      await addToShopping(selectedItems);
      const count = selectedItems.length;
      exitSelectionMode();
      setToast(`Added ${count} item${count === 1 ? '' : 's'} to shopping list.`);
    } catch (err) {
      setToast(err?.message || 'Could not add to shopping list.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditedItem(updated) {
    if (!updated?.id) return;
    setBusy(true);
    try {
      await updateItem(updated.id, {
        name: updated.name,
        category: updated.category,
        emoji: updated.emoji,
        location: updated.location,
        entryDate: updated.entryDate,
        expiryDate: updated.expiryDate,
        shelfLifeDays: updated.shelfLifeDays,
      });
      setEditingItem(null);
      setToast(`Saved ${updated.name}.`);
    } catch (err) {
      setToast(err?.message || 'Could not update item.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNewManualItem(newItem) {
    setBusy(true);
    try {
      await addItems({
        ...newItem,
        source: 'manual',
      });
      setAddDialogOpen(false);
      setToast(`Added ${newItem.name} to your fridge.`);
    } catch (err) {
      setToast(err?.message || 'Could not add item.');
    } finally {
      setBusy(false);
    }
  }

  if (recipeSearch) {
    return (
      <RecipeResultsPage
        items={recipeSearch.items}
        queryLabel={recipeSearch.queryLabel}
        onClose={() => setRecipeSearch(null)}
      />
    );
  }

  const blankManualItem = {
    name: '',
    category: 'Fruits & Vegetables',
    emoji: '🥗',
    location: 'Fridge',
    entryDate: todayYMD(),
    shelfLifeDays: 5,
  };

  return (
    <div className="space-y-3">
      {/* Top controls bar: Sort + What can I cook + Add item + Select */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <label htmlFor="food-sort" className="sr-only">
            Sort food items
          </label>
          <select
            id="food-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rs-pill-btn cursor-pointer px-4 py-2 text-xs text-[#16181D] shadow-sm focus:outline-none"
          >
            <option value="expiring">Expiring soonest</option>
            <option value="recent">Recently added</option>
          </select>

          {selectionMode && (
            <span className="text-xs font-semibold text-white drop-shadow-sm">
              {selectedIds.length} selected
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setRecipeSearch({
                  items: sortedItems,
                  queryLabel: 'What can I cook today?',
                })
              }
              className="rs-pill-btn cursor-pointer px-3.5 py-2 text-xs text-[#16181D] shadow-sm transition hover:brightness-95"
            >
              What can I cook today?
            </button>
          )}

          <button
            type="button"
            onClick={() => setAddDialogOpen(true)}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-full bg-[#4C8DF6] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
          >
            <Plus size={14} />
            Add item
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
              className="rs-pill-btn cursor-pointer px-4 py-2 text-xs text-[#16181D] shadow-sm transition hover:brightness-95"
            >
              {selectionMode ? 'Done' : 'Select'}
            </button>
          )}
        </div>
      </div>

      {/* Soft blue rounded panel (05 & 07 reference) */}
      <section className="rounded-[28px] bg-[#6B88A6]/85 p-4 shadow-[0_12px_32px_rgba(20,38,60,0.16)] sm:p-6">
        {loading ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[22px] bg-[#F4F4F6]/90 p-8 text-center">
            <p className="text-sm font-semibold text-[#5B6472]">
              Loading your fridge...
            </p>
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[22px] bg-[#F4F4F6]/95 p-8 text-center">
            <span className="text-4xl" aria-hidden="true">
              🥗
            </span>
            <p className="mt-3 text-base font-semibold text-[#16181D]">
              Your fridge list is empty. Scan an item or add one manually.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenScan}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[#4C8DF6] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
              >
                <Camera size={16} />
                Scan item
              </button>
              <button
                type="button"
                onClick={() => setAddDialogOpen(true)}
                className="rs-pill-btn inline-flex cursor-pointer items-center gap-1.5 px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95"
              >
                <Plus size={16} />
                Add item
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3.5 md:grid-cols-5 md:gap-5">
            {sortedItems.map((item) => (
              <FoodTile
                key={item.id}
                item={item}
                freshness={computeFreshness(item, readings, {
                  history,
                  gasBaseline,
                })}
                selectionMode={selectionMode}
                selected={selectedIds.includes(item.id)}
                onTap={handleTileTap}
                onLongPress={enterSelectionWith}
              />
            ))}
          </div>
        )}
      </section>

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-[#16181D]/90 px-5 py-2.5 text-xs font-semibold text-white shadow-lg backdrop-blur-sm"
        >
          {toast}
        </div>
      )}

      {/* Selection mode bottom action bar (07 reference) */}
      {selectionMode && (
        <SelectionActionBar
          selectedCount={selectedIds.length}
          onDelete={() => setConfirmDeleteOpen(true)}
          onSearchRecipes={() => {
            const chosen = [...selectedItems];
            exitSelectionMode();
            setRecipeSearch({
              items: chosen,
              queryLabel: chosen.map((it) => it.name).join(', '),
            });
          }}
          onSearchVideos={() => {
            const chosen = [...selectedItems];
            exitSelectionMode();
            setRecipeSearch({
              items: chosen,
              queryLabel: chosen.map((it) => it.name).join(', '),
            });
          }}
          onSendToShopping={handleSendToShopping}
        />
      )}

      {/* Item Edit Dialog (existing item) */}
      <ItemEditDialog
        item={editingItem}
        open={Boolean(editingItem)}
        saving={busy}
        onCancel={() => !busy && setEditingItem(null)}
        onSave={handleSaveEditedItem}
      />

      {/* Manual Add Item Dialog */}
      <ItemEditDialog
        item={blankManualItem}
        open={addDialogOpen}
        saving={busy}
        onCancel={() => !busy && setAddDialogOpen(false)}
        onSave={handleSaveNewManualItem}
      />

      {/* Delete confirmation modal */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => !busy && setConfirmDeleteOpen(false)}
        >
          <div
            className="rs-card w-full max-w-xs p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-[#16181D]">Are you sure?</h2>
            <p className="mt-1.5 text-sm text-[#5B6472]">
              Remove {selectedIds.length} selected item
              {selectedIds.length === 1 ? '' : 's'} from your fridge?
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(false)}
                className="rs-pill-btn cursor-pointer px-5 py-2 text-sm text-[#16181D] transition hover:brightness-95"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="min-h-[44px] cursor-pointer rounded-full bg-[#D92D20] px-5 py-2 text-sm font-semibold text-white transition hover:brightness-95 disabled:opacity-50"
              >
                {busy ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
