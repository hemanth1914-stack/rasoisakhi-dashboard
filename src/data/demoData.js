import { push, ref, set } from 'firebase/database';
import { db, ensureAuth } from '../lib/firebase.js';
import { addDaysToYMD, addItems, clearAllDatabaseData, logEvent } from '../lib/db.js';

function daysAgoYMD(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const SAMPLE_ITEMS = [
  { name: 'Tomato', daysAgo: 1, location: 'Fridge', source: 'camera' },
  { name: 'Spinach', daysAgo: 3, location: 'Fridge', source: 'camera' },
  { name: 'Coriander', daysAgo: 4, location: 'Fridge', source: 'camera' },
  { name: 'Curry Leaves', daysAgo: 2, location: 'Door', source: 'manual' },
  { name: 'Paneer', daysAgo: 4, location: 'Fridge', source: 'camera' },
  { name: 'Milk', daysAgo: 2, location: 'Door', source: 'camera' },
  { name: 'Curd', daysAgo: 1, location: 'Fridge', source: 'manual' },
  { name: 'Cooked Dal', daysAgo: 4, location: 'Fridge', source: 'manual' },
  { name: 'Chapati Dough', daysAgo: 1, location: 'Fridge', source: 'manual' },
  { name: 'Idli/Dosa Batter', daysAgo: 2, location: 'Fridge', source: 'manual' },
  { name: 'Broccoli', daysAgo: 0, location: 'Fridge', source: 'camera' },
  { name: 'Cauliflower', daysAgo: 1, location: 'Fridge', source: 'camera' },
  { name: 'Brinjal', daysAgo: 2, location: 'Fridge', source: 'camera' },
  { name: 'Capsicum', daysAgo: 1, location: 'Fridge', source: 'camera' },
  { name: 'Lemon', daysAgo: 5, location: 'Door', source: 'manual' },
  { name: 'Grapes', daysAgo: 0, location: 'Fridge', source: 'camera' },
  { name: 'Mango', daysAgo: 5, location: 'Fridge', source: 'camera' },
  { name: 'Eggs', daysAgo: 3, location: 'Door', source: 'manual' },
  { name: 'Butter', daysAgo: 4, location: 'Door', source: 'manual' },
  { name: 'Pickles', daysAgo: 12, location: 'Door', source: 'manual' },
];

export async function loadDemoData() {
  if (!db) throw new Error('Firebase is not configured.');
  await ensureAuth();

  const now = Date.now();
  const preparedItems = SAMPLE_ITEMS.map((item, idx) => ({
    name: item.name,
    location: item.location,
    source: item.source,
    entryDate: daysAgoYMD(item.daysAgo),
    createdAt: now - idx * 60_000,
  }));

  await addItems(preparedItems);

  // Extra multi-day and past-week /events so FoodNote's 7-bar chart,
  // Purchase suggestions (items not currently in fridge), and History look full.
  const DAY_MS = 86_400_000;
  const extraEvents = [
    // Current week: Tomato stored across several days
    { name: 'Tomato', category: 'Fruits & Vegetables', daysAgo: 1 },
    { name: 'Tomato', category: 'Fruits & Vegetables', daysAgo: 2 },
    { name: 'Tomato', category: 'Fruits & Vegetables', daysAgo: 3 },
    { name: 'Tomato', category: 'Fruits & Vegetables', daysAgo: 5 },
    // 1 week ago: Banana lover (not in fridge -> appears in Purchase suggestions)
    { name: 'Banana', category: 'Fruits & Vegetables', daysAgo: 8 },
    { name: 'Banana', category: 'Fruits & Vegetables', daysAgo: 9 },
    { name: 'Banana', category: 'Fruits & Vegetables', daysAgo: 10 },
    { name: 'Apple', category: 'Fruits & Vegetables', daysAgo: 11 },
    // 2 weeks ago: Spinach
    { name: 'Spinach', category: 'Fruits & Vegetables', daysAgo: 15 },
    { name: 'Spinach', category: 'Fruits & Vegetables', daysAgo: 16 },
    { name: 'Spinach', category: 'Fruits & Vegetables', daysAgo: 17 },
    { name: 'Potato', category: 'Fruits & Vegetables', daysAgo: 18 },
    // 3 weeks ago: Grapes
    { name: 'Grapes', category: 'Fruits & Vegetables', daysAgo: 22 },
    { name: 'Grapes', category: 'Fruits & Vegetables', daysAgo: 23 },
    { name: 'Grapes', category: 'Fruits & Vegetables', daysAgo: 24 },
    { name: 'Carrot', category: 'Fruits & Vegetables', daysAgo: 25 },
    // 4 weeks ago: Apple
    { name: 'Apple', category: 'Fruits & Vegetables', daysAgo: 29 },
    { name: 'Apple', category: 'Fruits & Vegetables', daysAgo: 30 },
    { name: 'Apple', category: 'Fruits & Vegetables', daysAgo: 31 },
  ];

  await Promise.all(
    extraEvents.map((ev) =>
      logEvent(ev.name, ev.category, now - ev.daysAgo * DAY_MS)
    )
  );

  // Fake ESP32 /readings/latest
  await set(ref(db, 'readings/latest'), {
    weightG: 4820,
    tempC: 4.2,
    humidityPct: 62,
    gasRaw: 148,
    gasBaseline: 135,
    updatedAt: now,
  });

  // Fake /readings/history entries over the last 6 hours
  const historyPoints = [
    { tempC: 4.6, humidityPct: 64, weightG: 4650, gasRaw: 136, gasBaseline: 135, offsetMin: 360 },
    { tempC: 4.4, humidityPct: 63, weightG: 4650, gasRaw: 138, gasBaseline: 135, offsetMin: 300 },
    { tempC: 4.3, humidityPct: 62, weightG: 4820, gasRaw: 141, gasBaseline: 135, offsetMin: 240 },
    { tempC: 4.1, humidityPct: 61, weightG: 4820, gasRaw: 143, gasBaseline: 135, offsetMin: 180 },
    { tempC: 4.2, humidityPct: 62, weightG: 4820, gasRaw: 146, gasBaseline: 135, offsetMin: 120 },
    { tempC: 4.2, humidityPct: 62, weightG: 4820, gasRaw: 148, gasBaseline: 135, offsetMin: 60 },
  ];

  for (const point of historyPoints) {
    const histRef = push(ref(db, 'readings/history'));
    await set(histRef, {
      weightG: point.weightG,
      tempC: point.tempC,
      humidityPct: point.humidityPct,
      gasRaw: point.gasRaw,
      gasBaseline: point.gasBaseline,
      updatedAt: now - point.offsetMin * 60_000,
    });
  }

  return preparedItems.length;
}

export async function clearDemoData() {
  await clearAllDatabaseData();
}

export { addDaysToYMD };
