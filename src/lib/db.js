import {
  ref,
  onValue,
  push,
  set,
  update,
} from 'firebase/database';
import { auth, db, isFirebaseConfigured } from './firebase.js';
import shelfLifeData from '../data/shelfLife.json';

function getUid() {
  return auth?.currentUser?.uid || null;
}

function requireUid() {
  const uid = getUid();
  if (!uid) throw new Error('You must be logged in to do that.');
  return uid;
}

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

// Shared ESP32 sensor readings (read-only for web users)
export function subscribeLatestReadings(callback) {
  if (!isFirebaseConfigured || !db || !getUid()) {
    callback(null);
    return () => {};
  }
  return onValue(ref(db, 'readings/latest'), (snap) => {
    callback(snap.val() || null);
  });
}

export function subscribeReadingsHistory(callback) {
  if (!isFirebaseConfigured || !db || !getUid()) {
    callback([]);
    return () => {};
  }
  return onValue(ref(db, 'readings/history'), (snap) => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const list = mapSnapshotList(snap)
      .filter((entry) => (entry.updatedAt || 0) >= cutoff)
      .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    callback(list);
  });
}

// Private per-user items: /users/{uid}/items
export function subscribeItems(callback) {
  const uid = getUid();
  if (!isFirebaseConfigured || !db || !uid) {
    callback([]);
    return () => {};
  }
  return onValue(ref(db, `users/${uid}/items`), (snap) => {
    const list = mapSnapshotList(snap).sort(
      (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
    );
    callback(list);
  });
}

// Private per-user events: /users/{uid}/events
export async function logEvent(itemName, category, ts = Date.now()) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();
  const eventRef = push(ref(db, `users/${uid}/events`));
  await set(eventRef, { itemName, category, ts });
  return eventRef.key;
}

export function subscribeEvents(callback) {
  const uid = getUid();
  if (!isFirebaseConfigured || !db || !uid) {
    callback([]);
    return () => {};
  }
  return onValue(ref(db, `users/${uid}/events`), (snap) => {
    const list = mapSnapshotList(snap).sort(
      (a, b) => (b.ts || 0) - (a.ts || 0)
    );
    callback(list);
  });
}

export async function addItems(itemsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();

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

    const itemRef = push(ref(db, `users/${uid}/items`));
    const eventRef = push(ref(db, `users/${uid}/events`));

    batchUpdates[`users/${uid}/items/${itemRef.key}`] = {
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

    batchUpdates[`users/${uid}/events/${eventRef.key}`] = {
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
  const uid = requireUid();
  await update(ref(db, `users/${uid}/items/${id}`), updates);
}

export async function deleteItems(idsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();
  const ids = Array.isArray(idsInput) ? idsInput : [idsInput];
  const updates = {};
  for (const id of ids) {
    if (id) updates[`users/${uid}/items/${id}`] = null;
  }
  if (Object.keys(updates).length > 0) {
    await update(ref(db), updates);
  }
}

// Private per-user shopping list: /users/{uid}/shopping
export async function addToShopping(itemsInput) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();
  const items = Array.isArray(itemsInput) ? itemsInput : [itemsInput];
  const addedAt = Date.now();
  const ids = [];

  for (const raw of items) {
    const defaults = lookupShelfLife(raw.name);
    const shopRef = push(ref(db, `users/${uid}/shopping`));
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
  const uid = getUid();
  if (!isFirebaseConfigured || !db || !uid) {
    callback([]);
    return () => {};
  }
  return onValue(ref(db, `users/${uid}/shopping`), (snap) => {
    const list = mapSnapshotList(snap).sort(
      (a, b) => (b.addedAt || 0) - (a.addedAt || 0)
    );
    callback(list);
  });
}

// Private per-user profile & preferences: /users/{uid}/profile
export function subscribeUserProfile(callback) {
  const uid = getUid();
  if (!isFirebaseConfigured || !db || !uid) {
    callback(null);
    return () => {};
  }
  return onValue(ref(db, `users/${uid}/profile`), (snap) => {
    callback(snap.val() || null);
  });
}

export async function updateUserProfile(updates) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();
  await update(ref(db, `users/${uid}/profile`), updates);
}

// Per-user gas baseline setting: /users/{uid}/settings/gasBaseline
export function subscribeGasBaseline(callback) {
  const uid = getUid();
  if (!isFirebaseConfigured || !db || !uid) {
    callback(null);
    return () => {};
  }
  return onValue(ref(db, `users/${uid}/settings/gasBaseline`), (snap) => {
    const val = snap.val();
    callback(typeof val === 'number' ? val : null);
  });
}

export async function saveGasBaseline(baselineValue) {
  if (!db) throw new Error('Firebase is not configured.');
  const uid = requireUid();
  await set(ref(db, `users/${uid}/settings/gasBaseline`), Number(baselineValue));
}
