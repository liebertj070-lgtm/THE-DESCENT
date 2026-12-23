interface IconProps {
  className?: string;
  color?: string;
}

export function IconGlobeReticle({ className = 'w-4 h-4', color = '#35C4E8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth="1.5" />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke={color} strokeWidth="1.5" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" stroke={color} strokeWidth="1.5" />
      <line x1="12" y1="1" x2="12" y2="3.5" stroke={color} strokeWidth="1.5" />
      <line x1="12" y1="20.5" x2="12" y2="23" stroke={color} strokeWidth="1.5" />
      <line x1="1" y1="12" x2="3.5" y2="12" stroke={color} strokeWidth="1.5" />
      <line x1="20.5" y1="12" x2="23" y2="12" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

export function IconWaveform({ className = 'w-4 h-4', color = '#35C4E8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <line x1="3" y1="10" x2="3" y2="14" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="7.5" y1="6.5" x2="7.5" y2="17.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="12" y1="3.5" x2="12" y2="20.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="16.5" y1="7" x2="16.5" y2="17" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="21" y1="10.5" x2="21" y2="13.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function IconOrb({ className = 'w-4 h-4', color = '#35C4E8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3.5" stroke={color} strokeWidth="1.5" />
      <circle cx="12" cy="12" r="1" fill={color} />
    </svg>
  );
}

export function IconChevron({ className = 'w-4 h-4', color = '#35C4E8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <polyline
        points="6 9 12 15 18 9"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconReticleMarker({ className = 'w-5 h-5', color = '#35C4E8' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="6.5" stroke={color} strokeWidth="1.5" />
      <circle cx="12" cy="12" r="1.5" fill={color} />
      <line x1="12" y1="2" x2="12" y2="5.5" stroke={color} strokeWidth="1.5" />
      <line x1="12" y1="18.5" x2="12" y2="22" stroke={color} strokeWidth="1.5" />
      <line x1="2" y1="12" x2="5.5" y2="12" stroke={color} strokeWidth="1.5" />
      <line x1="18.5" y1="12" x2="22" y2="12" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}
