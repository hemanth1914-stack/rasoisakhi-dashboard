import { useEffect, useRef, useState } from 'react';
import TopBar from './components/TopBar.jsx';
import BottomNav from './components/BottomNav.jsx';
import FoodListPage from './pages/FoodListPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import FoodNotePage from './pages/FoodNotePage.jsx';
import FridgeHealthPage from './pages/FridgeHealthPage.jsx';
import { subscribeLatestReadings } from './lib/db.js';

const WEIGHT_CHANGE_THRESHOLD_G = 20;
const WEIGHT_STEADY_MS = 3000;

export default function App() {
  const [activeTab, setActiveTab] = useState('food-list');
  const [weightPromptVisible, setWeightPromptVisible] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  const baselineWeightRef = useRef(null);
  const steadyTimerRef = useRef(null);

  useEffect(() => {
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
  }, []);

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
        return <FoodListPage />;
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-[#8FAECB] to-[#B9D0E3]">
      <TopBar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-3 pb-28">
        {weightPromptVisible && activeTab !== 'scan' && (
          <div className="rs-slide-up mb-3 flex items-center justify-between gap-3 rounded-[22px] bg-[#F4F4F6]/95 px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-[#16181D] sm:text-sm">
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
                className="rs-pill-btn cursor-pointer px-3 py-1.5 text-xs text-[#5B6472]"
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
