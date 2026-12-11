import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Clock,
  Package,
  Plus,
  Refrigerator,
  Search,
  Thermometer,
  Utensils,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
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
import Toast from '../components/Toast.jsx';
import RecipeResultsPage from '../pages/RecipeResultsPage.jsx';

const CATEGORY_FILTERS = [
  'All',
  'Fruits & Vegetables',
  'Dairy & Eggs',
  'Cooked & Leftovers',
  'Meat & Seafood',
  'Pantry',
];

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function FoodListPage({
  onOpenScan,
  latestReadings = null,
  isOnline = false,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [readings, setReadings] = useState(latestReadings);
  const [history, setHistory] = useState([]);
  const [gasBaseline, setGasBaseline] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [sortBy, setSortBy] = useState('expiring');

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [recipeSearch, setRecipeSearch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    setReadings(latestReadings);
  }, [latestReadings]);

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

  const expiringSoonCount = useMemo(
    () =>
      items.filter((it) => {
        const d = getDaysLeft(it.expiryDate);
        return d !== null && d <= 2;
      }).length,
    [items]
  );

  const filteredAndSortedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (activeCategory !== 'All' && item.category !== activeCategory) {
        return false;
      }
      if (q && !(item.name || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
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

    return filtered;
  }, [items, searchQuery, activeCategory, sortBy]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.includes(item.id)),
    [items, selectedIds]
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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="mk-page-title">Food List</h1>
          <p className="tabular-nums mt-1 text-[13px] font-medium text-[var(--mk-text-secondary)]">
            {items.length} item{items.length === 1 ? '' : 's'} · {expiringSoonCount}{' '}
            expiring soon
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setRecipeSearch({
                  items: filteredAndSortedItems,
                  queryLabel: 'What can I cook today?',
                })
              }
              className="mk-btn-outline inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-[13px]"
            >
              <Utensils size={16} strokeWidth={1.75} />
              What can I cook today?
            </button>
          )}

          <button
            type="button"
            onClick={() => setAddDialogOpen(true)}
            className="mk-btn-primary inline-flex cursor-pointer items-center gap-1.5 px-4 py-2 text-[13px]"
          >
            <Plus size={16} strokeWidth={2} />
            Add item
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() =>
                selectionMode ? exitSelectionMode() : setSelectionMode(true)
              }
              className="mk-btn-ghost cursor-pointer px-4 py-2 text-[13px]"
            >
              {selectionMode ? `Done (${selectedIds.length})` : 'Select'}
            </button>
          )}
        </div>
      </div>

      {/* 4 Stat Cards Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="mk-card flex items-center justify-between p-4">
          <div>
            <p className="mk-overline">Items in fridge</p>
            <p className="tabular-nums mt-1.5 text-2xl font-semibold text-[var(--mk-text-primary)]">
              {loading ? '-' : items.length}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mk-accent-soft)] text-[var(--mk-accent)]">
            <Package size={18} strokeWidth={1.75} />
          </div>
        </div>

        <div className="mk-card flex items-center justify-between p-4">
          <div>
            <p className="mk-overline">Expiring soon</p>
            <p className="tabular-nums mt-1.5 text-2xl font-semibold text-[var(--mk-text-primary)]">
              {loading ? '-' : expiringSoonCount}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mk-status-soon-bg)] text-[var(--mk-status-soon)]">
            <Clock size={18} strokeWidth={1.75} />
          </div>
        </div>

        <div className="mk-card flex items-center justify-between p-4">
          <div>
            <p className="mk-overline">Fridge temp</p>
            <p className="tabular-nums mt-1.5 text-2xl font-semibold text-[var(--mk-text-primary)]">
              {typeof readings?.tempC === 'number' ? `${readings.tempC}°C` : '-'}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mk-status-spoiling-bg)] text-[var(--mk-status-spoiling)]">
            <Thermometer size={18} strokeWidth={1.75} />
          </div>
        </div>

        <div className="mk-card flex items-center justify-between p-4">
          <div>
            <p className="mk-overline">Device status</p>
            <p className="mt-1.5 text-lg font-semibold text-[var(--mk-text-primary)]">
              {readings ? (isOnline ? 'Online' : 'Offline') : '-'}
            </p>
          </div>
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-full ${
              isOnline
                ? 'bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]'
                : 'bg-[var(--mk-surface-raised)] text-[var(--mk-text-muted)]'
            }`}
          >
            {isOnline ? (
              <Wifi size={18} strokeWidth={1.75} />
            ) : (
              <WifiOff size={18} strokeWidth={1.75} />
            )}
          </div>
        </div>
      </div>

      {/* Toolbar: Search + Sort + Category Filter Chips */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--mk-text-muted)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items..."
              aria-label="Search food items"
              className="mk-input w-full py-2 pr-3 pl-10 text-[14px] focus:outline-none"
            />
          </div>

          <label htmlFor="food-sort" className="sr-only">
            Sort food items
          </label>
          <select
            id="food-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="mk-input cursor-pointer px-3.5 py-2 text-[13px] font-medium focus:outline-none"
          >
            <option value="expiring">Expiring soonest</option>
            <option value="recent">Recently added</option>
          </select>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {CATEGORY_FILTERS.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`mk-chip shrink-0 cursor-pointer border px-3 py-1.5 text-[12px] font-medium transition ${
                  active
                    ? 'border-[var(--mk-accent)] bg-[var(--mk-accent-soft)] text-[var(--mk-accent)]'
                    : 'border-[var(--mk-border)] bg-[var(--mk-surface)] text-[var(--mk-text-secondary)] hover:bg-[var(--mk-surface-raised)]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid / Skeleton / Empty State */}
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="mk-card overflow-hidden"
            >
              <div className="aspect-[4/3] animate-pulse bg-[var(--mk-surface-raised)]" />
              <div className="space-y-2 p-3.5">
                <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--mk-surface-raised)]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[var(--mk-surface-raised)]" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mk-card flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--mk-surface-raised)] text-[var(--mk-text-muted)]">
            <Refrigerator size={32} strokeWidth={1.5} />
          </div>
          <h2 className="mk-section-title mt-4">Your fridge list is empty</h2>
          <p className="mt-1 text-[13px] text-[var(--mk-text-secondary)]">
            Scan an item with your camera or add one manually to start tracking.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenScan}
              className="mk-btn-primary inline-flex cursor-pointer items-center gap-2 px-5 py-2.5 text-[13px]"
            >
              <Camera size={16} strokeWidth={1.75} />
              Scan item
            </button>
            <button
              type="button"
              onClick={() => setAddDialogOpen(true)}
              className="mk-btn-outline inline-flex cursor-pointer items-center gap-1.5 px-5 py-2.5 text-[13px]"
            >
              <Plus size={16} strokeWidth={1.75} />
              Add item
            </button>
          </div>
        </div>
      ) : filteredAndSortedItems.length === 0 ? (
        <div className="mk-card flex min-h-[180px] flex-col items-center justify-center p-6 text-center">
          <p className="text-[14px] font-medium text-[var(--mk-text-secondary)]">
            No items match your search or category filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
          {filteredAndSortedItems.map((item) => (
            <FoodTile
              key={item.id}
              item={item}
              freshness={computeFreshness(item, readings, {
                history,
                gasBaseline,
                isOnline,
              })}
              selectionMode={selectionMode}
              selected={selectedIds.includes(item.id)}
              onTap={handleTileTap}
              onLongPress={enterSelectionWith}
            />
          ))}
        </div>
      )}

      {/* Toast feedback */}
      <Toast message={toast} variant="info" onClose={() => setToast('')} />

      {/* Selection mode bottom action bar */}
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
          className="mk-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => !busy && setConfirmDeleteOpen(false)}
        >
          <div
            className="mk-modal mk-slide-up w-full max-w-sm overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--mk-border)] px-6 py-4">
              <h2 className="mk-section-title">Are you sure?</h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label="Close confirmation"
                className="mk-btn-ghost flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px]"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div className="px-6 py-5">
              <p className="text-[14px] text-[var(--mk-text-secondary)]">
                Remove {selectedIds.length} selected item
                {selectedIds.length === 1 ? '' : 's'} from your fridge?
              </p>
            </div>
            <div className="flex justify-end gap-2.5 border-t border-[var(--mk-border)] bg-[var(--mk-surface-raised)]/50 px-6 py-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(false)}
                className="mk-btn-outline cursor-pointer px-5 py-2 text-[13px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="mk-btn-danger cursor-pointer px-5 py-2 text-[13px] disabled:opacity-50"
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
