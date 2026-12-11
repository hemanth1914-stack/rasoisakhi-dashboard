import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  Info,
  Scale,
  SlidersHorizontal,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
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

const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const TEMP_ALERT_C = 5;
const TEMP_ALERT_DURATION_MS = 10 * 60 * 1000;
const GAS_WARN_PCT = 10;

const STATUS_BADGE = {
  fresh: 'bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]',
  'use-soon': 'bg-[var(--mk-status-soon-bg)] text-[var(--mk-status-soon)]',
  'likely-spoiling':
    'bg-[var(--mk-status-spoiling-bg)] text-[var(--mk-status-spoiling)]',
  spoilt: 'bg-[var(--mk-status-spoilt-bg)] text-[var(--mk-status-spoilt)]',
};

function formatTimeShort(ts) {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLastUpdated(ts, nowMs) {
  if (!ts) return 'No readings yet';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 60) return `Last updated ${diffSec} seconds ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Last updated ${diffMin} min ago`;
  const diffHr = Math.round(diffMin / 60);
  return `Last updated ${diffHr} hr ago`;
}

function MetricCard({
  label,
  valueText,
  icon: Icon,
  iconToneClass,
  statusLabel,
  statusTone,
  sparkData,
  sparkKey,
  strokeColor,
}) {
  const statusClasses =
    statusTone === 'danger'
      ? 'bg-[var(--mk-status-spoilt-bg)] text-[var(--mk-status-spoilt)]'
      : statusTone === 'warn'
      ? 'bg-[var(--mk-status-soon-bg)] text-[var(--mk-status-soon)]'
      : 'bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]';

  return (
    <div className="mk-card flex flex-col justify-between gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="mk-overline">{label}</p>
          <p className="tabular-nums mt-1.5 text-2xl font-semibold text-[var(--mk-text-primary)]">
            {valueText}
          </p>
        </div>
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${iconToneClass}`}
        >
          <Icon size={17} strokeWidth={1.75} />
        </div>
      </div>

      <div className="flex items-end justify-between gap-2">
        <span
          className={`mk-chip inline-flex items-center px-2 py-0.5 text-[11px] font-semibold ${statusClasses}`}
        >
          {statusLabel}
        </span>

        {sparkData.length > 1 && (
          <div className="h-8 w-20 shrink-0" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sparkData}>
                <Line
                  type="monotone"
                  dataKey={sparkKey}
                  stroke={strokeColor}
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

function SensorLineChart({ title, data, dataKey, unit, strokeColor, rangeLabel }) {
  return (
    <div className="rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[14px] font-semibold text-[var(--mk-text-primary)]">
          {title}
        </h3>
        <span className="mk-overline">{rangeLabel}</span>
      </div>
      {data.length === 0 ? (
        <p className="py-8 text-center text-[12px] text-[var(--mk-text-muted)]">
          No data yet. Readings from your ESP32 will appear here.
        </p>
      ) : (
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 6, right: 10, left: -18, bottom: 0 }}
            >
              <CartesianGrid
                stroke="var(--mk-border)"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 10, fill: 'var(--mk-text-muted)' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--mk-text-muted)' }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--mk-surface)',
                  borderRadius: '12px',
                  border: '1px solid var(--mk-border-strong)',
                  color: 'var(--mk-text-primary)',
                  fontSize: '12px',
                }}
                formatter={(value) => [`${value}${unit}`, title]}
              />
              <Legend
                wrapperStyle={{ fontSize: '11px', color: 'var(--mk-text-secondary)' }}
              />
              <Line
                name={title}
                type="monotone"
                dataKey={dataKey}
                stroke={strokeColor}
                strokeWidth={2.25}
                dot={{ r: 2, fill: strokeColor }}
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
  const [timeRange, setTimeRange] = useState('24h');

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

  const gasDeltaPct = useMemo(
    () => computeGasDeltaPct(history, activeBaseline, readings),
    [history, activeBaseline, readings]
  );

  const gasChangeLabel = useMemo(() => {
    if (gasDeltaPct === null) return '-';
    if (gasDeltaPct > 0) return `+${gasDeltaPct}%`;
    return `${gasDeltaPct}%`;
  }, [gasDeltaPct]);

  const freshnessOptions = useMemo(
    () => ({ history, gasBaseline: activeBaseline, isOnline }),
    [history, activeBaseline, isOnline]
  );

  const freshnessSummary = useMemo(() => {
    const counts = { fresh: 0, 'use-soon': 0, 'likely-spoiling': 0, spoilt: 0 };
    for (const item of items) {
      const f = computeFreshness(item, readings, freshnessOptions);
      counts[f] = (counts[f] || 0) + 1;
    }
    return counts;
  }, [items, readings, freshnessOptions]);

  const oldestItems = useMemo(() => getOldestItems(items, 3), [items]);

  const alerts = useMemo(() => {
    const list = [];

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

  const chartData = useMemo(() => {
    const hoursMap = { '1h': 1, '6h': 6, '24h': 24 };
    const cutoffMs = nowMs - (hoursMap[timeRange] || 24) * 3600 * 1000;
    const filtered = history.filter(
      (pt) => !pt.updatedAt || pt.updatedAt >= cutoffMs
    );
    const source = filtered.length > 0 ? filtered : history;
    return source.map((pt) => ({
      timeLabel: formatTimeShort(pt.updatedAt),
      tempC: pt.tempC,
      humidityPct: pt.humidityPct,
      gasRaw: pt.gasRaw,
      weightG: pt.weightG,
    }));
  }, [history, nowMs, timeRange]);

  const sparklineData = useMemo(
    () =>
      history.slice(-14).map((pt) => ({
        tempC: pt.tempC,
        humidityPct: pt.humidityPct,
        gasRaw: pt.gasRaw,
        weightG: pt.weightG,
      })),
    [history]
  );

  const tempStatus =
    typeof readings?.tempC !== 'number'
      ? { label: 'Normal', tone: 'normal' }
      : readings.tempC > TEMP_ALERT_C + 2
      ? { label: 'High', tone: 'danger' }
      : readings.tempC > TEMP_ALERT_C
      ? { label: 'Warning', tone: 'warn' }
      : { label: 'Normal', tone: 'normal' };

  const humidityStatus =
    typeof readings?.humidityPct !== 'number'
      ? { label: 'Normal', tone: 'normal' }
      : readings.humidityPct >= 85
      ? { label: 'High', tone: 'warn' }
      : { label: 'Normal', tone: 'normal' };

  const gasStatus =
    gasDeltaPct === null
      ? { label: 'Normal', tone: 'normal' }
      : gasDeltaPct >= 25
      ? { label: 'High', tone: 'danger' }
      : gasDeltaPct >= GAS_WARN_PCT
      ? { label: 'Warning', tone: 'warn' }
      : { label: 'Normal', tone: 'normal' };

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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mk-page-title">Fridge Health</h1>
          <p className="mt-1 text-[13px] font-medium text-[var(--mk-text-secondary)]">
            Live ESP32 shelf &amp; air quality monitor
          </p>
        </div>

        <div className="flex flex-col items-start gap-1 sm:items-end">
          <span
            className={`mk-chip inline-flex items-center gap-2 border px-3.5 py-1.5 text-[12px] font-semibold ${
              isOnline
                ? 'border-[var(--mk-status-fresh)]/30 bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]'
                : 'border-[var(--mk-border)] bg-[var(--mk-surface)] text-[var(--mk-text-muted)]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isOnline
                  ? 'animate-pulse bg-[var(--mk-status-fresh)]'
                  : 'bg-[var(--mk-text-muted)]'
              }`}
            />
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <span className="tabular-nums text-[11px] text-[var(--mk-text-muted)]">
            {formatLastUpdated(readings?.updatedAt, nowMs)}
          </span>
        </div>
      </div>

      {/* 4 Live Sensor Cards with Sparklines */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Temperature"
          valueText={readings?.tempC !== undefined ? `${readings.tempC} °C` : '-'}
          icon={Thermometer}
          iconToneClass="bg-[var(--mk-status-spoiling-bg)] text-[var(--mk-chart-temp)]"
          statusLabel={tempStatus.label}
          statusTone={tempStatus.tone}
          sparkData={sparklineData}
          sparkKey="tempC"
          strokeColor="var(--mk-chart-temp)"
        />
        <MetricCard
          label="Humidity"
          valueText={
            readings?.humidityPct !== undefined ? `${readings.humidityPct}%` : '-'
          }
          icon={Droplets}
          iconToneClass="bg-[var(--mk-status-fresh-bg)] text-[var(--mk-chart-humidity)]"
          statusLabel={humidityStatus.label}
          statusTone={humidityStatus.tone}
          sparkData={sparklineData}
          sparkKey="humidityPct"
          strokeColor="var(--mk-chart-humidity)"
        />
        <MetricCard
          label="Gas change"
          valueText={gasChangeLabel}
          icon={Wind}
          iconToneClass="bg-[var(--mk-accent-soft)] text-[var(--mk-chart-gas)]"
          statusLabel={gasStatus.label}
          statusTone={gasStatus.tone}
          sparkData={sparklineData}
          sparkKey="gasRaw"
          strokeColor="var(--mk-chart-gas)"
        />
        <MetricCard
          label="Shelf weight"
          valueText={readings?.weightG !== undefined ? `${readings.weightG} g` : '-'}
          icon={Scale}
          iconToneClass="bg-[var(--mk-surface-raised)] text-[var(--mk-chart-weight)]"
          statusLabel={readings?.weightG !== undefined ? 'Normal' : 'Waiting'}
          statusTone="normal"
          sparkData={sparklineData}
          sparkKey="weightG"
          strokeColor="var(--mk-chart-weight)"
        />
      </div>

      {/* Freshness Summary + Alerts + Item "Why?" */}
      <section className="mk-card p-5 sm:p-6">
        <h2 className="mk-section-title">Freshness summary</h2>
        {items.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--mk-text-secondary)]">
            No food items tracked yet. Scan or add items on the Food List tab.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[12px] border border-[var(--mk-status-fresh)]/25 bg-[var(--mk-status-fresh-bg)] p-3.5 text-center">
              <div className="tabular-nums text-2xl font-semibold text-[var(--mk-status-fresh)]">
                {freshnessSummary.fresh}
              </div>
              <div className="text-[12px] font-semibold text-[var(--mk-status-fresh)]">
                Fresh
              </div>
            </div>
            <div className="rounded-[12px] border border-[var(--mk-status-soon)]/25 bg-[var(--mk-status-soon-bg)] p-3.5 text-center">
              <div className="tabular-nums text-2xl font-semibold text-[var(--mk-status-soon)]">
                {freshnessSummary['use-soon']}
              </div>
              <div className="text-[12px] font-semibold text-[var(--mk-status-soon)]">
                Use soon
              </div>
            </div>
            <div className="rounded-[12px] border border-[var(--mk-status-spoiling)]/25 bg-[var(--mk-status-spoiling-bg)] p-3.5 text-center">
              <div className="tabular-nums text-2xl font-semibold text-[var(--mk-status-spoiling)]">
                {freshnessSummary['likely-spoiling']}
              </div>
              <div className="text-[12px] font-semibold text-[var(--mk-status-spoiling)]">
                Likely spoiling
              </div>
            </div>
            <div className="rounded-[12px] border border-[var(--mk-status-spoilt)]/25 bg-[var(--mk-status-spoilt-bg)] p-3.5 text-center">
              <div className="tabular-nums text-2xl font-semibold text-[var(--mk-status-spoilt)]">
                {freshnessSummary.spoilt}
              </div>
              <div className="text-[12px] font-semibold text-[var(--mk-status-spoilt)]">
                Spoilt
              </div>
            </div>
          </div>
        )}

        <h2 className="mk-section-title mt-6">Alerts</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 flex items-center gap-2 rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5 text-[13px] text-[var(--mk-text-secondary)]">
            <CheckCircle2 size={16} strokeWidth={1.75} className="shrink-0 text-[var(--mk-status-fresh)]" />
            All good — no active freshness, temperature, or gas alerts.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {alerts.map((al) => {
              const isDanger = al.severity === 'high';
              const isWarn = al.severity === 'warn';
              const Icon = isDanger ? AlertCircle : isWarn ? AlertTriangle : Info;
              return (
                <li
                  key={al.id}
                  className={`flex items-start justify-between gap-3 rounded-[12px] border p-3 text-[13px] font-medium ${
                    isDanger
                      ? 'border-[var(--mk-status-spoilt)]/30 bg-[var(--mk-status-spoilt-bg)] text-[var(--mk-status-spoilt)]'
                      : isWarn
                      ? 'border-[var(--mk-status-spoiling)]/30 bg-[var(--mk-status-spoiling-bg)] text-[var(--mk-status-spoiling)]'
                      : 'border-[var(--mk-border)] bg-[var(--mk-surface-raised)] text-[var(--mk-text-secondary)]'
                  }`}
                >
                  <span className="flex items-start gap-2.5">
                    <Icon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>{al.text}</span>
                  </span>
                  <span className="tabular-nums shrink-0 text-[11px] opacity-80">
                    {formatTimeShort(readings?.updatedAt || nowMs)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {items.length > 0 && (
          <div className="mt-6">
            <h2 className="mk-section-title">Item freshness breakdown (Why?)</h2>
            <ul className="mt-2.5 divide-y divide-[var(--mk-border)] rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] px-4">
              {items.slice(0, 12).map((item) => {
                const status = computeFreshness(item, readings, freshnessOptions);
                const why = explainFreshness(item, readings, freshnessOptions);
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--mk-text-primary)]">
                        {item.name}
                      </span>
                      <p className="tabular-nums mt-0.5 text-[12px] text-[var(--mk-text-muted)]">
                        Why? {why}
                      </p>
                    </div>
                    <span
                      className={`mk-chip shrink-0 px-2.5 py-0.5 text-[11px] font-semibold ${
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

      {/* Sensor Trends + Time Range Switch + CSV Export */}
      <section className="mk-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="mk-section-title">Sensor trends</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Chart time range"
              className="inline-flex rounded-[10px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-0.5"
            >
              {['1h', '6h', '24h'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTimeRange(r)}
                  className={`cursor-pointer rounded-[8px] px-2.5 py-1 text-[12px] font-semibold transition ${
                    timeRange === r
                      ? 'bg-[var(--mk-accent)] text-[var(--mk-accent-text)]'
                      : 'text-[var(--mk-text-secondary)] hover:text-[var(--mk-text-primary)]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={history.length === 0}
              onClick={handleExportCsv}
              className="mk-btn-outline inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download size={14} strokeWidth={1.75} />
              Export CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <SensorLineChart
            title="Temperature"
            data={chartData}
            dataKey="tempC"
            unit=" °C"
            strokeColor="var(--mk-chart-temp)"
            rangeLabel={`Last ${timeRange}`}
          />
          <SensorLineChart
            title="Humidity"
            data={chartData}
            dataKey="humidityPct"
            unit="%"
            strokeColor="var(--mk-chart-humidity)"
            rangeLabel={`Last ${timeRange}`}
          />
          <SensorLineChart
            title="Gas (raw)"
            data={chartData}
            dataKey="gasRaw"
            unit=""
            strokeColor="var(--mk-chart-gas)"
            rangeLabel={`Last ${timeRange}`}
          />
        </div>
      </section>

      {/* Gas Baseline Card */}
      <section className="mk-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              size={18}
              strokeWidth={1.75}
              className="text-[var(--mk-accent)]"
            />
            <h2 className="mk-section-title">Gas baseline</h2>
          </div>
          <button
            type="button"
            disabled={calibrating || !isFirebaseConfigured}
            onClick={handleSetGasBaseline}
            className="mk-btn-primary cursor-pointer px-4 py-2 text-[12px] disabled:opacity-50"
          >
            {calibrating ? 'Saving…' : 'Set baseline'}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5">
            <div className="mk-overline">Gas baseline value</div>
            <div className="tabular-nums mt-1.5 text-[14px] font-semibold text-[var(--mk-text-primary)]">
              {activeBaseline !== null
                ? `${activeBaseline} (warn +10% at ${(activeBaseline * 1.1).toFixed(0)})`
                : 'No data yet'}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5">
            <div className="mk-overline">Load cell status</div>
            <div className="mt-1.5 text-[14px] font-semibold text-[var(--mk-text-primary)]">
              {readings?.weightG !== undefined
                ? 'Zeroed & active'
                : 'Waiting for ESP32 device'}
            </div>
          </div>
        </div>

        {calMessage && (
          <p className="mt-3 text-[12px] font-medium text-[var(--mk-status-fresh)]">
            {calMessage}
          </p>
        )}

        {!isFirebaseConfigured && (
          <div className="mt-4 rounded-[12px] border border-[var(--mk-status-soon)]/30 bg-[var(--mk-status-soon-bg)] p-4 text-[13px] text-[var(--mk-status-soon)]">
            Firebase is not configured yet. Add your values to <code>.env</code>{' '}
            and restart <code>npm run dev:all</code>.
          </div>
        )}
      </section>
    </div>
  );
}
