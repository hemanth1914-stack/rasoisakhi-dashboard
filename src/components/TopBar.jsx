import { useState } from 'react';
import { LogOut, User } from 'lucide-react';
import { useAuth } from '../lib/auth.js';

export default function TopBar() {
  const { user, logOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 bg-[#8FAECB] px-4 pt-3 pb-2">
      <div className="relative mx-auto flex max-w-4xl items-center justify-between rounded-[24px] bg-[#F4F4F6] px-4 py-2.5 shadow-[0_6px_20px_rgba(20,38,60,0.08)] sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="rs-squircle flex h-9 w-9 items-center justify-center bg-gradient-to-br from-[#8FAECB] to-[#4C8DF6] text-white shadow-sm">
            <span className="text-sm font-bold tracking-tight">RS</span>
          </div>
          <span className="text-xl font-bold tracking-tight text-[#16181D]">
            Rasoisakhi
          </span>
        </div>

        {/* Profile menu */}
        {user && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="rs-pill-btn flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs text-[#16181D] transition hover:brightness-95"
            >
              <User size={15} className="text-[#4C8DF6]" />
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
                <div className="absolute right-0 z-20 mt-2 w-60 rounded-[22px] bg-white p-3 shadow-[0_14px_34px_rgba(16,32,52,0.2)]">
                  <div className="border-b border-[#E8E8EB] px-2 pb-2.5">
                    <p className="text-[11px] font-medium text-[#6B7280]">
                      Signed in as
                    </p>
                    <p className="truncate text-xs font-semibold text-[#16181D]">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logOut();
                    }}
                    className="mt-2 flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#B42318] transition hover:bg-[#FBE0E0]/60"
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
