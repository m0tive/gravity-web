export function MenuIcon() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      <path d="M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z" fill="currentColor" />
    </svg>
  );
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      <path d="M1 5h3l4-3v12l-4-3H1z" fill="currentColor" />
      <path
        d={muted ? 'M10 5.5l5 5M15 5.5l-5 5' : 'M10.5 5.5q2 2.5 0 5M12.5 3.5q3.5 4.5 0 9'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}
