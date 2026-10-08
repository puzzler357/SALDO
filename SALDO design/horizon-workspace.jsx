/* global React, Icon, BrandGlyph, SyncOrb, Sparkline, Status, Avatar, Bar, NavRail, HeaderRail */
// horizon-workspace.jsx — Invoices module workspace + auxiliary screens

// ── Module Workspace (Invoices) ───────────────────────────────
const invoiceList = [
  { num: 'INV‑2026‑0418', co: 'ООО Северянка', amt: '124 000.00', cur: '€', due: '24 мая', state: 'overdue', tone: 0, days: '+3 дн' },
  { num: 'INV‑2026‑0417', co: 'Beta Logistics GmbH', amt: '96 400.00', cur: '€', due: '28 мая', state: 'sent', tone: 1, days: '5 дн' },
  { num: 'INV‑2026‑0416', co: 'Atlas Materials', amt: '212 600.00', cur: '€', due: '02 июн', state: 'draft', tone: 5 },
  { num: 'INV‑2026‑0415', co: 'PrintFlow', amt: '51 400.00', cur: '€', due: '06 июн', state: 'paid', tone: 3 },
  { num: 'INV‑2026‑0414', co: 'ИП Сидоров К.', amt: '38 200.00', cur: '€', due: '10 июн', state: 'sent', tone: 2 },
  { num: 'INV‑2026‑0413', co: 'Helix Studio', amt: '17 800.00', cur: '€', due: '14 июн', state: 'paid', tone: 4 },
  { num: 'INV‑2026‑0412', co: 'Northwind GmbH', amt: '402 000.00', cur: '€', due: '20 июн', state: 'sent', tone: 0 },
  { num: 'INV‑2026‑0411', co: 'KORONA Trade', amt: '8 740.00', cur: '€', due: '23 июн', state: 'paid', tone: 1 },
];

const stateConfig = {
  overdue: { kind: 'coral', label: 'Просрочен' },
  sent:    { kind: 'iris',  label: 'Отправлен' },
  draft:   { kind: 'amber', label: 'Черновик' },
  paid:    { kind: 'mint',  label: 'Оплачен' },
};

const EntityList = ({ active = 0 }) => (
  <aside className="stack" style={{
    width: 340, borderRight: '1px solid var(--border-hair)',
    background: 'var(--bg-surface)', minWidth: 0,
  }}>
    {/* header */}
    <div style={{ padding: '14px 16px 12px', borderBottom: '1px solid var(--border-hair)' }}>
      <div className="row-flex gap-2" style={{ justifyContent: 'space-between' }}>
        <div className="row-flex gap-2">
          <span className="t-h3">Счета</span>
          <span className="chip" style={{ height: 22, padding: '0 8px', fontSize: 11 }}>
            <span className="num" style={{ fontWeight: 600 }}>148</span>
          </span>
        </div>
        <button className="btn btn-icon btn-sm btn-secondary"><Icon name="plus" size={14} stroke={2.2}/></button>
      </div>
      <div className="row-flex gap-2" style={{ marginTop: 10, background: 'var(--bg-sunken)', borderRadius: 10, padding: '6px 10px' }}>
        <Icon name="search" size={14} style={{ color: 'var(--text-3)' }}/>
        <input placeholder="Найти счёт, контрагент, сумма…" className="grow t-body-s" style={{ background: 'transparent', height: 22 }}/>
        <span className="kbd">/</span>
      </div>
      {/* chip filters */}
      <div className="row-flex gap-2" style={{ marginTop: 10, overflowX: 'auto' }}>
        <button className="chip chip-strong"><span style={{ fontWeight: 600 }}>Все</span><span className="num text-3" style={{ marginLeft: 4 }}>148</span></button>
        <button className="chip"><span className="dot" style={{ color: 'var(--amber)' }}/><span>Черновик</span><span className="num text-3" style={{ marginLeft: 4 }}>12</span></button>
        <button className="chip"><span className="dot" style={{ color: 'var(--iris)' }}/><span>Отправлен</span><span className="num text-3" style={{ marginLeft: 4 }}>86</span></button>
        <button className="chip"><span className="dot" style={{ color: 'var(--coral)' }}/><span>Просрочен</span><span className="num" style={{ marginLeft: 4, fontWeight: 600, color: 'var(--coral)' }}>4</span></button>
      </div>
    </div>

    {/* density toggle row */}
    <div className="row-flex" style={{ padding: '8px 16px', justifyContent: 'space-between' }}>
      <span className="t-caption text-3">8 видимы · сорт: дата</span>
      <div className="row-flex gap-1">
        <button className="btn btn-icon btn-sm btn-ghost"><Icon name="filter" size={14}/></button>
        <button className="btn btn-icon btn-sm btn-ghost"><Icon name="more" size={14}/></button>
      </div>
    </div>

    {/* list */}
    <div className="stack grow" style={{ overflow: 'auto' }}>
      {invoiceList.map((it, i) => {
        const isActive = i === active;
        const cfg = stateConfig[it.state];
        return (
          <button key={it.num} className="row" style={{
            padding: '12px 16px',
            background: isActive ? 'var(--bg-sunken)' : 'transparent',
            borderLeft: '2px solid ' + (isActive ? 'var(--iris)' : 'transparent'),
            textAlign: 'left',
            display: 'flex', flexDirection: 'column', gap: 6,
            position: 'relative',
            cursor: 'pointer',
          }}>
            <div className="row-flex gap-3" style={{ width: '100%' }}>
              <Avatar name={it.co} tone={it.tone} size={32}/>
              <div className="grow stack" style={{ minWidth: 0 }}>
                <div className="row-flex" style={{ justifyContent: 'space-between' }}>
                  <span className="num t-caption text-3">{it.num}</span>
                  <span className="num t-body-s" style={{ fontWeight: 600 }}>{it.cur} {it.amt}</span>
                </div>
                <span className="t-body-s truncate" style={{ fontWeight: 500, marginTop: 2 }}>{it.co}</span>
              </div>
            </div>
            <div className="row-flex gap-2" style={{ paddingLeft: 44 }}>
              <Status kind={cfg.kind}>{cfg.label}</Status>
              <span className="t-caption text-3">срок · {it.due}</span>
              {it.days && it.state === 'overdue' && <span className="t-caption" style={{ color: 'var(--coral)', fontWeight: 600 }}>{it.days}</span>}
            </div>
          </button>
        );
      })}
    </div>
  </aside>
);

const DetailCanvas = () => {
  const lines = [
    { sku: 'SRV‑042', desc: 'Разработка модуля Treasury · 80ч', qty: '80.00', price: '1 200.00', tax: '20%', total: '96 000.00' },
    { sku: 'SRV‑017', desc: 'Поддержка POS · май 2026', qty: '1.00', price: '18 400.00', tax: '20%', total: '18 400.00' },
    { sku: 'GOO‑201', desc: 'Лицензии SALDO Enterprise · 5 шт', qty: '5.00', price: '1 920.00', tax: '20%', total: '9 600.00' },
  ];
  return (
    <main className="grow stack" style={{ minWidth: 0, background: 'var(--bg-canvas)' }}>
      {/* breadcrumb / actions */}
      <div className="row-flex gap-3" style={{ padding: '14px 24px', borderBottom: '1px solid var(--border-hair)' }}>
        <span className="t-caption text-3">Счета</span>
        <Icon name="chevron" size={12} style={{ color: 'var(--text-3)' }}/>
        <span className="num t-caption" style={{ fontWeight: 600 }}>INV‑2026‑0418</span>
        <Status kind="coral">Просрочен · +3 дн</Status>
        <div className="grow"/>
        <button className="btn btn-ghost btn-sm"><Icon name="history" size={14}/><span>История</span></button>
        <button className="btn btn-ghost btn-sm"><Icon name="download" size={14}/><span>PDF</span></button>
        <button className="btn btn-secondary btn-sm"><Icon name="paperclip" size={14}/><span>Действия</span><Icon name="chevron-d" size={12}/></button>
        <button className="btn btn-iris btn-sm"><Icon name="check" size={14} stroke={2.2}/><span>Утвердить · напомнить</span></button>
      </div>

      <div className="grow" style={{ overflow: 'auto', padding: '24px 28px 28px' }}>
        {/* document header */}
        <div className="row-flex" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="stack" style={{ gap: 8 }}>
            <span className="t-micro text-3">СЧЁТ НА ОПЛАТУ · ОРИГИНАЛ</span>
            <div className="row-flex gap-3" style={{ alignItems: 'baseline' }}>
              <span className="num t-display-m" style={{ fontWeight: 600 }}>INV‑2026‑0418</span>
              <span className="t-body text-2">от 12 мая 2026</span>
            </div>
            <div className="row-flex gap-3">
              <span className="t-body-s text-2">Получатель</span>
              <span className="t-body-s" style={{ fontWeight: 500 }}>ООО Северянка</span>
              <span className="vr"/>
              <span className="t-body-s text-2">ИНН</span>
              <span className="num t-body-s" style={{ fontWeight: 500 }}>7707 084 877</span>
            </div>
          </div>
          <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
            <span className="t-micro text-3">К ОПЛАТЕ</span>
            <div className="row-flex gap-2" style={{ alignItems: 'baseline' }}>
              <span className="num text-3 t-body-l">€</span>
              <span className="num t-display-l" style={{ fontWeight: 600 }}>124 000.00</span>
            </div>
            <span className="t-caption text-3">в т.ч. НДС 20% · 20 666.67</span>
          </div>
        </div>

        {/* lines table */}
        <div className="surface" style={{ marginTop: 22, padding: 0, overflow: 'hidden' }}>
          <div className="row-flex" style={{ padding: '10px 16px', background: 'var(--bg-sunken)', borderBottom: '1px solid var(--border-hair)' }}>
            <span className="t-micro text-3" style={{ width: 90 }}>АРТИКУЛ</span>
            <span className="t-micro text-3" style={{ flex: 1 }}>ОПИСАНИЕ</span>
            <span className="t-micro text-3 num" style={{ width: 80, textAlign: 'right' }}>КОЛ‑ВО</span>
            <span className="t-micro text-3 num" style={{ width: 110, textAlign: 'right' }}>ЦЕНА</span>
            <span className="t-micro text-3 num" style={{ width: 60, textAlign: 'right' }}>НДС</span>
            <span className="t-micro text-3 num" style={{ width: 130, textAlign: 'right' }}>СУММА</span>
          </div>
          {lines.map((l, i) => (
            <div key={i} className="row row-flex" style={{ padding: '14px 16px', borderBottom: i < lines.length - 1 ? '1px solid var(--border-hair)' : 'none' }}>
              <span className="num t-body-s text-2" style={{ width: 90, fontWeight: 500 }}>{l.sku}</span>
              <span className="t-body" style={{ flex: 1, fontWeight: 500 }}>{l.desc}</span>
              <span className="num t-body" style={{ width: 80, textAlign: 'right' }}>{l.qty}</span>
              <span className="num t-body" style={{ width: 110, textAlign: 'right' }}>{l.price}</span>
              <span className="num t-body text-2" style={{ width: 60, textAlign: 'right' }}>{l.tax}</span>
              <span className="num t-body" style={{ width: 130, textAlign: 'right', fontWeight: 600 }}>{l.total}</span>
            </div>
          ))}
          {/* totals row */}
          <div className="stack" style={{ padding: '16px 16px 18px', background: 'var(--bg-sunken)' }}>
            <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 80 }}>
              <span className="t-body-s text-2">Без НДС</span>
              <span className="num t-body" style={{ width: 130, textAlign: 'right' }}>103 333.33</span>
            </div>
            <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 80, marginTop: 4 }}>
              <span className="t-body-s text-2">НДС 20%</span>
              <span className="num t-body" style={{ width: 130, textAlign: 'right' }}>20 666.67</span>
            </div>
            <div className="hr" style={{ marginTop: 10, marginBottom: 10 }}/>
            <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 80 }}>
              <span className="t-body" style={{ fontWeight: 600 }}>Итого к оплате</span>
              <span className="num t-h3" style={{ width: 130, textAlign: 'right', fontWeight: 600 }}>€ 124 000.00</span>
            </div>
          </div>
        </div>

        {/* timeline */}
        <div className="row-flex gap-4" style={{ marginTop: 22, alignItems: 'stretch' }}>
          <div className="surface grow" style={{ padding: 18 }}>
            <span className="t-micro text-3">ХРОНОЛОГИЯ</span>
            <div className="stack" style={{ marginTop: 12, gap: 14 }}>
              {[
                { dot: 'mint', t: '12 мая · 11:04', who: 'И. Петров', act: 'Создан и отправлен по email' },
                { dot: 'mint', t: '12 мая · 11:09', who: 'Система', act: 'Доставлен · отметка «прочитано»' },
                { dot: 'iris', t: '17 мая · 09:21', who: 'AI agent', act: 'Напоминание отправлено автоматически' },
                { dot: 'coral', t: '24 мая · 23:59', who: 'Срок', act: 'Просрочен · просрочка 3 дня' },
              ].map((row, i) => (
                <div key={i} className="row-flex gap-3">
                  <div style={{ width: 10, height: 10, borderRadius: 999, background: `var(--${row.dot})`, flex: '0 0 auto', marginTop: 4 }}/>
                  <div className="stack" style={{ lineHeight: 1.3 }}>
                    <span className="num t-caption text-3">{row.t} · {row.who}</span>
                    <span className="t-body-s" style={{ fontWeight: 500 }}>{row.act}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};

const InspectorPanel = () => (
  <aside className="stack" style={{
    width: 320, borderLeft: '1px solid var(--border-hair)',
    background: 'var(--bg-surface)', padding: '18px 18px 22px', overflow: 'auto', flex: '0 0 320px',
  }}>
    <div className="row-flex" style={{ justifyContent: 'space-between' }}>
      <span className="t-micro text-3">INSPECTOR</span>
      <button className="btn btn-icon btn-sm btn-ghost"><Icon name="x" size={14}/></button>
    </div>

    {/* Co-pilot intro */}
    <div className="surface" style={{ marginTop: 14, padding: 14, background: 'linear-gradient(180deg, var(--bg-surface) 0%, var(--plum-soft) 220%)' }}>
      <div className="row-flex gap-2">
        <div style={{ width: 22, height: 22, borderRadius: 6, background: 'var(--plum-soft)', color: 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sparkle" size={12}/>
        </div>
        <span className="t-micro" style={{ color: 'var(--plum)' }}>CO‑PILOT</span>
      </div>
      <div className="t-body-s" style={{ marginTop: 10, fontWeight: 500, textWrap: 'pretty' }}>
        Северянка задерживает на 2.4 дн в среднем. Рекомендую второе напоминание + предложить рассрочку 50/50 · 14 дн.
      </div>
      <div className="row-flex gap-2" style={{ marginTop: 10 }}>
        <button className="btn btn-sm" style={{ background: 'var(--plum)', color: 'white', height: 28, padding: '0 10px' }}>Применить</button>
        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-3)' }}>Объяснить</button>
      </div>
    </div>

    {/* metadata */}
    <div style={{ marginTop: 18 }}>
      <span className="t-micro text-3">МЕТАДАННЫЕ</span>
      <div className="stack" style={{ marginTop: 10, gap: 10 }}>
        {[
          ['Период', 'Май 2026'],
          ['Счёт учёта', '62.01 · Расчёты с покупателями'],
          ['Договор', 'СВ‑2025/14 от 04.11.2025'],
          ['Менеджер', 'Иван Петров'],
          ['Валюта', 'EUR · курс 96.42'],
          ['Источник', 'Импорт из 1C · 12 мая'],
        ].map(([k, v]) => (
          <div key={k} className="row-flex gap-3">
            <span className="t-caption text-3" style={{ width: 110 }}>{k}</span>
            <span className="t-body-s grow truncate" style={{ fontWeight: 500 }}>{v}</span>
          </div>
        ))}
      </div>
    </div>

    {/* attachments */}
    <div style={{ marginTop: 22 }}>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <span className="t-micro text-3">ВЛОЖЕНИЯ · 3</span>
        <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-3)' }}><Icon name="plus" size={12}/></button>
      </div>
      <div className="stack" style={{ marginTop: 10, gap: 8 }}>
        {[
          { n: 'INV‑2026‑0418.pdf', s: '142 КБ' },
          { n: 'Договор СВ‑2025/14.pdf', s: '486 КБ' },
          { n: 'Акт сверки май.xlsx', s: '38 КБ' },
        ].map(f => (
          <div key={f.n} className="row-flex gap-2 row" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-sunken)' }}>
            <div style={{ width: 28, height: 32, borderRadius: 4, background: 'var(--bg-surface)', border: '1px solid var(--border-hair)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="paperclip" size={12} style={{ color: 'var(--text-3)' }}/>
            </div>
            <div className="grow stack" style={{ minWidth: 0 }}>
              <span className="t-body-s truncate" style={{ fontWeight: 500 }}>{f.n}</span>
              <span className="t-caption text-3">{f.s}</span>
            </div>
          </div>
        ))}
      </div>
    </div>

    {/* audit trail */}
    <div style={{ marginTop: 22 }}>
      <span className="t-micro text-3">АУДИТ‑СЛЕД</span>
      <div className="stack" style={{ marginTop: 8, gap: 6 }}>
        {[
          'Подписан хэшем SHA‑256',
          'Защищён от изменений · LOCK',
          'Соответствие IFRS 15 · OK',
        ].map(t => (
          <div key={t} className="row-flex gap-2">
            <Icon name="lock" size={12} style={{ color: 'var(--mint)' }}/>
            <span className="t-caption text-2">{t}</span>
          </div>
        ))}
      </div>
    </div>
  </aside>
);

const Workspace = ({ theme = 'light' }) => (
  <div className="hz" data-theme={theme} style={{ width: '100%', height: '100%', display: 'flex', overflow: 'hidden' }}>
    <NavRail active="invoices"/>
    <div className="stack grow" style={{ minWidth: 0 }}>
      <HeaderRail title="Invoices" subtitle="148 активных · 12 черновиков · 4 просрочены"/>
      <div className="row-flex grow" style={{ alignItems: 'stretch', minHeight: 0 }}>
        <EntityList active={0}/>
        <DetailCanvas/>
        <InspectorPanel/>
      </div>
    </div>
  </div>
);

// ── Command Palette overlay (over Cockpit) ────────────────────
const CommandPaletteOverlay = ({ theme = 'light' }) => {
  return (
    <div className="hz" data-theme={theme} style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
      {/* dimmed background hint */}
      <div style={{ position: 'absolute', inset: 0, background: 'var(--bg-canvas)', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, filter: 'blur(2px) saturate(80%) brightness(0.85)', opacity: .55, transform: 'scale(1.02)' }}>
          <Cockpit theme={theme}/>
        </div>
        <div style={{ position: 'absolute', inset: 0, background: theme === 'dark' ? 'rgba(11,11,15,.55)' : 'rgba(247,247,244,.45)' }}/>
      </div>

      {/* palette */}
      <div style={{
        position: 'absolute', left: '50%', top: 110, transform: 'translateX(-50%)',
        width: 720, zIndex: 10,
      }}>
        <div className="glass" style={{ padding: 0, overflow: 'hidden' }}>
          {/* input */}
          <div className="row-flex gap-3" style={{ padding: '18px 22px', borderBottom: '1px solid var(--border-hair)' }}>
            <Icon name="search" size={20} style={{ color: 'var(--text-3)' }}/>
            <input
              defaultValue="неоплаченные счета от Северянки за май"
              className="grow"
              style={{ height: 32, fontSize: 17, fontWeight: 500, letterSpacing: '-0.012em' }}
            />
            <span className="chip chip-plum" style={{ height: 24 }}>
              <Icon name="sparkle" size={11}/>
              <span style={{ fontWeight: 600 }}>Gemini</span>
            </span>
            <span className="kbd">ESC</span>
          </div>

          {/* AI suggestion section */}
          <div style={{ padding: '14px 22px 6px' }}>
            <div className="row-flex" style={{ justifyContent: 'space-between' }}>
              <span className="t-micro" style={{ color: 'var(--plum)' }}>AI · СОВПАДЕНИЯ</span>
              <span className="t-caption text-3">3 действия предложено</span>
            </div>
            <div className="stack" style={{ marginTop: 10, gap: 4 }}>
              <div className="row-flex gap-3" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--plum-soft)' }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--plum)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="bolt" size={14}/>
                </div>
                <div className="grow stack">
                  <span className="t-body" style={{ fontWeight: 600 }}>Показать счета Северянки · статус ≠ оплачен · период май</span>
                  <span className="t-caption text-2">3 счёта · €182 400.00 · 1 просрочен</span>
                </div>
                <span className="kbd">↵</span>
              </div>
              <div className="row-flex gap-3" style={{ padding: '10px 12px', borderRadius: 10 }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--plum-soft)', color: 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="sparkle" size={14}/>
                </div>
                <div className="grow stack">
                  <span className="t-body" style={{ fontWeight: 500 }}>Сгенерировать письмо‑напоминание · подпись «И. Петров»</span>
                  <span className="t-caption text-3">черновик в текущей вкладке</span>
                </div>
                <span className="kbd">⌘↵</span>
              </div>
              <div className="row-flex gap-3" style={{ padding: '10px 12px', borderRadius: 10 }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--plum-soft)', color: 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="chart" size={14}/>
                </div>
                <div className="grow stack">
                  <span className="t-body" style={{ fontWeight: 500 }}>Аналитика просрочки по Северянке · 6 месяцев</span>
                  <span className="t-caption text-3">в Reports → DSO Analysis</span>
                </div>
                <span className="kbd">⇧↵</span>
              </div>
            </div>
          </div>

          {/* recent + pages */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: '1px solid var(--border-hair)' }}>
            <div style={{ padding: '12px 22px', borderRight: '1px solid var(--border-hair)' }}>
              <span className="t-micro text-3">НЕДАВНЕЕ</span>
              <div className="stack" style={{ marginTop: 8, gap: 2 }}>
                {[
                  ['invoice', 'INV‑2026‑0418 · Северянка'],
                  ['truck', 'Поступление · накл. 1188'],
                  ['chart', 'Отчёт P&L · май 2026'],
                ].map(([ic, l]) => (
                  <div key={l} className="row-flex gap-2 row" style={{ padding: '8px 10px', borderRadius: 8 }}>
                    <Icon name={ic} size={14} style={{ color: 'var(--text-3)' }}/>
                    <span className="t-body-s truncate">{l}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ padding: '12px 22px' }}>
              <span className="t-micro text-3">ПЕРЕЙТИ К…</span>
              <div className="stack" style={{ marginTop: 8, gap: 2 }}>
                {[
                  ['book', 'Главная книга'],
                  ['register', 'POS · Касса №2'],
                  ['settings', 'Настройки · Налоги'],
                ].map(([ic, l]) => (
                  <div key={l} className="row-flex gap-2 row" style={{ padding: '8px 10px', borderRadius: 8 }}>
                    <Icon name={ic} size={14} style={{ color: 'var(--text-3)' }}/>
                    <span className="t-body-s truncate">{l}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* footer */}
          <div className="row-flex" style={{ padding: '10px 22px', background: 'var(--bg-sunken)', borderTop: '1px solid var(--border-hair)', justifyContent: 'space-between' }}>
            <div className="row-flex gap-3 t-caption text-3">
              <div className="row-flex gap-2"><span className="kbd">↑</span><span className="kbd">↓</span><span>навигация</span></div>
              <div className="row-flex gap-2"><span className="kbd">↵</span><span>открыть</span></div>
              <div className="row-flex gap-2"><span className="kbd">⌘↵</span><span>в новой панели</span></div>
            </div>
            <div className="row-flex gap-2 t-caption" style={{ color: 'var(--plum)' }}>
              <Icon name="mic" size={12}/><span>голосовой ввод</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ── POS — full‑screen dark ────────────────────────────────────
const POSScreen = () => {
  const products = [
    { n: 'Капучино 250мл', p: '180', tone: 'amber', sku: 'CF‑01' },
    { n: 'Латте 300мл', p: '220', tone: 'amber', sku: 'CF‑02' },
    { n: 'Эспрессо', p: '120', tone: 'amber', sku: 'CF‑03' },
    { n: 'Раф ванильный', p: '260', tone: 'amber', sku: 'CF‑04' },
    { n: 'Круассан', p: '160', tone: 'plum', sku: 'BK‑01' },
    { n: 'Чизкейк', p: '320', tone: 'plum', sku: 'BK‑02' },
    { n: 'Эклер шоколад', p: '180', tone: 'plum', sku: 'BK‑03' },
    { n: 'Тарт лимонный', p: '290', tone: 'plum', sku: 'BK‑04' },
    { n: 'Сэндвич ростбиф', p: '420', tone: 'mint', sku: 'SN‑01' },
    { n: 'Боул киноа', p: '480', tone: 'mint', sku: 'SN‑02' },
    { n: 'Салат Цезарь', p: '460', tone: 'mint', sku: 'SN‑03' },
    { n: 'Суп тыквенный', p: '320', tone: 'mint', sku: 'SN‑04' },
  ];
  const cart = [
    { n: 'Капучино 250мл', q: 2, p: '180', t: '360' },
    { n: 'Круассан', q: 3, p: '160', t: '480' },
    { n: 'Боул киноа', q: 1, p: '480', t: '480' },
  ];

  return (
    <div className="hz" data-theme="dark" style={{ width: '100%', height: '100%', display: 'flex', overflow: 'hidden', background: 'var(--bg-canvas)' }}>
      {/* product wall */}
      <div className="stack grow" style={{ minWidth: 0 }}>
        {/* topbar */}
        <div className="row-flex" style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-hair)', gap: 12 }}>
          <BrandGlyph size={32}/>
          <div className="stack">
            <span className="t-h3">POS · Касса №2</span>
            <span className="t-caption text-3">Смена открыта 08:14 · Иван П.</span>
          </div>
          <div className="grow"/>
          <div className="row-flex gap-2 chip chip-mint" style={{ height: 28, padding: '0 12px' }}>
            <span className="dot dot-pulse"/>
            <span style={{ fontWeight: 600 }}>ОНЛАЙН · ФД готов</span>
          </div>
          <button className="btn btn-secondary btn-sm"><Icon name="history" size={14}/><span>Смена</span></button>
          <button className="btn btn-secondary btn-sm"><Icon name="settings" size={14}/></button>
        </div>

        {/* category chips */}
        <div className="row-flex gap-2" style={{ padding: '14px 20px' }}>
          {['Все', 'Кофе · 12', 'Выпечка · 18', 'Еда · 22', 'Напитки · 14', 'Сезон'].map((c, i) => (
            <button key={c} className={'chip ' + (i === 0 ? 'chip-strong' : '')} style={{ height: 32, padding: '0 14px', fontSize: 13 }}>
              <span style={{ fontWeight: i === 0 ? 600 : 500 }}>{c}</span>
            </button>
          ))}
          <div className="grow"/>
          <div className="row-flex gap-2 chip" style={{ height: 32, padding: '0 12px', background: 'var(--bg-sunken)' }}>
            <Icon name="search" size={14} style={{ color: 'var(--text-3)' }}/>
            <span className="t-body-s text-3">Поиск по штрих‑коду…</span>
          </div>
        </div>

        {/* product grid */}
        <div style={{ flex: 1, overflow: 'auto', padding: '4px 20px 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
            {products.map(p => (
              <button key={p.sku} className="surface focus-ring" style={{ padding: 0, overflow: 'hidden', textAlign: 'left', display: 'flex', flexDirection: 'column', minHeight: 144 }}>
                <div style={{
                  flex: 1, position: 'relative',
                  background: `linear-gradient(135deg, var(--${p.tone}-soft) 0%, transparent 100%)`,
                  borderBottom: '1px solid var(--border-hair)',
                }}>
                  <div style={{ position: 'absolute', top: 10, left: 12, color: `var(--${p.tone})`, fontFamily: '"JetBrains Mono Variable", monospace', fontSize: 11, fontWeight: 600, letterSpacing: 0 }}>{p.sku}</div>
                  <div style={{ position: 'absolute', bottom: 10, left: 12, width: 36, height: 36, borderRadius: 10, background: `var(--${p.tone})`, opacity: .9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Icon name="tag" size={16}/>
                  </div>
                </div>
                <div className="row-flex" style={{ padding: '10px 12px', justifyContent: 'space-between' }}>
                  <span className="t-body-s" style={{ fontWeight: 600 }}>{p.n}</span>
                  <span className="num t-body-s" style={{ fontWeight: 600 }}>{p.p} ₽</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* cart drawer */}
      <aside className="stack" style={{ width: 440, borderLeft: '1px solid var(--border-hair)', background: 'var(--bg-surface)' }}>
        <div className="row-flex" style={{ padding: '16px 20px', justifyContent: 'space-between' }}>
          <div className="stack">
            <span className="t-micro text-3">ЗАКАЗ · #1240</span>
            <span className="t-h2" style={{ marginTop: 2 }}>Стол 4 · здесь</span>
          </div>
          <div className="row-flex gap-2">
            <button className="btn btn-icon btn-sm btn-secondary"><Icon name="user" size={14}/></button>
            <button className="btn btn-icon btn-sm btn-secondary"><Icon name="more" size={14}/></button>
          </div>
        </div>

        <div className="grow stack" style={{ overflow: 'auto', padding: '0 20px' }}>
          {cart.map((it, i) => (
            <div key={i} className="row-flex gap-3 row" style={{ padding: '14px 0', borderBottom: '1px solid var(--border-hair)' }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--iris-soft)', color: 'var(--iris)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="tag" size={16}/>
              </div>
              <div className="grow stack">
                <span className="t-body" style={{ fontWeight: 600 }}>{it.n}</span>
                <span className="num t-caption text-3">{it.q} × {it.p} ₽</span>
              </div>
              <div className="row-flex gap-2">
                <button className="btn btn-icon btn-sm btn-secondary"><Icon name="x" size={12}/></button>
                <span className="num t-body" style={{ fontWeight: 600, width: 64, textAlign: 'right' }}>{it.t} ₽</span>
              </div>
            </div>
          ))}
        </div>

        {/* totals */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border-hair)' }}>
          <div className="row-flex" style={{ justifyContent: 'space-between' }}>
            <span className="t-body-s text-2">Промежуточно</span>
            <span className="num t-body-s">1 320 ₽</span>
          </div>
          <div className="row-flex" style={{ justifyContent: 'space-between', marginTop: 6 }}>
            <span className="t-body-s text-2">Скидка · 5%</span>
            <span className="num t-body-s" style={{ color: 'var(--mint)' }}>− 66 ₽</span>
          </div>
          <div className="hr" style={{ margin: '12px 0' }}/>
          <div className="row-flex" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span className="t-body" style={{ fontWeight: 600 }}>Итого</span>
            <span className="num t-display-m" style={{ fontWeight: 600 }}>1 254 ₽</span>
          </div>
        </div>

        {/* payment */}
        <div style={{ padding: '0 20px 16px' }}>
          <div className="row-flex gap-2" style={{ marginBottom: 10 }}>
            <button className="chip chip-strong" style={{ height: 32, padding: '0 14px', flex: 1, justifyContent: 'center' }}>Карта</button>
            <button className="chip" style={{ height: 32, padding: '0 14px', flex: 1, justifyContent: 'center' }}>Наличные</button>
            <button className="chip" style={{ height: 32, padding: '0 14px', flex: 1, justifyContent: 'center' }}>QR</button>
          </div>
          <button className="btn btn-iris btn-lg" style={{ width: '100%', height: 56, fontSize: 17 }}>
            <Icon name="check" size={18} stroke={2.4}/>
            <span>Оплата · 1 254 ₽</span>
            <div className="grow"/>
            <span className="kbd" style={{ background: 'rgba(255,255,255,.15)', color: 'white', borderColor: 'transparent' }}>F2</span>
          </button>
        </div>
      </aside>
    </div>
  );
};

// ── Co‑pilot rail · zoomed detail ─────────────────────────────
const CopilotRail = ({ theme = 'light' }) => (
  <div className="hz" data-theme={theme} style={{ width: '100%', height: '100%', padding: 20, background: 'var(--bg-canvas)', overflow: 'auto' }}>
    <div className="stack" style={{ width: '100%' }}>
      <div className="row-flex gap-2" style={{ marginBottom: 14 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--plum-soft)', color: 'var(--plum)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sparkle" size={14}/>
        </div>
        <div className="stack">
          <span className="t-h3">Co‑pilot</span>
          <span className="t-caption text-3">контекст: Treasury · май 2026</span>
        </div>
        <div className="grow"/>
        <button className="btn btn-icon btn-sm btn-ghost"><Icon name="x" size={14}/></button>
      </div>

      {/* ask box */}
      <div className="surface" style={{ padding: '10px 14px', marginBottom: 16 }}>
        <div className="row-flex gap-2">
          <Icon name="sparkle" size={14} style={{ color: 'var(--plum)' }}/>
          <input placeholder="Спросить о цифрах…" className="grow t-body-s"/>
          <button className="btn btn-icon btn-sm btn-ghost"><Icon name="mic" size={14}/></button>
        </div>
      </div>

      <span className="t-micro" style={{ color: 'var(--plum)', marginBottom: 10 }}>СТРУКТУРНЫЕ ИНСАЙТЫ · 4</span>

      {/* card 1 — chart inside */}
      <div className="surface" style={{ padding: 16, marginBottom: 12 }}>
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <span className="t-body" style={{ fontWeight: 600 }}>Логистика +37% м/м</span>
          <span className="chip chip-coral"><span className="dot"/><span style={{ fontWeight: 600 }}>HIGH</span></span>
        </div>
        <span className="t-body-s text-2" style={{ display: 'block', marginTop: 6 }}>
          Три рейса Atlas Materials выставлены вне рамочного договора. Контракт допускает скидку 8% при объёме &gt; €180K/мес.
        </span>
        <div className="surface-sunken" style={{ marginTop: 12, padding: 12 }}>
          <div className="row-flex" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span className="t-micro text-3">УПУЩЕНО</span>
            <span className="num t-h3" style={{ fontWeight: 600, color: 'var(--coral)' }}>− € 12 480</span>
          </div>
          <div style={{ marginTop: 10 }}>
            <Sparkline data={[8,9,8.5,11,10,12,15,14,16,18,17,19,21]} width={520} height={48} color="var(--coral)" area animate={false} strokeWidth={1.6}/>
          </div>
        </div>
        <div className="row-flex gap-2" style={{ marginTop: 14 }}>
          <button className="btn btn-sm" style={{ background: 'var(--plum)', color: 'white' }}>Применить контрактную скидку</button>
          <button className="btn btn-secondary btn-sm">Посмотреть рейсы</button>
          <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-3)' }}>Отложить · 7 дн</button>
        </div>
      </div>

      {/* card 2 — duplicate detection */}
      <div className="surface" style={{ padding: 16, marginBottom: 12 }}>
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <span className="t-body" style={{ fontWeight: 600 }}>4 счёта похожи на дубликаты</span>
          <span className="chip chip-amber"><span style={{ fontWeight: 600 }}>87%</span></span>
        </div>
        <div className="stack" style={{ marginTop: 10, gap: 6 }}>
          {['№2117 · 12 мая · 38 200', '№2118 · 14 мая · 38 200', '№2119 · 16 мая · 38 200', '№2120 · 18 мая · 38 200'].map(t => (
            <div key={t} className="row-flex gap-2" style={{ padding: '6px 10px', background: 'var(--bg-sunken)', borderRadius: 8 }}>
              <Icon name="invoice" size={12} style={{ color: 'var(--text-3)' }}/>
              <span className="num t-body-s">{t}</span>
              <div className="grow"/>
              <span className="t-caption text-3">Северянка</span>
            </div>
          ))}
        </div>
        <div className="row-flex gap-2" style={{ marginTop: 14 }}>
          <button className="btn btn-sm" style={{ background: 'var(--plum)', color: 'white' }}>Сверить</button>
          <button className="btn btn-secondary btn-sm">Игнор · похожие, но не дубли</button>
        </div>
      </div>

      {/* card 3 — runway */}
      <div className="surface" style={{ padding: 16 }}>
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <span className="t-body" style={{ fontWeight: 600 }}>Сценарий: найм +3 FTE</span>
          <span className="chip chip-iris"><span style={{ fontWeight: 600 }}>WHAT‑IF</span></span>
        </div>
        <div className="row-flex gap-4" style={{ marginTop: 12 }}>
          <div className="stack grow">
            <span className="t-micro text-3">RUNWAY</span>
            <div className="row-flex gap-3" style={{ alignItems: 'baseline', marginTop: 4 }}>
              <span className="num t-display-m" style={{ fontWeight: 600 }}>11.8</span>
              <span className="t-body-s text-3">мес</span>
              <span className="chip chip-coral" style={{ height: 22 }}><Icon name="arrow-down" size={11} stroke={2}/><span className="num" style={{ fontWeight: 600 }}>−2.4 мес</span></span>
            </div>
          </div>
        </div>
        <div className="row-flex gap-2" style={{ marginTop: 14 }}>
          <button className="btn btn-secondary btn-sm">Сравнить сценарии</button>
        </div>
      </div>
    </div>
  </div>
);

Object.assign(window, { Workspace, CommandPaletteOverlay, POSScreen, CopilotRail });
