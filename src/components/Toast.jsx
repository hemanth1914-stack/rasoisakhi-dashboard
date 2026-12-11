import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const VARIANT_STYLES = {
  success: {
    border: 'border-[var(--mk-status-fresh)]/35',
    iconBg: 'bg-[var(--mk-status-fresh-bg)] text-[var(--mk-status-fresh)]',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-[var(--mk-status-spoilt)]/35',
    iconBg: 'bg-[var(--mk-status-spoilt-bg)] text-[var(--mk-status-spoilt)]',
    Icon: AlertCircle,
  },
  info: {
    border: 'border-[var(--mk-accent)]/35',
    iconBg: 'bg-[var(--mk-accent-soft)] text-[var(--mk-accent)]',
    Icon: Info,
  },
};

export default function Toast({
  message,
  variant = 'info',
  onClose,
  duration = 3000,
}) {
  useEffect(() => {
    if (!message || !onClose) return;
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [message, onClose, duration]);

  if (!message) return null;

  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const { Icon } = style;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mk-modal mk-slide-up fixed right-4 bottom-20 left-4 z-50 mx-auto flex w-auto max-w-sm items-center gap-3 px-4 py-3 text-[13px] font-medium text-[var(--mk-text-primary)] lg:top-6 lg:right-6 lg:bottom-auto lg:left-auto lg:mx-0 lg:w-fit ${style.border}`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.iconBg}`}
      >
        <Icon size={15} strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[var(--mk-text-muted)] transition hover:bg-[var(--mk-surface-raised)] hover:text-[var(--mk-text-primary)]"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
