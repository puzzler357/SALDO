/**
 * Разбор таблиц, выгруженных из другой программы (MIGRATION_SPEC.md 3–4).
 *
 * Прежний импорт требовал файла, который SALDO сам же и выгрузил: проводки в нём
 * ссылались на внутренние идентификаторы счетов. Взять такой файл клиенту было
 * неоткуда, поэтому перенос данных из чужой программы не работал вовсе.
 *
 * Здесь три слоя:
 *  1. чтение файла — xlsx/xls и csv;
 *  2. приведение заголовков к понятным ключам по словарю синонимов, потому что
 *     «Дебет», «Дт», «Debit» и «debitCode» — это одно и то же;
 *  3. построчная проверка со ссылкой на номер строки, чтобы человек понял, что
 *     именно в его файле не так.
 *
 * Счета сопоставляются по **коду**, а не по идентификатору: код есть в любой
 * выгрузке.
 */

import { Account, AccountType, Transaction } from '../types';
import { newId } from './id';
import { isISODate, toISODate } from './dates';
import { readExcelFile } from './excel';

export interface RowError {
  row: number;
  message: string;
  /** Ключ словаря и подстановки, если разбор умеет говорить на языке интерфейса. */
  code?: string;
  params?: Record<string, string | number>;
}

export interface ParseResult<T> {
  rows: T[];
  errors: RowError[];
  /** Сколько строк в файле было всего, не считая заголовка. */
  total: number;
}

export type SheetKind = 'ACCOUNTS' | 'TRANSACTIONS' | 'OPENING' | 'UNKNOWN';

// ---------------------------------------------------------------- заголовки

/** «Счёт №» и «счет номер» должны попадать в один ключ. */
const normalizeHeader = (header: string): string =>
  String(header ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\s_\-.:№"'()]/g, '');

const SYNONYMS: Record<string, string[]> = {
  code: ['code', 'код', 'счет', 'счета', 'кодсчета', 'номерсчета', 'шифр', 'accountcode', 'account'],
  name: ['name', 'название', 'наименование', 'имя', 'названиесчета', 'наименованиесчета', 'accountname'],
  type: ['type', 'тип', 'вид', 'типсчета', 'accounttype'],
  currency: ['currency', 'валюта', 'код валюты'],
  description: ['description', 'описание', 'комментарий', 'примечание', 'note'],

  date: ['date', 'дата', 'датаоперации', 'датадокумента'],
  amount: ['amount', 'сумма', 'суммаоперации', 'суммапроводки', 'итого'],
  debit: ['debit', 'дебет', 'дт', 'счетдебета', 'дебетсчет', 'debitcode', 'debitaccount', 'debitaccountcode', 'debitaccountid'],
  credit: ['credit', 'кредит', 'кт', 'счеткредита', 'кредитсчет', 'creditcode', 'creditaccount', 'creditaccountcode', 'creditaccountid'],
  reference: ['reference', 'документ', 'номердокумента', 'основание', 'ref', 'номер'],

  balance: ['balance', 'сальдо', 'остаток', 'сальдоначальное', 'остатокначальный'],

  sku: ['sku', 'артикул', 'кодтовара', 'номенклатуракод', 'код товара'],
  quantity: ['quantity', 'количество', 'колво', 'кол', 'остатоктовара', 'qty'],
  unit: ['unit', 'единица', 'единицаизмерения', 'ед', 'едизм'],
  averageCost: ['averagecost', 'себестоимость', 'средняясебестоимость', 'ценазакупки', 'закупочнаяцена', 'cost'],
  salesPrice: ['salesprice', 'ценапродажи', 'цена', 'розничнаяцена', 'price'],
  category: ['category', 'категория', 'группа', 'видтовара'],
};

export interface InventoryRow {
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  averageCost: number;
  salesPrice: number;
  category?: string;
}

/** Заголовки файла → наши ключи. Неизвестные колонки остаются как есть. */
export function mapHeaders(row: Record<string, unknown>): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  Object.entries(row).forEach(([header, value]) => {
    const normalized = normalizeHeader(header);
    const key =
      Object.entries(SYNONYMS).find(([, aliases]) => aliases.includes(normalized))?.[0] ?? normalized;
    if (mapped[key] === undefined || mapped[key] === null || mapped[key] === '') {
      mapped[key] = value;
    }
  });
  return mapped;
}

// ------------------------------------------------------------------- чтение

/** Разделитель угадывается по первой строке: `,`, `;` или табуляция. */
function detectDelimiter(line: string): string {
  const candidates = [';', ',', '\t'];
  return candidates
    .map(sep => ({ sep, count: line.split(sep).length }))
    .sort((a, b) => b.count - a.count)[0].sep;
}

/** CSV с кавычками и переносами внутри полей. */
export function parseCsv(text: string): Record<string, unknown>[] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === delimiter) { row.push(field); field = ''; continue; }
    if (char === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    if (char === '\r') continue;
    field += char;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }

  const [headers, ...body] = rows.filter(line => line.some(cell => cell.trim() !== ''));
  if (!headers) return [];

  return body.map(line => {
    const record: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      record[header.trim() || `Column${index + 1}`] = line[index] ?? '';
    });
    return record;
  });
}

/** Читает xlsx, xls или csv и приводит заголовки к нашим ключам. */
export async function readTableFile(file: File): Promise<Record<string, unknown>[]> {
  const isCsv = /\.(csv|txt)$/i.test(file.name);
  const raw = isCsv ? parseCsv(await file.text()) : await readExcelFile(file);
  return raw.map(mapHeaders);
}

// ------------------------------------------------------------- распознавание

export function detectKind(rows: Record<string, unknown>[]): SheetKind {
  const first = rows[0];
  if (!first) return 'UNKNOWN';
  const has = (key: string) => Object.prototype.hasOwnProperty.call(first, key);

  if (has('amount') && has('debit') && has('credit')) return 'TRANSACTIONS';
  if (has('code') && (has('debit') || has('credit') || has('balance')) && !has('amount')) return 'OPENING';
  if (has('code') && has('name')) return 'ACCOUNTS';
  return 'UNKNOWN';
}

// -------------------------------------------------------------- разбор строк

const text = (value: unknown): string => String(value ?? '').trim();

const number = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  // Пробелы-разделители тысяч и запятая вместо точки — обычное дело в выгрузках.
  const cleaned = String(value).replace(/\s| /g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const TYPE_ALIASES: Record<string, AccountType> = {
  asset: 'ASSET', актив: 'ASSET', активный: 'ASSET', активы: 'ASSET',
  liability: 'LIABILITY', пассив: 'LIABILITY', пассивный: 'LIABILITY', обязательство: 'LIABILITY', обязательства: 'LIABILITY',
  equity: 'EQUITY', капитал: 'EQUITY', собственныйкапитал: 'EQUITY',
  revenue: 'REVENUE', income: 'REVENUE', доход: 'REVENUE', доходы: 'REVENUE', выручка: 'REVENUE',
  expense: 'EXPENSE', расход: 'EXPENSE', расходы: 'EXPENSE', затраты: 'EXPENSE',
};

export const parseAccountType = (value: unknown): AccountType | null =>
  TYPE_ALIASES[normalizeHeader(text(value))] ?? null;

/** Дата приводится к `YYYY-MM-DD`; понимает и `31.01.2026`, и ячейку-дату. */
export function parseDate(value: unknown): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) {
    // ExcelJS отдаёт ячейку-дату полуночью по Гринвичу — её календарный день
    // и есть дата. Любой другой Date (местная полночь и т. п.) читается по
    // местному календарю: через toISOString 01.01.2027 в UTC+5 становилось
    // 31.12.2026.
    const utcMidnight = value.getUTCHours() === 0 && value.getUTCMinutes() === 0
      && value.getUTCSeconds() === 0 && value.getUTCMilliseconds() === 0;
    return utcMidnight ? value.toISOString().split('T')[0] : toISODate(value);
  }
  const raw = text(value);
  if (!raw) return null;
  const dotted = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dotted) {
    const [, d, m, y] = dotted;
    const result = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isISODate(result) ? result : null; // 31.02.2026 — не дата
  }
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const [, y, m, d] = iso;
    const result = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isISODate(result) ? result : null;
  }
  // Прочие записи («Jan 1, 2027») Date разбирает как местное время, поэтому
  // и день берётся местный, а не по Гринвичу.
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : toISODate(parsed);
}

/**
 * План счетов. Остатки из колонки «сальдо» сознательно не загружаются: они
 * вводятся документом «Начальные остатки», где сходится баланс. Сколько их
 * было, сообщается отдельно — `skippedBalances`.
 */
export function parseAccounts(
  rows: Record<string, unknown>[],
  existing: Account[]
): ParseResult<Account> & { skippedBalances: number } {
  const errors: RowError[] = [];
  const parsed: Account[] = [];
  const seen = new Set<string>();
  const byCode = new Map(existing.map(a => [a.code.trim().toUpperCase(), a]));
  let skippedBalances = 0;

  rows.forEach((row, index) => {
    const line = index + 2; // строка 1 — заголовок
    const code = text(row.code);
    const name = text(row.name);
    if (!code && !name) return;

    if (!code) { errors.push({ row: line, message: 'не заполнен код счёта' }); return; }
    if (!name) { errors.push({ row: line, message: `счёт ${code}: не заполнено название` }); return; }

    const key = code.toUpperCase();
    if (seen.has(key)) { errors.push({ row: line, message: `счёт ${code} встречается в файле дважды` }); return; }
    seen.add(key);

    const type = parseAccountType(row.type);
    if (!type) {
      errors.push({
        row: line,
        message: `счёт ${code}: непонятный тип «${text(row.type)}». Допустимо: актив, пассив, капитал, доход, расход`,
      });
      return;
    }

    if ((number(row.balance) ?? 0) !== 0) skippedBalances += 1;

    const match = byCode.get(key);
    parsed.push({
      id: match?.id ?? newId(),
      code,
      name,
      type,
      balance: 0, // считается по журналу (utils/ledger.ts)
      currency: text(row.currency) || match?.currency,
      description: text(row.description) || match?.description,
    });
  });

  return { rows: parsed, errors, total: rows.length, skippedBalances };
}

/**
 * Проводки. Счета ищутся по коду среди уже заведённых — вместе с теми, что
 * загружаются этим же файлом, если план счетов импортируется первым.
 */
export function parseTransactions(
  rows: Record<string, unknown>[],
  accounts: Account[]
): ParseResult<Transaction> {
  const errors: RowError[] = [];
  const parsed: Transaction[] = [];
  const byCode = new Map(accounts.map(a => [a.code.trim().toUpperCase(), a]));

  const resolve = (value: unknown): Account | undefined =>
    byCode.get(text(value).toUpperCase());

  rows.forEach((row, index) => {
    const line = index + 2;
    const hasAnything = ['date', 'amount', 'debit', 'credit', 'description']
      .some(key => text(row[key]) !== '');
    if (!hasAnything) return;

    const problems: string[] = [];

    const date = parseDate(row.date);
    if (!date) problems.push(`дата «${text(row.date)}» не распознана`);

    const amount = number(row.amount);
    if (amount === null) problems.push(`сумма «${text(row.amount)}» не число`);
    else if (amount <= 0) problems.push('сумма должна быть больше нуля');

    const debit = resolve(row.debit);
    if (!debit) problems.push(`счёт дебета «${text(row.debit)}» не найден в плане счетов`);

    const credit = resolve(row.credit);
    if (!credit) problems.push(`счёт кредита «${text(row.credit)}» не найден в плане счетов`);

    if (debit && credit && debit.id === credit.id) {
      problems.push('дебет и кредит — один и тот же счёт');
    }

    if (problems.length > 0) {
      problems.forEach(message => errors.push({ row: line, message }));
      return;
    }

    parsed.push({
      id: newId(),
      date: date as string,
      description: text(row.description) || 'Импорт',
      amount: amount as number,
      debitAccountId: (debit as Account).id,
      creditAccountId: (credit as Account).id,
      debitAccountName: (debit as Account).name,
      creditAccountName: (credit as Account).name,
      reference: text(row.reference) || undefined,
      status: 'POSTED',
    });
  });

  return { rows: parsed, errors, total: rows.length };
}

export interface OpeningRow {
  accountId: string;
  debit: number;
  credit: number;
}

/**
 * Строки для документа «Начальные остатки»: код счёта и сумма.
 *
 * Если в файле одна колонка «сальдо», знак решает сторону: положительное —
 * в дебет, отрицательное — в кредит. Так выглядит большинство выгрузок.
 */
export function parseOpeningRows(
  rows: Record<string, unknown>[],
  accounts: Account[]
): ParseResult<OpeningRow> {
  const errors: RowError[] = [];
  const parsed: OpeningRow[] = [];
  const byCode = new Map(accounts.map(a => [a.code.trim().toUpperCase(), a]));

  rows.forEach((row, index) => {
    const line = index + 2;
    const code = text(row.code);
    if (!code) return;

    const account = byCode.get(code.toUpperCase());
    if (!account) {
      errors.push({
        row: line,
        message: `счёт «${code}» не найден в плане счетов`,
        code: 'opening.import.unknown_account',
        params: { code },
      });
      return;
    }

    const hasSides = row.debit !== undefined || row.credit !== undefined;
    let debit = 0;
    let credit = 0;

    if (hasSides) {
      const d = number(row.debit);
      const c = number(row.credit);
      if (d === null || c === null) {
        errors.push({
          row: line,
          message: `счёт ${code}: сумма не число`,
          code: 'opening.import.not_number',
          params: { code },
        });
        return;
      }
      debit = d;
      credit = c;
    } else {
      const balance = number(row.balance);
      if (balance === null) {
        errors.push({
          row: line,
          message: `счёт ${code}: остаток не число`,
          code: 'opening.import.balance_not_number',
          params: { code },
        });
        return;
      }
      if (balance >= 0) debit = balance;
      else credit = -balance;
    }

    if (debit !== 0 && credit !== 0) {
      errors.push({
        row: line,
        message: `счёт ${code}: заполнены и дебет, и кредит`,
        code: 'opening.import.both_sides',
        params: { code },
      });
      return;
    }
    if (debit === 0 && credit === 0) return;

    parsed.push({ accountId: account.id, debit, credit });
  });

  return { rows: parsed, errors, total: rows.length };
}

/**
 * Товары. Артикул обязателен: по нему строка находит уже заведённый товар,
 * иначе повторная загрузка того же файла просто задваивала бы склад.
 */
export function parseInventory(rows: Record<string, unknown>[]): ParseResult<InventoryRow> {
  const errors: RowError[] = [];
  const parsed: InventoryRow[] = [];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const line = index + 2;
    const sku = text(row.sku);
    const name = text(row.name);
    if (!sku && !name) return;

    if (!sku) { errors.push({ row: line, message: `«${name}»: не заполнен артикул` }); return; }
    if (!name) { errors.push({ row: line, message: `артикул ${sku}: не заполнено название` }); return; }

    const key = sku.toUpperCase();
    if (seen.has(key)) { errors.push({ row: line, message: `артикул ${sku} встречается в файле дважды` }); return; }
    seen.add(key);

    const quantity = number(row.quantity);
    const averageCost = number(row.averageCost);
    const salesPrice = number(row.salesPrice);
    if (quantity === null || averageCost === null || salesPrice === null) {
      errors.push({ row: line, message: `артикул ${sku}: количество или цена не число` });
      return;
    }
    if (quantity < 0) {
      errors.push({ row: line, message: `артикул ${sku}: отрицательное количество` });
      return;
    }

    parsed.push({
      sku,
      name,
      unit: text(row.unit) || 'шт',
      quantity,
      averageCost,
      salesPrice,
      category: text(row.category) || undefined,
    });
  });

  return { rows: parsed, errors, total: rows.length };
}
