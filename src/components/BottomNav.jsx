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
      className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 pt-1"
    >
      <div className="mx-auto grid max-w-4xl grid-cols-4 gap-1 rounded-[28px] bg-[#F4F4F6] p-1.5 shadow-[0_10px_30px_rgba(20,38,60,0.14)]">
        {NAV_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[22px] px-1.5 py-2 text-[11px] transition-colors sm:px-2 sm:text-xs ${
                isActive
                  ? 'bg-[#E8E8EB] font-semibold text-[#16181D]'
                  : 'font-medium text-[#5B6472] hover:bg-[#E8E8EB]/50 hover:text-[#16181D]'
              }`}
            >
              <Icon
                size={20}
                strokeWidth={isActive ? 2.2 : 1.8}
                className={isActive ? 'text-[#4C8DF6]' : 'text-current'}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
