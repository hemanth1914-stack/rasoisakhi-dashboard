import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  subscribeItems,
  subscribeLatestReadings,
  subscribeReadingsHistory,
} from '../lib/db.js';
import {
  GAS_RISE_SPOIL,
  GAS_RISE_WARN,
  computeFreshness,
  getDaysLeft,
} from '../lib/freshness.js';
import { clearDemoData, loadDemoData } from '../data/demoData.js';

const ONLINE_WINDOW_MS = 2 * 60 * 1000; // 2 minutes
const TEMP_ALERT_C = 5;
const TEMP_ALERT_DURATION_MS = 10 * 60 * 1000; // 10 minutes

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
          No 24-hour history yet.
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const unsubLatest = subscribeLatestReadings(setReadings);
    const unsubHistory = subscribeReadingsHistory(setHistory);
    const unsubItems = subscribeItems(setItems);
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      unsubLatest();
      unsubHistory();
      unsubItems();
      clearInterval(tick);
    };
  }, []);

  const isOnline = Boolean(
    readings?.updatedAt && nowMs - readings.updatedAt <= ONLINE_WINDOW_MS
  );

  // Gas change relative to baseline
  const gasRatio = useMemo(() => {
    if (!readings?.gasRaw || !readings?.gasBaseline) return null;
    return readings.gasRaw / readings.gasBaseline;
  }, [readings]);

  const gasChangeLabel = useMemo(() => {
    if (gasRatio === null) return '—';
    const pct = Math.round((gasRatio - 1) * 100);
    if (pct > 0) return `+${pct}% vs base`;
    if (pct < 0) return `${pct}% vs base`;
    return '0% (baseline)';
  }, [gasRatio]);

  // Freshness summary counts
  const freshnessSummary = useMemo(() => {
    const counts = { fresh: 0, 'use-soon': 0, spoiling: 0 };
    for (const item of items) {
      const f = computeFreshness(item, readings);
      counts[f] = (counts[f] || 0) + 1;
    }
    return counts;
  }, [items, readings]);

  // Alerts list: items <= 2 days, temp > 5C for > 10 mins, gas >= GAS_RISE_WARN
  const alerts = useMemo(() => {
    const list = [];

    // 1. Expiring / expired items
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

    // 2. Temperature above 5 C for > 10 minutes
    const recent10m = history.filter(
      (pt) => pt.updatedAt && nowMs - pt.updatedAt <= TEMP_ALERT_DURATION_MS
    );
    if (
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

    // 3. Gas level above warning constant
    if (gasRatio !== null && gasRatio >= GAS_RISE_WARN) {
      const isSpoil = gasRatio >= GAS_RISE_SPOIL;
      list.push({
        id: 'gas-high',
        severity: isSpoil ? 'high' : 'warn',
        text: isSpoil
          ? `Gas level is ${gasRatio.toFixed(2)}× baseline (spoilage alert). Check items inside.`
          : `Gas level is ${gasRatio.toFixed(2)}× baseline (above warning threshold).`,
      });
    }

    return list;
  }, [items, history, readings, gasRatio, nowMs]);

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

  async function handleLoadDemo() {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const count = await loadDemoData();
      setStatusMsg(`Loaded ${count} sample items and live ESP32 demo readings.`);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to load demo data.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClearDemo() {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await clearDemoData();
      setStatusMsg('Cleared demo items and sensor readings from Firebase.');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to clear demo data.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header + Device Online/Offline Badge + Demo Controls */}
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
              : `Device offline · Last seen ${formatTimeShort(readings?.updatedAt)}`}
          </span>
        </div>

        {/* Four Live Sensor Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Scale size={14} className="text-[#4C8DF6]" />
              Shelf weight
            </div>
            <div className="mt-1.5 text-xl font-bold text-[#16181D]">
              {readings?.weightG !== undefined ? `${readings.weightG} g` : '—'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Thermometer size={14} className="text-[#F28C28]" />
              Temperature
            </div>
            <div className="mt-1.5 text-xl font-bold text-[#16181D]">
              {readings?.tempC !== undefined ? `${readings.tempC} °C` : '—'}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472]">
              <Droplets size={14} className="text-[#4C8DF6]" />
              Humidity
            </div>
            <div className="mt-1.5 text-xl font-bold text-[#16181D]">
              {readings?.humidityPct !== undefined
                ? `${readings.humidityPct}%`
                : '—'}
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

      {/* Freshness Summary + Alerts */}
      <section className="rs-card p-5 sm:p-7">
        <h2 className="text-base font-bold text-[#16181D]">
          Freshness summary
        </h2>
        <div className="mt-3 grid grid-cols-3 gap-3">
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
          <div className="rounded-2xl bg-[#FBE0E0] p-3.5 text-center">
            <div className="text-2xl font-bold text-[#B42318]">
              {freshnessSummary.spoiling}
            </div>
            <div className="text-xs font-semibold text-[#B42318]">Spoiling</div>
          </div>
        </div>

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
      </section>

      {/* 24-Hour Line Charts */}
      <section className="rs-card space-y-3 p-5 sm:p-7">
        <h2 className="text-base font-bold text-[#16181D]">
          24-hour sensor trends
        </h2>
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

      {/* Calibration Info Card + Demo Data Buttons */}
      <section className="rs-card p-5 sm:p-7">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={18} className="text-[#4C8DF6]" />
          <h2 className="text-base font-bold text-[#16181D]">Calibration</h2>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-white p-3.5">
            <div className="text-xs font-medium text-[#5B6472]">
              Gas baseline value
            </div>
            <div className="mt-1 text-sm font-bold text-[#16181D]">
              {readings?.gasBaseline !== undefined
                ? `${readings.gasBaseline} (warn at ${(
                    readings.gasBaseline * GAS_RISE_WARN
                  ).toFixed(0)})`
                : 'Waiting for baseline reading'}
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

        {!isFirebaseConfigured && (
          <div className="mt-4 rounded-2xl bg-[#FCE7D6] p-4 text-sm text-[#7C3A0B]">
            Firebase is not configured yet. Add your values to <code>.env</code>{' '}
            and restart <code>npm run dev:all</code>.
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy || !isFirebaseConfigured}
            onClick={handleLoadDemo}
            className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#16181D] transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Working…' : 'Load demo data'}
          </button>

          <button
            type="button"
            disabled={busy || !isFirebaseConfigured}
            onClick={handleClearDemo}
            className="rs-pill-btn cursor-pointer px-5 py-2.5 text-sm text-[#B42318] transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear demo data
          </button>
        </div>

        {statusMsg && (
          <p className="mt-3 text-sm font-medium text-[#1D6B3A]">{statusMsg}</p>
        )}
        {errorMsg && (
          <p className="mt-3 text-sm font-medium text-[#B42318]">{errorMsg}</p>
        )}
      </section>
    </div>
  );
}
