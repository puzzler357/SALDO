/* global React */
// horizon-primitives.jsx — icons, sparkline, kpi, badge, brand glyph

// ── Icons (24x24, stroke 1.5) ─────────────────────────────────
const Icon = ({ name, size = 18, stroke = 1.6, style, className }) => {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round', style, className };
  switch (name) {
    case 'cockpit':   return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="2"/></svg>;
    case 'book':      return <svg {...p}><path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h7M8 11h7M8 15h5"/></svg>;
    case 'invoice':   return <svg {...p}><path d="M6 3h9l3 3v15H6z"/><path d="M9 9h6M9 13h6M9 17h4"/></svg>;
    case 'box':       return <svg {...p}><path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>;
    case 'factory':   return <svg {...p}><path d="M3 21V11l5 3V11l5 3V7l8 4v10z"/><path d="M9 17h2M14 17h2"/></svg>;
    case 'truck':     return <svg {...p}><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/></svg>;
    case 'people':    return <svg {...p}><circle cx="9" cy="9" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5"/><circle cx="17" cy="8" r="2.3"/><path d="M15.5 14.5c2.5.5 4.5 2.2 4.5 4.5"/></svg>;
    case 'wallet':    return <svg {...p}><path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v12a2 2 0 0 0 2 2h15v-5"/><path d="M20 9h-5a2 2 0 0 0 0 4h5z"/></svg>;
    case 'shield':    return <svg {...p}><path d="M12 3l8 3v6c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>;
    case 'project':   return <svg {...p}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 14h4M8 17h7"/></svg>;
    case 'register':  return <svg {...p}><rect x="3" y="3" width="18" height="6" rx="1"/><rect x="3" y="11" width="18" height="10" rx="1"/><path d="M7 15h4M14 15h3M14 18h3"/></svg>;
    case 'chart':     return <svg {...p}><path d="M4 4v16h16"/><path d="M7 14l4-4 3 3 5-6"/></svg>;
    case 'settings':  return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>;
    case 'search':    return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>;
    case 'sparkle':   return <svg {...p}><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M19 14l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>;
    case 'plus':      return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
    case 'check':     return <svg {...p}><path d="m5 12 5 5L20 7"/></svg>;
    case 'x':         return <svg {...p}><path d="M6 6l12 12M18 6 6 18"/></svg>;
    case 'arrow-up':  return <svg {...p}><path d="M12 19V5M5 12l7-7 7 7"/></svg>;
    case 'arrow-down':return <svg {...p}><path d="M12 5v14M5 12l7 7 7-7"/></svg>;
    case 'arrow-right':return <svg {...p}><path d="M5 12h14M13 5l7 7-7 7"/></svg>;
    case 'arrow-up-right': return <svg {...p}><path d="M7 17 17 7M9 7h8v8"/></svg>;
    case 'chevron':   return <svg {...p}><path d="m9 6 6 6-6 6"/></svg>;
    case 'chevron-d': return <svg {...p}><path d="m6 9 6 6 6-6"/></svg>;
    case 'kbd-cmd':   return <svg {...p}><path d="M8 4a2 2 0 1 0-2 2h2v12a2 2 0 1 0 2-2V6h6v12a2 2 0 1 0 2-2h-2V6h2a2 2 0 1 0-2-2v2h-6V4"/></svg>;
    case 'filter':    return <svg {...p}><path d="M3 5h18l-7 9v6l-4-2v-4z"/></svg>;
    case 'menu':      return <svg {...p}><path d="M4 6h16M4 12h16M4 18h16"/></svg>;
    case 'more':      return <svg {...p}><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/></svg>;
    case 'paperclip': return <svg {...p}><path d="M20 12 11 21a5 5 0 1 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 1 1-3-3l8-8"/></svg>;
    case 'bolt':      return <svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>;
    case 'alert':     return <svg {...p}><path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/></svg>;
    case 'info':      return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7h.01"/></svg>;
    case 'user':      return <svg {...p}><circle cx="12" cy="9" r="3.5"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>;
    case 'eye':       return <svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>;
    case 'download':  return <svg {...p}><path d="M12 4v12M6 12l6 6 6-6M4 20h16"/></svg>;
    case 'globe':     return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>;
    case 'mic':       return <svg {...p}><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>;
    case 'history':   return <svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/></svg>;
    case 'lock':      return <svg {...p}><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/></svg>;
    case 'tag':       return <svg {...p}><path d="M20 12 12 20a2 2 0 0 1-3 0L3 14V4h10l7 7a1 1 0 0 1 0 1z"/><circle cx="8" cy="9" r="1"/></svg>;
    default: return <svg {...p}><circle cx="12" cy="12" r="9"/></svg>;
  }
};

// Brand glyph — H stamp
const BrandGlyph = ({ size = 28 }) => (
  <div style={{
    width: size, height: size, borderRadius: size * 0.28,
    background: 'linear-gradient(135deg, var(--text-1) 0%, var(--text-1) 60%, var(--iris) 200%)',
    color: 'var(--bg-surface)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontFamily: '"JetBrains Mono Variable", monospace', fontWeight: 700, fontSize: size * 0.5,
    letterSpacing: '-0.05em',
    boxShadow: '0 1px 0 rgba(255,255,255,.15) inset, 0 6px 14px -6px rgba(91,107,255,.5)',
    flex: '0 0 auto',
  }}>
    <span style={{ marginTop: -1 }}>H</span>
  </div>
);

// Sync orb — animated
const SyncOrb = ({ state = 'online', label }) => {
  const map = {
    online: { color: 'var(--mint)', pulse: true, label: 'Synced · 2 min ago' },
    syncing: { color: 'var(--iris)', pulse: true, label: 'Syncing 3 changes…' },
    offline: { color: 'var(--amber)', pulse: false, label: 'Offline · 3 queued' },
    error: { color: 'var(--coral)', pulse: false, label: 'Sync error' },
  };
  const s = map[state] || map.online;
  return (
    <div className="row-flex gap-2" title={label || s.label} style={{ color: s.color }}>
      <span className={`dot ${s.pulse ? 'dot-pulse' : ''}`} />
      <span className="t-caption" style={{ color: 'var(--text-2)' }}>{label || s.label}</span>
    </div>
  );
};

// Sparkline — animated draw-in
const Sparkline = ({ data, width = 200, height = 44, color = 'var(--iris)', fill, area = true, animate = true, strokeWidth = 1.6 }) => {
  if (!data || !data.length) return null;
  const min = Math.min(...data), max = Math.max(...data);
  const span = max - min || 1;
  const stepX = width / (data.length - 1);
  const pts = data.map((v, i) => [i * stepX, height - ((v - min) / span) * (height - 6) - 3]);
  const d = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const areaD = d + ` L ${width} ${height} L 0 ${height} Z`;
  const gradId = 'spk-' + Math.random().toString(36).slice(2, 8);
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fill || color} stopOpacity="0.22"/>
          <stop offset="100%" stopColor={fill || color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      {area && <path d={areaD} fill={`url(#${gradId})`}/>}
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
        style={animate ? { strokeDasharray: 600, animation: 'hzDraw .9s cubic-bezier(.32,.72,0,1) forwards' } : null}
      />
      <circle cx={last[0]} cy={last[1]} r={3.2} fill={color}/>
      <circle cx={last[0]} cy={last[1]} r={5.5} fill="none" stroke={color} strokeOpacity={.25} strokeWidth={1.2}/>
    </svg>
  );
};

// KpiCard — big numerical with delta + sparkline horizon
const KpiCard = ({ label, value, currency = '€', delta, trend, accent = 'iris', spark }) => {
  const positive = delta != null && delta >= 0;
  const accentVar = `var(--${accent})`;
  return (
    <div className="surface" style={{ padding: '20px 22px 18px', position: 'relative', overflow: 'hidden', minHeight: 168 }}>
      <div className="row-flex gap-2" style={{ justifyContent: 'space-between' }}>
        <span className="t-micro text-3">{label}</span>
        <span className="chip" style={{ background: 'transparent', color: 'var(--text-3)', height: 22, padding: '0 6px' }}>
          <span className="t-micro">90d</span>
        </span>
      </div>
      <div className="row-flex" style={{ marginTop: 14, alignItems: 'baseline', gap: 6 }}>
        <span className="num text-3 t-body-l" style={{ fontWeight: 500 }}>{currency}</span>
        <span className="num t-display-m" style={{ fontWeight: 600 }}>{value}</span>
      </div>
      {delta != null && (
        <div className="row-flex gap-2" style={{ marginTop: 6 }}>
          <span className="chip" style={{
            background: positive ? 'var(--mint-soft)' : 'var(--coral-soft)',
            color: positive ? 'var(--mint)' : 'var(--coral)',
            height: 22, padding: '0 8px',
          }}>
            <Icon name={positive ? 'arrow-up' : 'arrow-down'} size={11} stroke={2}/>
            <span className="num" style={{ fontSize: 12, fontWeight: 600 }}>{positive ? '+' : ''}{delta}%</span>
          </span>
          <span className="t-caption text-3">{trend}</span>
        </div>
      )}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, opacity: .9 }}>
        <Sparkline data={spark} width={320} height={48} color={accentVar} area={true}/>
      </div>
    </div>
  );
};

// SegmentedNumPad cell (used in POS)
const Key = ({ children, big, onClick, accent }) => (
  <button className="focus-ring" onClick={onClick}
    style={{
      height: big ? 88 : 64,
      borderRadius: 14,
      background: accent ? 'var(--iris)' : 'var(--bg-surface)',
      color: accent ? 'white' : 'var(--text-1)',
      border: '1px solid ' + (accent ? 'transparent' : 'var(--border-hair)'),
      fontFamily: '"JetBrains Mono Variable", monospace',
      fontSize: big ? 26 : 22, fontWeight: 600,
      letterSpacing: '-0.02em',
      boxShadow: accent ? '0 8px 18px -10px var(--iris)' : 'var(--shadow-sm)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      transition: 'transform .08s, background .12s',
    }}
  >{children}</button>
);

// Status badge
const Status = ({ kind = 'iris', children, dot = true }) => (
  <span className={`chip chip-${kind}`} style={{ height: 22, padding: '0 8px', fontSize: 12 }}>
    {dot && <span className="dot"/>}
    <span style={{ fontWeight: 600, letterSpacing: '-0.005em' }}>{children}</span>
  </span>
);

// Avatar (initials)
const Avatar = ({ name = 'Аноним', tone = 0, size = 28 }) => {
  const tones = [
    ['#5B6BFF', '#fff'], ['#1FB58A', '#fff'], ['#E29A2C', '#fff'],
    ['#9A6BD9', '#fff'], ['#E5564B', '#fff'], ['#22222B', '#F2F1EE'],
  ];
  const [bg, fg] = tones[tone % tones.length];
  const initials = name.split(/\s+/).slice(0,2).map(s => s[0]).join('').toUpperCase();
  return (
    <div style={{
      width: size, height: size, borderRadius: 999,
      background: bg, color: fg,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.42, fontWeight: 600, letterSpacing: '-0.02em',
      flex: '0 0 auto',
      boxShadow: '0 1px 0 rgba(255,255,255,.2) inset',
    }}>{initials}</div>
  );
};

// Bar
const Bar = ({ pct, color = 'var(--iris)', track = 'var(--bg-sunken)', height = 6 }) => (
  <div style={{ height, background: track, borderRadius: 999, overflow: 'hidden' }}>
    <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999 }}/>
  </div>
);

Object.assign(window, { Icon, BrandGlyph, SyncOrb, Sparkline, KpiCard, Key, Status, Avatar, Bar });
