import { useEffect, useState } from 'react';
import { LogOut, User } from 'lucide-react';
import { useAuth } from '../lib/auth.js';

export default function TopBar() {
  const { user, logOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className="sticky top-0 z-20 px-4 pt-3 pb-2 backdrop-blur-md">
      <div className="relative mx-auto flex max-w-4xl items-center justify-between rounded-[26px] border border-white/10 bg-[#161922]/70 px-4 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.45)] sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="rs-squircle rs-glow flex h-9 w-9 items-center justify-center bg-gradient-to-br from-[#6FA4FF] to-[#7C5DFA] text-white">
            <span className="text-sm font-bold tracking-tight">RS</span>
          </div>
          <span className="text-xl font-bold tracking-tight text-[#F3F5F9]">
            Rasoisakhi
          </span>
        </div>

        <div className="hidden text-center leading-tight sm:block">
          <div className="text-lg font-semibold tabular-nums text-[#F3F5F9]">
            {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="text-[11px] font-medium text-[#98A2B3]">
            {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
          </div>
        </div>

        {/* Profile menu */}
        {user && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="rs-pill-btn flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs text-[#F3F5F9] transition hover:bg-white/15"
            >
              <User size={15} className="text-[#6FA4FF]" />
              <span className="hidden max-w-[160px] truncate sm:inline">
                {user.email}
              </span>
              <span className="sm:hidden">Account</span>
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 z-20 mt-2 w-60 rounded-[22px] border border-white/10 bg-[#1B1F29] p-3 shadow-[0_18px_44px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-white/10 px-2 pb-2.5">
                    <p className="text-[11px] font-medium text-[#98A2B3]">
                      Signed in as
                    </p>
                    <p className="truncate text-xs font-semibold text-[#F3F5F9]">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logOut();
                    }}
                    className="mt-2 flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#FF8A80] transition hover:bg-[#FF8A80]/10"
                  >
                    <LogOut size={15} />
                    Log out
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
