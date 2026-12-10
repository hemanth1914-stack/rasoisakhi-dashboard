import thresholdsData from '../data/spoilageThresholds.json' with { type: 'json' };

export const GAS_RISE_WARN = 1.1; // +10%
export const GAS_RISE_SPOIL = 1.25; // +25%

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 2 * 60 * 1000;

export function getCategoryThresholds(category = '') {
  return thresholdsData.categories[category] || thresholdsData.default;
}

/**
 * Returns whole days remaining until expiryDate (YYYY-MM-DD or timestamp).
 * Negative numbers mean the item is past its expiry date.
 */
export function getDaysLeft(expiryDate) {
  if (!expiryDate) return null;
  const now = new Date();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const parsed =
    typeof expiryDate === 'number'
      ? new Date(expiryDate)
      : new Date(`${expiryDate}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return null;
  const expiryMidnight = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();

  return Math.round((expiryMidnight - todayMidnight) / MS_PER_DAY);
}

export function computeMedian(values = []) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Computes percentage change from baseline using the median of the last 10
 * gasRaw readings in history (falling back to latestReadings.gasRaw).
 */
export function computeGasDeltaPct(
  history = [],
  baseline = null,
  latestReadings = null
) {
  const effectiveBaseline =
    typeof baseline === 'number' && baseline > 0
      ? baseline
      : typeof latestReadings?.gasBaseline === 'number' &&
        latestReadings.gasBaseline > 0
      ? latestReadings.gasBaseline
      : null;

  if (!effectiveBaseline) return null;

  const recentGas = (history || [])
    .slice(-10)
    .map((r) => r?.gasRaw)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));

  const representative =
    recentGas.length > 0
      ? computeMedian(recentGas)
      : typeof latestReadings?.gasRaw === 'number'
      ? latestReadings.gasRaw
      : null;

  if (representative === null) return null;
  return Number((((representative - effectiveBaseline) / effectiveBaseline) * 100).toFixed(1));
}

function checkConsecutiveThresholds(history = [], baseline = null, thresholds) {
  const last3 = (history || []).slice(-3);
  if (last3.length < 3) {
    return {
      gasWarnStreak: false,
      gasSpoilStreak: false,
      tempHighStreak: false,
      humidityHighStreak: false,
    };
  }

  const gasPctOf = (pt) => {
    if (!baseline || typeof pt?.gasRaw !== 'number') return null;
    return ((pt.gasRaw - baseline) / baseline) * 100;
  };

  const gasSpoilStreak = last3.every((pt) => {
    const pct = gasPctOf(pt);
    return pct !== null && pct >= thresholds.gasSpoilPct;
  });

  const gasWarnStreak = last3.every((pt) => {
    const pct = gasPctOf(pt);
    return pct !== null && pct >= thresholds.gasWarnPct;
  });

  const tempHighStreak = last3.every(
    (pt) => typeof pt?.tempC === 'number' && pt.tempC > thresholds.maxSafeTempC
  );

  const humidityHighStreak = last3.every(
    (pt) =>
      typeof pt?.humidityPct === 'number' &&
      pt.humidityPct >= thresholds.highHumidityPct
  );

  return {
    gasWarnStreak,
    gasSpoilStreak,
    tempHighStreak,
    humidityHighStreak,
  };
}

/**
 * Computes item freshness: "fresh" | "use-soon" | "likely-spoiling" | "spoilt".
 * If the ESP32 device is offline, uses days left only.
 * When online, requires 3 consecutive readings above a threshold before changing status.
 */
export function computeFreshness(item, latestReadings = null, options = {}) {
  const { history = [], gasBaseline = null, isOnline } = options;
  const daysLeft = getDaysLeft(item?.expiryDate);

  const deviceOnline =
    typeof isOnline === 'boolean'
      ? isOnline
      : Boolean(
          latestReadings?.updatedAt &&
            Date.now() - latestReadings.updatedAt <= ONLINE_WINDOW_MS
        );

  // Offline fallback: days left only
  if (!deviceOnline) {
    if (daysLeft === null) return 'fresh';
    if (daysLeft < 0) return 'spoilt';
    if (daysLeft <= 2) return 'use-soon';
    return 'fresh';
  }

  const thresholds = getCategoryThresholds(item?.category);
  const effectiveBaseline =
    typeof gasBaseline === 'number' && gasBaseline > 0
      ? gasBaseline
      : latestReadings?.gasBaseline || null;

  const {
    gasWarnStreak,
    gasSpoilStreak,
    tempHighStreak,
    humidityHighStreak,
  } = checkConsecutiveThresholds(history, effectiveBaseline, thresholds);

  if (daysLeft !== null && daysLeft < 0) return 'spoilt';
  if (gasSpoilStreak && (daysLeft === null || daysLeft <= 3)) return 'spoilt';
  if (
    gasSpoilStreak ||
    (gasWarnStreak && (tempHighStreak || humidityHighStreak))
  ) {
    return 'likely-spoiling';
  }
  if (
    (daysLeft !== null && daysLeft <= 2) ||
    gasWarnStreak ||
    tempHighStreak
  ) {
    return 'use-soon';
  }

  return 'fresh';
}

/**
 * Returns a human-readable "Why?" explanation covering age, gas change, and temperature.
 */
export function explainFreshness(item, latestReadings = null, options = {}) {
  const { history = [], gasBaseline = null, isOnline } = options;
  const daysLeft = getDaysLeft(item?.expiryDate);
  const agePart =
    daysLeft === null
      ? 'Age: not tracked'
      : daysLeft < 0
      ? `Age: expired ${Math.abs(daysLeft)}d ago`
      : daysLeft === 0
      ? 'Age: expires today'
      : `Age: ${daysLeft}d left`;

  const deviceOnline =
    typeof isOnline === 'boolean'
      ? isOnline
      : Boolean(
          latestReadings?.updatedAt &&
            Date.now() - latestReadings.updatedAt <= ONLINE_WINDOW_MS
        );

  if (!deviceOnline) {
    return `${agePart} · Device offline (sensors paused)`;
  }

  const deltaPct = computeGasDeltaPct(history, gasBaseline, latestReadings);
  const gasPart =
    deltaPct === null
      ? 'Gas: no baseline'
      : `Gas: ${deltaPct > 0 ? '+' : ''}${deltaPct}%`;

  const tempPart =
    typeof latestReadings?.tempC === 'number'
      ? `Temp: ${latestReadings.tempC}°C`
      : 'Temp: —';

  return `${agePart} · ${gasPart} · ${tempPart}`;
}

export function getOldestItems(items = [], count = 3) {
  return [...(items || [])]
    .sort((a, b) => {
      const da = a.entryDate ? new Date(`${a.entryDate}T00:00:00`).getTime() : a.createdAt || 0;
      const db = b.entryDate ? new Date(`${b.entryDate}T00:00:00`).getTime() : b.createdAt || 0;
      return da - db;
    })
    .slice(0, count);
}
