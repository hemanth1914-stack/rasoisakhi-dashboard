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
    },
    {
      label: 'Search for recipes',
      icon: Search,
      onClick: onSearchRecipes,
    },
    {
      label: 'Search for videos',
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#D8DCE2] bg-[#F4F4F6] px-2 pt-2.5 pb-4 shadow-[0_-8px_24px_rgba(20,38,60,0.12)]"
    >
      <div className="mx-auto grid max-w-4xl grid-cols-4 gap-1">
        {actions.map(({ label, icon: Icon, onClick }) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={onClick}
            className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[#16181D] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon size={22} strokeWidth={1.8} />
            <span className="text-center text-[11px] leading-tight font-medium text-[#3A414C]">
              {label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
