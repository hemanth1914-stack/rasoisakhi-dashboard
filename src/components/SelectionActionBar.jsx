import { Trash2, Search, SquarePlay, ShoppingCart } from 'lucide-react';

export default function SelectionActionBar({
  selectedCount,
  onDelete,
  onSearchRecipes,
  onSearchVideos,
  onSendToShopping,
}) {
  const disabled = selectedCount === 0;

  const actions = [
    {
      label: 'Delete',
      icon: Trash2,
      onClick: onDelete,
      danger: true,
    },
    {
      label: 'Search recipes',
      icon: Search,
      onClick: onSearchRecipes,
    },
    {
      label: 'Search videos',
      icon: SquarePlay,
      onClick: onSearchVideos,
    },
    {
      label: 'Send to shopping list',
      icon: ShoppingCart,
      onClick: onSendToShopping,
    },
  ];

  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--mk-border-strong)] bg-[var(--mk-surface)] px-2 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] lg:left-[240px]"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-4 gap-1">
        {actions.map(({ label, icon: Icon, onClick, danger }) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={onClick}
            className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[12px] px-1 py-1.5 transition hover:bg-[var(--mk-surface-raised)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
              danger
                ? 'text-[var(--mk-status-spoilt)]'
                : 'text-[var(--mk-text-primary)]'
            }`}
          >
            <Icon size={20} strokeWidth={1.75} />
            <span className="text-center text-[11px] leading-tight font-medium">
              {label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
