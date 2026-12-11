import { Thermometer } from 'lucide-react';
import BrandMark from './BrandMark.jsx';
import { NAV_TABS } from './BottomNav.jsx';

export default function Sidebar({
  activeTab,
  onSelectTab,
  isOnline,
  latestReadings,
}) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col justify-between border-r border-[var(--mk-border)] bg-[var(--mk-surface)] p-4 lg:flex">
      <div>
        <div className="px-2 py-2">
          <BrandMark />
        </div>

        <nav aria-label="Sidebar navigation" className="mt-6 space-y-1">
          {NAV_TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2.5 text-[14px] transition ${
                  isActive
                    ? 'bg-[var(--mk-surface-raised)] font-semibold text-[var(--mk-text-primary)]'
                    : 'font-medium text-[var(--mk-text-secondary)] hover:bg-[var(--mk-surface-raised)]/60 hover:text-[var(--mk-text-primary)]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-[var(--mk-accent)]"
                  />
                )}
                <Icon
                  size={18}
                  strokeWidth={1.75}
                  className={
                    isActive
                      ? 'text-[var(--mk-accent)]'
                      : 'text-[var(--mk-text-muted)]'
                  }
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Device Status Card */}
      <div className="rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-surface-raised)] p-3.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isOnline
                ? 'animate-pulse bg-[var(--mk-status-fresh)]'
                : 'bg-[var(--mk-text-muted)]'
            }`}
          />
          <span className="text-[13px] font-medium text-[var(--mk-text-primary)]">
            {isOnline ? 'Device online' : 'Device offline'}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-[13px]">
          <span className="flex items-center gap-1.5 text-[var(--mk-text-muted)]">
            <Thermometer size={14} strokeWidth={1.75} />
            Fridge temp
          </span>
          <span className="tabular-nums font-semibold text-[var(--mk-text-primary)]">
            {typeof latestReadings?.tempC === 'number'
              ? `${latestReadings.tempC}°C`
              : '-'}
          </span>
        </div>
      </div>
    </aside>
  );
}
