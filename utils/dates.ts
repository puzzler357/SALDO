/**
 * Даты учёта.
 *
 * Дата документа или проводки — строка `YYYY-MM-DD` по местному календарю
 * пользователя. Раньше «сегодня» получали как
 * `new Date().toISOString().split('T')[0]`, а это дата по Гринвичу: в
 * Ашхабаде (UTC+5) с 00:00 до 04:59 программа считала, что ещё вчера, и в
 * новогоднюю ночь датировала документы 31 декабря прошлого года.
 *
 * Правила модуля:
 * - «сегодня» и любые «сейчас» берутся по местным часам (`todayISO`);
 * - арифметика над датами идёт по календарю, без часов и поясов
 *   (`addDays`, `addMonths`, `daysBetween`), поэтому результат одинаков на
 *   любом компьютере;
 * - строка `YYYY-MM-DD` превращается в `Date` только для показа и только как
 *   местная полночь (`parseISODate`) — `new Date('2027-01-01')` означает
 *   полночь по Гринвичу и на компьютере западнее Гринвича показывается как
 *   31.12.2026.
 */

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Местная календарная дата объекта `Date` в виде `YYYY-MM-DD`. */
export const toISODate = (date: Date): string =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Сегодня по местным часам. */
export const todayISO = (): string => toISODate(new Date());

/** Текущий месяц по местным часам, `YYYY-MM`. */
export const currentMonthKey = (): string => todayISO().slice(0, 7);

export const daysInMonth = (year: number, month1: number): number =>
  new Date(Date.UTC(year, month1, 0)).getUTCDate();

const parts = (iso: string): [number, number, number] | null => {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return [year, month, day];
};

/** Строка — настоящая календарная дата `YYYY-MM-DD` (30 февраля — нет). */
export const isISODate = (value: unknown): value is string =>
  typeof value === 'string' && parts(value) !== null;

const fromUTC = (ms: number): string => {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

const toUTC = (iso: string): number => {
  const p = parts(iso);
  if (!p) throw new Error(`Некорректная дата: ${iso}`);
  return Date.UTC(p[0], p[1] - 1, p[2]);
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Дата через `days` дней (отрицательное число — назад). */
export const addDays = (iso: string, days: number): string => fromUTC(toUTC(iso) + days * DAY_MS);

/** Сколько дней от `from` до `to`: 0 — тот же день, 1 — следующий. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((toUTC(to) - toUTC(from)) / DAY_MS);

/**
 * Дата через `months` месяцев.
 *
 * `anchorDay` — число месяца, к которому дата привязана (по умолчанию число
 * исходной даты). В коротком месяце берётся последний день, а в следующем
 * дата возвращается к якорю: 31.01 → 28.02 → 31.03, а не 31.01 → 03.03.
 */
export const addMonths = (iso: string, months: number, anchorDay?: number): string => {
  const p = parts(iso);
  if (!p) throw new Error(`Некорректная дата: ${iso}`);
  const total = p[0] * 12 + (p[1] - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const wanted = anchorDay ?? p[2];
  const day = Math.min(Math.max(1, wanted), daysInMonth(year, month));
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
};

/** Дата через `years` лет; 29 февраля в невисокосный год становится 28-м. */
export const addYears = (iso: string, years: number, anchorDay?: number): string =>
  addMonths(iso, years * 12, anchorDay);

export const dayOfMonth = (iso: string): number => Number(iso.slice(8, 10));

/** `YYYY-MM` даты. */
export const monthKey = (iso: string): string => iso.slice(0, 7);

export const yearOf = (iso: string): number => Number(iso.slice(0, 4));

/** Первое число месяца, в котором лежит дата (по умолчанию — сегодня). */
export const startOfMonth = (iso: string = todayISO()): string => `${iso.slice(0, 7)}-01`;

/** Последнее число месяца, в котором лежит дата (по умолчанию — сегодня). */
export const endOfMonth = (iso: string = todayISO()): string => {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return `${iso.slice(0, 7)}-${pad(daysInMonth(year, month))}`;
};

/** 1 января года, в котором лежит дата (по умолчанию — сегодня). */
export const startOfYear = (iso: string = todayISO()): string => `${iso.slice(0, 4)}-01-01`;

/** Месяц `YYYY-MM`, сдвинутый на `months`. */
export const shiftMonthKey = (key: string, months: number): string =>
  addMonths(`${key}-01`, months).slice(0, 7);

/** Последний день месяца `YYYY-MM`. */
export const monthEnd = (key: string): string => endOfMonth(`${key}-01`);

/**
 * Неделя по ISO 8601 вместе с её годом: `2027-W01`. Неделя, в которой лежит
 * 1 января, может принадлежать прошлому году — так и считается: 01.01.2027
 * (пятница) — это `2026-W53`.
 */
export const isoWeekKey = (iso: string): string => {
  const ms = toUTC(iso);
  const weekday = (new Date(ms).getUTCDay() + 6) % 7; // 0 = понедельник
  const thursday = ms + (3 - weekday) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return `${year}-W${pad(week)}`;
};

/**
 * `Date` для показа даты: местная полночь того же календарного дня. Строку
 * с временем (отметки аудита) разбирает как есть.
 */
export const parseISODate = (value: string): Date => {
  const p = parts(value);
  return p ? new Date(p[0], p[1] - 1, p[2]) : new Date(value);
};

/** Дата для таблиц: `01.01.2027` в русской локали. Пустое — пустая строка. */
export const formatISODate = (value: string | undefined | null, locale?: string): string => {
  if (!value) return '';
  const date = parseISODate(value);
  return isNaN(date.getTime()) ? value : date.toLocaleDateString(locale);
};

/** Название месяца: `январь 2027` (или без года). */
export const monthLabel = (key: string, locale = 'ru-RU', withYear = true): string => {
  const date = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
  return date.toLocaleString(locale, withYear ? { month: 'long', year: 'numeric' } : { month: 'long' });
};

/**
 * Следующий номер документа в сквозной нумерации года: `INV-2027-0001`.
 *
 * Год берётся из даты документа, поэтому счёт, выписанный 1 января, открывает
 * новую нумерацию, а счёт задним числом за декабрь продолжает прошлогоднюю.
 * Номера старого формата (`INV-482913`) в счёт не идут.
 */
export const nextDocumentNumber = (prefix: string, date: string, existing: Iterable<string | undefined>): string => {
  const year = date.slice(0, 4);
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}-${year}-(\\d+)$`);
  let max = 0;
  for (const number of existing) {
    const match = number ? pattern.exec(number.trim()) : null;
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${year}-${pad(max + 1, 4)}`;
};

/** Номер собран `nextDocumentNumber` для этого префикса (его можно пересчитать). */
export const isAutoDocumentNumber = (prefix: string, number: string): boolean => {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}-\\d{4}-\\d+$`).test(number.trim());
};

/**
 * Период закрыт, если дата не позже даты закрытия из учётной политики.
 * Пустая дата закрытия — ничего не закрыто.
 */
export const isInClosedPeriod = (date: string, lockDate?: string | null): boolean =>
  Boolean(lockDate) && date <= (lockDate as string);
