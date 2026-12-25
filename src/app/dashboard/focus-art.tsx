import { useId } from "react";

/**
 * Soft clay-like pictures for the focus block. Every shape goes through one filter that adds
 * light from the upper left and shade at the lower right, so they read as one material.
 */
export type FocusArtKind = "cards" | "mic" | "book" | "calendar";

export function FocusArt({ kind, className }: { kind: FocusArtKind; className?: string }) {
  const id = useId();
  const clay = `url(#${id}clay)`;
  return (
    <svg viewBox="0 0 160 160" fill="none" aria-hidden="true" className={className}>
      <defs>
        <filter id={`${id}clay`} filterUnits="userSpaceOnUse" x="0" y="0" width="160" height="160">
          <feGaussianBlur in="SourceAlpha" stdDeviation="5" result="soft" />
          <feOffset in="soft" dx="-5" dy="-7" result="up" />
          <feComposite in="SourceAlpha" in2="up" operator="out" result="shadeArea" />
          <feFlood floodColor="#0b1f7a" floodOpacity="0.42" />
          <feComposite in2="shadeArea" operator="in" result="shade" />
          <feOffset in="soft" dx="4" dy="6" result="down" />
          <feComposite in="SourceAlpha" in2="down" operator="out" result="lightArea" />
          <feFlood floodColor="#fff" floodOpacity="0.75" />
          <feComposite in2="lightArea" operator="in" result="light" />
          <feGaussianBlur in="SourceAlpha" stdDeviation="6" result="cast" />
          <feOffset in="cast" dy="9" result="castDown" />
          <feFlood floodColor="#06124f" floodOpacity="0.32" />
          <feComposite in2="castDown" operator="in" result="ground" />
          <feMerge>
            <feMergeNode in="ground" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="shade" />
            <feMergeNode in="light" />
          </feMerge>
        </filter>
      </defs>
      {SHAPES[kind](clay)}
    </svg>
  );
}

const SHAPES: Record<FocusArtKind, (clay: string) => React.ReactNode> = {
  cards: (clay) => (
    <>
      <rect
        x="62"
        y="22"
        width="66"
        height="84"
        rx="20"
        fill="#8fb0ff"
        filter={clay}
        transform="rotate(16 95 64)"
      />
      <rect
        x="36"
        y="38"
        width="70"
        height="88"
        rx="22"
        fill="#eef3ff"
        filter={clay}
        transform="rotate(-9 71 82)"
      />
      <path
        d="M54 84l12 12 23-27"
        transform="rotate(-9 71 82)"
        stroke="#2b61f0"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  mic: (clay) => (
    <g transform="rotate(12 80 80)">
      <path
        d="M46 78a34 34 0 0 0 68 0M80 112v20M62 134h36"
        stroke="#aab1c2"
        strokeWidth="11"
        strokeLinecap="round"
        filter={clay}
      />
      <rect x="57" y="22" width="46" height="78" rx="23" fill="#ff6b63" filter={clay} />
    </g>
  ),
  book: (clay) => (
    <g transform="rotate(-8 80 80)">
      <rect x="38" y="34" width="84" height="98" rx="20" fill="#8fb0ff" filter={clay} />
      <rect x="48" y="28" width="76" height="92" rx="18" fill="#eef3ff" filter={clay} />
      <path d="M68 58h36M68 78h22" stroke="#2b61f0" strokeWidth="10" strokeLinecap="round" />
    </g>
  ),
  calendar: (clay) => (
    <g transform="rotate(8 80 80)">
      <rect x="32" y="38" width="96" height="92" rx="26" fill="#eef3ff" filter={clay} />
      <path
        d="M58 30v18M102 30v18"
        stroke="#8fb0ff"
        strokeWidth="12"
        strokeLinecap="round"
        filter={clay}
      />
      <path
        d="M62 90l12 12 25-27"
        stroke="#2b61f0"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  ),
};
