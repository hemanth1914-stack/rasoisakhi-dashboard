import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { mapAuthError, useAuth } from '../lib/auth.js';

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
      setErrorMsg('Please enter your email address above first, then click Forgot password.');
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
    <div className="flex min-h-dvh flex-col items-center justify-center rs-app-bg p-4">
      <div className="w-full max-w-md rounded-[30px] bg-[#161922] p-7 shadow-[0_20px_50px_rgba(16,32,52,0.2)] sm:p-8">
        {/* Wordmark */}
        <div className="flex flex-col items-center text-center">
          <div className="rs-squircle flex h-12 w-12 items-center justify-center bg-gradient-to-br from-[#0B0D12] to-[#4C8DF6] text-white shadow-sm">
            <span className="text-base font-bold tracking-tight">RS</span>
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#F3F5F9]">
            Rasoisakhi
          </h1>
          <p className="mt-1 text-sm text-[#98A2B3]">
            Log in to your smart fridge
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-semibold text-[#98A2B3]"
            >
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
              className="mt-1.5 w-full rounded-2xl bg-white/[0.06] px-4 py-3 text-sm text-[#F3F5F9] shadow-xs focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-[#98A2B3]"
            >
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
                className="w-full rounded-2xl bg-white/[0.06] py-3 pr-12 pl-4 text-sm text-[#F3F5F9] shadow-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-1 flex min-h-[44px] w-10 cursor-pointer items-center justify-center rounded-xl text-[#98A2B3] hover:text-[#F3F5F9]"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={handleForgotPassword}
              className="min-h-[44px] cursor-pointer px-1 text-xs font-semibold text-[#4C8DF6] hover:underline"
            >
              Forgot password?
            </button>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-2xl bg-[#3A1D20] p-3 text-xs font-medium text-[#FF8A80]"
            >
              {errorMsg}
            </p>
          )}

          {infoMsg && (
            <p
              role="status"
              className="rounded-2xl bg-[#17342A] p-3 text-xs font-medium text-[#5EE0A0]"
            >
              {infoMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full cursor-pointer rounded-full bg-[#4C8DF6] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            type="button"
            disabled={busy}
            onClick={onSwitchToSignUp}
            className="rs-pill-btn cursor-pointer px-5 py-2.5 text-xs text-[#F3F5F9] transition hover:brightness-95"
          >
            New here? Create an account
          </button>
        </div>
      </div>
    </div>
  );
}
