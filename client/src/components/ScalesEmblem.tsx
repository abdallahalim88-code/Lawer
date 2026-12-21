import { useId } from 'react';

export function ScalesEmblem({ size = 86 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const goldMainId = `goldMain_${uid}`;
  const goldPanId = `goldPan_${uid}`;
  const darkShieldId = `darkShield_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="شعار الميزان"
      className="scales-emblem-svg"
    >
      <defs>
        <linearGradient id={goldMainId} x1="15" y1="10" x2="105" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e8c77b" />
          <stop offset="45%" stopColor="#b98a38" />
          <stop offset="100%" stopColor="#6f4c16" />
        </linearGradient>
        <linearGradient id={goldPanId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3d997" />
          <stop offset="100%" stopColor="#8d6220" />
        </linearGradient>
        <linearGradient id={darkShieldId} x1="60" y1="8" x2="60" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2c353d" />
          <stop offset="100%" stopColor="#141c24" />
        </linearGradient>
      </defs>

      {/* Subtle Dark Backing Halo like classical emblem */}
      <ellipse cx="60" cy="62" rx="48" ry="44" fill={`url(#${darkShieldId})`} opacity="0.1" />

      {/* Top Finial & Crown */}
      <circle cx="60" cy="14" r="5" fill={`url(#${goldMainId})`} stroke="#4d340d" strokeWidth="1.5" />
      <path d="M56 19 H64 L62 24 H58 Z" fill={`url(#${goldMainId})`} stroke="#4d340d" strokeWidth="1" />

      {/* Central Pillar */}
      <rect x="57.5" y="24" width="5" height="68" rx="2" fill={`url(#${goldMainId})`} stroke="#4d340d" strokeWidth="1.2" />
      <circle cx="60" cy="30" r="4" fill="#e8c77b" stroke="#4d340d" strokeWidth="1.2" />

      {/* Balance Beam */}
      <path
        d="M20 31 C34 26, 48 26, 60 29 C72 26, 86 26, 100 31 L98 35 C86 31, 72 31, 60 34 C48 31, 34 31, 22 35 Z"
        fill={`url(#${goldMainId})`}
        stroke="#4d340d"
        strokeWidth="1.2"
      />
      <circle cx="24" cy="32" r="2.8" fill="#f3d997" stroke="#4d340d" strokeWidth="1" />
      <circle cx="96" cy="32" r="2.8" fill="#f3d997" stroke="#4d340d" strokeWidth="1" />

      {/* Left Pan Chains & Bowl */}
      <line x1="24" y1="35" x2="11" y2="70" stroke="#7c561a" strokeWidth="1.6" />
      <line x1="24" y1="35" x2="24" y2="70" stroke="#7c561a" strokeWidth="1.3" />
      <line x1="24" y1="35" x2="37" y2="70" stroke="#7c561a" strokeWidth="1.6" />
      <path
        d="M9 70 H39 C37.5 80, 31 84, 24 84 C17 84, 10.5 80, 9 70 Z"
        fill={`url(#${goldPanId})`}
        stroke="#4d340d"
        strokeWidth="1.4"
      />
      <ellipse cx="24" cy="70" rx="15" ry="2.2" fill="#f7e4b2" stroke="#4d340d" strokeWidth="1" />

      {/* Right Pan Chains & Bowl */}
      <line x1="96" y1="35" x2="83" y2="70" stroke="#7c561a" strokeWidth="1.6" />
      <line x1="96" y1="35" x2="96" y2="70" stroke="#7c561a" strokeWidth="1.3" />
      <line x1="96" y1="35" x2="109" y2="70" stroke="#7c561a" strokeWidth="1.6" />
      <path
        d="M81 70 H111 C109.5 80, 103 84, 96 84 C89 84, 82.5 80, 81 70 Z"
        fill={`url(#${goldPanId})`}
        stroke="#4d340d"
        strokeWidth="1.4"
      />
      <ellipse cx="96" cy="70" rx="15" ry="2.2" fill="#f7e4b2" stroke="#4d340d" strokeWidth="1" />

      {/* Ornate Pedestal */}
      <path d="M50 92 H70 L74 98 H46 Z" fill={`url(#${goldMainId})`} stroke="#4d340d" strokeWidth="1.3" />
      <rect x="38" y="98" width="44" height="7" rx="3" fill={`url(#${goldMainId})`} stroke="#4d340d" strokeWidth="1.4" />
      <rect x="32" y="105" width="56" height="6" rx="2.5" fill="#4d340d" />
    </svg>
  );
}

