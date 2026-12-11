export default function BrandMark({ size = 'md' }) {
  const boxClass = size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${boxClass} flex shrink-0 items-center justify-center rounded-[10px] border border-[var(--mk-border-strong)] bg-[var(--mk-surface)]`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="6"
            y="3"
            width="12"
            height="18"
            rx="2.5"
            stroke="var(--mk-accent)"
            strokeWidth="1.75"
          />
          <line
            x1="6"
            y1="10"
            x2="18"
            y2="10"
            stroke="var(--mk-accent)"
            strokeWidth="1.75"
          />
          <line
            x1="15"
            y1="6"
            x2="15"
            y2="8"
            stroke="var(--mk-accent)"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <line
            x1="15"
            y1="13"
            x2="15"
            y2="16.5"
            stroke="var(--mk-accent)"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span className="text-lg font-semibold tracking-tight text-[var(--mk-text-primary)]">
        Rasoisakhi
      </span>
    </div>
  );
}
