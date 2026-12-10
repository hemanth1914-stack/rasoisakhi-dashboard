import { useRef } from 'react';
import { Check } from 'lucide-react';

const CATEGORY_TILE_BG = {
  'Fruits & Vegetables': 'bg-[#DDF0E4]',
  'Dairy & Eggs': 'bg-[#E4E7FB]',
  Drinks: 'bg-[#DCEEFB]',
  'Meat & Seafood': 'bg-[#FBE0E0]',
  'Cooked & Leftovers': 'bg-[#FCE7D6]',
  Pantry: 'bg-[#F7F0DC]',
};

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

  const tileBg = CATEGORY_TILE_BG[item.category] || 'bg-[#F7F0DC]';
  const showExpiryDot =
    freshness === 'use-soon' ||
    freshness === 'likely-spoiling' ||
    freshness === 'spoilt';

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
      className="group flex w-full cursor-pointer flex-col items-center gap-1.5 select-none focus:outline-none"
    >
      <div
        className={`rs-squircle relative flex aspect-square w-full items-center justify-center overflow-hidden shadow-[0_4px_12px_rgba(20,38,60,0.14)] transition-transform duration-150 group-active:scale-95 ${tileBg} ${
          selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#6B88A6]' : ''
        }`}
      >
        {item.thumbnail ? (
          <img
            src={item.thumbnail}
            alt={item.name}
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <span
            className="text-4xl leading-none sm:text-[42px]"
            aria-hidden="true"
          >
            {item.emoji || '🥗'}
          </span>
        )}

        {/* Top-left selection checkbox (07 & 11 reference) */}
        {selectionMode && (
          <span
            className={`absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
              selected
                ? 'bg-white text-[#16181D] shadow-sm'
                : 'border-[1.5px] border-white/90 bg-[#3A414C]/65'
            }`}
          >
            {selected && <Check size={14} strokeWidth={3} />}
          </span>
        )}

        {/* Top-right dot for use-soon / likely-spoiling / spoilt */}
        {showExpiryDot && (
          <span
            title={
              freshness === 'spoilt'
                ? 'Spoilt / Expired'
                : freshness === 'likely-spoiling'
                ? 'Likely spoiling'
                : 'Use soon'
            }
            className={`absolute top-2 right-2 h-2.5 w-2.5 rounded-full ring-2 ring-white/80 ${
              freshness === 'spoilt' ? 'bg-[#D92D20]' : 'bg-[#F28C28]'
            }`}
          />
        )}
      </div>

      <span className="line-clamp-1 w-full text-center text-xs font-medium text-white drop-shadow-[0_1px_2px_rgba(16,32,52,0.35)]">
        {item.name}
      </span>
    </button>
  );
}
