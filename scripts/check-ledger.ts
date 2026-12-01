/**
 * Проверки расчёта сальдо и разбора файлов переноса (MIGRATION_SPEC.md 7).
 *
 * Запуск: `npm run check:ledger`. Числа здесь — из приёмочных проверок ТЗ,
 * поэтому расхождение означает, что сломалось требование, а не тест.
 */

import { Account, Transaction } from '../types';
import {
  computeBalances, openingTotals, readOpeningBalances, validateOpeningBalances,
  withLedgerBalances, OPENING_REFERENCE_PREFIX,
} from '../utils/ledger';
import {
  detectKind, mapHeaders, parseAccounts, parseCsv, parseInventory,
  parseOpeningRows, parseTransactions,
} from '../utils/importTable';
import { checkAndFixIntegrity } from '../utils/integrity';
import {
  AP_NAME_HINTS, AR_NAME_HINTS, resolveAccount, splitDocumentTotal,
  findDepreciationExpenseAccount, findFixedAssetAccount, splitCashAndBank,
} from '../utils/accounts';

let failures = 0;

function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const account = (id: string, code: string, type: Account['type'], balance = 0): Account =>
  ({ id, code, name: `Счёт ${code}`, type, balance });

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  date: over.date ?? '2026-01-01',
  description: over.description ?? 'тест',
  amount: over.amount ?? 0,
  debitAccountId: over.debitAccountId ?? '',
  creditAccountId: over.creditAccountId ?? '',
  reference: over.reference,
  status: over.status ?? 'POSTED',
});

// ---------------------------------------------------------------- 1. сальдо

section('Сальдо считается по журналу');
{
  const accounts = [
    account('cash', '1010', 'ASSET'),
    account('equity', '3000', 'EQUITY'),
    account('sales', '4000', 'REVENUE'),
  ];
  const transactions = [
    tx({ amount: 1000, debitAccountId: 'cash', creditAccountId: 'equity' }),
    tx({ amount: 250, debitAccountId: 'cash', creditAccountId: 'sales' }),
  ];
  const balances = computeBalances(accounts, transactions);
  check('актив растёт по дебету', balances.get('cash') === 1250, balances.get('cash'));
  check('капитал растёт по кредиту', balances.get('equity') === 1000, balances.get('equity'));
  check('доход растёт по кредиту', balances.get('sales') === 250, balances.get('sales'));

  const voided = [...transactions, tx({ amount: 999, debitAccountId: 'cash', creditAccountId: 'sales', status: 'VOIDED' })];
  check('сторнированная проводка в сальдо не идёт',
    computeBalances(accounts, voided).get('cash') === 1250);

  // Аннулирование оставляет в журнале обе записи: помеченный оригинал и
  // обратную проводку. Пока из сальдо выпадал только оригинал, остаток
  // уезжал на минус исходной суммы вместо возврата к прежнему значению.
  const voidPair = [
    ...transactions,
    tx({ id: 'orig', amount: 400, debitAccountId: 'cash', creditAccountId: 'sales', status: 'VOIDED' }),
    tx({ id: 'orig_rev', amount: 400, debitAccountId: 'sales', creditAccountId: 'cash', status: 'VOID' }),
  ];
  const afterVoid = computeBalances(accounts, voidPair);
  check('обе половины сторно не двигают сальдо',
    afterVoid.get('cash') === 1250, afterVoid.get('cash'));
  check('обе половины сторно не двигают выручку',
    afterVoid.get('sales') === 250, afterVoid.get('sales'));

  // Записанное в справочнике число ни на что не влияет: его пересчитывают.
  const stale = [account('cash', '1010', 'ASSET', 999999), accounts[1], accounts[2]];
  check('выдуманное сальдо в справочнике перезаписывается',
    withLedgerBalances(stale, transactions)[0].balance === 1250);

  const report = checkAndFixIntegrity(stale, transactions);
  check('проверка целостности видит расхождение', report.errors.some(e => e.includes('расходилось')));
  check('проверка целостности чинит сальдо', report.recalculatedAccounts[0].balance === 1250);
}

// -------------------------------------------------------- 2. начальные остатки

section('Документ начальных остатков');
{
  const accounts = [
    account('cash', '1010', 'ASSET'),
    account('debt', '2010', 'LIABILITY'),
    account('open', '000', 'EQUITY'),
  ];

  const balanced = [
    { accountId: 'cash', debit: 5000, credit: 0 },
    { accountId: 'debt', debit: 0, credit: 5000 },
  ];
  check('сошедшийся документ ошибок не даёт', validateOpeningBalances(balanced, accounts).length === 0,
    validateOpeningBalances(balanced, accounts));
  check('итоги сходятся', openingTotals(balanced).balanced);

  const skewed = [
    { accountId: 'cash', debit: 5000, credit: 0 },
    { accountId: 'debt', debit: 0, credit: 4000 },
  ];
  check('перекос ловится',
    validateOpeningBalances(skewed, accounts).some(e => e.code === 'opening.issue.unbalanced'));

  check('служебный счёт в строках запрещён',
    validateOpeningBalances([{ accountId: 'open', debit: 10, credit: 0 }], accounts)
      .some(e => e.code === 'opening.issue.service_account'));

  check('счёт дважды — ошибка',
    validateOpeningBalances([
      { accountId: 'cash', debit: 10, credit: 0 },
      { accountId: 'cash', debit: 0, credit: 10 },
    ], accounts).some(e => e.code === 'opening.issue.duplicate'));

  check('обе стороны в одной строке — ошибка',
    validateOpeningBalances([{ accountId: 'cash', debit: 10, credit: 10 }], accounts)
      .some(e => e.code === 'opening.issue.both_sides'));

  // Проводки документа: Дт счёта / Кт 000 и наоборот.
  const posted = [
    tx({ amount: 5000, debitAccountId: 'cash', creditAccountId: 'open', reference: `${OPENING_REFERENCE_PREFIX}2026-01-01` }),
    tx({ amount: 5000, debitAccountId: 'open', creditAccountId: 'debt', reference: `${OPENING_REFERENCE_PREFIX}2026-01-01` }),
  ];
  const balances = computeBalances(accounts, posted);
  check('актив получил свой остаток', balances.get('cash') === 5000);
  check('пассив получил свой остаток', balances.get('debt') === 5000);
  check('служебный счёт закрылся в ноль', balances.get('open') === 0, balances.get('open'));

  const reopened = readOpeningBalances(accounts, posted);
  check('документ читается обратно', reopened?.lines.length === 2, reopened);
  check('дебетовая строка вернулась дебетовой',
    reopened?.lines.find(l => l.accountId === 'cash')?.debit === 5000);
  check('кредитовая строка вернулась кредитовой',
    reopened?.lines.find(l => l.accountId === 'debt')?.credit === 5000);
}

// --------------------------------------------------------------- 3. разбор

section('Чтение файла из другой программы');
{
  const csv = 'Код;Название;Тип\n1010;Касса;Актив\n2010;Поставщики;Пассив\n';
  const rows = parseCsv(csv).map(mapHeaders);
  check('csv с точкой с запятой читается', rows.length === 2, rows);
  check('заголовки приведены к ключам', rows[0].code === '1010' && rows[0].name === 'Касса');
  check('тип листа распознан', detectKind(rows) === 'ACCOUNTS', detectKind(rows));

  const parsed = parseAccounts(rows, []);
  check('русские типы поняты',
    parsed.rows[0].type === 'ASSET' && parsed.rows[1].type === 'LIABILITY',
    parsed.rows.map(a => a.type));
  check('остаток из справочника не загружается', parsed.rows.every(a => a.balance === 0));

  const bad = parseAccounts([{ code: '1010', name: 'Касса', type: 'непонятно' }], []);
  check('непонятный тип — ошибка со строкой', bad.errors[0]?.row === 2, bad.errors);

  const dup = parseAccounts([
    { code: '1010', name: 'Касса', type: 'актив' },
    { code: '1010', name: 'Касса 2', type: 'актив' },
  ], []);
  check('дубль кода в файле — ошибка', dup.errors.some(e => e.message.includes('дважды')));

  const existing = [account('cash', '1010', 'ASSET')];
  const merged = parseAccounts([{ code: '1010', name: 'Касса (новое имя)', type: 'актив' }], existing);
  check('известный код сохраняет идентификатор', merged.rows[0].id === 'cash', merged.rows[0]);
}

section('Проводки по кодам счетов');
{
  const accounts = [account('cash', '1010', 'ASSET'), account('sales', '4000', 'REVENUE')];
  const rows = [
    { date: '31.01.2026', description: 'Выручка', amount: '1 200,50', debit: '1010', credit: '4000', reference: 'ПКО-1' },
    { date: '01.02.2026', description: 'Ошибка', amount: '100', debit: '1010', credit: '9999' },
  ];
  const result = parseTransactions(rows, accounts);
  check('строка с известными счетами прошла', result.rows.length === 1, result.rows);
  check('дата из 31.01.2026 стала ISO', result.rows[0].date === '2026-01-31', result.rows[0].date);
  check('сумма с пробелом и запятой разобрана', result.rows[0].amount === 1200.5, result.rows[0].amount);
  check('счёт подставлен по коду', result.rows[0].debitAccountId === 'cash');
  check('неизвестный счёт назван в ошибке',
    result.errors.some(e => e.row === 3 && e.message.includes('9999')), result.errors);
}

section('Остатки и товары из файла');
{
  const accounts = [account('cash', '1010', 'ASSET'), account('debt', '2010', 'LIABILITY')];
  const lines = parseOpeningRows([
    { code: '1010', balance: '5000' },
    { code: '2010', balance: '-5000' },
    { code: '7777', balance: '10' },
  ], accounts);
  check('положительный остаток в дебет', lines.rows[0].debit === 5000);
  check('отрицательный остаток в кредит', lines.rows[1].credit === 5000);
  check('неизвестный счёт — ошибка', lines.errors.some(e => e.message.includes('7777')));
  check('получившийся документ сходится', openingTotals(lines.rows).balanced);

  const goods = parseInventory([
    { sku: 'A-1', name: 'Гвозди', quantity: '10', averageCost: '5', salesPrice: '8' },
    { name: 'Без артикула', quantity: '1' },
  ]);
  check('товар с артикулом прошёл', goods.rows.length === 1);
  check('без артикула — ошибка', goods.errors.some(e => e.message.includes('артикул')));
  check('единица по умолчанию', goods.rows[0].unit === 'шт');
}

// ------------------------------------------------- 4. счета для автопроводок

section('Подбор счетов для автопроводок');
{
  // Порядок как в плане счетов: по возрастанию кода. Касса идёт раньше
  // дебиторки, поэтому именно она подставлялась, когда поиск по названию
  // не находил ничего.
  const plan = [
    account('cash', '1010', 'ASSET'),
    { ...account('ar', '1100', 'ASSET'), name: 'Дебиторская задолженность' },
    { ...account('ap', '2000', 'LIABILITY'), name: 'Кредиторская задолженность' },
    { ...account('vat', '2100', 'LIABILITY'), name: 'НДС к уплате' },
  ];

  const ar = resolveAccount(plan, undefined, 'ASSET', AR_NAME_HINTS);
  check('дебиторка находится по русскому названию', ar.account?.id === 'ar', ar);
  check('источник — название', ar.source === 'NAME', ar.source);

  const ap = resolveAccount(plan, undefined, 'LIABILITY', AP_NAME_HINTS);
  check('кредиторка находится по русскому названию', ap.account?.id === 'ap', ap);

  const english = [
    account('cash', '1010', 'ASSET'),
    { ...account('ar', '1100', 'ASSET'), name: 'Accounts Receivable' },
  ];
  check('английское название тоже понимается',
    resolveAccount(english, undefined, 'ASSET', AR_NAME_HINTS).account?.id === 'ar');

  const chosen = resolveAccount(plan, 'cash', 'ASSET', AR_NAME_HINTS);
  check('настройка важнее названия', chosen.account?.id === 'cash' && chosen.source === 'MAPPING');

  // Единственный случай, когда остаётся «первый счёт этого типа».
  const nameless = [account('cash', '1010', 'ASSET'), account('stock', '1200', 'ASSET')];
  const guessed = resolveAccount(nameless, undefined, 'ASSET', AR_NAME_HINTS);
  check('без подсказок берётся первый счёт типа',
    guessed.account?.id === 'cash' && guessed.source === 'FALLBACK');
  check('нет счетов нужного типа — ничего',
    resolveAccount(nameless, undefined, 'LIABILITY', AP_NAME_HINTS).source === 'NONE');
}

section('Счета ОС и денежные счета');
{
  const named = (id: string, code: string, type: Account['type'], name: string): Account =>
    ({ ...account(id, code, type), name });
  // План из тестового сценария: расходный счёт с «ОС» в названии идёт раньше.
  const plan = [
    named('cash', '1010', 'ASSET', 'Касса'),
    named('bank', '1020', 'ASSET', 'Расчётный счёт (Дайханбанк)'),
    named('stock', '1200', 'ASSET', 'Товарно-материальные запасы'),
    named('depr', '5200', 'EXPENSE', 'Амортизация ОС'),
    named('fa', '1600', 'ASSET', 'Основные средства'),
  ];
  check('покупка ОС идёт на «Основные средства», а не на амортизацию',
    findFixedAssetAccount(plan)?.id === 'fa', findFixedAssetAccount(plan));
  check('расход амортизации — счёт амортизации', findDepreciationExpenseAccount(plan)?.id === 'depr');
  check('настройка амортизации важнее названия',
    findDepreciationExpenseAccount([...plan, named('other', '5900', 'EXPENSE', 'Прочие')], 'other')?.id === 'other');
  check('без счёта ОС — ничего, а не касса',
    findFixedAssetAccount(plan.filter(a => a.id !== 'fa')) === undefined);
  check('счёт ОС узнаётся по коду 01',
    findFixedAssetAccount([named('x', '01', 'ASSET', 'Счёт 01')])?.id === 'x');

  const { cash, bank } = splitCashAndBank(plan);
  check('русская «Касса» — касса', cash.map(a => a.id).join() === 'cash', cash);
  check('расчётный счёт — банк', bank.map(a => a.id).join() === 'bank', bank);
  check('касса из настройки считается кассой',
    splitCashAndBank([named('c2', '1050', 'ASSET', 'Сейф')], 'c2').cash.length === 1);
}

section('НДС отделяется от выручки');
{
  // Счёт на 21 850 при ставке 15%: 19 000 выручки и 2 850 налога.
  const split = splitDocumentTotal(21850, 2850);
  check('выручка без НДС', split.net === 19000, split.net);
  check('налог отдельной суммой', split.tax === 2850, split.tax);
  check('сумма частей равна итогу', split.net + split.tax === 21850);

  const noTax = splitDocumentTotal(19000, 0);
  check('без НДС вся сумма в выручку', noTax.net === 19000 && noTax.tax === 0);

  const rounded = splitDocumentTotal(1495.004, 195.001);
  check('копейки округляются', rounded.net === 1300 && rounded.tax === 195, rounded);
}

console.log(failures === 0 ? '\nВсе проверки прошли' : `\nНе прошло проверок: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
