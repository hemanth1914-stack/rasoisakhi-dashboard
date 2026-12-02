export default function TopBar() {
  return (
    <header className="sticky top-0 z-20 bg-[#8FAECB] px-4 pt-3 pb-2">
      <div className="mx-auto flex max-w-4xl items-center justify-between rounded-[24px] bg-[#F4F4F6] px-5 py-3 shadow-[0_6px_20px_rgba(20,38,60,0.08)]">
        <div className="flex items-center gap-2.5">
          <div className="rs-squircle flex h-9 w-9 items-center justify-center bg-gradient-to-br from-[#8FAECB] to-[#4C8DF6] text-white shadow-sm">
            <span className="text-sm font-bold tracking-tight">RS</span>
          </div>
          <span className="text-xl font-bold tracking-tight text-[#16181D]">
            Rasoisakhi
          </span>
        </div>
        <span className="rounded-full bg-[#E8E8EB] px-3 py-1 text-xs font-semibold text-[#4A5568]">
          Smart Fridge
        </span>
      </div>
    </header>
  );
}
