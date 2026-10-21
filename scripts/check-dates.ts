/**
 * Проверки работы с датами, прежде всего перехода через 31 декабря.
 *
 * Запуск: `npm run check:dates` (в двух часовых поясах). Часы подменяются,
 * поэтому проверяется поведение в конкретные моменты: новогодняя ночь до
 * 05:00 по Ашхабаду, когда дата по Гринвичу ещё прошлогодняя, 31-е число
 * и 29 февраля.
 */

import {
  addDays, addMonths, addYears, currentMonthKey, daysBetween, endOfMonth, formatISODate,
  isAutoDocumentNumber, isInClosedPeriod, isISODate, isoWeekKey, monthEnd, monthLabel,
  nextDocumentNumber, parseISODate, shiftMonthKey, startOfMonth, startOfYear, todayISO,
} from '../utils/dates';
import { parseDate } from '../utils/importTable';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name} — получено ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(expected)}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

/** Подменяет «сейчас» на местное время `local` (в поясе процесса). */
function at<T>(local: string, body: () => T): T {
  const RealDate = Date;
  const [d, t = '00:00'] = local.split(' ');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  const fixed = new RealDate(y, m - 1, day, hh, mm).getTime();
  class FakeDate extends RealDate {
    constructor(...args: any[]) {
      if (args.length === 0) super(fixed);
      else super(...(args as [any]));
    }
    static now() { return fixed; }
  }
  (globalThis as any).Date = FakeDate;
  try { return body(); } finally { (globalThis as any).Date = RealDate; }
}

console.log(`\nЧасовой пояс: ${process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone}`);

section('«Сегодня» — по местным часам');
check('31.12 23:30', at('2026-12-31 23:30', todayISO), '2026-12-31');
check('01.01 00:30 — уже новый год', at('2027-01-01 00:30', todayISO), '2027-01-01');
check('01.01 04:59', at('2027-01-01 04:59', todayISO), '2027-01-01');
check('01.01 23:59', at('2027-01-01 23:59', todayISO), '2027-01-01');
check('начало года 01.01 00:30', at('2027-01-01 00:30', () => startOfYear()), '2027-01-01');
check('начало месяца 01.01 00:30', at('2027-01-01 00:30', () => startOfMonth()), '2027-01-01');
check('текущий месяц 01.01 00:30', at('2027-01-01 00:30', currentMonthKey), '2027-01');
check('конец месяца 15.02.2028', endOfMonth('2028-02-15'), '2028-02-29');

section('Календарная арифметика');
check('+1 день с 31.12', addDays('2026-12-31', 1), '2027-01-01');
check('-1 день с 01.01', addDays('2027-01-01', -1), '2026-12-31');
check('+14 дней с 25.12', addDays('2026-12-25', 14), '2027-01-08');
check('дней между 31.12 и 01.01', daysBetween('2026-12-31', '2027-01-01'), 1);
check('дней в тот же день', daysBetween('2027-01-01', '2027-01-01'), 0);
check('месяц: 15.12 → 15.01', addMonths('2026-12-15', 1), '2027-01-15');
check('месяц: 31.12 → 31.01', addMonths('2026-12-31', 1), '2027-01-31');
{
  const chain = ['2027-01-31'];
  for (let i = 0; i < 4; i++) chain.push(addMonths(chain[chain.length - 1], 1, 31));
  check('цепочка с якорем 31', chain, ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
}
check('год: 29.02.2028 → 28.02.2029', addYears('2028-02-29', 1, 29), '2029-02-28');
check('год: 28.02.2029 с якорем 29 → 29.02.2032 через 3 года', addYears('2029-02-28', 3, 29), '2032-02-29');
check('сдвиг месяца 2027-01 на -1', shiftMonthKey('2027-01', -1), '2026-12');
check('шесть месяцев от 31.12', [5, 4, 3, 2, 1, 0].map(i => shiftMonthKey('2026-12', -i)),
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
check('последний день 2026-12', monthEnd('2026-12'), '2026-12-31');

section('Недели ISO');
check('01.01.2027 (пятница) — 53-я неделя 2026', isoWeekKey('2027-01-01'), '2026-W53');
check('04.01.2027 — 1-я неделя 2027', isoWeekKey('2027-01-04'), '2027-W01');
check('31.12.2024 — 1-я неделя 2025', isoWeekKey('2024-12-31'), '2025-W01');
check('03.12.2026 и 03.01.2027 — разные недели', isoWeekKey('2026-12-03') !== isoWeekKey('2027-01-03'), true);

section('Проверка и показ дат');
check('31.02 — не дата', isISODate('2026-02-31'), false);
check('29.02.2028 — дата', isISODate('2028-02-29'), true);
check('местный день 01.01.2027', parseISODate('2027-01-01').getDate(), 1);
check('местный год 01.01.2027', parseISODate('2027-01-01').getFullYear(), 2027);
check('показ 01.01.2027', formatISODate('2027-01-01', 'ru-RU'), '01.01.2027');
check('показ пустой даты', formatISODate(''), '');
check('название месяца', monthLabel('2026-12'), 'декабрь 2026 г.');

section('Импорт дат');
check('01.01.2027', parseDate('01.01.2027'), '2027-01-01');
check('31.02.2026 отвергается', parseDate('31.02.2026'), null);
check('2027-01-01', parseDate('2027-01-01'), '2027-01-01');
check('Jan 1, 2027', parseDate('Jan 1, 2027'), '2027-01-01');
check('ячейка Excel (полночь UTC)', parseDate(new Date(Date.UTC(2027, 0, 1))), '2027-01-01');
check('местная полночь 01.01.2027', parseDate(new Date(2027, 0, 1)), '2027-01-01');
check('ячейка Excel 31.12.2026', parseDate(new Date(Date.UTC(2026, 11, 31))), '2026-12-31');

section('Нумерация документов по году');
{
  const existing = ['INV-2026-0041', 'INV-2026-0042', 'INV-482913', 'POS-2027-0001', undefined];
  check('первый счёт 2027', nextDocumentNumber('INV', '2027-01-01', existing), 'INV-2027-0001');
  check('декабрьский счёт задним числом', nextDocumentNumber('INV', '2026-12-31', existing), 'INV-2026-0043');
  check('кириллический префикс', nextDocumentNumber('СП', '2027-01-05', ['СП-2027-0009']), 'СП-2027-0010');
  check('автономер распознаётся', isAutoDocumentNumber('СП', 'СП-2027-0010'), true);
  check('ручной номер не трогается', isAutoDocumentNumber('INV', 'Счёт 15/12'), false);
}

section('Дата закрытия периода');
check('без даты закрытия всё открыто', isInClosedPeriod('2020-01-01', ''), false);
check('31.12 при закрытии по 31.12', isInClosedPeriod('2026-12-31', '2026-12-31'), true);
check('01.01 при закрытии по 31.12', isInClosedPeriod('2027-01-01', '2026-12-31'), false);

if (failures > 0) {
  console.error(`\nПровалено проверок: ${failures}`);
  process.exit(1);
}
console.log('\nВсе проверки прошли');
