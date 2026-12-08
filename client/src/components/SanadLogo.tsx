import { useId } from 'react';

interface SanadLogoProps {
  size?: number;
  showText?: boolean;
  compact?: boolean;
  lightText?: boolean;
}

export function SanadLogo({
  size = 64,
  showText = false,
  compact = false,
  lightText = false
}: SanadLogoProps) {
  const uid = useId().replace(/:/g, '');
  const navyId = `sanadNavy_${uid}`;
  const goldId = `sanadGold_${uid}`;
  const softId = `sanadGoldSoft_${uid}`;

  return (
    <div
      className={`sanad-brand-lockup ${compact ? 'is-compact' : ''} ${lightText ? 'is-light' : ''}`.trim()}
      role="img"
      aria-label="سند سيستم | Sanad System"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="sanad-logo-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={navyId} x1="16" y1="8" x2="112" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1d3b5f" />
            <stop offset="55%" stopColor="#0f233c" />
            <stop offset="100%" stopColor="#081526" />
          </linearGradient>
          <linearGradient id={goldId} x1="20" y1="16" x2="108" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f6df9d" />
            <stop offset="45%" stopColor="#c99a3e" />
            <stop offset="100%" stopColor="#875f1a" />
          </linearGradient>
          <linearGradient id={softId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fae9b8" />
            <stop offset="100%" stopColor="#b58328" />
          </linearGradient>
        </defs>

        {/* Outer Legal Shield */}
        <path
          d="M64 7 L110 23 V61 C110 91 89 111 64 121 C39 111 18 91 18 61 V23 L64 7 Z"
          fill={`url(#${navyId})`}
          stroke={`url(#${goldId})`}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <path
          d="M64 15 L102 28.5 V60.5 C102 85.5 85 102.5 64 111.5 C43 102.5 26 85.5 26 60.5 V28.5 L64 15 Z"
          fill="none"
          stroke={`url(#${goldId})`}
          strokeOpacity="0.45"
          strokeWidth="1.4"
        />

        {/* Scales of Justice */}
        <circle cx="64" cy="28" r="3.6" fill={`url(#${goldId})`} />
        <rect x="61.8" y="32" width="4.4" height="53" rx="2.2" fill={`url(#${goldId})`} />
        <path
          d="M34 41 C45 36 55 36 64 39 C73 36 83 36 94 41 L92.5 44.5 C83 41 73 41 64 43.5 C55 41 45 41 35.5 44.5 Z"
          fill={`url(#${goldId})`}
        />
        <circle cx="37.5" cy="42.5" r="2.3" fill={`url(#${softId})`} />
        <circle cx="90.5" cy="42.5" r="2.3" fill={`url(#${softId})`} />

        {/* Left Pan */}
        <line x1="37.5" y1="44.5" x2="29" y2="69" stroke="#e4c274" strokeWidth="1.5" />
        <line x1="37.5" y1="44.5" x2="37.5" y2="69" stroke="#e4c274" strokeWidth="1.2" />
        <line x1="37.5" y1="44.5" x2="46" y2="69" stroke="#e4c274" strokeWidth="1.5" />
        <path d="M27.5 69 H47.5 C46.5 76.5 42.2 80 37.5 80 C32.8 80 28.5 76.5 27.5 69 Z" fill={`url(#${softId})`} />

        {/* Right Pan */}
        <line x1="90.5" y1="44.5" x2="82" y2="69" stroke="#e4c274" strokeWidth="1.5" />
        <line x1="90.5" y1="44.5" x2="90.5" y2="69" stroke="#e4c274" strokeWidth="1.2" />
        <line x1="90.5" y1="44.5" x2="99" y2="69" stroke="#e4c274" strokeWidth="1.5" />
        <path d="M80.5 69 H100.5 C99.5 76.5 95.2 80 90.5 80 C85.8 80 81.5 76.5 80.5 69 Z" fill={`url(#${softId})`} />

        {/* Base */}
        <path d="M51 85 H77 L81 91 H47 Z" fill={`url(#${goldId})`} />
        <rect x="42" y="91" width="44" height="5.5" rx="2.75" fill={`url(#${softId})`} />
      </svg>

      {showText && (
        <div className="sanad-brand-text">
          <strong className="sanad-brand-ar">سند سيستم</strong>
          <span className="sanad-brand-sep" aria-hidden="true">|</span>
          <span className="sanad-brand-en" dir="ltr">Sanad System</span>
        </div>
      )}
    </div>
  );
}

