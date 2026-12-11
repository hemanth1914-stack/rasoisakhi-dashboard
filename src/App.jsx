import { useEffect, useRef, useState } from 'react';
import { MailCheck, Scale } from 'lucide-react';
import TopBar from './components/TopBar.jsx';
import Sidebar from './components/Sidebar.jsx';
import BottomNav from './components/BottomNav.jsx';
import UserMenu from './components/UserMenu.jsx';
import BrandMark from './components/BrandMark.jsx';
import FoodListPage from './pages/FoodListPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import FoodNotePage from './pages/FoodNotePage.jsx';
import FridgeHealthPage from './pages/FridgeHealthPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignUpPage from './pages/SignUpPage.jsx';
import { subscribeLatestReadings } from './lib/db.js';
import { useAuth } from './lib/auth.js';

const WEIGHT_CHANGE_THRESHOLD_G = 20;
const WEIGHT_STEADY_MS = 3000;
const ONLINE_WINDOW_MS = 2 * 60 * 1000;

export default function App() {
  const { user, loading, refreshUser } = useAuth();
  const [authScreen, setAuthScreen] = useState('login');
  const [activeTab, setActiveTab] = useState('food-list');
  const [latestReadings, setLatestReadings] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [weightPromptVisible, setWeightPromptVisible] = useState(false);

  const baselineWeightRef = useRef(null);
  const steadyTimerRef = useRef(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab, user]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!user) {
      baselineWeightRef.current = null;
      setLatestReadings(null);
      setWeightPromptVisible(false);
      return () => {};
    }

    const unsubscribe = subscribeLatestReadings((readings) => {
      setLatestReadings(readings);
      const weight = readings?.weightG;
      if (typeof weight !== 'number') return;

      if (baselineWeightRef.current === null) {
        baselineWeightRef.current = weight;
        return;
      }

      if (Math.abs(weight - baselineWeightRef.current) > WEIGHT_CHANGE_THRESHOLD_G) {
        if (steadyTimerRef.current) clearTimeout(steadyTimerRef.current);
        steadyTimerRef.current = setTimeout(() => {
          baselineWeightRef.current = weight;
          setWeightPromptVisible(true);
        }, WEIGHT_STEADY_MS);
      }
    });

    return () => {
      unsubscribe();
      if (steadyTimerRef.current) clearTimeout(steadyTimerRef.current);
    };
  }, [user]);

  const isOnline = Boolean(
    latestReadings?.updatedAt &&
      nowMs - latestReadings.updatedAt <= ONLINE_WINDOW_MS
  );

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--mk-bg)] p-4">
        <div className="mk-card flex flex-col items-center px-8 py-6 text-center">
          <BrandMark />
          <p className="mt-3 text-[13px] font-medium text-[var(--mk-text-secondary)]">
            Checking your session…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (authScreen === 'signup') {
      return <SignUpPage onSwitchToLogin={() => setAuthScreen('login')} />;
    }
    return <LoginPage onSwitchToSignUp={() => setAuthScreen('signup')} />;
  }

  function renderPage() {
    switch (activeTab) {
      case 'scan':
        return <ScanPage onGoToFoodList={() => setActiveTab('food-list')} />;
      case 'foodnote':
        return <FoodNotePage />;
      case 'fridge-health':
        return <FridgeHealthPage />;
      case 'food-list':
      default:
        return (
          <FoodListPage
            onOpenScan={() => setActiveTab('scan')}
            latestReadings={latestReadings}
            isOnline={isOnline}
          />
        );
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--mk-bg)] text-[var(--mk-text-primary)]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isOnline={isOnline}
        latestReadings={latestReadings}
      />

      <TopBar />

      <div className="lg:pl-[240px]">
        <main className="mx-auto w-full max-w-[1200px] px-4 pt-4 pb-24 lg:px-6 lg:pt-6 lg:pb-10">
          {/* Desktop top-right user avatar */}
          <div className="mb-4 hidden items-center justify-end lg:flex">
            <UserMenu />
          </div>

          {!user.emailVerified && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--mk-status-soon)]/30 bg-[var(--mk-status-soon-bg)] px-4 py-2.5 text-[13px] font-medium text-[var(--mk-status-soon)]">
              <span className="flex items-center gap-2">
                <MailCheck size={16} strokeWidth={1.75} />
                Please verify your email. Check your inbox for the verification link.
              </span>
              <button
                type="button"
                onClick={() => refreshUser()}
                className="mk-btn-outline cursor-pointer px-3.5 py-1.5 text-[12px]"
              >
                I verified
              </button>
            </div>
          )}

          {weightPromptVisible && activeTab !== 'scan' && (
            <div className="mk-slide-up mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--mk-accent)]/35 bg-[var(--mk-accent-soft)] px-4 py-2.5">
              <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--mk-text-primary)]">
                <Scale size={16} strokeWidth={1.75} className="text-[var(--mk-accent)]" />
                Weight changed. Scan the new item?
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWeightPromptVisible(false);
                    setActiveTab('scan');
                  }}
                  className="mk-btn-primary cursor-pointer px-4 py-1.5 text-[13px]"
                >
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => setWeightPromptVisible(false)}
                  className="mk-btn-ghost cursor-pointer px-3 py-1.5 text-[13px]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {renderPage()}
        </main>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}
