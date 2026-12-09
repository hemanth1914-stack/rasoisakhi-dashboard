import { useEffect, useRef, useState } from 'react';
import TopBar from './components/TopBar.jsx';
import BottomNav from './components/BottomNav.jsx';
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

export default function App() {
  const { user, loading, refreshUser } = useAuth();
  const [authScreen, setAuthScreen] = useState('login'); // 'login' | 'signup'
  const [activeTab, setActiveTab] = useState('food-list');
  const [weightPromptVisible, setWeightPromptVisible] = useState(false);

  const baselineWeightRef = useRef(null);
  const steadyTimerRef = useRef(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab, user]);

  useEffect(() => {
    if (!user) {
      baselineWeightRef.current = null;
      setWeightPromptVisible(false);
      return () => {};
    }

    const unsubscribe = subscribeLatestReadings((readings) => {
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

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center rs-app-bg p-4">
        <div className="rs-card px-8 py-6 text-center">
          <div className="rs-squircle mx-auto flex h-12 w-12 items-center justify-center bg-gradient-to-br from-[#0B0D12] to-[#4C8DF6] text-white shadow-sm">
            <span className="text-base font-bold tracking-tight">RS</span>
          </div>
          <p className="mt-3 text-sm font-semibold text-[#98A2B3]">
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
        return <FoodListPage onOpenScan={() => setActiveTab('scan')} />;
    }
  }

  return (
    <div className="flex min-h-dvh flex-col rs-app-bg">
      <TopBar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-3 pb-28">
        {!user.emailVerified && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-[#3A2A18] px-4 py-2.5 text-xs font-medium text-[#FFB066] shadow-xs">
            <span>
              Please verify your email. Check your inbox for the verification link.
            </span>
            <button
              type="button"
              onClick={() => refreshUser()}
              className="min-h-[44px] cursor-pointer rounded-full bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#F3F5F9] shadow-xs transition hover:brightness-95"
            >
              I verified
            </button>
          </div>
        )}

        {weightPromptVisible && activeTab !== 'scan' && (
          <div className="rs-slide-up mb-3 flex items-center justify-between gap-3 rounded-[22px] bg-[#161922]/95 px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-[#F3F5F9] sm:text-sm">
              Weight changed. Scan the new item?
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setWeightPromptVisible(false);
                  setActiveTab('scan');
                }}
                className="min-h-[44px] cursor-pointer rounded-full bg-[#4C8DF6] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-105"
              >
                Scan
              </button>
              <button
                type="button"
                onClick={() => setWeightPromptVisible(false)}
                aria-label="Dismiss weight prompt"
                className="rs-pill-btn cursor-pointer px-3 py-1.5 text-xs text-[#98A2B3]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {renderPage()}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}
