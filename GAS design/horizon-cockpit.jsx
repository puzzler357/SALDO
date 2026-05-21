/* global React, Icon, BrandGlyph, SyncOrb, Sparkline, KpiCard, Status, Avatar, Bar */
// horizon-cockpit.jsx — main Dashboard ("Cockpit")

const navItems = [
  { id: 'cockpit', icon: 'cockpit', label: 'Cockpit', active: true },
  { id: 'accounting', icon: 'book', label: 'Accounting' },
  { id: 'invoices', icon: 'invoice', label: 'Invoices', badge: 12 },
  { id: 'purchases', icon: 'truck', label: 'Purchases' },
  { id: 'inventory', icon: 'box', label: 'Inventory' },
  { id: 'manufacturing', icon: 'factory', label: 'Mfg' },
  { id: 'contacts', icon: 'people', label: 'Contacts' },
  { id: 'treasury', icon: 'wallet', label: 'Treasury' },
  { id: 'projects', icon: 'project', label: 'Projects' },
  { id: 'reports', icon: 'chart', label: 'Reports' },
  { id: 'pos', icon: 'register', label: 'POS' },
  { id: 'compliance', icon: 'shield', label: 'Compliance', badge: '!' },
];

const NavRail = ({ active = 'cockpit' }) => (
  <div className="stack" style={{ width: 72, borderRight: '1px solid var(--border-hair)', background: 'var(--bg-surface)', alignItems: 'center', padding: '14px 0' }}>
    <div style={{ marginBottom: 16 }}><BrandGlyph size={36}/></div>
    <div className="stack gap-2" style={{ width: '100%', alignItems: 'center', flex: 1 }}>
      {navItems.map(item => {
        const isActive = item.id === active;
        return (
          <button key={item.id} title={item.label} className="focus-ring" style={{
            width: 44, height: 44, borderRadius: 12,
            background: isActive ? 'var(--bg-sunken)' : 'transparent',
            color: isActive ? 'var(--text-1)' : 'var(--text-3)',
            border: isActive ? '1px solid var(--border-hair)' : '1px solid transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            position: 'relative',
            boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
          }}>
            <Icon name={item.icon} size={20}/>
            {item.badge && (
              <span style={{
                position: 'absolute', top: 4, right: 4,
                minWidth: 16, height: 16, borderRadius: 999,
                background: item.badge === '!' ? 'var(--coral)' : 'var(--iris)',
                color: 'white', fontSize: 10, fontWeight: 600,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '0 4px', letterSpacing: 0,
                fontFamily: '"JetBrains Mono Variable", monospace',
              }}>{item.badge}</span>
            )}
            {isActive && <span style={{ position: 'absolute', left: -1, top: 10, bottom: 10, width: 2, borderRadius: 2, background: 'var(--iris)' }}/>}
          </button>
        );
      })}
    </div>
    <div className="stack gap-2" style={{ alignItems: 'center' }}>
      <button className="focus-ring" style={{ width: 44, height: 44, borderRadius: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="settings" size={20}/>
      </button>
      <Avatar name="Иван Петров" tone={0} size={32}/>
    </div>
  </div>
);

const HeaderRail = ({ title = 'Cockpit', subtitle }) => (
  <header style={{
    height: 60, padding: '0 24px',
    borderBottom: '1px solid var(--border-hair)',
    background: 'var(--bg-canvas)',
    display: 'flex', alignItems: 'center', gap: 16, position: 'relative', zIndex: 5,
  }}>
    <div className="stack" style={{ minWidth: 0 }}>
      <div className="row-flex gap-2">
        <span className="t-h3">{title}</span>
        <span className="chip" style={{ height: 22, padding: '0 8px', fontSize: 11, background: 'var(--bg-sunken)' }}>
          <Icon name="globe" size={10}/>
          <span className="num" style={{ fontWeight: 600 }}>EUR · ООО АЛЬФА</span>
          <Icon name="chevron-d" size={10}/>
        </span>
      </div>
      {subtitle && <span className="t-caption text-3" style={{ marginTop: 2 }}>{subtitle}</span>}
    </div>
    <div className="grow"/>
    {/* ⌘K command bar */}
    <button className="focus-ring row-flex gap-3" style={{
      width: 380, height: 36, borderRadius: 10,
      background: 'var(--bg-surface)', border: '1px solid var(--border-hair)',
      padding: '0 12px', color: 'var(--text-3)',
      boxShadow: 'var(--shadow-sm)',
    }}>
      <Icon name="search" size={16}/>
      <span className="t-body-s">Спросить или найти…</span>
      <div className="grow"/>
      <span className="kbd">⌘K</span>
    </button>
    <SyncOrb state="online"/>
    <button className="btn btn-ghost btn-sm" style={{ gap: 6 }}>
      <Icon name="sparkle" size={14} style={{ color: 'var(--plum)' }}/>
      <span style={{ color: 'var(--plum)', fontWeight: 600 }}>Co‑pilot</span>
      <span className="kbd">⌘J</span>
    </button>
    <div className="vr" style={{ height: 24 }}/>
    <button className="btn btn-iris btn-sm">
      <Icon name="plus" size={14} stroke={2.2}/>
      <span>Создать</span>
    </button>
  </header>
);

// Bento cards
const CashflowForecastCard = () => {
  const data = [4.2, 4.4, 4.1, 4.6, 4.8, 4.5, 5.0, 5.2, 5.0, 5.5, 5.4, 5.8, 6.1, 5.9, 6.4, 6.6, 6.5, 6.9, 7.1, 6.8, 7.3, 7.5, 7.6, 7.4, 7.8, 8.1, 8.0, 8.4, 8.6, 8.5];
  return (
    <div className="surface" style={{ padding: '22px 24px', gridColumn: 'span 8', position: 'relative', overflow: 'hidden' }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <div className="stack">
          <span className="t-micro text-3">CASHFLOW · 90‑DAY FORECAST</span>
          <div className="row-flex gap-3" style={{ marginTop: 6, alignItems: 'baseline' }}>
            <span className="num t-h1">€ 8.4M</span>
            <span className="chip chip-mint">
              <Icon name="arrow-up" size={11} stroke={2}/>
              <span className="num" style={{ fontWeight: 600 }}>+18.2%</span>
            </span>
            <span className="t-caption text-3">прогноз vs. факт за тот же период</span>
          </div>
        </div>
        <div className="row-flex gap-2">
          <button className="chip chip-strong"><span className="t-caption">Inflow</span></button>
          <button className="chip"><span className="t-caption">Outflow</span></button>
          <button className="chip"><span className="t-caption">Net</span></button>
        </div>
      </div>

      <div style={{ marginTop: 18, position: 'relative', height: 200 }}>
        {/* grid */}
        <svg width="100%" height="200" style={{ position: 'absolute', inset: 0 }}>
          {[0,1,2,3].map(i => (
            <line key={i} x1="0" y1={i*60+10} x2="100%" y2={i*60+10} stroke="var(--border-hair)" strokeDasharray="2 4" strokeWidth="1"/>
          ))}
        </svg>
        <div style={{ position: 'absolute', left: 0, top: 4 }}>
          <Sparkline data={data} width={760} height={196} color="var(--iris)" area strokeWidth={2}/>
        </div>
        {/* milestone annotations */}
        <div style={{ position: 'absolute', left: '54%', top: 30, padding: '6px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border-hair)', borderRadius: 10, boxShadow: 'var(--shadow-md)' }}>
          <div className="t-micro text-3">14 ИЮН · ЗАРПЛАТА</div>
          <div className="num t-body" style={{ fontWeight: 600 }}>− €420 K</div>
        </div>
        <div style={{ position: 'absolute', left: '78%', top: 6, padding: '6px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border-hair)', borderRadius: 10, boxShadow: 'var(--shadow-md)' }}>
          <div className="row-flex gap-2"><span className="dot" style={{ color: 'var(--plum)' }}/><span className="t-micro" style={{ color: 'var(--plum)' }}>AI · ВОЗМОЖНОЕ ПОПОЛНЕНИЕ</span></div>
          <div className="num t-body" style={{ fontWeight: 600 }}>+ €1.2 M</div>
        </div>
      </div>

      <div className="row-flex" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <div className="row-flex gap-4">
          <div className="row-flex gap-2"><span className="dot" style={{ color: 'var(--iris)' }}/><span className="t-caption text-2">Inflow прогноз</span></div>
          <div className="row-flex gap-2"><span className="dot" style={{ color: 'var(--text-3)' }}/><span className="t-caption text-2">Факт</span></div>
        </div>
        <div className="row-flex gap-3 t-caption text-3">
          <span>20 мая</span><span>5 июня</span><span>20 июня</span><span>5 июля</span><span>20 июля</span>
        </div>
      </div>
    </div>
  );
};

const RiskRadarCard = () => {
  const dims = ['Liquidity', 'Receivables', 'Stock', 'Tax', 'FX', 'Payroll'];
  const vals = [0.9, 0.55, 0.7, 0.85, 0.42, 0.78];
  const cx = 110, cy = 110, r = 80;
  const ptForAxis = (axis, val) => {
    const angle = (Math.PI * 2 / dims.length) * axis - Math.PI / 2;
    return [cx + Math.cos(angle) * r * val, cy + Math.sin(angle) * r * val];
  };
  const ptForGrid = (axis, val) => {
    const angle = (Math.PI * 2 / dims.length) * axis - Math.PI / 2;
    return [cx + Math.cos(angle) * r * val, cy + Math.sin(angle) * r * val];
  };
  const path = vals.map((v, i) => {
    const [x, y] = ptForAxis(i, v);
    return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }).join(' ') + ' Z';

  return (
    <div className="surface" style={{ padding: '22px 24px', gridColumn: 'span 4' }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <span className="t-micro text-3">RISK RADAR</span>
        <span className="chip chip-amber"><span className="dot"/><span style={{ fontWeight: 600 }}>2 ATTN</span></span>
      </div>
      <div style={{ position: 'relative', height: 220, marginTop: 8 }}>
        <svg width="220" height="220" viewBox="0 0 220 220" style={{ margin: '0 auto', display: 'block' }}>
          {/* rings */}
          {[0.25, 0.5, 0.75, 1].map((g, i) => (
            <polygon key={i}
              points={dims.map((_, ax) => ptForGrid(ax, g).join(',')).join(' ')}
              fill="none" stroke="var(--border-hair)" strokeWidth="1"
            />
          ))}
          {/* axes */}
          {dims.map((_, ax) => {
            const [x, y] = ptForGrid(ax, 1);
            return <line key={ax} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border-hair)" strokeWidth="1"/>;
          })}
          <path d={path} fill="var(--iris-soft)" stroke="var(--iris)" strokeWidth="1.6" strokeLinejoin="round"/>
          {vals.map((v, i) => {
            const [x, y] = ptForAxis(i, v);
            return <circle key={i} cx={x} cy={y} r="3" fill="var(--iris)"/>;
          })}
          {dims.map((d, ax) => {
            const [lx, ly] = ptForGrid(ax, 1.2);
            return <text key={d} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle"
              style={{ fontFamily: 'inherit', fontSize: 11, fill: 'var(--text-2)', fontWeight: 500 }}>{d}</text>;
          })}
        </svg>
      </div>
    </div>
  );
};

const TopCounterpartiesCard = () => {
  const rows = [
    { name: 'ООО Северянка', delta: '+€124K', pct: 86, tone: 0 },
    { name: 'Beta Logistics', delta: '+€96K',  pct: 68, tone: 1 },
    { name: 'Atlas Materials', delta: '−€73K', pct: 56, tone: 5, neg: true },
    { name: 'PrintFlow',     delta: '+€51K', pct: 44, tone: 3 },
    { name: 'ИП Сидоров',    delta: '+€38K', pct: 32, tone: 2 },
  ];
  return (
    <div className="surface" style={{ padding: '20px 22px', gridColumn: 'span 4' }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <span className="t-micro text-3">TOP COUNTERPARTIES · 30D</span>
        <Icon name="more" size={16} style={{ color: 'var(--text-3)' }}/>
      </div>
      <div className="stack" style={{ marginTop: 12, gap: 10 }}>
        {rows.map(r => (
          <div key={r.name} className="row-flex gap-3">
            <Avatar name={r.name} tone={r.tone} size={28}/>
            <div className="grow stack">
              <span className="t-body" style={{ fontWeight: 500 }}>{r.name}</span>
              <div style={{ marginTop: 4 }}><Bar pct={r.pct} color={r.neg ? 'var(--coral)' : 'var(--iris)'}/></div>
            </div>
            <span className="num t-body-s" style={{ fontWeight: 600, color: r.neg ? 'var(--coral)' : 'var(--text-1)' }}>{r.delta}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const AIInsightsCard = () => {
  const insights = [
    {
      title: 'Расходы на логистику +37% м/м',
      body: 'Три рейса Atlas Materials выставлены вне рамочного договора. Похоже на сезонный пик, но контракт допускает скидку 8%.',
      cta: 'Открыть документы',
      icon: 'truck',
    },
    {
      title: '4 счёта похожи на дубликаты',
      body: 'Северянка — №2117, 2118, 2119, 2120. Совпадает сумма и НДС, разные даты. 87% вероятность дубля.',
      cta: 'Сверить',
      icon: 'invoice',
    },
    {
      title: 'Прогноз runway: 14.2 мес',
      body: 'Если текущая динамика burn сохранится. Сценарий «найм +3 FTE» сократит до 11.8 мес.',
      cta: 'Сценарии',
      icon: 'bolt',
    },
  ];
  return (
    <div style={{ gridColumn: 'span 8', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
      <div className="row-flex gap-3" style={{ gridColumn: 'span 3', marginBottom: -4 }}>
        <span className="t-micro" style={{ color: 'var(--plum)' }}>AI INSIGHTS · GEMINI</span>
        <div className="grow hair" style={{ height: 1, marginTop: 1 }}/>
        <span className="t-caption text-3">3 of 7</span>
      </div>
      {insights.map((it, i) => (
        <div key={i} className="surface" style={{
          padding: '16px 18px', position: 'relative', overflow: 'hidden',
          background: 'linear-gradient(180deg, var(--bg-surface) 0%, var(--plum-soft) 200%)',
        }}>
          <div className="row-flex gap-2">
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--plum-soft)', color: 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={it.icon} size={14}/>
            </div>
            <span className="t-micro" style={{ color: 'var(--plum)' }}>СИГНАЛ</span>
          </div>
          <div className="t-h3" style={{ marginTop: 12, textWrap: 'pretty' }}>{it.title}</div>
          <div className="t-body-s text-2" style={{ marginTop: 6, textWrap: 'pretty' }}>{it.body}</div>
          <div className="row-flex gap-2" style={{ marginTop: 14 }}>
            <button className="btn btn-secondary btn-sm" style={{ borderColor: 'var(--plum)', color: 'var(--plum)' }}>
              {it.cta}
              <Icon name="arrow-up-right" size={12}/>
            </button>
            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-3)' }}>Отложить</button>
          </div>
        </div>
      ))}
    </div>
  );
};

const JournalTickerCard = () => {
  const rows = [
    { t: '14:22', code: '60.01', who: 'Petrov I.', desc: 'Поступление от Beta Logistics', amt: '+ 96 400.00' },
    { t: '14:18', code: '51', who: 'Auto', desc: 'Списание комиссии банка', amt: '− 412.50', neg: true },
    { t: '13:51', code: '62.02', who: 'Sidorov K.', desc: 'Авансовый счёт Северянке', amt: '+ 124 000.00' },
    { t: '13:40', code: '10', who: 'Auto', desc: 'Оприходование МПЗ · накл. 1188', amt: '+ 36 200.00' },
    { t: '12:09', code: '76', who: 'AI agent', desc: 'Зачёт взаимных требований', amt: '0.00', flag: true },
  ];
  return (
    <div className="surface" style={{ padding: '20px 22px', gridColumn: 'span 4' }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <span className="t-micro text-3">JOURNAL · LIVE</span>
        <span className="dot dot-pulse" style={{ color: 'var(--mint)' }}/>
      </div>
      <div className="stack" style={{ marginTop: 12, gap: 0 }}>
        {rows.map((r, i) => (
          <div key={i} className="row-flex gap-3 row" style={{ padding: '8px 0', borderBottom: i < rows.length - 1 ? '1px solid var(--border-hair)' : 'none' }}>
            <span className="num t-caption text-3" style={{ width: 36 }}>{r.t}</span>
            <span className="num chip" style={{ height: 20, padding: '0 6px', fontSize: 11, fontWeight: 600 }}>{r.code}</span>
            <div className="grow stack" style={{ minWidth: 0 }}>
              <span className="t-body-s truncate" style={{ fontWeight: 500 }}>{r.desc}</span>
              <span className="t-caption text-3">{r.who}{r.flag && <span style={{ color: 'var(--plum)', marginLeft: 6 }}>· AI</span>}</span>
            </div>
            <span className="num t-body-s" style={{ fontWeight: 600, color: r.neg ? 'var(--coral)' : (r.amt === '0.00' ? 'var(--text-3)' : 'var(--text-1)') }}>{r.amt}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const TasksDock = () => {
  const tasks = [
    { kind: 'iris', icon: 'check', title: 'Закрыть период · май', meta: '17 проводок ждут утверждения' },
    { kind: 'amber', icon: 'alert', title: '3 расхождения на складе', meta: 'Inventory · ревизия от 18 мая' },
    { kind: 'mint', icon: 'wallet', title: '4 платежа к оплате', meta: 'Срок до 22 мая · €482 K' },
    { kind: 'plum', icon: 'sparkle', title: 'AI: разметить 28 квитанций', meta: 'OCR готов, нужна валидация' },
  ];
  return (
    <div className="row-flex gap-3" style={{ padding: '12px 24px', borderTop: '1px solid var(--border-hair)', background: 'var(--bg-canvas)' }}>
      <span className="t-micro text-3" style={{ marginRight: 4 }}>TASKS</span>
      {tasks.map((t, i) => (
        <div key={i} className="row-flex gap-2" style={{
          padding: '7px 12px 7px 8px', borderRadius: 10,
          background: 'var(--bg-surface)', border: '1px solid var(--border-hair)',
          boxShadow: 'var(--shadow-sm)',
        }}>
          <div style={{ width: 22, height: 22, borderRadius: 6, background: `var(--${t.kind}-soft)`, color: `var(--${t.kind})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={t.icon} size={12} stroke={2}/>
          </div>
          <div className="stack" style={{ lineHeight: 1.1 }}>
            <span className="t-body-s" style={{ fontWeight: 600 }}>{t.title}</span>
            <span className="t-caption text-3" style={{ marginTop: 2 }}>{t.meta}</span>
          </div>
        </div>
      ))}
      <div className="grow"/>
      <button className="btn btn-ghost btn-sm"><span>Все 11 задач</span><Icon name="arrow-right" size={12}/></button>
    </div>
  );
};

const Cockpit = ({ theme = 'light' }) => {
  return (
    <div className="hz" data-theme={theme} style={{ width: '100%', height: '100%', display: 'flex', overflow: 'hidden' }}>
      <NavRail active="cockpit"/>
      <div className="stack grow" style={{ minWidth: 0 }}>
        <HeaderRail title="Cockpit" subtitle="вт, 19 мая 2026 · период: май"/>
        <div className="grow" style={{ overflow: 'auto', padding: '20px 24px' }}>
          {/* KPI row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 12 }}>
            <KpiCard label="CASH POSITION" value="6.84M" delta={12.4} trend="vs. 30 дн назад" accent="iris"
              spark={[5.8,5.9,6.0,5.7,5.9,6.1,6.2,6.0,6.3,6.5,6.4,6.6,6.7,6.5,6.8,6.84]}/>
            <KpiCard label="AR · DSO 28d" value="2.31M" delta={-4.1} trend="DSO снижается, хорошо" accent="mint"
              spark={[2.6,2.55,2.5,2.5,2.45,2.4,2.42,2.38,2.36,2.35,2.32,2.34,2.31]}/>
            <KpiCard label="AP · DPO 42d" value="1.78M" delta={6.8} trend="растёт, в норме" accent="amber"
              spark={[1.5,1.55,1.6,1.62,1.66,1.7,1.71,1.74,1.76,1.78]}/>
            <KpiCard label="RUNWAY" value="14.2" currency="мес" delta={2.1} trend="+0.3 мес за неделю" accent="plum"
              spark={[12.8,13.0,13.2,13.5,13.6,13.8,14.0,14.1,14.2]}/>
          </div>
          {/* bento */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 12 }}>
            <CashflowForecastCard/>
            <RiskRadarCard/>
            <AIInsightsCard/>
            <JournalTickerCard/>
          </div>
        </div>
        <TasksDock/>
      </div>
    </div>
  );
};

Object.assign(window, { Cockpit, NavRail, HeaderRail });
