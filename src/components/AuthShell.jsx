import BrandMark from './BrandMark.jsx';

export default function AuthShell({ children }) {
  return (
    <div className="min-h-dvh bg-[var(--mk-bg)] lg:grid lg:grid-cols-2">
      {/* Desktop Left Brand Panel */}
      <aside
        style={{ backgroundImage: 'var(--mk-hero-gradient)' }}
        className="relative hidden flex-col justify-between overflow-hidden border-r border-[var(--mk-border)] p-12 lg:flex"
      >
        <BrandMark size="lg" />

        <div className="max-w-md space-y-4">
          <p className="mk-overline text-[var(--mk-accent)]">
            Midnight Kitchen · Smart Fridge Companion
          </p>
          <h1 className="text-4xl leading-tight font-semibold tracking-tight text-[var(--mk-text-primary)]">
            Know what&apos;s in your fridge. Cook what you have.
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--mk-text-secondary)]">
            Track freshness, scan groceries in seconds, monitor temperature and
            air quality, and discover Indian recipes for ingredients before they
            spoil.
          </p>
        </div>

        <p className="text-[12px] text-[var(--mk-text-muted)]">
          Rasoisakhi · Built for everyday Indian kitchens
        </p>
      </aside>

      {/* Form Panel (Centered Card) */}
      <main className="flex min-h-dvh flex-col items-center justify-center p-4 sm:p-8">
        <div className="mk-modal mk-slide-up w-full max-w-md p-6 sm:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
