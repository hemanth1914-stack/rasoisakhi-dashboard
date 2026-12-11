import { useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { mapAuthError, useAuth } from '../lib/auth.js';
import AuthShell from '../components/AuthShell.jsx';
import BrandMark from '../components/BrandMark.jsx';

export default function SignUpPage({ onSwitchToLogin }) {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (password.length < 8) {
      setErrorMsg('Password is too weak. Please use at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please type them again.');
      return;
    }

    setBusy(true);
    try {
      await signUp(email, password);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
        <div className="lg:hidden">
          <BrandMark size="lg" />
        </div>
        <h2 className="mk-section-title mt-3 lg:mt-0">Create account</h2>
        <p className="mt-1 text-[13px] text-[var(--mk-text-secondary)]">
          Start tracking your smart fridge
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="signup-email" className="mk-overline block">
            Email
          </label>
          <input
            id="signup-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mk-input mt-1.5 w-full px-4 py-2.5 text-[15px] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="signup-password" className="mk-overline block">
            Password (minimum 8 characters)
          </label>
          <div className="relative mt-1.5">
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="mk-input w-full py-2.5 pr-12 pl-4 text-[15px] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-1 flex min-h-[44px] w-10 cursor-pointer items-center justify-center rounded-[10px] text-[var(--mk-text-muted)] hover:text-[var(--mk-text-primary)]"
            >
              {showPassword ? (
                <EyeOff size={18} strokeWidth={1.75} />
              ) : (
                <Eye size={18} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="signup-confirm" className="mk-overline block">
            Confirm password
          </label>
          <input
            id="signup-confirm"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            className="mk-input mt-1.5 w-full px-4 py-2.5 text-[15px] focus:outline-none"
          />
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-[var(--mk-status-spoilt)]/30 bg-[var(--mk-status-spoilt-bg)] p-3 text-[13px] font-medium text-[var(--mk-status-spoilt)]"
          >
            <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mk-btn-primary w-full cursor-pointer px-6 py-3 text-[15px] disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? 'Creating account…' : 'Sign up'}
        </button>
      </form>

      <div className="mt-5 text-center">
        <button
          type="button"
          disabled={busy}
          onClick={onSwitchToLogin}
          className="mk-btn-outline w-full cursor-pointer px-5 py-2.5 text-[13px]"
        >
          Already have an account? Log in
        </button>
      </div>
    </AuthShell>
  );
}
