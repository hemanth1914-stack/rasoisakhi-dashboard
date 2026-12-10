import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Droplets,
  Scale,
  Thermometer,
  Wind,
  Wifi,
  WifiOff,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { isFirebaseConfigured } from '../lib/firebase.js';
import {
  saveGasBaseline,
  subscribeGasBaseline,
  subscribeItems,
  subscribeLatestReadings,
  subscribeReadingsHistory,
} from '../lib/db.js';
import {
  computeFreshness,
  computeGasDeltaPct,
  explainFreshness,
  getDaysLeft,
  getOldestItems,
} from '../lib/freshness.js';

const ONLINE_WINDOW_MS = 2 * 60 * 1000; // 2 minutes
const TEMP_ALERT_C = 5;
const TEMP_ALERT_DURATION_MS = 10 * 60 * 1000; // 10 minutes
const GAS_WARN_PCT = 10;

const STATUS_BADGE = {
  fresh: 'bg-[#DDF0E4] text-[#1D6B3A]',
  'use-soon': 'bg-[#FCE7D6] text-[#9A4A0B]',
  'likely-spoiling': 'bg-[#FDE68A] text-[#92400E]',
  spoilt: 'bg-[#FBE0E0] text-[#B42318]',
};

function formatTimeShort(ts) {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SensorLineChart({ title, data, dataKey, unit, strokeColor }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-xs">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#16181D]">{title}</h3>
        <span className="text-xs font-medium text-[#6B7280]">Last 24h</span>
      </div>
      {data.length === 0 ? (
        <p className="py-8 text-center text-xs text-[#6B7280]">
          No data yet. Readings from your ESP32 will appear here.
        </p>
      ) : (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#E8E8EB" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 10, fill: '#6B7280' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#6B7280' }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '14px',
                  border: 'none',
                  boxShadow: '0 8px 20px rgba(20,38,60,0.14)',
                  fontSize: '12px',
                }}
                formatter={(value) => [`${value}${unit}`, title]}
              />
              <Line
                type="monotone"
                dataKey={dataKey}
                stroke={strokeColor}
                strokeWidth={2.5}
                dot={{ r: 3, fill: strokeColor }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export default function FridgeHealthPage() {
  const [readings, setReadings] = useState(null);
  const [history, setHistory] = useState([]);
  const [items, setItems] = useState([]);
  const [savedBaseline, setSavedBaseline] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [calibrating, setCalibrating] = useState(false);
  const [calMessage, setCalMessage] = useState('');

  useEffect(() => {
    const unsubLatest = subscribeLatestReadings(setReadings);
    const unsubHistory = subscribeReadingsHistory(setHistory);
    const unsubItems = subscribeItems(setItems);
    const unsubBaseline = subscribeGasBaseline(setSavedBaseline);
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      unsubLatest();
      unsubHistory();
      unsubItems();
      unsubBaseline();
      clearInterval(tick);
    };
  }, []);

  const isOnline = Boolean(
    readings?.updatedAt && nowMs - readings.updatedAt <= ONLINE_WINDOW_MS
  );

  const activeBaseline =
    typeof savedBaseline === 'number' && savedBaseline > 0
      ? savedBaseline
      : readings?.gasBaseline || null;

  // Median of last 10 readings vs baseline
  const gasDeltaPct = useMemo(
    () => computeGasDeltaPct(history, activeBaseline, readings),
    [history, activeBaseline, readings]
  );

  const gasChangeLabel = useMemo(() => {
    if (gasDeltaPct === null) return 'No data yet';
    if (gasDeltaPct > 0) return `+${gasDeltaPct}% vs base`;
    return `${gasDeltaPct}% vs base`;
  }, [gasDeltaPct]);

  const freshnessOptions = useMemo(
    () => ({ history, gasBaseline: activeBaseline, isOnline }),
    [history, activeBaseline, isOnline]
  );

  // Freshness summary counts across 4 tiers
  const freshnessSummary = useMemo(() => {
    const counts = { fresh: 0, 'use-soon': 0, 'likely-spoiling': 0, spoilt: 0 };
    for (const item of items) {
      const f = computeFreshness(item, readings, freshnessOptions);
      counts[f] = (counts[f] || 0) + 1;
    }
    return counts;
  }, [items, readings, freshnessOptions]);

  const oldestItems = useMemo(() => getOldestItems(items, 3), [items]);

  // Alerts list
  const alerts = useMemo(() => {
    const list = [];

    // Fridge-level gas alert with 3 oldest items
    if (isOnline && gasDeltaPct !== null && gasDeltaPct >= GAS_WARN_PCT) {
      const oldestNames = oldestItems.map((it) => it.name).join(', ');
      list.push({
        id: 'gas-fridge-alert',
        severity: gasDeltaPct >= 25 ? 'high' : 'warn',
        text: oldestNames
          ? `Possible spoilage detected (+${gasDeltaPct}% gas), check the oldest items first: ${oldestNames}.`
          : `Possible spoilage detected (+${gasDeltaPct}% gas), check the oldest items first.`,
      });
    }

    const urgentItems = items.filter((it) => {
      const d = getDaysLeft(it.expiryDate);
      return d !== null && d <= 2;
    });
    for (const it of urgentItems) {
      const d = getDaysLeft(it.expiryDate);
      list.push({
        id: `exp-${it.id}`,
        severity: d < 0 ? 'high' : 'warn',
        text:
          d < 0
            ? `${it.name} expired ${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} ago.`
            : d === 0
            ? `${it.name} expires today.`
            : `${it.name} has ${d} day${d === 1 ? '' : 's'} left.`,
      });
    }

    const recent10m = history.filter(
      (pt) => pt.updatedAt && nowMs - pt.updatedAt <= TEMP_ALERT_DURATION_MS
    );
    if (
      isOnline &&
      readings?.tempC > TEMP_ALERT_C &&
      recent10m.length > 0 &&
      recent10m.every((pt) => Number(pt.tempC) > TEMP_ALERT_C)
    ) {
      list.push({
        id: 'temp-high',
        severity: 'high',
        text: `Fridge temperature has stayed above ${TEMP_ALERT_C}°C for over 10 minutes (${readings.tempC}°C).`,
      });
    }

    return list;
  }, [items, history, readings, gasDeltaPct, oldestItems, isOnline, nowMs]);

  const chartData = useMemo(
    () =>
      history.map((pt) => ({
        timeLabel: formatTimeShort(pt.updatedAt),
        tempC: pt.tempC,
        humidityPct: pt.humidityPct,
        gasRaw: pt.gasRaw,
      })),
    [history]
  );

  async function handleSetGasBaseline() {
    const recent20 = history
      .slice(-20)
      .map((r) => r?.gasRaw)
      .filter((v) => typeof v === 'number' && Number.isFinite(v));

    let avg = null;
    if (recent20.length > 0) {
      avg = Math.round(recent20.reduce((a, b) => a + b, 0) / recent20.length);
    } else if (typeof readings?.gasRaw === 'number') {
      avg = Math.round(readings.gasRaw);
    }

    if (avg === null) {
      setCalMessage('No gas readings available yet to set a baseline.');
      return;
    }

    setCalibrating(true);
    setCalMessage('');
    try {
      await saveGasBaseline(avg);
      setCalMessage(
        `Saved gas baseline: ${avg} (from ${recent20.length || 1} reading${
          recent20.length === 1 ? '' : 's'
        }).`
      );
    } catch (err) {
      setCalMessage(err?.message || 'Could not save gas baseline.');
    } finally {
      setCalibrating(false);
    }
  }

  function handleExportCsv() {
    const header = 'updatedAt,isoTime,tempC,humidityPct,weightG,gasRaw,gasBaseline';
    const rows = history.map((pt) =>
      [
        pt.updatedAt ?? '',
        pt.updatedAt ? new Date(pt.updatedAt).toISOString() : '',
        pt.tempC ?? '',
        pt.humidityPct ?? '',
        pt.weightG ?? '',
        pt.gasRaw ?? '',
        pt.gasBaseline ?? activeBaseline ?? '',
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rasoisakhi-readings-history.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Header + Device Online/Offline Badge + 4 Live Cards */}
      <section className="rs-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#16181D]">Fridge Health</h1>
            <p className="mt-0.5 text-xs text-[#5B6472]">
              Live ESP32 shelf &amp; air quality monitor
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              isOnline
                ? 'bg-[#DDF0E4] text-[#1D6B3A]'
                : 'bg-[#E8E8EB] text-[#4A5568]'
            }`}
          >
            {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
            {isOnline
              ? 'Device online'
              : readings?.updatedAt
              ? `Device offline · Last seen ${formatTimeShort(readings.updatedAt)}`
              : 'Device offline'}
          </span>
        </div>

        {/* Four Live Sensor Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Scale size={14} className="text-[#4C8DF6]" />
              Shelf weight
            </div>
            <div className="mt-1.5 text-lg font-bold text-[#16181D] sm:text-xl">
              {readings?.weightG !== undefined ? `${readings.weightG} g` : 'No data yet'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Thermometer size={14} className="text-[#F28C28]" />
              Temperature
            </div>
            <div className="mt-1.5 text-lg font-bold text-[#16181D] sm:text-xl">
              {readings?.tempC !== undefined ? `${readings.tempC} °C` : 'No data yet'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Droplets size={14} className="text-[#4C8DF6]" />
              Humidity
            </div>
            <div className="mt-1.5 text-lg font-bold text-[#16181D] sm:text-xl">
              {readings?.humidityPct !== undefined
                ? `${readings.humidityPct}%`
                : 'No data yet'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Wind size={14} className="text-[#7C5DFA]" />
              Gas level
            </div>
            <div className="mt-1.5 text-lg font-bold text-[#16181D]">
              {gasChangeLabel}
            </div>
          </div>
        </div>
      </section>

      {/* Freshness Summary + Alerts + Item "Why?" */}
      <section className="rs-card p-5 sm:p-7">
        <h2 className="text-base font-bold text-[#16181D]">
          Freshness summary
        </h2>
        {items.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-white p-3.5 text-sm text-[#5B6472]">
            No food items tracked yet. Scan or add items on the Food List tab.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-[#DDF0E4] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#1D6B3A]">
                {freshnessSummary.fresh}
              </div>
              <div className="text-xs font-semibold text-[#1D6B3A]">Fresh</div>
            </div>
            <div className="rounded-2xl bg-[#FCE7D6] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#9A4A0B]">
                {freshnessSummary['use-soon']}
              </div>
              <div className="text-xs font-semibold text-[#9A4A0B]">Use soon</div>
            </div>
            <div className="rounded-2xl bg-[#FDE68A] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#92400E]">
                {freshnessSummary['likely-spoiling']}
              </div>
              <div className="text-xs font-semibold text-[#92400E]">
                Likely spoiling
              </div>
            </div>
            <div className="rounded-2xl bg-[#FBE0E0] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#B42318]">
                {freshnessSummary.spoilt}
              </div>
              <div className="text-xs font-semibold text-[#B42318]">Spoilt</div>
            </div>
          </div>
        )}

        <h2 className="mt-6 text-base font-bold text-[#16181D]">Alerts</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-white p-3.5 text-sm text-[#5B6472]">
            All good — no active freshness, temperature, or gas alerts.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {alerts.map((al) => (
              <li
                key={al.id}
                className={`flex items-start gap-2.5 rounded-2xl p-3 text-sm font-medium ${
                  al.severity === 'high'
                    ? 'bg-[#FBE0E0] text-[#B42318]'
                    : 'bg-[#FCE7D6] text-[#9A4A0B]'
                }`}
              >
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{al.text}</span>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <div className="mt-6">
            <h2 className="text-base font-bold text-[#16181D]">
              Item freshness breakdown (Why?)
            </h2>
            <ul className="mt-2.5 divide-y divide-[#E8E8EB] rounded-2xl bg-white px-4">
              {items.slice(0, 12).map((item) => {
                const status = computeFreshness(item, readings, freshnessOptions);
                const why = explainFreshness(item, readings, freshnessOptions);
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#16181D]">
                        {item.emoji || '🥗'} {item.name}
                      </span>
                      <p className="mt-0.5 text-[11px] text-[#5B6472]">
                        Why? {why}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[status] || STATUS_BADGE.fresh
                      }`}
                    >
                      {status}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* 24-Hour Line Charts + CSV Export */}
      <section className="rs-card space-y-3 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#16181D]">
            24-hour sensor trends
          </h2>
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleExportCsv}
            className="rs-pill-btn inline-flex cursor-pointer items-center gap-1.5 px-4 py-2 text-xs text-[#16181D] transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <SensorLineChart
            title="Temperature"
            data={chartData}
            dataKey="tempC"
            unit=" °C"
            strokeColor="#F28C28"
          />
          <SensorLineChart
            title="Humidity"
            data={chartData}
            dataKey="humidityPct"
            unit="%"
            strokeColor="#4C8DF6"
          />
          <SensorLineChart
            title="Gas (raw)"
            data={chartData}
            dataKey="gasRaw"
            unit=""
            strokeColor="#7C5DFA"
          />
        </div>
      </section>

      {/* Calibration Info Card */}
      <section className="rs-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={18} className="text-[#4C8DF6]" />
            <h2 className="text-base font-bold text-[#16181D]">Calibration</h2>
          </div>
          <button
            type="button"
            disabled={calibrating || !isFirebaseConfigured}
            onClick={handleSetGasBaseline}
            className="min-h-[44px] cursor-pointer rounded-full bg-[#4C8DF6] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105 disabled:opacity-50"
          >
            {calibrating ? 'Saving…' : 'Set gas baseline'}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-white p-3.5">
            <div className="text-xs font-medium text-[#5B6472]">
              Gas baseline value
            </div>
            <div className="mt-1 text-sm font-bold text-[#16181D]">
              {activeBaseline !== null
                ? `${activeBaseline} (warn +10% at ${(activeBaseline * 1.1).toFixed(0)})`
                : 'No data yet'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-3.5">
            <div className="text-xs font-medium text-[#5B6472]">
              Load cell status
            </div>
            <div className="mt-1 text-sm font-bold text-[#16181D]">
              {readings?.weightG !== undefined
                ? 'Zeroed & active'
                : 'Waiting for ESP32 device'}
            </div>
          </div>
        </div>

        {calMessage && (
          <p className="mt-3 text-xs font-semibold text-[#1D6B3A]">
            {calMessage}
          </p>
        )}

        {!isFirebaseConfigured && (
          <div className="mt-4 rounded-2xl bg-[#FCE7D6] p-4 text-sm text-[#7C3A0B]">
            Firebase is not configured yet. Add your values to <code>.env</code>{' '}
            and restart <code>npm run dev:all</code>.
          </div>
        )}
      </section>
    </div>
  );
}
