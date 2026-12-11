import { LayoutGrid, ScanLine, NotebookText, HeartPulse } from 'lucide-react';

export const NAV_TABS = [
  { id: 'food-list', label: 'Food List', icon: LayoutGrid },
  { id: 'scan', label: 'Scan', icon: ScanLine },
  { id: 'foodnote', label: 'FoodNote', icon: NotebookText },
  { id: 'fridge-health', label: 'Fridge Health', icon: HeartPulse },
];

export default function BottomNav({ activeTab, onSelectTab }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--mk-border)] bg-[var(--mk-surface)] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="grid grid-cols-4">
        {NAV_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] transition-colors ${
                isActive
                  ? 'font-semibold text-[var(--mk-accent)]'
                  : 'font-medium text-[var(--mk-text-muted)] hover:text-[var(--mk-text-secondary)]'
              }`}
            >
              <Icon size={20} strokeWidth={1.75} />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
