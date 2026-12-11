import BrandMark from './BrandMark.jsx';
import UserMenu from './UserMenu.jsx';

export default function TopBar() {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--mk-border)] bg-[var(--mk-surface)] px-4 py-2.5 lg:hidden">
      <div className="mx-auto flex items-center justify-between">
        <BrandMark />
        <UserMenu />
      </div>
    </header>
  );
}
