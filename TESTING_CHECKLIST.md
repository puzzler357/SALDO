# 🧪 Phase 2 Testing Checklist

**Application:** http://localhost:3000  
**Started:** Successfully (Vite 314ms)  
**Date:** February 13, 2026

---

## ✅ Testing Plan

### 1️⃣ Inventory Module Testing

**Navigation:** Click "Inventory" in sidebar

**Tests to Perform:**

#### A. Skeleton Loading State ⏳
- [ ] При первом открытии модуля видны skeleton карточки (пульсирующие серые блоки)
- [ ] Skeleton исчезает после загрузки данных из Dexie.js
- [ ] Время загрузки: < 500ms

#### B. Create New Item (Dexie.js Write) ✍️
- [ ] Нажать "Add Item" или "New Product"
- [ ] Заполнить форму:
  - Name: "Test Product 1"
  - SKU: "TEST-001"
  - Quantity: 100
  - Price: 25.00
- [ ] Сохранить запись
- [ ] **Expected:** Запись появляется в таблице немедленно

#### C. Data Persistence (Dexie.js Read) 💾
- [ ] Обновить страницу (F5)
- [ ] Снова открыть модуль Inventory
- [ ] **Expected:** "Test Product 1" все еще существует в таблице
- [ ] **This confirms Dexie.js persistence!**

#### D. Update Item (Dexie.js Update) ✏️
- [ ] Найти "Test Product 1"
- [ ] Кликнуть "Edit"
- [ ] Изменить Quantity: 100 → 150
- [ ] Сохранить
- [ ] **Expected:** Изменения отображаются немедленно

#### E. Operations Modal 📦
- [ ] Кликнуть "Operations" или "Stock Movement"
- [ ] Попробовать создать operation:
  - Type: "Receipt" или "Adjustment"
  - Item: "Test Product 1"
  - Quantity: 50
- [ ] Сохранить
- [ ] **Expected:** Quantity обновляется (150 + 50 = 200)

#### F. Delete Item (Dexie.js Delete) 🗑️
- [ ] Выбрать "Test Product 1"
- [ ] Нажать "Delete"
- [ ] Подтвердить удаление
- [ ] **Expected:** Запись исчезает из таблицы

---

### 2️⃣ Assets Module Testing

**Navigation:** Click "Assets" in sidebar

#### A. Skeleton Loading ⏳
- [ ] Видны skeleton карточки при первой загрузке
- [ ] Исчезают после загрузки данных

#### B. Create Asset ✍️
- [ ] Нажать "Add Asset"
- [ ] Заполнить:
  - Name: "Office Computer"
  - Asset Type: "Equipment" или "IT Equipment"
  - Purchase Price: 1200.00
  - Purchase Date: Today
  - Useful Life: 5 years
- [ ] Сохранить
- [ ] **Expected:** Актив появляется в списке

#### C. Persistence Test 💾
- [ ] F5 (обновить страницу)
- [ ] Открыть Assets снова
- [ ] **Expected:** "Office Computer" сохранен в Dexie.js

#### D. Depreciation Calculation 🧮
- [ ] Найти "Office Computer"
- [ ] Проверить поля:
  - Book Value: должно быть < Purchase Price (если есть амортизация)
  - Depreciation: должна рассчитываться автоматически
- [ ] **Expected:** Расчеты работают корректно

#### E. Delete Asset 🗑️
- [ ] Удалить "Office Computer"
- [ ] **Expected:** Успешное удаление

---

### 3️⃣ Payroll Module Testing

**Navigation:** Click "Payroll" in sidebar

#### A. Skeleton Loading ⏳
- [ ] Skeleton карточки при загрузке
- [ ] Исчезают после данных появляются

#### B. Create Employee ✍️
- [ ] Нажать "Add Employee"
- [ ] Заполнить:
  - Full Name: "Test Employee"
  - Employee ID: "EMP-001"
  - Base Salary: 50000
  - Department: "IT" или "Administration"
- [ ] Сохранить
- [ ] **Expected:** Сотрудник добавлен

#### C. Generate Payslip 💰
- [ ] Найти "Test Employee"
- [ ] Нажать "Generate Payslip"
- [ ] Заполнить:
  - Period: Current month
  - Bonuses: 5000 (optional)
  - Deductions: 2000 (optional)
- [ ] Сгенерировать
- [ ] **Expected:** Расчет зарплаты отображается

#### D. Persistence Test 💾
- [ ] F5 (обновить)
- [ ] Открыть Payroll
- [ ] **Expected:** "Test Employee" и payslip сохранены

#### E. Payslip Print/Preview 📄
- [ ] Открыть сгенерированный payslip
- [ ] Нажать "Print" или "Preview"
- [ ] **Expected:** PDF или печатная форма открывается

#### F. Delete Employee 🗑️
- [ ] Удалить "Test Employee"
- [ ] **Expected:** Сотрудник и связанные payslips удалены

---

## 🔍 Advanced Dexie.js Tests

### Browser DevTools Test

1. Открыть DevTools (F12)
2. Перейти на вкладку "Application" (Chrome) или "Storage" (Firefox)
3. Найти раздел "IndexedDB"
4. Развернуть базу данных "SALDO_DB" или "accounting_db"
5. **Expected Tables:**
   - `inventory` - все созданные товары
   - `assets` - все созданные активы
   - `employees` или `payroll` - все сотрудники
   - `transactions` - journal entries
   - `contacts` - контакты
   - И другие...

6. **Verify:**
   - [ ] Каждая запись имеет уникальный `id`
   - [ ] Поля `createdAt`, `updatedAt` заполнены
   - [ ] Данные корректны и соответствуют введенным

---

## 🎨 Skeleton Loading States Checklist

### Where to See Skeletons:

1. **Table Skeletons:**
   - [ ] Inventory → Table rows показывают skeleton (3-5 строк)
   - [ ] Assets → Table rows skeleton
   - [ ] Payroll → Employee list skeleton

2. **Card Skeletons:**
   - [ ] Dashboard → StatCard components show skeleton
   - [ ] Reports → Charts/graphs show skeleton placeholders

3. **Form Skeletons (if implemented):**
   - [ ] При открытии формы редактирования (если данные загружаются асинхронно)

4. **Detail Views:**
   - [ ] Transaction details → Skeleton before data loads
   - [ ] Contact statement → Skeleton during generation

### Skeleton Behavior:

- [ ] **Animation:** Плавная пульсация (shimmer effect)
- [ ] **Duration:** Исчезает < 500ms (Dexie.js очень быстрый)
- [ ] **Layout:** Skeleton repeat layout структуры реальных данных
- [ ] **No Errors:** Skeleton не вызывает ошибок в консоли

---

## 📊 Expected Results Summary

### ✅ Success Criteria:

1. ✅ **Dexie.js Working:**
   - Все данные сохраняются в IndexedDB
   - Данные persist после перезагрузки страницы
   - CRUD операции работают во всех модулях

2. ✅ **Skeleton Loading:**
   - Skeleton показывается при первой загрузке
   - Исчезает после загрузки данных
   - Нет flickering или layout shifts

3. ✅ **Performance:**
   - Загрузка модулей < 500ms
   - Сохранение данных мгновенное
   - UI responsive без задержек

4. ✅ **No Errors:**
   - Console (F12) - 0 ошибок
   - Все операции выполняются успешно
   - TypeScript compilation - 0 errors

---

## 🐛 Known Issues to Ignore

1. ⚠️ **ExcelJS:** Export могут не работать (network timeout)
2. ⚠️ **Sync Server:** Не запущен (network issues) - это OK
3. ⚠️ **PWA:** Offline mode может require refresh

---

## 📝 Testing Notes

**Write any issues found here:**

```
Issue 1: _______________________________________________

Issue 2: _______________________________________________

Issue 3: _______________________________________________
```

**Performance Notes:**

```
Inventory load time: ______ ms
Assets load time: ______ ms
Payroll load time: ______ ms
```

**Screenshots:**
- Take screenshots of successful operations
- Capture DevTools IndexedDB view showing data

---

## ✅ Final Validation

После завершения всех тестов:

- [ ] Все 3 модуля (Inventory, Assets, Payroll) работают ✅
- [ ] Dexie.js сохраняет данные корректно ✅
- [ ] Skeleton loading states отображаются ✅
- [ ] 0 критических ошибок в консоли ✅
- [ ] Page refresh preserve data ✅

**If all checked → Phase 2 VALIDATED! 🎉**

---

**Ready to Test!** 🚀

Start with **Inventory** module and work through the checklist systematically.

---

## 🔁 Начальные остатки и перенос данных

Относится к `MIGRATION_SPEC.md` (раздел 7). Автоматическая часть —
`npm run check:ledger` (38 проверок). Ниже — то, что автотестом не закрыть.

### Автоматически

- [ ] `npm run check:ledger` — все проверки прошли
- [ ] `npm run build` — сборка проходит
- [ ] `npx tsc --noEmit` — ошибок не больше, чем до правки (базовая отметка: 54)

### Р1. Импорт не стирает работу клиента

- [ ] На пустой базе: Настройки → Импорт → файл плана счетов → «Заменить всё»
- [ ] Догрузить второй файл с другими счетами → «Добавить к существующим»
- [ ] **Ожидается:** счета из первого файла на месте, добавились новые

### Р2. Файл только с проводками не трогает план счетов

- [ ] Загрузить файл с колонками «Дата, Сумма, Дебет, Кредит»
- [ ] **Ожидается:** план счетов не изменился (раньше обнулялся)

### Р3. Документ остатков открывается заполненным

- [ ] Бухгалтерия → Начальные остатки → заполнить, провести
- [ ] Уйти на другую вкладку и вернуться
- [ ] **Ожидается:** строки и дата на месте, кнопка называется «Перепровести»

### Р4. Перепроведение не задваивает остатки

- [ ] Перепровести документ с другими суммами
- [ ] Журнал операций: отфильтровать по «ОСТ-»
- [ ] **Ожидается:** одна версия проводок, не две; сальдо счёта `000` — ноль

### Р5. Повторная загрузка склада не задваивает номенклатуру

- [ ] Склад → «Загрузить» → файл с товарами
- [ ] Загрузить тот же файл второй раз
- [ ] **Ожидается:** «новых 0, обновлено N», количество товаров не выросло

### Р6. READ_ONLY

- [ ] Деактивировать лицензию (или запустить без неё)
- [ ] Попробовать импорт и проведение остатков
- [ ] **Ожидается:** база не меняется, приложение не падает

### Р7. Ошибки строк показываются человеку

- [ ] Загрузить файл проводок, где в одной строке несуществующий код счёта
- [ ] **Ожидается:** в отчёте «Строка N: счёт XXXX не найден в плане счетов»,
      остальные строки загружаются

### Р8. Начальные остатки на языке интерфейса

- [ ] Настройки → Интерфейс → English; Бухгалтерия → Opening balances
- [ ] Повторить для Türkmen и для русского
- [ ] **Ожидается:** надписи, итоги и сообщения на выбранном языке; нигде не
      видно ни русского текста в чужом интерфейсе, ни ключей вида
      `opening.post`
- [ ] Нажать «Провести» на несошедшемся документе — список причин тоже на
      выбранном языке

## 🔁 Оплаты, склад, ОС и казначейство

### Автоматически

- [ ] `npm run check:ledger` — раздел «Счета ОС и денежные счета» без FAIL

### Р9. Оплата частями и переплата

- [ ] Провести счёт покупателю на 1 035 → «Принять оплату»: в окне остаток 1 035
- [ ] Ввести 2 000 → **Ожидается:** сумма не принимается
- [ ] Оплатить 500 → **Ожидается:** «Частичная оплата принята. Осталось оплатить 535», статус «Проведён»
- [ ] Повторно «Принять оплату» → подставлено 535 → оплатить → **Ожидается:** статус «Оплачен», дебиторка 0
- [ ] То же для счёта поставщика

### Р10. Аннулирование возвращает товар

- [ ] Провести счёт покупателю на 2 шт → аннулировать → **Ожидается:** остаток на складе и в карточке вернулся
- [ ] Провести счёт поставщика на 10 шт → аннулировать → **Ожидается:** остаток и средняя себестоимость как до поставки

### Р11. Начальное количество и приход проводятся

- [ ] Склад → «Добавить товар», количество 10, себестоимость 200 → без склада и счёта сохранить нельзя
- [ ] Выбрать склад и счёт-источник → **Ожидается:** 10 шт на складе, проводка Дт «Запасы» / Кт выбранный счёт на 2 000
- [ ] «+» → 5 шт по 260 из кассы → **Ожидается:** 15 шт, средняя 220, проводка Дт «Запасы» / Кт «Касса» на 1 300
- [ ] Счёт запасов в списке счетов оплаты не предлагается

### Р12. Код счёта уникален

- [ ] Создать второй счёт с кодом 1010 → **Ожидается:** «Счёт с кодом 1010 уже есть»

### Р13. ОС и казначейство

- [ ] План: `5200 Амортизация ОС` создан раньше `1600 Основные средства`
- [ ] Новое ОС на 12 000 с проводкой из кассы → **Ожидается:** Дт `1600` / Кт `1010`, у `5200` ноль
- [ ] Источник оплаты = «Основные средства» → **Ожидается:** отказ
- [ ] Казначейство → Ликвидность → **Ожидается:** «Касса» равна сальдо счёта «Касса»

