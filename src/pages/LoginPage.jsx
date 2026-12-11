import { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { mapAuthError, useAuth } from '../lib/auth.js';
import AuthShell from '../components/AuthShell.jsx';
import BrandMark from '../components/BrandMark.jsx';

export default function LoginPage({ onSwitchToSignUp }) {
  const { logIn, resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await logIn(email, password);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg(
        'Please enter your email address above first, then click Forgot password.'
      );
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email);
      setInfoMsg(
        `Password reset email sent to ${email.trim()}. Check your inbox (and spam folder).`
      );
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
        <h2 className="mk-section-title mt-3 lg:mt-0">Welcome back</h2>
        <p className="mt-1 text-[13px] text-[var(--mk-text-secondary)]">
          Log in to your smart fridge
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="login-email" className="mk-overline block">
            Email
          </label>
          <input
            id="login-email"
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
          <label htmlFor="login-password" className="mk-overline block">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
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

        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={handleForgotPassword}
            className="min-h-[40px] cursor-pointer px-1 text-[13px] font-medium text-[var(--mk-accent)] hover:underline"
          >
            Forgot password?
          </button>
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

        {infoMsg && (
          <p
            role="status"
            className="flex items-start gap-2.5 rounded-[12px] border border-[var(--mk-status-fresh)]/30 bg-[var(--mk-status-fresh-bg)] p-3 text-[13px] font-medium text-[var(--mk-status-fresh)]"
          >
            <CheckCircle2 size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>{infoMsg}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mk-btn-primary w-full cursor-pointer px-6 py-3 text-[15px] disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <div className="mt-5 text-center">
        <button
          type="button"
          disabled={busy}
          onClick={onSwitchToSignUp}
          className="mk-btn-outline w-full cursor-pointer px-5 py-2.5 text-[13px]"
        >
          New here? Create an account
        </button>
      </div>
    </AuthShell>
  );
}
