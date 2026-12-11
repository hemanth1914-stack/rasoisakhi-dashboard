import { useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { getDaysLeft } from '../lib/freshness.js';

function getStatusChip(freshness, expiryDate) {
  const daysLeft = getDaysLeft(expiryDate);

  if (freshness === 'spoilt') {
    return {
      label: 'Expired',
      icon: AlertCircle,
      colorClass: 'text-[var(--mk-status-spoilt)] bg-[var(--mk-status-spoilt-bg)]',
    };
  }
  if (freshness === 'likely-spoiling') {
    return {
      label: 'Likely spoiling',
      icon: AlertTriangle,
      colorClass: 'text-[var(--mk-status-spoiling)] bg-[var(--mk-status-spoiling-bg)]',
    };
  }
  if (freshness === 'use-soon') {
    return {
      label: daysLeft === 0 ? 'Today' : 'Use soon',
      icon: Clock,
      colorClass: 'text-[var(--mk-status-soon)] bg-[var(--mk-status-soon-bg)]',
    };
  }

  const label =
    daysLeft === null
      ? 'Fresh'
      : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;

  return {
    label,
    icon: CheckCircle2,
    colorClass: 'text-[var(--mk-status-fresh)] bg-[var(--mk-status-fresh-bg)]',
  };
}

export default function FoodTile({
  item,
  freshness,
  selectionMode,
  selected,
  onTap,
  onLongPress,
}) {
  const timerRef = useRef(null);
  const longPressedRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });

  const chip = getStatusChip(freshness, item.expiryDate);
  const StatusIcon = chip.icon;

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function handlePointerDown(e) {
    longPressedRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    clearTimer();
    timerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      onLongPress?.(item);
    }, 450);
  }

  function handlePointerMove(e) {
    if (!timerRef.current) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > 8 || dy > 8) {
      clearTimer();
    }
  }

  function handleClick() {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onTap?.(item);
  }

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearTimer}
      onPointerLeave={clearTimer}
      onPointerCancel={clearTimer}
      onContextMenu={(e) => e.preventDefault()}
      onClick={handleClick}
      aria-pressed={selectionMode ? selected : undefined}
      className={`group flex w-full cursor-pointer flex-col overflow-hidden rounded-[16px] border bg-[var(--mk-surface)] text-left transition duration-150 select-none active:scale-[0.98] ${
        selected
          ? 'border-[var(--mk-accent)] ring-1 ring-[var(--mk-accent)]'
          : 'border-[var(--mk-border)] hover:border-[var(--mk-border-strong)] hover:bg-[var(--mk-surface-hover)]'
      }`}
    >
      {/* 4:3 Image / Emoji area */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--mk-surface-raised)]">
        {item.thumbnail ? (
          <img
            src={item.thumbnail}
            alt={item.name}
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="text-4xl leading-none" aria-hidden="true">
              {item.emoji || '🥗'}
            </span>
          </div>
        )}

        {/* Selection mode rounded-square checkbox */}
        {selectionMode && (
          <span
            className={`absolute top-2.5 left-2.5 flex h-6 w-6 items-center justify-center rounded-[6px] border transition-colors ${
              selected
                ? 'border-[var(--mk-accent)] bg-[var(--mk-accent)] text-[var(--mk-accent-text)]'
                : 'border-[var(--mk-border-strong)] bg-[var(--mk-bg)]/80 text-transparent'
            }`}
          >
            <Check size={14} strokeWidth={2.5} />
          </span>
        )}
      </div>

      {/* Card body */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
        <div>
          <h3 className="line-clamp-1 text-[15px] font-semibold text-[var(--mk-text-primary)]">
            {item.name}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-[13px] font-medium text-[var(--mk-text-muted)]">
            {item.category}
          </p>
        </div>

        <span
          className={`mk-chip tabular-nums inline-flex w-fit items-center gap-1.5 px-2 py-1 text-[12px] font-semibold ${chip.colorClass}`}
        >
          <StatusIcon size={13} strokeWidth={1.75} />
          {chip.label}
        </span>
      </div>
    </button>
  );
}
