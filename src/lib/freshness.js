/**
 * Gas-sensor thresholds (relative rise above calibrated clean-fridge baseline).
 * These will be wired into computeFreshness() once the ESP32 MQ/VOC sensor
 * is calibrated inside the fridge.
 */
export const GAS_RISE_WARN = 1.25;
export const GAS_RISE_SPOIL = 1.5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns whole days remaining until expiryDate (YYYY-MM-DD or timestamp).
 * Negative numbers mean the item is past its expiry date.
 */
export function getDaysLeft(expiryDate) {
  if (!expiryDate) return null;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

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

/**
 * Computes item freshness: "fresh" | "use-soon" | "spoiling".
 * Currently based on days left until expiryDate.
 */
export function computeFreshness(item, latestReadings = null) {
  const daysLeft = getDaysLeft(item?.expiryDate);

  // TODO: After ESP32 gas-sensor calibration, compare
  // latestReadings.gasRaw / latestReadings.gasBaseline against
  // GAS_RISE_WARN and GAS_RISE_SPOIL to escalate freshness warnings.
  void latestReadings;

  if (daysLeft === null) return 'fresh';
  if (daysLeft < 0) return 'spoiling';
  if (daysLeft <= 2) return 'use-soon';
  return 'fresh';
}
