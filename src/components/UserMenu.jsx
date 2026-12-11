import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth.js';

function getInitials(email) {
  const safe = typeof email === 'string' && email.trim() ? email.trim() : 'RS';
  const local = safe.split('@')[0] || 'RS';
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function UserMenu() {
  const { user, logOut } = useAuth();
  const [open, setOpen] = useState(false);

  if (!user) return null;

  const initials = getInitials(user.email);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Account menu"
        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[var(--mk-border-strong)] bg-[var(--mk-surface-raised)] text-[13px] font-semibold text-[var(--mk-accent)] transition hover:bg-[var(--mk-surface-hover)]"
      >
        {initials}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="mk-modal absolute right-0 z-40 mt-2 w-64 p-3">
            <div className="border-b border-[var(--mk-border)] px-2 pb-2.5">
              <p className="mk-overline">Signed in as</p>
              <p className="mt-1 truncate text-[13px] font-medium text-[var(--mk-text-primary)]">
                {user.email || 'Signed-in user'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                logOut();
              }}
              className="mt-2 flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-2 text-[13px] font-medium text-[var(--mk-status-spoilt)] transition hover:bg-[var(--mk-status-spoilt-bg)]"
            >
              <LogOut size={16} strokeWidth={1.75} />
              Log out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
