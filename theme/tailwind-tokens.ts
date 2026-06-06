/**
 * Tailwind utility class maps for Horizon tokens.
 * Use these when CSS variables aren't enough (e.g. dynamic class composition).
 */

// ─── Surface levels ───
export const surfaceClasses = {
  0: 'bg-transparent border-transparent shadow-none',
  1: 'bg-[var(--bg-surface)] border border-[var(--border-hair)] shadow-md',
  2: 'bg-[var(--bg-elev)] border border-[var(--border-hair)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl',
} as const;

// ─── Text scale utility classes ───
export const textScaleClasses = {
  'display-l': 'text-[56px] leading-[60px] font-semibold',
  'display-m': 'text-[40px] leading-[44px] font-semibold',
  h1: 'text-[28px] leading-[34px] font-semibold',
  h2: 'text-[22px] leading-[28px] font-semibold',
  h3: 'text-[18px] leading-[24px] font-semibold',
  'body-l': 'text-[16px] leading-[24px] font-normal',
  body: 'text-[14px] leading-[20px] font-normal',
  'body-s': 'text-[13px] leading-[18px] font-normal',
  caption: 'text-[12px] leading-[16px] font-medium',
  micro: 'text-[11px] leading-[14px] font-semibold uppercase tracking-[0.08em]',
} as const;

// ─── Accent color classes (bg, text, border, soft bg) ───
export const accentColorClasses = {
  iris: {
    bg: 'bg-[var(--iris)]',
    text: 'text-[var(--iris)]',
    border: 'border-[var(--iris)]',
    soft: 'bg-[var(--iris-soft)]',
  },
  mint: {
    bg: 'bg-[var(--mint)]',
    text: 'text-[var(--mint)]',
    border: 'border-[var(--mint)]',
    soft: 'bg-[var(--mint-soft)]',
  },
  amber: {
    bg: 'bg-[var(--amber)]',
    text: 'text-[var(--amber)]',
    border: 'border-[var(--amber)]',
    soft: 'bg-[var(--amber-soft)]',
  },
  coral: {
    bg: 'bg-[var(--coral)]',
    text: 'text-[var(--coral)]',
    border: 'border-[var(--coral)]',
    soft: 'bg-[var(--coral-soft)]',
  },
  plum: {
    bg: 'bg-[var(--plum)]',
    text: 'text-[var(--plum)]',
    border: 'border-[var(--plum)]',
    soft: 'bg-[var(--plum-soft)]',
  },
} as const;

// ─── Status map for generic components ───
export const statusAccentMap = {
  success: 'mint' as const,
  warning: 'amber' as const,
  error: 'coral' as const,
  info: 'iris' as const,
  ai: 'plum' as const,
} as const;

// ─── Spacing utility map (for JS logic) ───
export const spaceMap = {
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  6: '24px',
  8: '32px',
  12: '48px',
  16: '64px',
} as const;

// ─── Severity → color mapping (for chips, badges, status) ───
export const severityColor: Record<'low' | 'med' | 'high' | 'info' | 'success' | 'warning' | 'error', string> = {
  low: 'text-[var(--mint)]',
  med: 'text-[var(--amber)]',
  high: 'text-[var(--coral)]',
  info: 'text-[var(--iris)]',
  success: 'text-[var(--mint)]',
  warning: 'text-[var(--amber)]',
  error: 'text-[var(--coral)]',
};

export const severityBg: Record<'low' | 'med' | 'high' | 'info' | 'success' | 'warning' | 'error', string> = {
  low: 'bg-[var(--mint-soft)]',
  med: 'bg-[var(--amber-soft)]',
  high: 'bg-[var(--coral-soft)]',
  info: 'bg-[var(--iris-soft)]',
  success: 'bg-[var(--mint-soft)]',
  warning: 'bg-[var(--amber-soft)]',
  error: 'bg-[var(--coral-soft)]',
};

export const severityBorder: Record<'low' | 'med' | 'high' | 'info' | 'success' | 'warning' | 'error', string> = {
  low: 'border-[var(--mint)]',
  med: 'border-[var(--amber)]',
  high: 'border-[var(--coral)]',
  info: 'border-[var(--iris)]',
  success: 'border-[var(--mint)]',
  warning: 'border-[var(--amber)]',
  error: 'border-[var(--coral)]',
};

// ─── Easing & duration token classes ───
export const tokenEase = {
  standard: 'ease-standard',
  emphatic: 'ease-emphatic',
  snappy: 'ease-snappy',
} as const;

export const tokenDuration = {
  fast: 'duration-fast',
  base: 'duration-base',
  slow: 'duration-slow',
  shimmer: 'duration-shimmer',
} as const;

// ─── Radius utility map (for JS logic) ───
export const radiusMap = {
  sm: '6px',
  md: '10px',
  lg: '14px',
  xl: '20px',
  pill: '9999px',
} as const;