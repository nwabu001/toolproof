// Toolproof mark: a shield (trust) whose check mark ends in a connector node
// (an agent tool). Pure SVG, so it scales from favicon to slide.

export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="tp-stroke" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5eead4" />
          <stop offset="0.55" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#818cf8" />
        </linearGradient>
        <linearGradient id="tp-fill" x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#13203a" />
          <stop offset="1" stopColor="#0a0f1d" />
        </linearGradient>
      </defs>
      <path d="M32 4.5 L53.5 12.2 V29.5 C53.5 43.6 44.6 53.9 32 59.5 C19.4 53.9 10.5 43.6 10.5 29.5 V12.2 Z" fill="url(#tp-fill)" stroke="url(#tp-stroke)" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M21 32.5 L28.8 40.2 L41.5 26.5" fill="none" stroke="url(#tp-stroke)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="44.2" cy="23.6" r="4.6" fill="#0a0f1d" stroke="#5eead4" strokeWidth="2.6" />
      <circle cx="44.2" cy="23.6" r="1.5" fill="#5eead4" />
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[1.15rem] font-semibold tracking-tight text-white">
        tool<span className="text-brand-300">proof</span>
      </span>
    </span>
  );
}
