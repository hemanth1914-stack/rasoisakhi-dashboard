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
    <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#F3F5F9]">{title}</h3>
        <span className="text-xs font-medium text-[#98A2B3]">Last 24h</span>
      </div>
      {data.length === 0 ? (
        <p className="py-8 text-center text-xs text-[#98A2B3]">
          No data yet. Readings from your ESP32 will appear here.
        </p>
      ) : (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#262B36" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 10, fill: '#98A2B3' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#98A2B3' }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '14px',
                  backgroundColor: '#1B1F29',
                  color: '#F3F5F9',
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
    if (gasRatio === null) return 'No data yet';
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

  return (
    <div className="space-y-4">
      {/* Header + Device Online/Offline Badge + 4 Live Cards */}
      <section className="rs-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#F3F5F9]">Fridge Health</h1>
            <p className="mt-0.5 text-xs text-[#98A2B3]">
              Live ESP32 shelf &amp; air quality monitor
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              isOnline
                ? 'bg-[#17342A] text-[#5EE0A0]'
                : 'bg-[#262B36] text-[#98A2B3]'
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
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#98A2B3]">
              <Scale size={14} className="text-[#4C8DF6]" />
              Shelf weight
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F9]">
              {readings?.weightG !== undefined ? `${readings.weightG} g` : 'No data yet'}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#98A2B3]">
              <Thermometer size={14} className="text-[#F28C28]" />
              Temperature
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F9]">
              {readings?.tempC !== undefined ? `${readings.tempC} °C` : 'No data yet'}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#98A2B3]">
              <Droplets size={14} className="text-[#4C8DF6]" />
              Humidity
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F9]">
              {readings?.humidityPct !== undefined
                ? `${readings.humidityPct}%`
                : 'No data yet'}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#98A2B3]">
              <Wind size={14} className="text-[#7C5DFA]" />
              Gas level
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight text-[#F3F5F9]">
              {gasChangeLabel}
            </div>
          </div>
        </div>
      </section>

      {/* Freshness Summary + Alerts */}
      <section className="rs-card p-5 sm:p-7">
        <h2 className="text-base font-bold text-[#F3F5F9]">
          Freshness summary
        </h2>
        {items.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-white/[0.06] p-3.5 text-sm text-[#98A2B3]">
            No food items tracked yet. Scan or add items on the Food List tab.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#17342A] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#5EE0A0]">
                {freshnessSummary.fresh}
              </div>
              <div className="text-xs font-semibold text-[#5EE0A0]">Fresh</div>
            </div>
            <div className="rounded-2xl bg-[#3A2A18] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#FFB066]">
                {freshnessSummary['use-soon']}
              </div>
              <div className="text-xs font-semibold text-[#FFB066]">Use soon</div>
            </div>
            <div className="rounded-2xl bg-[#3A1D20] p-3.5 text-center">
              <div className="text-2xl font-bold text-[#FF8A80]">
                {freshnessSummary.spoiling}
              </div>
              <div className="text-xs font-semibold text-[#FF8A80]">Spoiling</div>
            </div>
          </div>
        )}

        <h2 className="mt-6 text-base font-bold text-[#F3F5F9]">Alerts</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-white/[0.06] p-3.5 text-sm text-[#98A2B3]">
            All good — no active freshness, temperature, or gas alerts.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {alerts.map((al) => (
              <li
                key={al.id}
                className={`flex items-start gap-2.5 rounded-2xl p-3 text-sm font-medium ${
                  al.severity === 'high'
                    ? 'bg-[#3A1D20] text-[#FF8A80]'
                    : 'bg-[#3A2A18] text-[#FFB066]'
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
        <h2 className="text-base font-bold text-[#F3F5F9]">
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

      {/* Calibration Info Card */}
      <section className="rs-card p-5 sm:p-7">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={18} className="text-[#4C8DF6]" />
          <h2 className="text-base font-bold text-[#F3F5F9]">Calibration</h2>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-white/[0.06] p-3.5">
            <div className="text-xs font-medium text-[#98A2B3]">
              Gas baseline value
            </div>
            <div className="mt-1 text-sm font-bold text-[#F3F5F9]">
              {readings?.gasBaseline !== undefined
                ? `${readings.gasBaseline} (warn at ${(
                    readings.gasBaseline * GAS_RISE_WARN
                  ).toFixed(0)})`
                : 'No data yet'}
            </div>
          </div>

          <div className="rounded-2xl bg-white/[0.06] p-3.5">
            <div className="text-xs font-medium text-[#98A2B3]">
              Load cell status
            </div>
            <div className="mt-1 text-sm font-bold text-[#F3F5F9]">
              {readings?.weightG !== undefined
                ? 'Zeroed & active'
                : 'Waiting for ESP32 device'}
            </div>
          </div>
        </div>

        {!isFirebaseConfigured && (
          <div className="mt-4 rounded-2xl bg-[#3A2A18] p-4 text-sm text-[#FFB066]">
            Firebase is not configured yet. Add your values to <code>.env</code>{' '}
            and restart <code>npm run dev:all</code>.
          </div>
        )}
      </section>
    </div>
  );
}
