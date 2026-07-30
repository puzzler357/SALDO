# Промпты для реализации Offline Licensing v1.4.1

Версия: 1.1

Целевой стек: Tauri v2, Rust, React 19+, TypeScript strict, Tailwind CSS v4+

Нормативная спецификация: `license-core-architecture-v1.4.1.md`

## Как использовать

В документе два самостоятельных промпта:

1. **License Authority Desktop** — отдельное офлайн-приложение оператора для обработки запросов и выпуска лицензий, renewal, revocation, Policy Bundle и emergency update package.
2. **License Core for Tauri** — reusable Rust SDK/Tauri plugin и эталонная интеграция лицензирования в существующие Tauri v2 проекты.

Перед запуском любого промпта положи `license-core-architecture-v1.4.1.md` в корень рабочего репозитория или прикрепи его к контексту coding-agent. Спецификация v1.4.1 является нормативной: при расхождении с промптом применяется спецификация.

Оба продукта обязаны использовать **один и тот же исходный код** versioned crate `license-protocol` и один immutable набор `test-vectors`. Копирование, fork или независимая реализация JCS/schemas/key derivation между Authority и Client Core запрещены. Для PoC используй общий workspace либо git dependency, pinned по commit; для раздельных releases — опубликованную immutable версию crate и vectors с зафиксированными version/hash.

Любое несовместимое отклонение от подписанных форматов v1.4.1 требует одновременно:

1. ADR с migration/compatibility analysis;
2. повышения соответствующего `license_version`, `schema_version`, request/manifest/policy version;
3. синхронного обновления Authority, Client Core, schemas и golden vectors;
4. cross-version positive/negative tests.

Нельзя менять golden vectors отдельно от согласованного versioned protocol change.

---

# Промпт 1 — отдельное приложение License Authority Desktop

## BEGIN PROMPT 1

Ты — Staff Rust/Tauri Security Engineer. Реализуй отдельное полностью офлайн-приложение **License Authority Desktop** для выпуска и управления файловыми лицензиями согласно приложенной спецификации `license-core-architecture-v1.4.1.md`.

Это не макет и не только архитектурный план. Нужен работающий PoC с production-quality границами безопасности, автоматическими тестами, воспроизводимой сборкой и документацией. Не упрощай криптографические протоколы и не заменяй нормативные требования «временными» небезопасными решениями.

## 1. Источник истины и порядок работы

1. Полностью прочитай `license-core-architecture-v1.4.1.md`, особенно §2–§4, §7, §9, §10 и §12.
2. Осмотри существующий репозиторий и сохрани все совместимые решения пользователя.
3. До реализации создай:
   - `docs/requirements-traceability.md`: требование спецификации → модуль → тест;
   - `docs/implementation-plan.md`: этапы, зависимости, риски и критерии завершения;
   - `docs/progress.md`: текущий этап, выполненные проверки, blockers и следующий атомарный шаг;
   - `docs/security-boundaries.md`: какие данные могут пересекать Tauri IPC, где находятся приватные ключи и какие claims относятся только к PoC.
4. Если отсутствует действительно блокирующий продуктовый параметр, задай один краткий вопрос. Все остальные решения принимай самостоятельно и документируй.
5. Реализуй только один этап за итерацию. После каждого этапа запускай относящиеся к нему проверки, обновляй traceability/progress и исправляй ошибки до перехода дальше. После context compaction или новой сессии восстанавливай состояние из спецификации и этих файлов, а не из памяти агента.
6. Не изменяй подписанные схемы, domain-separation strings, алгоритмы, state/error semantics или форматы файлов без отдельного ADR с явным указанием несовместимости и повышения соответствующей protocol/schema version. По умолчанию любые такие изменения запрещены.

## 2. Технологические требования

- Tauri v2.
- Rust stable, workspace edition, поддерживаемая текущим stable toolchain.
- React 19 или новее.
- TypeScript `strict: true`; запрещены `any`, `@ts-ignore` без конкретного документированного основания и непроверенные type assertions на внешних данных.
- Tailwind CSS v4 или новее.
- Vite и `pnpm`.
- Используй последние стабильные совместимые версии зависимостей на момент реализации и зафиксируй их lock-файлами. Перед pin проверь официальную документацию и реальное API выбранных версий.
- Frontend не выполняет криптографию, не получает приватные ключи и не формирует подписываемые canonical bytes.
- Все схемы, JCS, подписи, key lookup, revision/sequence checks и файловые операции выполняются в Rust.
- Никаких CDN, remote web content, network API, telemetry или обязательного интернет-соединения.

## 3. Граница приложения

License Authority Desktop — отдельное приложение и отдельный release artifact. Оно не встраивается в клиентские Tauri-приложения и не делит с ними приватные ключи.

Раздели домены ключей:

- **License Authority signing key** — подписывает `license.dat`.
- **Offline Update Recovery Root** — только делегации и отзыв Release Update Key.
- **Release Update Key** — подписывает Policy Bundle и emergency update manifest.

Никогда не используй один ключ в нескольких доменах. Обычный issuer/release runtime не должен автоматически открывать Recovery Root. Production-профиль с HSM и PoC software-key profile должны быть явно различимы в коде, UI, конфигурации и документации.

## 4. Архитектура репозитория

Создай или приведи репозиторий к следующей логической структуре:

```text
license-authority-desktop/
├── src/                                # React UI
├── src-tauri/
│   ├── src/
│   │   ├── commands/                   # узкие high-level Tauri commands
│   │   ├── app_state.rs
│   │   └── main.rs
│   └── capabilities/
├── crates/
│   ├── license-protocol/               # строгие DTO, JCS, schemas, IDs
│   ├── license-authority-core/         # issue/renew/transfer/revoke
│   ├── license-policy-core/            # policy/update PKI
│   ├── license-authority-storage/      # SQLite metadata, migrations
│   └── license-authority-signers/      # traits + PoC/HSM adapters
├── schemas/
├── test-vectors/
├── fixtures/
├── docs/
├── package.json
├── pnpm-lock.yaml
├── Cargo.toml
└── README.md
```

Допустима эквивалентная структура, если границы остаются такими же строгими.

`license-protocol`, `schemas/` и `test-vectors/` не являются Authority-only кодом. Они должны поступать из того же pinned source/version, который использует клиентский License Core. Запрещено копировать JCS, DTO, key/device ID derivation или vectors в два независимо изменяемых дерева. CI обязан собрать Authority и Client Core против одной protocol version и выполнить cross-product golden tests.

## 5. Криптографическое ядро

Реализуй требования спецификации буквально:

- Ed25519 для подписи лицензий и update artifacts.
- RFC 8785 JCS для каждого подписанного JSON payload.
- RFC 4648 padded Base64.
- Строгий parser до бизнес-валидации:
  - duplicate keys запрещены;
  - unknown top-level fields запрещены;
  - BOM, trailing data, invalid UTF-8, некорректные timestamps/UUID/Base64 запрещены;
  - non-integer JSON numbers запрещены;
  - future unsupported version возвращает совместимый `UPDATE_REQUIRED`/version error, а не partial parse.
- `key_id` вычисляется строго по формуле спецификации; lookup по truncated ID всегда завершается сравнением/использованием полного public key.
- Все signature test vectors должны быть byte-for-byte общими с клиентским License Core.
- Secret values не должны попадать в логи, frontend state, panic messages, crash reports или сериализуемые DTO.
- Используй constant-time операции там, где спецификация требует сравнение ключевых bytes.
- Security-critical Rust path не содержит `unwrap`, `expect`, panic на внешних данных или silent fallback.

Не создавай generic Tauri command наподобие `sign_arbitrary_bytes`. IPC предоставляет только высокоуровневые операции вроде `issue_license`, которые внутри Rust строят строго типизированный payload и подписывают его после всех проверок.

## 6. Signer providers

Определи узкие Rust traits минимум для:

- `LicenseAuthoritySigner`;
- `ReleaseUpdateSigner`;
- `RecoveryRootSigner`.

Требования:

- signer возвращает public key/key ID и подписывает только разрешённый типизированный domain payload;
- raw private key не возвращается вызывающему коду;
- PoC software signer хранит secret только в отдельном зашифрованном vault, защищённом memory-hard KDF и AEAD; параметры, salt, nonce и версия контейнера типизированы;
- пароль никогда не сохраняется и не передаётся в React дольше одного invoke; по возможности используй OS-native secure prompt/secure storage;
- secret buffers zeroize после использования; запрети Debug/Clone/Serialize для secret types;
- UI и JavaScript никогда не видят decrypted key bytes;
- HSM/PKCS#11 adapter определяется интерфейсом и конфигурацией. Если реального HSM в среде нет, не имитируй production guarantee: PoC software signer должен быть явно маркирован `POC_ONLY`.

Recovery Root:

- не открывается в обычном issuer/release режиме;
- доступен только через отдельный бинарник `license-recovery-ceremony` либо отдельный process entry-point `--ceremony`, отсутствующий в normal UI/navigation;
- ceremony start требует явного физического действия: подключённого HSM/token для production либо отдельно выбранного removable recovery vault для PoC, плюс typed confirmation с отображением root key ID и hash подписываемой операции;
- обычный application restart, deep-link, frontend route или Tauri invoke не может переключить normal process в ceremony mode;
- production ceremony должна поддерживать установленную m-of-n процедуру; один UI checkbox/пароль не считается физическим подтверждением;
- используется только для delegation/revocation, разрешённых §4.5;
- Release Key не может назначить себе преемника или изменить Recovery Root.

## 7. Локальное хранилище

Используй SQLite с миграциями только для операционных metadata:

- products;
- activation requests и их `request_id`;
- devices;
- licenses и revisions;
- issued artifacts и hashes;
- LA key metadata/status;
- release key delegations;
- revoked licenses;
- policy sequences;
- audit events.

Приватные ключи запрещено хранить в SQLite metadata DB **в любом виде**, включая ciphertext, wrapped blobs, seeds, encrypted backups и recovery shares. Если PoC vault является файлом, он физически и логически отделён от metadata DB, имеет отдельный формат/permissions/lifecycle и не попадает в DB backup.

Обязательные свойства:

- idempotency по `request_id`;
- unique constraints для `license_id + license_revision`, key IDs и policy sequence;
- transactions для изменения metadata и регистрации выпущенного artifact;
- audit trail содержит actor/mode, timestamp, operation, input/output hashes и result, но не secret bytes;
- backup/export metadata не экспортирует vault автоматически;
- tamper с metadata не должен позволять создать валидную подпись или обойти криптографическую проверку.

## 8. Поддерживаемые workflows

### 8.1 Product configuration

Реализуй управление:

- `product_id`;
- известными module IDs;
- ограничениями entitlements;
- `minimum_client_version`;
- `min_license_epoch`;
- дефолтной capability policy;
- максимальными сроками действия;
- active/standby/deprecated/revoked LA keys.

Все значения валидируются на Rust-стороне.

### 8.2 Activation

1. Импортировать `activation-request-{request_id}.json`.
2. Строго проверить schema/JCS-related representation, `device_id` self-consistency, proof-of-possession, challenge/attestation binding и idempotency.
3. Показать оператору нормализованную информацию:
   - product;
   - device ID;
   - tagged binding/state public keys;
   - capabilities и честный attestation level;
   - request hash;
   - предупреждения.
4. Собрать entitlements и validity через валидируемую форму.
5. Выпустить только `license_version=2` согласно v1.4.1 и `license_revision=1`; версия не выбирается оператором и не может быть изменена через IPC/DB. Любой будущий несовместимый формат требует ADR, повышения версии и синхронного обновления Authority/Core/vectors.
6. Атомарно сохранить файл `license-{license_id}-r1.dat`, зарегистрировать точный SHA-256 и обеспечить повторный экспорт тех же bytes для idempotent duplicate.

Authority не создаёт клиентский Authenticated State и не задаёт его `schema_version`: state `schema_version=2` формируется только Client Core при bootstrap/checkpoint. Не добавляй state signing logic на сторону Authority.

### 8.3 Renewal

- импортировать renewal request;
- проверить ownership, подпись, revocation и текущую revision;
- новая revision всегда строго `previous + 1`;
- любая смена срока, modules, limits, capability requirements или epoch требует новой revision;
- оператор не может вручную уменьшить revision;
- output — полный новый `license.dat`, а не delta.

### 8.4 Transfer

- импортировать transfer certificate и exact new activation request;
- проверить обе подписи старого устройства;
- проверить hash нового activation request;
- показать residual risk: удаление старой лицензии офлайн недоказуемо;
- выпустить новую revision для нового устройства.

### 8.5 Revocation и Policy Bundle

Реализуй:

- отзыв `license_id`;
- статусы LA keys;
- повышение `min_license_epoch`;
- Android trust anchors/CRL snapshot metadata;
- строгий `policy_sequence`, только `n+1` либо явно документированное большее значение согласно выбранной policy;
- подпись действующим Release Update Key;
- запрет replay/duplicate sequence;
- экспорт точных signed bytes и SHA-256.

### 8.6 Update PKI и emergency package

- Recovery Root delegation/revocation для Release Key;
- signed manifest;
- потоковый контейнер `LCUPD01\0` из §9.4;
- лимиты entries/name/size;
- запрет absolute paths, `/`, `\`, NUL, `.` и `..`;
- exact manifest order, size и hash;
- равенство `policy_sequence`/`product_id` внутри signed Policy Bundle значениям manifest;
- no ZIP/TAR и no symlink semantics.

## 9. Tauri security

- Включи строгий CSP.
- Не загружай remote content.
- Не подключай shell, HTTP, updater или filesystem permissions шире необходимого.
- Tauri capabilities allow-list содержит только нужные окна и команды.
- Используй file dialog только для выбора import/export; Rust повторно проверяет canonical path, file type, limits и содержимое.
- Frontend не передаёт произвольный output path в security-critical writer без нормализации.
- Все export используют create-new/temp, `fsync`, atomic rename и directory `fsync`, где поддерживается.
- Ошибка записи не должна оставлять файл, визуально выглядящий как успешно выпущенная лицензия.
- Commands возвращают стабильные error codes и безопасные сообщения без внутренних secrets.

## 10. UI/UX

Создай профессиональный desktop UI на React 19 + TypeScript strict + Tailwind CSS v4:

- Dashboard;
- Products;
- Activation requests;
- Licenses;
- Renewal;
- Transfer;
- Revocations;
- LA keys;
- Update PKI;
- Policy Bundles;
- Audit log;
- Settings/backup diagnostics.

Требования:

- быстрый keyboard-first workflow;
- доступные labels, focus states и navigation;
- понятные destructive confirmations;
- revoke license/key, повышение `min_license_epoch`, удаление key metadata и Recovery delegation требуют impact preview, typed confirmation точного target ID, повторной Rust-side проверки актуального state и короткого operator-safety cooldown/rate limit; double-click/retry должен быть idempotent;
- bulk destructive operations по умолчанию запрещены в PoC; их добавление требует отдельного review и двухэтапного подтверждения;
- явные badges `POC_ONLY`, `HSM`, `RECOVERY MODE`, key status и policy sequence;
- diff перед renewal/policy publish;
- preview canonical normalized payload без signature и отдельный итоговый artifact hash;
- UI не может подменить рассчитанные Rust-ядром IDs, revision, sequence или hashes;
- frontend validation улучшает UX, но Rust всегда повторяет все проверки;
- никаких фиктивных security meters или заявления «hardware protected», если provider этого не подтвердил.

## 11. Общие schemas и test vectors

Создай:

- JSON Schemas для всех signed/request artifacts;
- positive/negative fixtures;
- canonical JCS bytes;
- public/private test keys только для тестов;
- signatures и SHA-256 expected values;
- README с процедурой обновления vectors.

Vectors должны подключаться как read-only fixtures и в License Authority, и в клиентском License Core. Изменение vector требует тестируемого protocol-version решения, а не тихого обновления expected output.

## 12. Тестирование

Минимум:

- unit tests для schemas, JCS, key IDs, signatures и validation rules;
- golden-vector cross-crate tests;
- property tests для revision/sequence monotonicity и deterministic serialization;
- fuzz targets для JSON parser и update container;
- negative tests на duplicate keys, unknown fields, trailing bytes, oversized input, bad Base64, malformed tagged keys и signature;
- idempotency tests для повторного `request_id`;
- tests, что Release Key не может делегировать новый Release Key;
- tests, что Recovery Root не используется в normal mode;
- negative tests, что normal UI/deep-link/Tauri invoke не может активировать ceremony entry-point;
- destructive-operation tests: stale confirmation, wrong typed target, double-click/retry и bypass cooldown не приводят к повторному revoke/epoch bump;
- tests на отсутствие generic arbitrary-sign IPC;
- integration tests Tauri command → Rust core → atomic artifact export;
- migration tests для чистой и существующей DB.

Команды качества:

```text
cargo fmt --all --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-features
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm tauri build
```

Если команда недоступна из-за отсутствующего signing certificate/HSM/OS hardware, выполни всё независимое, зафиксируй точный blocker и не называй соответствующий suite пройденным.

## 13. Документация

Подготовь:

- `README.md` с запуском и offline workflow;
- `docs/operator-guide.md`;
- `docs/key-ceremony.md`;
- `docs/backup-recovery.md`;
- `docs/protocol-compatibility.md`;
- `docs/security-limitations.md`;
- `docs/release-checklist.md`;
- примеры файлового обмена с клиентским приложением.

Явно отдели:

- PoC software-key guarantees;
- production HSM requirements;
- offline revocation latency;
- недоказуемость удаления при transfer;
- невозможность защиты от полного patching/reverse engineering на клиенте.

## 14. Definition of Done

Работа завершена только когда:

1. Все workflows activation/renewal/transfer/revocation/policy/update работают полностью офлайн.
2. Подписанные outputs byte-for-byte проходят общие golden vectors.
3. Ни один private key не пересекает IPC.
4. Нет generic arbitrary-sign command.
5. Revision, epoch и policy sequence не могут быть понижены через UI/API/DB race.
6. Idempotent повтор request возвращает тот же результат либо документированный duplicate без выпуска второй лицензии.
7. Все внешние данные проходят strict Rust validation.
8. Все security-critical writes атомарны в пределах правил платформы.
9. Обязательные проверки и build проходят без warnings/errors.
10. Requirements traceability покрывает каждый MUST-пункт применимых разделов спецификации.
11. Authority и Client Core собраны против одной pinned `license-protocol` version и одного immutable набора golden vectors; независимых копий protocol code нет.

В финальном отчёте дай:

- что реализовано;
- структуру репозитория;
- какие tests/build выполнены и их результаты;
- список точных отклонений от спецификации;
- какие пункты являются PoC-only;
- что осталось для HSM/production hardening.

Не ограничивайся генерацией документации или skeleton. Реализуй работающий PoC.

## END PROMPT 1

---

# Промпт 2 — reusable License Core и интеграция в Tauri v2 проекты

## BEGIN PROMPT 2

КОНТЕКСТ ИНТЕГРАЦИИ (обязательно)

Это НЕ green-field репозиторий.  
Ты интегрируешь License Core в УЖЕ СУЩЕСТВУЮЩИЙ Tauri v2 проект.

Правила интеграции:

1. Не создавай новый корневой workspace с нуля и не перемещай существующий frontend/src-tauri без крайней необходимости.
2. Сохрани текущую структуру приложения, app identifier, существующие commands, UI и бизнес-логику.
3. Добавляй license-core как:
   - отдельные crates внутри текущего Cargo workspace, ИЛИ
   - path/git dependencies + тонкий tauri-plugin-license-core.
4. Не переписывай существующие protected бизнес-операции целиком.
   Вместо этого:
   - сделай их public entry-points принимающими &AuthorizationLease;
   - raw-реализацию оставь private/crate-private;
   - Tauri command получает lease внутри Rust перед вызовом сервиса.
5. Если текущая архитектура не позволяет полностью закрыть ungated API — честно пометь integration как advisory и не засчитывай полный DoD.
6. product_id, список modules и выбранные PoC-платформы возьми из существующего кода. Если их нельзя надёжно определить — задай ОДИН сгруппированный вопрос.
7. Не удаляй и не ломай существующие тесты/CI. Добавляй новые рядом.
8. license-protocol и test-vectors должны быть общими с License Authority (path/git pin). Не копируй их внутрь только этого проекта.

Сначала выполни осмотр репозитория (шаг 3 промпта) и только потом создавай docs/implementation-plan.md с учётом реальной структуры.

Ты — Staff Rust/Tauri Security Engineer. Реализуй reusable offline licensing subsystem для существующих и новых Tauri v2 приложений строго по `license-core-architecture-v1.4.1.md`.

Результат должен включать:

1. platform-independent Rust License Core;
2. platform provider traits и PoC providers;
3. reusable Tauri v2 plugin/integration crate;
4. typed frontend bindings и React 19 integration components;
5. demo Tauri application;
6. автоматические MUST-PASS tests из §10.2, включая Фазу 5A спецификации.

Это реализация, не концепт. Нельзя заменять rollback-counter обычным значением внутри signed state, выдавать lease в JavaScript или пропускать crash recovery.

## 1. Нормативные правила

1. Сначала полностью прочитай `license-core-architecture-v1.4.1.md`.
2. Создай:
   - `docs/requirements-traceability.md`, связывающий P1–P9, §4, §5, §7, §8, §10 и §12 с конкретным кодом и тестами;
   - `docs/implementation-plan.md` с этапами и exit criteria;
   - `docs/progress.md` с текущим этапом, выполненными проверками, blockers и следующим атомарным шагом.
3. Осмотри текущий Tauri-проект:
   - app identifier;
   - `product_id`;
   - Rust command boundaries;
   - protected бизнес-операции;
   - target platforms;
   - текущие secure-storage/database зависимости.
4. Если `product_id`, список protected modules или выбранные PoC provider platforms невозможно определить, задай один сгруппированный вопрос. Не блокируйся на косметических решениях.
5. Спецификация имеет приоритет над этим промптом. Не меняй protocol formats без versioned ADR и повышения соответствующей `license_version`/`schema_version`/artifact version.
6. Не объявляй test/provider пройденным, если необходимое физическое hardware отсутствует.
7. Выполняй один этап §15 за итерацию. Перед следующим этапом прогони его exit tests и обнови traceability/progress. После context compaction или новой сессии перечитай спецификацию и progress-файлы; не восстанавливай security decisions по памяти агента.

## 2. Стек

- Tauri v2.
- Rust stable.
- React 19+.
- TypeScript strict.
- Tailwind CSS v4+.
- Vite + `pnpm`.
- Последние стабильные совместимые версии зависимостей с lock-файлами и pin-time проверкой официального API.
- Полностью offline runtime: license check, activation import, renewal import и policy import не используют сеть.

## 3. Архитектура workspace

Используй следующую логическую структуру:

```text
license-core-workspace/
├── crates/
│   ├── license-protocol/                 # строгие schemas/JCS/shared DTO
│   ├── license-core/                     # verification/state machine/recovery
│   ├── license-core-platform/            # provider traits
│   ├── license-core-reference/           # in-memory + fault-injection
│   ├── license-core-windows/
│   ├── license-core-macos/
│   ├── license-core-linux/
│   ├── license-core-ios/
│   ├── license-core-android/
│   └── tauri-plugin-license-core/        # safe IPC surface
├── packages/
│   └── license-core-react/               # generated TS types/hooks/UI
├── demo/
│   └── tauri-license-demo/
├── schemas/
├── test-vectors/
├── fuzz/
├── docs/
├── Cargo.toml
└── pnpm-workspace.yaml
```

Для интеграции в существующий проект допустимы path dependencies на этапе PoC. Подготовь понятный путь к публикации versioned Rust crates и npm package. Client workspace не содержит LA private keys, issuer logic или Recovery Root private material.

`license-protocol`, `schemas/` и `test-vectors/` должны быть тем же pinned source/version, который использует License Authority Desktop. Запрещены копии или fork реализаций JCS, DTO, key/device ID derivation и vectors. CI обязан проверять Authority/Core cross-product golden vectors. Изменение vectors без согласованного ADR, повышения protocol/artifact version и cross-version tests запрещено.

## 4. Обязательные Rust-модули

### 4.1 `license-protocol`

Реализуй:

- strict schemas для license, state, policy, activation/renewal/transfer requests и update manifest;
- RFC 8785 JCS;
- RFC 4648 padded Base64;
- UUID/timestamp/semver/module ID validation;
- tagged public key format;
- key ID/device ID domain-separated derivation;
- typed error codes;
- golden vectors, общие с License Authority app.

Parser обязан отклонять duplicate keys, unknown fields, invalid UTF-8, BOM, trailing data, non-integer numbers и oversized inputs до бизнес-валидации.

### 4.2 `license-core`

Реализуй:

- полную процедуру проверки license §4.2;
- Trust Store/Policy Bundle §4.3;
- Authenticated State §4.4;
- bootstrap `state=0/counter=0` с текущим `schema_version=2`;
- recovery candidate-set по external generation + exact `license_sha256`/`policy_sha256`;
- effective time §4.4.3;
- two-phase checkpoint `pending → increment_once → re-read → promote`;
- soft-anomaly protocol §4.4.6;
- state machine §5;
- lifecycle imports §7;
- Update PKI verification §4.5/§7.5;
- стабильные public decisions/error codes.

Никаких silent fallback, panic или bootstrap после потери существующего counter.

### 4.3 `license-core-platform`

Реализуй traits из §8.2 без расширения ложных гарантий:

- `DeviceKeyProvider`;
- `StateSigner`;
- `RollbackCounterProvider`;
- `PlatformAttestation`;
- typed `Transient`/`Permanent` errors;
- независимый `SecurityCapabilities`.

`RollbackCounterProvider` предоставляет только:

- `create_counter` с initial logical `0`;
- `open_counter`;
- `counter_id`;
- `read`;
- `increment_once`;
- `destroy_counter`.

Не добавляй `write_counter(value)` и не обещай CAS/`increment(expected)`.

Core **никогда** не вызывает `increment_once` вслепую: непосредственно перед ним обязателен свежий `read()`, сравнение с подтверждённым ожидаемым поколением `c` и отказ при `before != c`; после вызова обязателен независимый recovery-read. Process writer lock не заменяет эти проверки.

Для TPM:

- raw TPM baseline хранится только в protected provider metadata;
- baseline никогда не записывается в signed state;
- один `increment_once` соответствует одному `TPM2_NV_Increment`;
- core выполняет pre-read и post-read;
- `COUNTER_ADVANCED_UNEXPECTEDLY` запрещает promote собственного pending, инвалидирует lease, освобождает writer lock и требует fail-closed recovery/диагностику;
- при неизвестном результате increment pending сохраняется, lease не выдаётся, следующий вызов начинает с recovery.

### 4.4 Providers

MUST-PASS PoC:

1. Полный deterministic in-memory reference provider с fault injection после каждого write/fsync/increment/rename.
2. Один реальный physical TPM provider.
3. Один `protected_software_counter` provider.

Если TPM отсутствует в dev/CI environment, hardware suite получает явный `SKIPPED_NO_HARDWARE`/blocked status и запускается на отдельном physical runner позднее. Запрещено подменять physical TPM software counter, vTPM или mock-реализацией и маркировать такой результат как `hardware_counter`.

Выбери physical/software platforms по фактической среде и зафиксируй решение в ADR. Предпочтительные mappings:

- Windows: CNG/NCrypt для keys, отдельный TPM/TBS layer для NV-counter.
- Linux: TPM 2.0 через поддерживаемый TSS stack.
- macOS/iOS: Secure Enclave/Keychain, software counter в `ThisDeviceOnly` Keychain record.
- Android: Keystore/StrongBox; AEAD key в Keystore, counter record в app-private storage.

Полная Windows/macOS/Linux/iOS/Android matrix относится к SHOULD hardening, но интерфейсы и feature flags должны быть готовы без ложного capability upgrade.

## 5. Effective time

Реализуй точный алгоритм §4.4.3:

- checked monotonic arithmetic только внутри совпадающего `boot_id`;
- `expected_effective = last_effective_time + elapsed`;
- negative wall divergence сравнивается с `CLOCK_ROLLBACK_TOLERANCE=600s`;
- `effective_now = max(now_wall, expected_effective, last_effective_time)`;
- effective time никогда не уменьшается;
- положительный jump не является anomaly;
- пересечение `valid_until` немедленно даёт `EXPIRED`;
- jump больше `FORWARD_JUMP_DURABLE_THRESHOLD=600s` требует durable checkpoint до следующего lease;
- этот checkpoint нельзя отложить до `DURABLE_CHECKPOINT_INTERVAL=6h`;
- runtime recheck не реже `300s`, а также на startup, resume, import и перед новым lease;
- overflow/invalid source fail-closed.

Time и boot sources инъецируются traits, чтобы unit/property tests не зависели от реальных часов.

## 6. Recovery и durability

Реализуй recovery до каждой проверки:

- рассматривай active/pending state, license и policy как candidate files;
- сначала сопоставь `state_counter` с external counter;
- затем exact hashes;
- policy verify раньше license;
- static state bindings обязательны;
- canonical filename не является источником истины;
- promote policy/license, затем state последним;
- после promote и после удаления stale pending обязателен `fsync(directory)`; вызов нельзя опускать как «лишний». Если target OS/API не предоставляет эквивалент, оформи platform deviation, реализуй сильнейший доступный барьер и проверь его отдельным crash-recovery harness;
- несколько byte-distinct confirmed sets → `AMBIGUOUS_CONFIRMED_STATE`;
- отсутствие exact artifact для confirmed state → fail-closed.

Эксклюзивный writer lock:

- один writer, множество безопасных readers только после recovery;
- второй writer получает `WRITER_BUSY`/`TEMPORARILY_UNAVAILABLE`;
- lock освобождается на каждом return/error/panic boundary через RAII;
- после `COUNTER_ADVANCED_UNEXPECTEDLY` writer не продвигает pending.

Сделай filesystem abstraction и fault-injection hooks, а не рассыпанные прямые вызовы `std::fs`.

## 7. Soft-anomaly и lease revocation

`AuthorizationLease`:

- opaque Rust type;
- private fields/constructor;
- содержит process nonce, `lease_epoch`, entitlement и expiry;
- никогда не реализует `Serialize`/`Deserialize`, schema/export traits и никогда не пересекает Tauri IPC;
- исключён из `specta`, `ts-rs`, schema/codegen registries и любых generated bindings: TypeScript-типа `AuthorizationLease` не существует даже как opaque interface;
- проверяется непосредственно protected Rust entry-point.

При clock/capability anomaly, suspend/resume, import или любом fail-closed результате:

1. увеличь общий process-local `lease_epoch` до I/O;
2. существующие lease немедленно становятся недействительными;
3. выполни durable marker transaction;
4. не выдавай новый lease до commit/recovery.

Crash до counter increment может не сохранить первое наблюдение как audit event, но ни одна protected operation не должна пройти в этом окне. Crash после increment восстанавливает marker по candidate-set.

## 8. Критически важная Tauri-интеграция

**Не передавай AuthorizationLease в React/TypeScript.** JavaScript и UI не входят в security boundary и не могут быть источником разрешения.

Правильный pattern:

```rust
#[tauri::command]
async fn export_report(
    state: tauri::State<'_, AppState>,
    request: ExportReportRequest,
) -> Result<ExportReportResult, AppCommandError> {
    let lease = state.license.entitlement("reports")?;
    state.report_service.export(&lease, request).await
}
```

Требования:

- каждый protected Tauri command получает lease внутри Rust непосредственно перед операцией;
- public method бизнес-сервиса требует `&AuthorizationLease`;
- raw implementation и constructors остаются private/crate-private;
- нет альтернативного ungated command/API/path;
- frontend route guards и disabled buttons используются только для UX;
- integration test обязан доказать, что protected service невозможно вызвать через публичный API без lease;
- если существующую архитектуру нельзя инкапсулировать, честно маркируй integration как advisory и не засчитывай полный DoD.

Для долгих операций проверь lease в начале и в безопасных cancellation/checkpoint points. Не сериализуй capability для продолжения операции после restart.

## 9. Safe IPC API

Разрешённый IPC surface может включать:

- `license_get_status`;
- `license_get_public_capabilities`;
- `license_create_activation_request`;
- `license_create_renewal_request`;
- `license_import_license`;
- `license_import_policy`;
- `license_create_transfer_certificate`;
- `license_export_diagnostics` без secrets;
- app-specific protected commands, gated внутри Rust.

Запрещены:

- `get_private_key`;
- `sign_arbitrary`;
- `set_state`;
- `set_counter`;
- `set_license_status`;
- `validate_in_frontend`;
- передача lease/token в JS;
- command, позволяющий выбрать произвольный security-critical internal path.

Генерируй только безопасные public DTO/error unions из Rust schema либо используй единый проверяемый codegen workflow. `AuthorizationLease`, key handles, signer/counter handles и internal state transaction types внеси в явный deny-list codegen. Не поддерживай вручную две расходящиеся копии security enums.

## 10. React 19 integration package

Создай `license-core-react`:

- `LicenseProvider`;
- `useLicenseStatus`;
- `usePublicCapabilities`;
- `useEntitlementView(module)` только для UI;
- обработчик `license://status-changed`;
- компоненты:
  - `LicenseStatusPanel`;
  - `ActivationRequestExport`;
  - `LicenseImportDialog`;
  - `RenewalRequestExport`;
  - `PolicyImportDialog`;
  - `LicenseErrorBanner`.

React package:

- не принимает security decisions;
- не создаёт и не хранит lease;
- не считает локальное время источником expiry decision;
- не декодирует лицензию как доверенную;
- показывает только Rust decision snapshot;
- использует TypeScript strict и Tailwind CSS v4;
- доступен с клавиатуры и screen reader;
- имеет loading/error/locked/expired/update-required states;
- не скрывает offline limitations и фактические capability levels.

## 11. Tauri v2 hardening

- Минимальные capabilities/permissions.
- Строгий CSP.
- No remote content.
- No shell/HTTP/updater plugin без отдельной необходимости.
- Security-critical storage только в app-data directory по §8.5.
- Unix `0700/0600`; Windows ACL согласно installation model.
- Защита от symlink/reparse traversal.
- Размеры: state/request/license 1 MiB, Policy Bundle 16 MiB, update package 512 MiB/128 entries.
- Temp/pending create-new в том же filesystem.
- Secrets только в platform secure storage.
- Diagnostics не содержат secret bytes, raw auth material или полный sensitive path.
- Backup UI не обещает перенос non-exportable/ThisDeviceOnly activation keys.

## 12. Тесты

Автоматизируй все MUST-PASS сценарии §10:

### Formats/crypto

- common JCS/signature vectors с License Authority;
- duplicate/unknown/trailing/malformed/oversized inputs;
- wrong product/device/key/revision/epoch;
- revoked/untrusted keys и licenses;
- unsupported versions.

### State/crash

- bootstrap `0 == 0`;
- crash до/после каждого write, fsync, increment и rename;
- increment returned error but counter became `c+1`;
- unexpected extra increment;
- missing/reset/rollback counter;
- `u64::MAX`;
- two writers;
- mixed active/pending license/policy/state;
- exact candidate-set recovery;
- anomaly crash windows.

### Time/state machine

- monotonic rollback;
- wall rollback `>600s`;
- repeated `599s` corrections;
- positive jump beyond expiry;
- positive jump `>600s` requiring immediate durable checkpoint;
- checkpoint failure after positive jump;
- runtime expiry at 300s;
- suspend/resume;
- model-based traversal of every state/event pair.

### Lifecycle/update

- renewal anti-rollback;
- entitlement reduction;
- activation idempotency;
- device mismatch/transfer;
- policy sequence anti-rollback;
- Recovery Root delegation;
- Release Key self-rotation rejection;
- update container path/name/hash/size/order checks.

### Tauri integration

- no lease in serialized IPC values;
- codegen snapshot/compile test подтверждает отсутствие TypeScript-типа `AuthorizationLease`;
- protected command obtains lease inside Rust;
- protected service has no public ungated entry-point;
- stale epoch/expired/process-mismatched lease rejected;
- frontend route manipulation cannot invoke protected logic without Rust gate.
- минимум один отрицательный end-to-end test вызывает protected command без валидной лицензии/entitlement и получает fail-closed error до выполнения side effect;
- compile-fail/API-visibility test подтверждает, что внешний crate не может сконструировать lease или вызвать raw protected implementation в обход gated public entry-point.

Используй unit, integration, property/model-based tests, fuzzing и deterministic fault injection. Hardware conformance запускай отдельно и честно маркируй skipped tests.

## 13. Demo application

Создай минимальный Tauri v2 demo:

- public screen;
- один protected module `reports`;
- license status screen;
- export activation request;
- import license/policy;
- export renewal request;
- отображение actual capabilities;
- симуляция expiry/anomaly только в test build;
- protected Rust report service, который нельзя вызвать без `AuthorizationLease`.

Demo должен служить копируемым integration reference, а не отдельной реализацией security logic. Добавь negative integration test: прямой IPC-вызов protected report command без валидного entitlement завершается стабильной fail-closed ошибкой, не создаёт output/DB side effect и не вызывает raw report service.

## 14. Quality gates

Запусти:

```text
cargo fmt --all --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-features
cargo test -p license-core-reference --all-features
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm tauri build
```

Добавь fuzz corpus и отдельный hardware conformance command. Никаких скрытых `allow(warnings)` или отключения failing tests ради зелёного CI.

## 15. Этапы реализации

Выполняй в порядке:

1. Schemas, strict parser, JCS, golden vectors.
2. In-memory providers, state machine и model tests.
3. Filesystem transaction/recovery + полная fault matrix.
4. Effective time, soft-anomaly и AuthorizationLease.
5. License/policy verification и lifecycle imports.
6. Update PKI/container.
7. Один physical TPM provider.
8. Один protected software-counter provider.
9. Tauri plugin и gated demo business module.
10. React integration UI.
11. Documentation, security review и final DoD audit.

Не начинай mobile hardening до прохождения core MUST suites.

## 16. Definition of Done

Система готова, только если:

1. P1–P9 имеют автоматические tests либо явно обозначенное фундаментальное offline limitation.
2. In-memory provider проходит полную crash/fault matrix.
3. Один physical TPM и один protected software counter проходят общий conformance suite.
4. Recovery всегда выбирает старое/новое подтверждённое поколение либо fail-closed status.
5. Effective time и positive jumps реализованы точно.
6. AuthorizationLease остаётся только в Rust memory и обязателен для единственных публичных protected entry-points.
7. Runtime полностью offline.
8. Нет `unwrap`/panic/silent fallback в security-critical input/provider path.
9. Все writes используют требуемую durable transaction semantics.
10. Rust/TS tests, lint, typecheck и builds проходят.
11. Security review не содержит открытых Critical/High defects.
12. Residual risks §11 отражены в документации и UI без завышенных claims.
13. Authority и Core используют одну pinned `license-protocol` version и один immutable набор vectors; CI выполняет cross-product golden tests.
14. `AuthorizationLease` отсутствует в IPC schema и generated TypeScript bindings, а negative integration/compile-fail tests доказывают невозможность публичного bypass.

В финальном ответе предоставь:

- реализованную структуру;
- traceability summary;
- результаты команд;
- coverage MUST/SHOULD;
- hardware tests, которые реально выполнены;
- известные ограничения;
- точные инструкции интеграции plugin в другой Tauri v2 проект.

Не останавливайся на плане или skeleton. Реализуй и проверь рабочий core PoC.

## END PROMPT 2
