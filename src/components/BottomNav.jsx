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
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 rounded-[30px] border border-white/10 bg-[#161922]/80 p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:max-w-xl">
        {NAV_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-[24px] px-1.5 py-2 text-[11px] transition-all sm:px-2 sm:text-xs ${
                isActive
                  ? 'bg-[#4C8DF6]/20 font-semibold text-white shadow-[inset_0_0_0_1px_rgba(76,141,246,0.45)]'
                  : 'font-medium text-[#98A2B3] hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon
                size={20}
                strokeWidth={isActive ? 2.2 : 1.8}
                className={isActive ? 'text-[#6FA4FF]' : 'text-current'}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
