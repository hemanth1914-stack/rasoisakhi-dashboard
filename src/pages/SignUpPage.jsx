import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { mapAuthError, useAuth } from '../lib/auth.js';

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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-[#8FAECB] to-[#B9D0E3] p-4">
      <div className="w-full max-w-md rounded-[30px] bg-[#F4F4F6] p-7 shadow-[0_20px_50px_rgba(16,32,52,0.2)] sm:p-8">
        {/* Wordmark */}
        <div className="flex flex-col items-center text-center">
          <div className="rs-squircle flex h-12 w-12 items-center justify-center bg-gradient-to-br from-[#8FAECB] to-[#4C8DF6] text-white shadow-sm">
            <span className="text-base font-bold tracking-tight">RS</span>
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#16181D]">
            Rasoisakhi
          </h1>
          <p className="mt-1 text-sm text-[#5B6472]">
            Create your smart fridge account
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="signup-email"
              className="block text-xs font-semibold text-[#4A5568]"
            >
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
              className="mt-1.5 w-full rounded-2xl bg-white px-4 py-3 text-sm text-[#16181D] shadow-xs focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="block text-xs font-semibold text-[#4A5568]"
            >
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
                className="w-full rounded-2xl bg-white py-3 pr-12 pl-4 text-sm text-[#16181D] shadow-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-1 flex min-h-[44px] w-10 cursor-pointer items-center justify-center rounded-xl text-[#5B6472] hover:text-[#16181D]"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-confirm"
              className="block text-xs font-semibold text-[#4A5568]"
            >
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
              className="mt-1.5 w-full rounded-2xl bg-white px-4 py-3 text-sm text-[#16181D] shadow-xs focus:outline-none"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-2xl bg-[#FBE0E0] p-3 text-xs font-medium text-[#B42318]"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full cursor-pointer rounded-full bg-[#4C8DF6] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? 'Creating account…' : 'Sign up'}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            type="button"
            disabled={busy}
            onClick={onSwitchToLogin}
            className="rs-pill-btn cursor-pointer px-5 py-2.5 text-xs text-[#16181D] transition hover:brightness-95"
          >
            Already have an account? Log in
          </button>
        </div>
      </div>
    </div>
  );
}
