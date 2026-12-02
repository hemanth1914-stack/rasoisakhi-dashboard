import {
  ref,
  onValue,
  push,
  set,
  update,
  remove,
} from 'firebase/database';
import { db, ensureAuth, isFirebaseConfigured } from './firebase.js';
import shelfLifeData from '../data/shelfLife.json';

function formatDateYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToYMD(ymd, days) {
  const base = new Date(`${ymd}T00:00:00`);
  base.setDate(base.getDate() + days);
  return formatDateYMD(base);
}

/**
 * Looks up default shelf life (days), category, and emoji for a food name.
 * Falls back to 5 days and "Pantry" if the item is not in shelfLife.json.
 */
export function lookupShelfLife(name = '') {
  const key = name.trim().toLowerCase();
  const match = shelfLifeData.items[key];
  if (match) return match;
  return {
    days: shelfLifeData.defaultDays,
    category: shelfLifeData.defaultCategory,
    emoji: '🥗',
    approximate: true,
    editable: true,
  };
}

function mapSnapshotList(snapshot) {
  const val = snapshot.val();
  if (!val) return [];
  return Object.entries(val).map(([id, data]) => ({ id, ...data }));
}

export function subscribeLatestReadings(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(null);
    return () => {};
  }
  let active = true;
  let unsubscribe = () => {};
  ensureAuth()
    .then(() => {
      if (!active) return;
      unsubscribe = onValue(ref(db, 'readings/latest'), (snap) => {
        callback(snap.val() || null);
      });
    })
    .catch(() => callback(null));
  return () => {
    active = false;
    unsubscribe();
  };
}

export function subscribeReadingsHistory(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  let active = true;
  let unsubscribe = () => {};
  ensureAuth()
    .then(() => {
      if (!active) return;
      unsubscribe = onValue(ref(db, 'readings/history'), (snap) => {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const list = mapSnapshotList(snap)
          .filter((entry) => (entry.updatedAt || 0) >= cutoff)
          .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
        callback(list);
      });
    })
    .catch(() => callback([]));
  return () => {
    active = false;
    unsubscribe();
  };
}

export function subscribeItems(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  let active = true;
  let unsubscribe = () => {};
  ensureAuth()
    .then(() => {
      if (!active) return;
      unsubscribe = onValue(ref(db, 'items'), (snap) => {
        const list = mapSnapshotList(snap).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
        callback(list);
      });
    })
    .catch(() => callback([]));
  return () => {
    active = false;
    unsubscribe();
  };
}

export async function logEvent(itemName, category, ts = Date.now()) {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();
  const eventRef = push(ref(db, 'events'));
  await set(eventRef, { itemName, category, ts });
  return eventRef.key;
}

export function subscribeEvents(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  let active = true;
  let unsubscribe = () => {};
  ensureAuth()
    .then(() => {
      if (!active) return;
      unsubscribe = onValue(ref(db, 'events'), (snap) => {
        const list = mapSnapshotList(snap).sort(
          (a, b) => (b.ts || 0) - (a.ts || 0)
        );
        callback(list);
      });
    })
    .catch(() => callback([]));
  return () => {
    active = false;
    unsubscribe();
  };
}

export async function addItems(itemsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();

  const items = Array.isArray(itemsInput) ? itemsInput : [itemsInput];
  const today = formatDateYMD(new Date());
  const createdIds = [];
  const batchUpdates = {};

  for (const raw of items) {
    const defaults = lookupShelfLife(raw.name);
    const entryDate = raw.entryDate || today;
    const shelfLifeDays = Number(raw.shelfLifeDays ?? defaults.days);
    const expiryDate = raw.expiryDate || addDaysToYMD(entryDate, shelfLifeDays);
    const createdAt = raw.createdAt || Date.now();
    const category = raw.category || defaults.category;

    const itemRef = push(ref(db, 'items'));
    const eventRef = push(ref(db, 'events'));

    batchUpdates[`items/${itemRef.key}`] = {
      name: raw.name,
      category,
      emoji: raw.emoji || defaults.emoji,
      thumbnail: raw.thumbnail || '',
      location: raw.location || 'Fridge',
      entryDate,
      expiryDate,
      shelfLifeDays,
      source: raw.source || 'manual',
      createdAt,
    };

    batchUpdates[`events/${eventRef.key}`] = {
      itemName: raw.name,
      category,
      ts: createdAt,
    };

    createdIds.push(itemRef.key);
  }

  if (Object.keys(batchUpdates).length > 0) {
    await update(ref(db), batchUpdates);
  }

  return createdIds;
}

export async function updateItem(id, updates) {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();
  await update(ref(db, `items/${id}`), updates);
}

export async function deleteItems(idsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();
  const ids = Array.isArray(idsInput) ? idsInput : [idsInput];
  const updates = {};
  for (const id of ids) {
    if (id) updates[`items/${id}`] = null;
  }
  if (Object.keys(updates).length > 0) {
    await update(ref(db), updates);
  }
}

export async function addToShopping(itemsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();
  const items = Array.isArray(itemsInput) ? itemsInput : [itemsInput];
  const addedAt = Date.now();
  const ids = [];

  for (const raw of items) {
    const defaults = lookupShelfLife(raw.name);
    const shopRef = push(ref(db, 'shopping'));
    await set(shopRef, {
      name: raw.name,
      category: raw.category || defaults.category,
      addedAt,
    });
    ids.push(shopRef.key);
  }
  return ids;
}

export function subscribeShopping(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  let active = true;
  let unsubscribe = () => {};
  ensureAuth()
    .then(() => {
      if (!active) return;
      unsubscribe = onValue(ref(db, 'shopping'), (snap) => {
        const list = mapSnapshotList(snap).sort(
          (a, b) => (b.addedAt || 0) - (a.addedAt || 0)
        );
        callback(list);
      });
    })
    .catch(() => callback([]));
  return () => {
    active = false;
    unsubscribe();
  };
}

export async function clearAllDatabaseData() {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();
  await Promise.all([
    remove(ref(db, 'items')),
    remove(ref(db, 'readings')),
    remove(ref(db, 'events')),
    remove(ref(db, 'shopping')),
  ]);
}
