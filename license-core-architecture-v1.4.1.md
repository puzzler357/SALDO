# Architecture Specification v1.4.1 — License Core

**Офлайн-ядро лицензирования для приложения на Tauri 2 + Rust**
Платформы: Windows, macOS, Linux, iOS, Android
Статус: готово к передаче в разработку PoC (Rust, без UI)
Версия документа: 1.4.1 · Дата: 2026-07-28

**История ревизий:**
- v1.0 — исходная спецификация после закрытия критики по анализу угроз, HKDF/HW-key противоречия, replay state-файла, floating/renewal/backup-решений.
- v1.1 — по результатам независимой технической рецензии: canonical JSON и версионирование (4.2), edge-cases `state_counter`/fail-closed (4.4), конкретная tolerance-константа (4.4), уточнение `boot_id` (4.4), деградация `security_level` во время работы (4.2, 5), ротация root/intermediate сертификатов Android (6.4), разделение SQLCipher/подписанных файлов (3), Transient/Permanent-ошибки провайдеров (8.2), собственная ротация ключа emergency update (4.5), формальные свойства безопасности (2.6), доп. тесты приёмки (10).
- v1.2 — по результатам рецензии на v1.1: исправлен формат `device_public_key` (был некорректно зафиксирован в 32 байта — не вмещает P-256, 4.2), порядок шагов в 4.4 (security_level — чистая проверка до мутирующих операций со счётчиком), unified fail-closed для инициализации и обновления счётчика (4.4), явное правило авто-снятия `CLOCK_ANOMALY`/`SECURITY_LEVEL_WARNING` без отдельного UI-механизма (5), происхождение `key_id` State Signing Key (4.4), рекомендуемый порядок реализации PoC (10).
- v1.3 — по результатам рецензии на v1.2: устранены хрупкие числовые ссылки на шаги 4.4 в трейте (8.2) и в §10 (заменены смысловыми), добавлена отсутствовавшая строка `MONOTONIC_ANOMALY → LOCKED` в машину состояний (5), явно зафиксирован тегированный формат `device_public_key` в activation-request (7.1), явное побайтовое сравнение с тегом в процедуре проверки лицензии (4.2), уточнение, что `key_id` State Signing Key считается по нетегированным байтам ключа (4.4).
- v1.4 — закрыты блокирующие дефекты v1.3: bootstrap и crash-consistency внешнего счётчика; двухфазная запись `pending → counter increment → promote`; восстановление после сбоя; персистентные состояния предупреждений; полная проверка `product_id`, версии клиента, policy bundle, revocation и привязок state; защита от отката renewal/update; разделение key protection и rollback protection; холодный Recovery Root для emergency update; точные схемы файловых протоколов; полный набор негативных, crash- и property-based тестов PoC.
- v1.4.1 — формализованы effective-time и положительные wall-clock jumps; реалистичный TPM read/check/increment/read вместо недоступного hardware CAS; точный recovery согласованных state/license/policy candidate-set; fail-closed crash semantics soft-anomaly; явный порядок device binding checks; усиленный feature-gate contract; PoC MUST отделён от SHOULD/production hardening; закрыты consistency-замечания P1–P9 и update container.

---

## 1. Цели и область действия

License Core — библиотека (набор Rust-крейтов), встраиваемая в Tauri-приложение, которая:

- проверяет подлинность и срок действия лицензии без обращения к сети на всём пути проверки;
- привязывает лицензию к конкретному устройству через асимметричную пару ключей;
- обнаруживает манипуляции локальным временем и локальным состоянием приложения в объёме, честно описанном в разделе 2;
- поддерживает полный жизненный цикл лицензии — активацию, renewal, transfer, отзыв — целиком через обмен файлами (USB/email);
- документирует границы своей защиты как часть спецификации, а не как отдельный дисклеймер: часть атак не предотвращается в принципе, и это осознанное архитектурное решение офлайн-системы, а не недоработка реализации.

**Целевая система:** Täze Aý Miwe / SFA-платформа для полевых торговых представителей в СНГ и Центральной Азии — регион, где связь у конечного пользователя не гарантирована ни в момент активации, ни в момент повседневной работы. Отсюда системное требование: ни один путь проверки лицензии не должен зависеть от наличия сети.

**Вне области действия v1.4.1:**
- сетевой License Server и онлайн-активация;
- телеметрия использования (важно и для раздела 4.4 — tolerance-константы ниже фиксируются как PoC-константы, а не как значения, уточняемые полевой телеметрией, поскольку телеметрии в офлайн-модели нет по определению);
- настоящий concurrent/floating-лицензинг без LAN-координатора (см. раздел 11, п.1);
- UI и биллинг — покрываются отдельными компонентами продукта, не License Core.

**Формат результата:** данная спецификация — вход для реализации PoC на чистом Rust (без UI), приёмка которого описана в разделе 10.

---

## 2. Модель угроз

### 2.1 Допущения об окружении

License Core работает в среде, где пользователь — потенциальный атакующий на собственном устройстве:

- полный административный/root-доступ к ОС;
- возможность подключить отладчик к процессу приложения в любой момент его работы;
- возможность модифицировать бинарник (патчинг байт-кода, hex-редактирование, пересборка после реверс-инжиниринга);
- прямой доступ к файловой системе, включая зашифрованную SQLCipher-базу (ключ шифрования при этом не выдаётся пользователю напрямую, но физический доступ к файлу есть всегда);
- возможность манипулировать системными часами и монотонными часами ОС (в пределах, которые ОС вообще позволяет пользователю с его правами);
- возможность делать снапшоты виртуальной машины целиком (диск, память, включая состояние виртуального TPM, если он есть) и восстанавливать их;
- неограниченное время и стандартный инструментарий реверс-инжиниринга.

Явно **не предполагается**: у атакующего нет доступа к приватным ключам License Authority/Offline Recovery Root и внутренней инфраструктуре LA. Он может менять/удалять локальные bytes любых файлов, но не может создать модифицированную лицензию, Policy Bundle или update package, которые пройдут криптографическую проверку без компрометации соответствующего ключа.

### 2.2 Что защищено криптографически

| № | Свойство | Механизм | Раздел |
|---|---|---|---|
| 1 | Подлинность лицензии | Ed25519-подпись LA поверх license.dat, проверяемая по key_id из Trust Store | 4.2, 4.3 |
| 2 | Привязка лицензии к устройству | device_public_key в лицензии == публичный ключ License Binding Key устройства | 4.1, 4.2 |
| 3 | Целостность локального состояния | Подпись State Signing Key поверх canonical-сериализации state-файла | 4.4 |
| 4 | Отзыв ключа/лицензии | Подписанный Policy Bundle: статусы ключей, `revoked_licenses`, `min_license_epoch` | 4.3, 4.5 |
| 5 | Replay state-файла при сохранности независимого счётчика | Равенство `state_counter == rollback_counter`; старое поколение отклоняется | 4.4, 6 |
| 6 | Откат системных часов назад | Неубывающий `last_effective_time` плюс elapsed monotonic внутри одной boot-session | 4.4 |
| 7 | Откат renewal и entitlements | Строго возрастающий `license_revision`, зафиксированный в Authenticated State | 4.2, 4.4 |
| 8 | Откат security update | Строго возрастающий `policy_sequence`, подписанный Update Root и зафиксированный локально | 4.5 |

### 2.3 Что защищено только повышением стоимости обхода

| Механизм | Что именно поднимает | Честная граница |
|---|---|---|
| Anti-debug | Затрудняет присоединение отладчика к процессу в момент проверки лицензии | Обходится статическим патчингом бинарника без запуска под отладчиком |
| Self-integrity check | Обнаруживает модификацию собственного кода в памяти во время выполнения | Обходится патчингом самой проверки целостности до её первого запуска |
| Обфускация | Увеличивает трудозатраты на статический анализ и локализацию точки патча | Не мешает динамическому анализу с достаточным временем |
| Локальная проверка mobile attestation (App Attest / Key Attestation) без внешнего сервера | Криптографически подтверждает происхождение ключа/состояние загрузки | Проверяющий код исполняется на том же потенциально скомпрометированном устройстве — патч кода проверки полностью её нейтрализует |

### 2.4 Что не предотвращается в принципе

| Атака | Результат | Комментарий |
|---|---|---|
| Полный VM/системный snapshot rollback, включая виртуальный TPM | **NOT DETECTED** | Нет внешнего доверенного состояния для сверки — фундаментальное ограничение полностью офлайн-системы |
| Replay одного state-файла без одновременного отката программного защищённого счётчика | **DETECTED/BLOCKED** | Работает, пока защищённое хранилище счётчика не откатили вместе с файлом |
| Совместный откат state-файла и программного счётчика на платформе без аппаратного NV-counter | **NOT GUARANTEED** | Root/jailbreak/полный backup может откатить оба значения; это слабее аппаратной гарантии |
| Обход mobile self-attestation патчем бинарника | **NOT DETECTED** сверх общего anti-tamper результата | Тот же класс ограничения, что и патчинг в целом |
| Transfer без деактивации на старом устройстве | **NOT DETECTED** | Технически недоказуемо в офлайн-модели, держится на честности клиента (принимается как residual risk, раздел 11, п. 10) |
| Реверс-инжиниринг при неограниченном времени атакующего | Обход неизбежен в пределе | Цель раздела 2.3 — экономика атаки для целевого сегмента, не теоретическая невозможность |

### 2.5 Явное соответствие «атака → артефакт спецификации»

Каждая строка таблиц 2.2–2.4 имеет прямую проекцию в критерии приёмки PoC (раздел 10) — раздел 10 не вводит новых атак, а замеряет ровно то, что здесь заявлено.

### 2.6 Формальные свойства безопасности (кратко)

Компактная, проверяемая формализация позитивной части модели угроз (2.2) — то, что PoC обязан продемонстрировать в разделе 10:

| № | Свойство | Формулировка |
|---|---|---|
| P1 | License authenticity | Если подпись `license.dat` валидна, ключ разрешён установленным Policy Bundle, `license_id` отсутствует в локальном `revoked_licenses`, а `license_epoch` не ниже локального минимума — лицензия выпущена LA и не отозвана согласно последней установленной локальной политике |
| P2 | Device binding | Лицензия принимается конкретным устройством только если device_public_key лицензии == текущая публичная часть License Binding Key этого устройства |
| P3 | State integrity | state-{license_id}.dat принимается только если подпись State Signing Key над canonical-сериализацией валидна |
| P4 | State freshness | В устойчивом состоянии принятый `state_counter` равен независимому rollback-counter; файл с меньшим поколением отклоняется, а единственный crash-window восстанавливается из подписанного pending-state |
| P5 | Clock consistency | `last_effective_time` никогда не уменьшается; в пределах одной boot-session эффективное время дополнительно растёт не медленнее выбранных монотонных часов |
| P6 | Key revocation propagation | Лицензия, подписанная ключом со статусом revoked, отклоняется независимо от валидности самой Ed25519-подписи |
| P7 | Capability consistency | Лицензия переходит в `NORMAL` только если фактические `SecurityCapabilities` удовлетворяют типизированным `features.min_capabilities` |
| P8 | License rollback resistance | После принятия `license_revision = n` лицензия той же `license_id` с revision `< n` не принимается |
| P9 | Update rollback resistance | После принятия `policy_sequence = n` policy/update-пакет с sequence `≤ n` не применяется |

Эти свойства не заменяют модель угроз, а формализуют её; раздел 10 проверяет P1–P9 напрямую, а не переоткрывает их.

---

## 3. Trust Boundaries и Trusted Computing Base (TCB)

| Компонент TCB | Ответственность | Если скомпрометирован |
|---|---|---|
| Код проверки лицензии и подписи | Схема/JCS, подпись, product/device/revision/epoch/revocation/validity checks | Полная потеря защиты — принимается любая лицензия |
| Trust Store (LA) | Хранение публичных ключей LA, key_id, статусов | Принятие лицензий, подписанных отозванным ключом |
| Offline Update Recovery Root (4.5) | Неизменяемый корень для назначения/отзыва release update-ключей | Невозможность достоверно восстановить update-канал |
| Policy Bundle (4.3, 4.5) | Версионированные Trust Store, revocation, epochs, Android trust anchors | Принятие отозванных ключей/лицензий или откат политики |
| State Engine | Машина состояний (раздел 5), правила валидации (раздел 4.4) | Обход обнаружения аномалий времени/state_counter |
| DeviceKeyProvider / StateSigner (платформенные реализации) | Хранение и использование device-side ключей | Извлечение/подмена ключей устройства |
| **Android JNI-мост** (Kotlin-слой ↔ Rust) | Передача вызовов к Keystore/StrongBox и обратно | Отдельная поверхность атаки, специфичная для Android — баг здесь так же критичен, как баг в Rust-коде; тестируется отдельно (раздел 10) |
| AuthorizationLease и feature-gate integration points | Делают действующий lease обязательным параметром единственных публичных protected entry-points | Обходной entry-point превращает проверку в advisory и нарушает conformance |

**Важное разделение уровней защиты:** `license.dat`, `state-{license_id}.dat`, pending-state и Policy Bundle — самостоятельные подписанные файлы **вне** SQLCipher-БД. Шифрование БД защищает от чтения посторонним лицом; подписи защищают от подделки содержимого — это разные механизмы. БД используется исключительно для некриптографического кэша и UI-метаданных приложения.

**Вне TCB:** UI, содержательная CRM-логика, сетевой стек и SQLCipher-БД с некриптографическим кэшем. В TCB входят границы модулей и минимальные feature-gate call sites: protected operation должна быть достижима только через публичный API, требующий валидный `AuthorizationLease`. Если приложение сохраняет альтернативный публичный путь без lease, License Core предоставляет лишь advisory-решение, а интеграция не соответствует этой спецификации.

---

## 4. Криптографическая архитектура

### 4.1 Иерархия ключей устройства

**Логические ключи:**

| Ключ | Назначение |
|---|---|
| Device Identity Key | Стабильный идентификатор установки; переживает обычную реактивацию и используется при transfer/revocation |
| License Binding Key | Подпись запроса активации, доказательство владения устройством; публичная часть == `device_public_key` в license.dat |
| State Signing Key | Подпись Authenticated State (4.4) |

**Выбор алгоритма — обоснование.** Ed25519 не является равномерно доступным на аппаратном уровне:

- TPM 2.0 (спецификация TCG) определяет RSA и ECDSA по ограниченному набору кривых без гарантии, что конкретный чип поддержит весь набор; поддержка EdDSA/Ed25519 в массовых TPM-чипах и в стеке tpm2-pkcs11 — открытый запрос, не рабочая функция.
- Apple Secure Enclave поддерживает единственную классическую кривую — P-256 (secp256r1); Curve25519/Ed25519 в анклаве не реализован, доступен только программно (CryptoKit `Curve25519.Signing.PrivateKey`, без привязки к SEP).
- Android KeyMint HAL v2 (Android 13 / API 33+) добавляет аппаратную поддержку Curve25519 в TEE; в StrongBox такая поддержка не ожидается; на более старых версиях — недоступна вовсе.

**Решение:** device-side ключи на уровне `hardware_backed` используют **P-256/ECDSA** — единственный алгоритм, равномерно доступный на аппаратном уровне на всех целевых платформах. Ed25519 остаётся алгоритмом **лицензии** (4.2) — подпись создаётся на стороне LA (HSM с широкой поддержкой Ed25519), а проверяется на клиенте чисто программной операцией с публичным ключом, не требующей никакого аппаратного участия. На Android, где Ed25519 аппаратно доступен (13+, не-StrongBox), допустимо использовать его и для device-ключей — как необязательное улучшение, не как требование.

**SecurityCapabilities — не один скалярный уровень.** Защита приватных ключей, защита от rollback и attestation — независимые свойства. Одно поле `security_level` скрывало важное различие: например, Secure Enclave даёт аппаратную защиту ключей на macOS, но не даёт стороннему приложению аппаратный monotonic counter. В v1.4.1 используется типизированный набор:

| Capability | Значения | Смысл |
|---|---|---|
| `key_protection` | `hardware_backed`, `os_protected`, `software_only` | Где находятся три device-side приватных ключа; итог — минимум по всем трём |
| `rollback_protection` | `hardware_counter`, `protected_software_counter`, `none` | Сила независимого счётчика Authenticated State |
| `attestation` | `verified_hardware`, `local_unverified`, `none` | Есть ли проверяемое доказательство происхождения ключа/состояния загрузки |
| `virtualization` | `physical`, `virtual`, `unknown` | Насколько можно доверять аппаратному rollback-counter против snapshot |
| `key_algorithm` | `p256`, `ed25519` | Фактически выбранный алгоритм ключей данной активации |

`features.min_capabilities` сравнивается покомпонентно. Требование `key_protection=hardware_backed` **не означает** автоматически `rollback_protection=hardware_counter`.

**Реализация key protection:**

| Уровень | Как достигается | Алгоритм |
|---|---|---|
| `hardware_backed` | Три независимых ключа, созданных непосредственно в TPM/Secure Enclave/TEE/StrongBox | P-256; Ed25519 только после положительного runtime capability probe |
| `os_protected` | Installation root для Identity Key и отдельный activation root для Binding/State Keys в OS-защищённом хранилище | Ed25519 |
| `software_only` | Та же криптография, но секрет хранится в локальном программном контейнере | Ed25519 |

**Исчерпание HW key slots.** Если хотя бы один ключ невозможно создать в защищённом железе, он создаётся на `os_protected` от отдельного программного корня, а `key_protection` всей активации понижается до наиболее слабого из трёх ключей. `rollback_protection` и `attestation` вычисляются отдельно и не наследуют это значение.

**Параметры HKDF (для `os_protected`/`software_only`):**

- `installation_root` = 32 CSPRNG bytes, создаётся один раз для установки и сохраняется при обычной реактивации;
- `activation_root` = новые 32 CSPRNG bytes для каждой активации;
- Identity Key: `IKM=installation_root`, `salt=installation_id` (UUID raw bytes);
- License Binding/State Signing Keys: `IKM=activation_root`, `salt=activation_id` (UUID raw bytes);
- `info`:
  - `"license-core/v1/identity-key"` для Device Identity Key;
  - `"license-core/v1/license-binding-key"` для License Binding Key;
  - `"license-core/v1/state-signing-key"` для State Signing Key;
- Выход HKDF-Expand — 32 байта, используются как seed для генерации Ed25519-пары (RFC 8032 §5.1.5).

Ранее рассматривавшаяся идея вывода нескольких ключей из одного *аппаратного* корня через подпись фиксированного сообщения исключена: на `hardware_backed` уровне ключи генерируются независимо.

**Стабильные идентификаторы и lifecycle ключей:**

- `installation_id` — UUID v4, создаваемый один раз для установки;
- `device_id = hex(SHA-256("license-core/device-id/v1" || tagged_identity_public_key))`, 64 hex-символа;
- Identity Key хранится как `license-core/{installation_id}/identity`; Binding/State Keys — `license-core/{activation_id}/{purpose}`;
- `activation_id` — новый UUID v4 для каждой активации;
- после перезапуска провайдер открывает ключ по alias, а не вызывает повторную генерацию;
- обычная реактивация сохраняет Identity Key/device_id, но создаёт новый `activation_id`, Binding/State Keys, activation root и rollback-counter; старые activation resources уничтожаются только после commit;
- потеря/явный reset Identity Key создаёт новый `installation_id`/device_id и рассматривается LA как новое устройство;
- для P-256 публичный ключ всегда возвращается в compressed SEC1; подпись всегда raw `r || s` (64 байта), SHA-256, с обязательной low-S нормализацией;
- для Ed25519 публичный ключ — raw 32 байта, подпись — raw 64 байта.

### 4.2 Формат лицензии (license.dat)

| Поле | Тип | Описание |
|---|---|---|
| `license_version` | uint16 | Для v1.4.1 PoC — `2`; большая версия → `UPDATE_REQUIRED` |
| `key_id` | string, 32 hex-символа (16 байт) | Идентификатор публичного ключа LA в Trust Store |
| `license_id` | UUID v4 | Уникальный идентификатор лицензии |
| `license_revision` | uint64 | Строго растёт при каждом renewal/изменении entitlements для этой `license_id` |
| `issued_at` | RFC 3339 UTC | Время выпуска |
| `product_id` | string | Например, `taze-ay-sfa` |
| `device_id` | string, 64 hex-символа | SHA-256 идентификатор Device Identity Key (4.1) |
| `device_public_key` | base64, переменная длина (см. ниже) | Публичная часть License Binding Key |
| `valid_from` | RFC 3339 UTC | Строго `YYYY-MM-DDTHH:MM:SSZ` |
| `valid_until` | RFC 3339 UTC | Строго `YYYY-MM-DDTHH:MM:SSZ` |
| `features` | типизированный JSON-объект | Entitlements и `min_capabilities`; неизвестные security-поля запрещены |
| `license_epoch` | uint32 | Меньше `min_license_epoch` локальной политики → `LICENSE_REISSUE_REQUIRED` |
| `minimum_client_version` | semver, опционально | |
| `signature` | base64, 64 байта | Ed25519-подпись LA поверх canonical-сериализации всех полей выше |

**Типизированные features (минимум PoC):**

```json
{
  "max_users": 25,
  "modules": ["reports", "routes"],
  "min_capabilities": {
    "key_protection": "os_protected",
    "rollback_protection": "protected_software_counter",
    "attestation": "none"
  }
}
```

`max_users` — целое `1..100000`; `modules` — уникальный отсортированный список известных module-id; capability enum сравнивается по явно заданной политикой частичной упорядоченности. Неизвестное обязательное capability-значение вызывает `UPDATE_REQUIRED`, а не молчаливое игнорирование.

**Формат `device_public_key`.** Самоописывающийся блок «1 байт algorithm tag + key», затем стандартный padded Base64:

- `0x01` + 32 байта raw — Ed25519, итого 33 байта до base64;
- `0x02` + 33 байта SEC1-сжатая точка (`0x02`/`0x03` + X-координата) — P-256, итого 34 байта до base64.

P-256 точка обязана лежать на кривой, не быть точкой на бесконечности и иметь каноническое compressed SEC1-представление. Сравнение выполняется constant-time по всему декодированному блоку, включая tag.

**Формат и canonicalization всех подписанных JSON-артефактов:**

- файл — UTF-8 JSON без BOM;
- подписывается RFC 8785 JCS-представление полного объекта без поля `signature`;
- duplicate keys, неизвестные top-level поля, non-integer JSON numbers, invalid UTF-8 и trailing data отклоняются до бизнес-валидации;
- Base64 — RFC 4648 standard alphabet с обязательным padding;
- UUID — lowercase canonical form;
- timestamps — только UTC `Z`, секунды обязательны, дробные секунды запрещены;
- строки не нормализуются неявно: допустимые `product_id`/module-id ограничены ASCII regex `[a-z0-9][a-z0-9._-]{0,63}`;
- для каждой схемы публикуются golden canonical bytes и signature test vectors;
- незнакомая большая версия → `UPDATE_REQUIRED`; версия меньше минимально поддерживаемой → `UNSUPPORTED_FORMAT`.

**Процедура выпуска:** LA проверяет схему и монотонность revision → формирует payload → JCS → подписывает active Ed25519 LA key → добавляет `signature` → атомарно сохраняет `license.dat`.

**Процедура проверки (сторона клиента):**
1. Взять process-wide/read transaction lock; прочитать файл с лимитом размера 1 MiB.
2. Выполнить строгий schema/version parse и отделить `signature`.
3. Найти `key_id` в текущем Policy Bundle; допустимы `active`, `standby`, `deprecated` до их `accept_until`; `revoked`/неизвестный → `REVOKED_OR_UNTRUSTED`.
4. JCS-канонизировать payload и проверить Ed25519-подпись.
5. Проверить `product_id == COMPILED_PRODUCT_ID`.
6. Проверить `current_client_version >= max(license.minimum_client_version, policy.minimum_client_version)`; иначе → `UPDATE_REQUIRED`.
7. Проверить `license_id ∉ revoked_licenses` и `license_epoch >= min_license_epoch`; нарушение второго условия → `LICENSE_REISSUE_REQUIRED`.
8. Сначала независимо вычислить и сравнить `device_id` с текущим Device Identity Key; затем constant-time сравнить весь tagged `device_public_key` с текущим License Binding Public Key, включая algorithm tag. Обычная реактивация сохраняет Identity Key/`device_id`, но создаёт новый Binding Key: поэтому новая лицензия должна содержать новый `device_public_key`, а лицензия предыдущей активации получает `DEVICE_MISMATCH`.
9. Проверить `license_revision ≥ 1`, `valid_from ≤ valid_until`, `issued_at ≤ valid_until` и строгую типизированную схему `features`.
10. Сравнить `license_revision` с high-water mark в Authenticated State: меньше → `LICENSE_ROLLBACK_DETECTED`; больше допустимо только как транзакционный импорт renewal и после проверки фиксируется в state.
11. Проверить `valid_from ≤ effective_now ≤ valid_until`; до начала → `NOT_YET_VALID`, после конца → `EXPIRED`.
12. Проверить `features.min_capabilities` против свежего `probe_capabilities()`. Первое устойчивое несоответствие переводит в персистентный `CAPABILITY_WARNING`, следующая отдельная полная проверка при сохраняющемся несоответствии — в `LOCKED`, строго по 4.4.6; `Transient` provider error вместо ложного downgrade даёт `TEMPORARILY_UNAVAILABLE`.

### 4.3 Trust Store и ротация ключей LA

`key_id = hex(first_16_bytes(SHA-256("license-core/key-id/v1" || algorithm_tag || canonical_public_key)))`. ID используется только для lookup; после lookup verifier сравнивает/использует полный public key. Коллизия ID между двумя разными полными ключами делает Policy Bundle невалидным.

**Статусы ключа LA:**

| Статус | Принимается для проверки лицензий | Используется LA для новых подписей |
|---|---|---|
| `active` | Да | Да |
| `standby` | Да | Нет — предварительно распространён клиентам под будущую ротацию |
| `deprecated` | Да до `accept_until` | Нет |
| `revoked` | **Нет** | Нет |

Формат записи LA Trust Store внутри подписанного Policy Bundle:

```
key_id      = a1b2c3d4e5f6070809101112131415a1
public_key  = base64(32 bytes)
status      = active | standby | deprecated | revoked
since       = ISO-8601
accept_until = ISO-8601 | null
```

Policy Bundle содержит:

```text
policy_version
policy_sequence
product_id
la_trust_store[]
release_update_keys[]
revoked_licenses[]
min_license_epoch
minimum_client_version
android_attestation_roots[]
android_crl_snapshot
android_crl_as_of
signature
```

Bundle подписывается Update Release Key, чья делегация восходит к Offline Recovery Root (4.5). В бинарник встраиваются Recovery Root и factory Policy Bundle sequence `0`; последующие bundle-файлы хранятся отдельно, подписываются, применяются атомарно и не могут иметь `policy_sequence` меньше либо равный уже принятому.

Понижение LA key до `revoked`, изменение `revoked_licenses` и повышение `min_license_epoch` происходят только новым Policy Bundle. Клиент, не получивший bundle, по определению не знает о последующем отзыве — это задокументированное offline-окно, а не свойство P1.

### 4.4 Authenticated State

**Файлы:**

- `state-{license_id}.dat` — активное подтверждённое поколение;
- `state-{license_id}.pending` — полностью записанное и подписанное следующее поколение, используемое только для crash recovery;
- внешний rollback-counter — отдельный platform resource, связанный с `counter_id` и не хранящийся внутри этих файлов.

**Формат active/pending state:**

| Поле | Тип | Описание |
|---|---|---|
| `schema_version` | uint16 | Для PoC — `2` |
| `activation_id` | UUID v4 | Текущая активация |
| `device_id` | string, 64 hex | Текущий Device Identity |
| `state_key_id` | string, 32 hex | Формула `key_id` из 4.3 для State Signing Key |
| `license_id` | UUID v4 | Текущая лицензия |
| `license_revision` | uint64 | High-water mark принятого renewal |
| `license_epoch` | uint32 | Epoch текущей лицензии |
| `license_sha256` | string, 64 hex | Хэш точных bytes активного `license.dat` |
| `policy_sequence` | uint64 | High-water mark применённого Policy Bundle |
| `policy_sha256` | string, 64 hex | Хэш точных bytes активного Policy Bundle |
| `counter_id` | string | Стабильный идентификатор NV index/защищённой записи |
| `state_counter` | uint64 | Поколение; в устойчивом состоянии равно внешнему counter |
| `license_state` | enum | Персистентное состояние из раздела 5 |
| `pending_anomaly` | `null` или tagged object | Персистентный маркер первого clock/capability нарушения; точная схема ниже |
| `boot_id` | string | OS boot-id либо process-session UUID |
| `last_effective_time` | RFC 3339 UTC | Неубывающее эффективное время |
| `last_monotonic` | uint64, ms | Монотонные/continuous часы выбранной boot-session |
| `signature` | base64 | P-256 raw-64 либо Ed25519 raw-64 согласно State Signing Key |

**Пример payload до JCS-подписи:**

```json
{
  "activation_id": "550e8400-e29b-41d4-a716-446655440000",
  "boot_id": "linux:0f27d94b-76e8-4b4e-a8e4-e321329c77d1",
  "counter_id": "tpm-nv:01c10100",
  "device_id": "d7d0d6c32a66f963bd10af3a9c1f650f71c0c0c50ec2ff21b31c13d9fd47b58a",
  "last_effective_time": "2026-07-28T10:00:00Z",
  "last_monotonic": 1234567890,
  "license_epoch": 3,
  "license_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "license_revision": 8,
  "license_sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "license_state": "NORMAL",
  "pending_anomaly": null,
  "policy_sequence": 12,
  "policy_sha256": "60303ae22b9988617223f91840ad74f0cae6c7135f35f0165e6d1b99f6766f2f",
  "schema_version": 2,
  "state_counter": 42,
  "state_key_id": "a1b2c3d4e5f6070809101112131415a1"
}
```

State подписывается JCS payload без `signature`. `state_key_id` включает algorithm tag, поэтому его значение независимо от выбранного представления API. Все статические привязки (`activation_id`, `device_id`, `state_key_id`, `license_id`, `counter_id`) сравниваются с текущим контекстом. `license_sha256` и `policy_sha256` связывают state с точными активными артефактами и позволяют восстановить согласованную пару после crash при renewal/policy import.

**Boot/monotonic source.** Linux использует `/proc/sys/kernel/random/boot_id` + `CLOCK_BOOTTIME`; Apple — process-session UUID + continuous clock; Android — process-session UUID + `elapsedRealtime`; Windows provider обязан выбрать и документировать стабильный boot-session marker и unbiased/continuous monotonic source. Если надёжного OS boot-id нет, UUID создаётся при старте процесса и живёт только в памяти. Сравнение monotonic допустимо только при совпадении `boot_id`.

**Константы PoC:**

- `CLOCK_ROLLBACK_TOLERANCE = 600s`;
- `FORWARD_JUMP_DURABLE_THRESHOLD = 600s`;
- `RUNTIME_RECHECK_INTERVAL = 300s`;
- `DURABLE_CHECKPOINT_INTERVAL = 6h`;
- проверка также выполняется при старте, resume, импорте лицензии/policy и перед выдачей нового in-process authorization lease.

`DURABLE_CHECKPOINT_INTERVAL` определяет максимальное окно незаписанного runtime; это явный availability/wear trade-off и отдельная метрика фазы 2. Runtime expiry всё равно проверяется каждые 300 секунд по in-memory effective time.

#### 4.4.1 Bootstrap активации

Под эксклюзивным process/file lock:

1. Открыть существующий либо создать новый installation-scoped Identity Key; создать новый `activation_id`, Binding/State Keys и rollback-counter со значением `0`; получить неизменяемый `counter_id`.
2. Сформировать и подписать state поколения `0`, `license_state=INITIALIZED`.
3. Записать state во временный файл, `fsync(file)`.
4. Атомарно установить проверенный `license.dat`.
5. Атомарно переименовать state temp → active, `fsync(directory)`.
6. Удалить старые Binding/State Keys, activation root и счётчик предыдущей активации только после успеха всех шагов; Identity Key сохраняется.

Первый `check()` после bootstrap выполняет тот же recovery-инвариант `state_counter == rollback_counter == 0`, затем чистые проверки 4.4.3 и, при успехе, durable checkpoint поколения `1` с `license_state=NORMAL`. Ни bootstrap, ни первая проверка не требуют `state_counter > rollback_counter`. Если после `INITIALIZED` counter отсутствует, это `COUNTER_MISSING`, а не повторный bootstrap.

#### 4.4.2 Recovery перед каждой проверкой

Под эксклюзивным lock recovery рассматривает canonical active и pending как **candidate files**, а не выбирает имя файла заранее:

```text
c := rollback_counter.read()
S := valid signed states among [state.active, state.pending]
P := byte candidates among [policy.active, policy.pending]
L := byte candidates among [license.active, license.pending]

confirmed_sets := []
for each state s in S where s.state_counter == c:
    p := unique bytes in P with SHA-256(bytes) == s.policy_sha256
    require verify_policy_chain(p)
    require p.policy_sequence == s.policy_sequence

    l := unique bytes in L with SHA-256(bytes) == s.license_sha256
    require verify_license_signature_and_schema(l, policy=p)
    require l.license_id       == s.license_id
    require l.license_revision == s.license_revision
    require l.license_epoch    == s.license_epoch

    require all static state bindings match current activation/counter
    append (s, l, p) to confirmed_sets

if confirmed_sets contains one set:
    promote referenced pending policy/license if needed
    promote referenced pending state LAST
    fsync(directory)
    delete only unreferenced stale pending files
    fsync(directory)
    return confirmed set

if confirmed_sets contains multiple byte-distinct sets:
    fail AMBIGUOUS_CONFIRMED_STATE

if no confirmed set:
    if every valid state generation < c:
        fail STATE_ROLLBACK_DETECTED
    if any valid state generation > c:
        fail COUNTER_ROLLBACK_OR_RESET
    if a state generation == c but its exact policy/license bytes are absent:
        fail ARTIFACT_STATE_MISMATCH
    otherwise:
        fail TAMPER_DETECTED
```

«Unique bytes» допускает одинаковую byte-for-byte копию в active и pending как один кандидат, но два разных артефакта с одним ожидаемым hash/sequence считаются tamper/коллизией. Policy проверяется раньше license, потому что именно policy определяет допустимые LA keys и revocation.

Сценарии выбора однозначны:

- до increment counter остаётся `c`, поэтому выбирается старый active state/artifact set; неподтверждённое поколение `c+1` удаляется;
- после increment counter равен `c+1`, поэтому выбирается pending/new set независимо от того, какие из трёх rename уже произошли;
- canonical имена никогда не являются источником истины — источником истины служат external generation, signed hashes и полная криптографическая проверка candidate-set;
- отсутствие/замена counter либо несовпадение `counter_id` → `COUNTER_ROLLBACK_OR_RESET` до выбора кандидатов.

#### 4.4.3 Чистая проверка

После recovery и до любых новых записей:

1. Проверить подпись, схему и все статические привязки state.
2. Повторно подтвердить точное равенство `policy_sequence` и `policy_sha256` выбранному Policy Bundle. Любое расхождение → `POLICY_STATE_INCONSISTENT`; более новый bundle принимается только транзакционным import 4.4.4, а не «догоняющим» обновлением state.
3. Проверить license по шагам 1–10 процедуры 4.2: schema/signature, product/client compatibility, revocation/epoch, обе device bindings, typed features и revision high-water. Проверка validity по effective time и runtime capability probe выполняется ниже, после вычисления `effective_now`.
4. Если `boot_id` совпадает:
   - `now_monotonic < last_monotonic` → `MONOTONIC_ANOMALY`;
   - `elapsed = checked_sub(now_monotonic, last_monotonic)`;
   - `expected_effective = checked_add(last_effective_time, elapsed)`.
5. Если `boot_id` другой: `expected_effective = last_effective_time`; monotonic между сессиями не переносится.
6. Проверить отрицательное расхождение wall clock:
   - если `now_wall_time < expected_effective - CLOCK_ROLLBACK_TOLERANCE`, условие `clock_backward` нарушено и применяется soft-anomaly protocol 4.4.6;
   - если wall clock отстаёт не более чем на tolerance, это допустимая коррекция: anomaly нет, но effective time назад не двигается.
7. Если отрицательной anomaly нет:

   ```text
   effective_now = max(
       now_wall_time,
       expected_effective,
       last_effective_time
   )
   ```

8. Положительный wall jump, включая большой NTP/manual jump, **не считается tamper**: он не продлевает лицензию. `effective_now` сразу продвигается до `now_wall_time`; если пересечён `valid_until`, результат сразу `EXPIRED`.
9. Если `now_wall_time > expected_effective + FORWARD_JUMP_DURABLE_THRESHOLD`, новый high-water обязан пройти durable checkpoint **до** выдачи следующего authorization lease. Ошибка checkpoint → `TEMPORARILY_UNAVAILABLE`; откат к старому lease запрещён.
10. При обычном успешном recheck in-memory effective anchor обновляется немедленно; durable state записывает `last_effective_time = effective_now` при обязательном/плановом checkpoint. Checked arithmetic overflow или время вне поддерживаемого диапазона → `CLOCK_SOURCE_INVALID`, fail-closed.
11. Проверить `valid_from ≤ effective_now ≤ valid_until`; до начала → `NOT_YET_VALID`, после конца → `EXPIRED`.
12. Выполнить свежий `probe_capabilities()` и сравнить результат с `features.min_capabilities`. Устойчивое несоответствие обрабатывается protocol 4.4.6; `Transient ProviderError` даёт только `TEMPORARILY_UNAVAILABLE`.

`CLOCK_ROLLBACK_TOLERANCE` применяется только к отрицательному расхождению wall clock относительно `expected_effective`, а не к самому effective time и не к положительным скачкам. Повторные откаты на 599 секунд не могут «протащить» high-water назад. Цена fail-closed модели: большой ошибочный скачок вперёд, уже зафиксированный checkpoint-ом, после возврата часов назад потребует прохождения soft-anomaly recovery либо реактивации.

#### 4.4.4 Двухфазный durable checkpoint

Для любого персистентного перехода state, renewal/policy high-water update либо планового checkpoint:

1. После recovery прочитать подтверждённое логическое поколение `c`. Если `c == u64::MAX` → `COUNTER_EXHAUSTED`, fail-closed до создания pending; иначе `next = c + 1`.
2. Сформировать полный следующий state с `state_counter=next`, свежими effective/monotonic значениями, новым состоянием машины и hashes exact license/policy artifacts.
3. Если транзакция меняет license/policy, сначала записать соответствующие `.pending` artifacts через create-new и `fsync`; затем подписать и записать state `.pending`, `fsync(pending)`, `fsync(directory)`.
4. Непосредственно перед increment повторно выполнить `before = counter.read()`:
   - `before < c` → `COUNTER_ROLLBACK_OR_RESET`;
   - `before > c` → `COUNTER_ADVANCED_UNEXPECTEDLY`;
   - только `before == c` допускает следующий шаг.
5. Вызвать ровно один `counter.increment_once()`. TPM provider отображает это на один `TPM2_NV_Increment`; **hardware compare-and-swap не заявляется**.
6. Независимо от результата команды выполнить recovery-read:
   - `after == next` → commit counter состоялся, продолжить promote;
   - `after == c` → commit не состоялся; pending-набор можно удалить после `fsync(directory)`, вернуть исходную Transient/Permanent error;
   - `after < c` → `COUNTER_ROLLBACK_OR_RESET`;
   - `after > next` → `COUNTER_ADVANCED_UNEXPECTEDLY`;
   - если read временно невозможен, outcome считается неизвестным: pending сохраняется, authorization lease не выдаётся, следующий вызов начинает с 4.4.2.
7. Promote license/policy pending, затем state pending → active с atomic rename каждого файла и финальным `fsync(directory)`. Это не multi-file atomicity; согласованность обеспечивают hashes и recovery rule 4.4.2.

Crash до increment оставляет active/counter на `c`; pending безопасно удаляется. Crash после increment восстанавливается по 4.4.2. Ни в одном штатном crash-window реактивация не требуется.

Эксклюзивный writer lock предотвращает гонки между честными экземплярами приложения. Между pre-read и `TPM2_NV_Increment` другой привилегированный actor теоретически может увеличить тот же NV index: core не выдаёт небезопасный результат — post-read увидит значение `> next` и заблокирует работу, хотя availability может быть потеряна. Защита NV authorization policy должна не позволять постороннему процессу выполнять increment без app-held auth.

#### 4.4.5 Ошибки и fail-closed

- `Transient` (`device_locked`, `TPM_BUSY`, временный I/O) → `TEMPORARILY_UNAVAILABLE`; protected operations запрещены, разрешён retry с bounded backoff.
- `Permanent` (`key_missing`, `counter_reset`, несовпадающий counter id) → `LOCKED`.
- `COUNTER_ADVANCED_UNEXPECTEDLY`, `COUNTER_ROLLBACK_OR_RESET` и `COUNTER_EXHAUSTED` не переводятся в bootstrap и не допускают silent counter recreation.
- Ошибка записи pending до increment не меняет подтверждённое состояние.
- Ошибка promote после increment не блокирует навсегда: recovery обязан использовать pending.
- Одновременно допускается один writer; второй процесс получает `TEMPORARILY_UNAVAILABLE`.
- Fail-closed означает «не выдавать authorization lease», а не обязательно «навсегда уничтожить лицензию».

#### 4.4.6 Персистентность soft-anomaly и crash semantics

`pending_anomaly` — строгий tagged union без неизвестных полей:

```text
ClockAnomaly {
    kind: "clock_backward",
    first_observed_effective_time: RFC3339 UTC,
    observed_wall_time: RFC3339 UTC,
    expected_effective_time: RFC3339 UTC
}

CapabilityAnomaly {
    kind: "capability",
    first_observed_effective_time: RFC3339 UTC,
    evidence_sha256: hex(SHA-256(JCS({
        required: features.min_capabilities,
        observed: SecurityCapabilities
    })))
}
```

Полные capability values уже присутствуют в подписанных license/state inputs либо могут быть повторно получены provider-ом; marker хранит digest, чтобы не расширять state платформенными необязательными полями. `Transient ProviderError` не создаёт capability marker и всегда даёт `TEMPORARILY_UNAVAILABLE`.

Алгоритм обязателен для clock и capability anomaly:

1. Сразу после обнаружения условия, **до любого файлового I/O**, увеличить process-local `lease_epoch`. Каждый protected entry-point проверяет epoch и expiry, поэтому все ранее выданные `AuthorizationLease` становятся недействительными немедленно.
2. Если подтверждённый state был `NORMAL` и marker отсутствовал, сформировать полный следующий state с соответствующим `license_state` и `pending_anomaly`; записать его только транзакцией 4.4.4. До подтверждения checkpoint новый lease не выдаётся.
3. Если подтверждённый state уже содержит marker того же `kind`, повторная полная `check()` при сохраняющемся нарушении создаёт durable `LOCKED` checkpoint. Повтор внутри той же `check()` из-за provider retry не считается вторым наблюдением.
4. Если условие исчезло, следующая полная `check()` создаёт durable `NORMAL` checkpoint с `pending_anomaly=null` **до** выдачи нового lease. Для capability anomaly все минимальные capabilities должны снова удовлетворяться; для clock anomaly wall clock должен пройти правило 4.4.3.
5. Marker, состояние машины, effective-time anchors, hashes артефактов и новое поколение подписываются и коммитятся как один state checkpoint; отдельной неатомарной «записи marker» нет.

Crash outcomes:

- crash до успешного counter increment оставляет подтверждённым старый state; pending marker поколения `c+1` не считается фактом commit и удаляется recovery. В упавшем процессе lease уже были отозваны, а новый не выдавался. После рестарта core заново измеряет условие: если оно сохраняется, снова выполняется шаг первого marker; если исчезло, работа может продолжиться после обычного успешного checkpoint;
- crash после counter increment восстанавливает pending anomaly state по 4.4.2, даже если ни один rename не завершился;
- временная ошибка записи/increment/read даёт `TEMPORARILY_UNAVAILABLE`, сохраняет pending при неизвестном outcome и никогда не разрешает fallback к старому lease.

Тем самым safety-свойство crash-consistency выполняется: защищённая операция не проходит между обнаружением anomaly и её durable commit. Полная аудиторская гарантия сохранения самого первого кратковременного наблюдения при process/power loss потребовала бы внешнего доверенного журнала и не заявляется полностью офлайн-ядром.

### 4.5 Ключ Emergency Update и его ротация

Update PKI полностью независима от License Authority:

```text
Offline Recovery Root (K-UPDATE-ROOT)
                ↓ signed delegation
Update Release Key (K-UPDATE-REL-n)
                ↓
Policy Bundle / emergency update manifest
```

- публичный Recovery Root неизменяемо встраивается в бинарник;
- приватный Recovery Root хранится offline по церемонии m-of-n и не используется для обычных релизов;
- Release Key имеет `key_id`, `valid_from`, `valid_until`, разрешённый `product_id` и максимально допустимый `policy_sequence`;
- обычный Policy Bundle подписывается действующим Release Key;
- назначение нового Release Key и экстренный отзыв скомпрометированного Release Key требуют делегации/отзыва, подписанного Recovery Root;
- Release Key **не может** назначить преемника с равными полномочиями и не может изменить Recovery Root.

**Signed update manifest:**

| Поле | Назначение |
|---|---|
| `manifest_version` | Для PoC — 1 |
| `product_id` | Защита от cross-product update |
| `policy_sequence` | Строго больше уже принятого |
| `package_id` | UUID v4, idempotency |
| `created_at` | Аудит |
| `target_platforms`/`architectures` | Явный target |
| `min_installed_client_version` | Нижняя граница допустимого upgrade path |
| `payloads[]` | Имя, тип, размер, SHA-256 |
| `new_policy_sha256` | Хэш Policy Bundle |
| `release_key_id` | Ключ подписи |
| `signature` | Ed25519 по JCS payload |

Применение — staging всех payload, проверка размеров/хэшей/подписей/target/sequence, затем platform-specific install. Новый Policy Bundle и его `policy_sequence`/`policy_sha256` фиксируются одной recoverable транзакцией 4.4.4 до того, как bundle считается активным и до выдачи authorization lease.

Пакет с `policy_sequence ≤ accepted_sequence` отклоняется как `UPDATE_ROLLBACK_DETECTED`. Если обновление содержит исполняемый бинарник, применяются также штатные механизмы code signing платформы. На iOS обновление бинарника идёт только через разрешённый App Store/MDM/enterprise-канал; офлайн-импорт может обновлять Policy Bundle, но не сам app binary.

---

## 5. Машина состояний лицензии

**Персистентные состояния:**

| Состояние | Protected operations | Выход |
|---|---|---|
| `INITIALIZED` | запрещены | Первая полная проверка |
| `NORMAL` | разрешены через короткоживущий in-process lease | Повторная проверка |
| `CLOCK_ANOMALY` | запрещены | Следующая проверка: recover или `LOCKED` |
| `CAPABILITY_WARNING` | запрещены | Следующая проверка: recover или `LOCKED` |
| `EXPIRED` | запрещены | Renewal |
| `UPDATE_REQUIRED` | запрещены | Обновление клиента/policy |
| `LICENSE_REISSUE_REQUIRED` | запрещены | Новая лицензия с допустимым epoch |
| `REVOKED` | запрещены | Только новая лицензия/решение LA |
| `LOCKED` | запрещены | Реактивация |

`UNINITIALIZED` — отсутствие валидной активации, а не значение внутри state. `TEMPORARILY_UNAVAILABLE` — runtime status, который может не успеть персистироваться; он всегда запрещает protected operations, но допускает retry.

**Переходы:**

| Из | Событие | В | Durable action |
|---|---|---|---|
| `UNINITIALIZED` | Успешный bootstrap 4.4.1 | `INITIALIZED` | State/counter generation 0 |
| `INITIALIZED` | Все проверки успешны | `NORMAL` | Checkpoint |
| Любое не-terminal | `Transient ProviderError`/writer занят | runtime `TEMPORARILY_UNAVAILABLE` | Нет; retry |
| `NORMAL` | Первое clock нарушение | `CLOCK_ANOMALY` | Checkpoint с `pending_anomaly.kind=clock_backward` |
| `CLOCK_ANOMALY` | Часы согласованы | `NORMAL` | Очистить marker checkpoint-ом |
| `CLOCK_ANOMALY` | То же нарушение повторилось | `LOCKED` | Checkpoint, если provider доступен |
| `NORMAL` | Первое capability mismatch | `CAPABILITY_WARNING` | Checkpoint с `pending_anomaly.kind=capability` |
| `CAPABILITY_WARNING` | Capabilities восстановились | `NORMAL` | Очистить marker checkpoint-ом |
| `CAPABILITY_WARNING` | То же mismatch повторилось | `LOCKED` | Checkpoint |
| Любое не-terminal | Expiry | `EXPIRED` | Checkpoint |
| `EXPIRED` | Валидный renewal с большей revision | `NORMAL` | Атомарный import + checkpoint |
| Любое не-terminal | Клиент ниже minimum version/неизвестная обязательная версия | `UPDATE_REQUIRED` | Checkpoint |
| `UPDATE_REQUIRED` | Совместимый client/policy установлен | Предыдущее вычисленное состояние | Checkpoint |
| Любое не-terminal | `license_epoch < min_license_epoch` | `LICENSE_REISSUE_REQUIRED` | Checkpoint |
| Любое не-terminal | `license_id` отозвана | `REVOKED` | Checkpoint |
| Любое не-terminal | Tamper, monotonic rollback, state/counter rollback/reset, permanent key loss | `LOCKED` | Checkpoint, если возможно |
| `LOCKED` | Успешная реактивация | `INITIALIZED` | Новая atomic activation; старые ресурсы удалить после commit |

**Приоритет одновременно найденных результатов:**

```text
TAMPER / STATE_ROLLBACK / COUNTER_RESET / PERMANENT_KEY_LOSS
> REVOKED
> UPDATE_REQUIRED
> LICENSE_REISSUE_REQUIRED
> EXPIRED / NOT_YET_VALID
> CLOCK_OR_CAPABILITY_ANOMALY
> NORMAL
```

Каждый переход, влияющий на следующее решение, хранится внутри подписанного state. Поэтому перезапуск процесса не превращает повторную аномалию в «первую».

---

## 6. Платформенные SecurityCapabilities

### 6.1 Windows
Ключи P-256 через Microsoft Platform Crypto Provider/CNG → `key_protection=hardware_backed`; fallback DPAPI root secret → `os_protected`. TPM NV-counter реализуется отдельным TPM/TBS-слоем, а не API `NCryptCreatePersistedKey`: при активации создаётся NV index с приложенческим auth/policy, стабильным `counter_id` и командой increment-by-one. Если provisioning NV index невозможен, ключи могут остаться hardware-backed, но `rollback_protection` понижается.

### 6.2 macOS
Secure Enclave + Keychain → `key_protection=hardware_backed` (P-256); иначе Keychain root secret → `os_protected`. Аппаратного monotonic counter для сторонних приложений нет. Счётчик хранится как отдельная Keychain-запись `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`, поэтому `rollback_protection=protected_software_counter`.

### 6.3 iOS
Secure Enclave + Keychain → `key_protection=hardware_backed` (P-256), rollback-counter — Keychain (`protected_software_counter`). App Attest требует первоначальной связи с Apple и рекомендуется Apple для server-side validation; локальная самопроверка маркируется только `attestation=local_unverified` и не может удовлетворять `verified_hardware`. Secure Enclave работает офлайн независимо от App Attest.

### 6.4 Android
`KeyInfo.getSecurityLevel() == STRONGBOX|TRUSTED_ENVIRONMENT` → `key_protection=hardware_backed`; `SOFTWARE` → `software_only`; `UNKNOWN` не повышается по предположению. P-256 обязателен. Наличие Curve25519 в KeyMint HAL Android 13 не считается гарантией прикладного `AndroidKeyStore`; Ed25519 используется только после успешных runtime generate/sign/verify/attest probes и никогда не влияет на совместимость лицензии.

Key Attestation chain предоставляется Android Keystore. Клиент строит цепочку до одного из Google root trust anchors из Policy Bundle, проверяет подписи, critical extensions, challenge, package/signing certificate digest, boot state, patch level и локальный CRL snapshot. Intermediates берутся из предоставленной цепочки и не становятся самостоятельными trust anchors.

Без свежей online revocation проверки результат не маркируется как актуально подтверждённый: возвращаются `attestation=local_unverified` и `crl_as_of`. Ротация Google roots и CRL snapshot разносится Policy Bundle. Play Integrity — online-only и не обязателен.

Android Keystore не является хранилищем произвольного `u64`: ключ AEAD находится в Keystore, а counter record — в app-private storage. Поэтому это `protected_software_counter`, защищающий простой replay только пока counter record не откатывается вместе со state.

### 6.5 Linux
TPM 2.0 → `key_protection=hardware_backed` и, при успешно provisioned NV index, `rollback_protection=hardware_counter`. Иначе Secret Service/keyring → `os_protected` + `protected_software_counter`; при отсутствии обоих → `software_only` + `none`.

### 6.6 Оговорка по виртуализированному TPM

Гарантия TPM NV-counter против полного snapshot действует только для физического TPM вне откатываемой VM. vTPM часто откатывается вместе с snapshot. Надёжно отличить физический TPM от vTPM из гостевой ОС возможно не всегда, поэтому отсутствие достоверного сигнала даёт `virtualization=unknown`; policy, требующая snapshot-resistant rollback, обязана требовать `virtualization=physical`, а не только `hardware_counter`.

### 6.7 Сводная таблица

| Платформа | Key protection | Обязательный HW algorithm | Rollback protection | Attestation в offline-core |
|---|---|---|---|---|
| Windows | TPM / DPAPI fallback | P-256 | TPM NV-counter либо protected software | `none`/platform-specific |
| macOS | Secure Enclave / Keychain | P-256 | Keychain software counter | `none` |
| iOS | Secure Enclave / Keychain | P-256 | Keychain software counter | App Attest только `local_unverified` |
| Android | StrongBox/TEE/software | P-256 | AEAD-wrapped software counter | Key Attestation с `crl_as_of`, обычно `local_unverified` |
| Linux | TPM / Secret Service / software | P-256 | TPM NV-counter либо protected software | `none`/TPM quote future extension |

Capabilities определяются при активации и заново probing-уются при каждой полной проверке; transient недоступность не подменяется искусственным downgrade.

---

## 7. Протоколы

Все протоколы — файлообменные, без прямого клиентского соединения с LA. Все JSON-запросы используют строгую схему и JCS из 4.2. Подпись запроса покрывает все поля, кроме `signature`; `request_id` обеспечивает idempotency на LA.

### 7.1 Активация

Формат `activation-request-{request_id}.json`:

```text
request_version = 1
request_id = UUID v4
activation_id = UUID v4
product_id
device_id
identity_public_key = tagged base64
device_public_key = tagged base64
state_signing_public_key = tagged base64
capabilities = SecurityCapabilities
attestation = object | null
created_at = RFC 3339 UTC
signature_algorithm = p256-sha256-raw | ed25519
signature = base64
```

Порядок:

1. Клиент заранее создаёт `request_id`; attestation challenge = `SHA-256("license-core/activation/v1" || request_id || product_id)`. Затем probing-ует capabilities, создаёт activation resources и rollback-counter в staging.
2. Вычисляет `device_id` из Identity Public Key; формирует запрос и подписывает License Binding Key.
3. LA проверяет схему, self-consistency `device_id`, proof-of-possession подпись, exact attestation challenge/binding и idempotency `request_id`.
4. Заявленные capabilities без проверяемой attestation являются информационными. LA может отказать enterprise-тарифу, но не считать self-report аппаратным доказательством.
5. LA выпускает `license_version=2`, `license_revision=1`, привязанный к `device_id` и Binding Public Key.
6. Клиент выполняет полную проверку лицензии и atomic bootstrap 4.4.1. Staging resources удаляются при любой ошибке.

### 7.2 Renewal

`renewal-request-{request_id}.json` содержит:

```text
request_version, request_id, product_id, license_id,
current_license_revision, device_id, device_public_key,
requested_at, signature_algorithm, signature
```

1. Запрос подписывается текущим License Binding Key.
2. LA проверяет ownership, revocation и idempotency; выпускает полный `license.dat` с той же `license_id` и `license_revision = previous + 1`.
3. Клиент полностью проверяет новую лицензию.
4. Импорт выполняется транзакционно под writer lock: сохранить новый license temp → `fsync` → создать state pending с новой revision → increment counter → атомарно установить license и state → `fsync(directory)`.
5. Recovery хранит одновременно старый active license и новый pending license до commit, поэтому crash не создаёт смешанную пару.

Revision обязана увеличиваться при любом изменении срока, модулей, лимитов, capabilities или epoch. После фиксации revision `n` старый корректно подписанный license с revision `< n` блокируется.

Ручной обмен файлами — решение для MVP; self-service портал для клиентов с эпизодическим интернетом — отдельный on-premise модуль (раздел 11, п. 2), не меняющий это ядро.

### 7.3 Transfer

`transfer-certificate-{request_id}.json` содержит `request_version`, `request_id`, `product_id`, `license_id`, `license_revision`, старые `device_id`/`device_public_key`, hash нового activation request, `declared_deactivated_at` и две подписи: Device Identity Key и License Binding Key.

1. Старый клиент формирует certificate; только после успешной записи файла локально переводит лицензию в `LOCKED`/transfer-pending checkpoint.
2. LA принимает certificate вместе с exact new activation request hash и выпускает revision `old + 1` для нового device.
3. Старый signed license остаётся криптографически валидным до получения им новой policy/revocation. Удаление старых ключей недоказуемо в полностью offline-модели; это accepted residual risk, а не гарантия протокола.

### 7.4 Отзыв (Revocation)

- **Конкретная лицензия:** `license_id` добавляется в `revoked_licenses` нового Policy Bundle.
- **Ключ LA:** статус `key_id=revoked`; при необходимости повышается `min_license_epoch`, и затронутые лицензии переиздаются.
- **Release Update Key:** отзыв подписывается Offline Recovery Root; обычная подпись самого скомпрометированного Release Key недостаточна.

### 7.5 Offline Security Update

`emergency-update-{policy_sequence}.bin` — контейнер с manifest 4.5 и payload. Если присутствует Policy Bundle, его `policy_sequence`, `product_id` и SHA-256 обязаны точно совпасть с manifest. Доставка — USB/MDM/разрешённый app update channel.

Порядок: strict parse → verify Recovery Root delegation → verify Release signature → verify target/product/sequence → verify every payload size/hash → stage → atomic apply → durable checkpoint policy high-water. Повторный или более старый sequence отклоняется. Для data-only update бинарник не меняется; для binary update дополнительно обязательна platform code-signing проверка.

---

## 8. Архитектура программного модуля license-core

### 8.1 Структура крейтов

```
license-core-workspace/
├── Cargo.toml                        # workspace
├── crates/
│   ├── license-core/                 # платформо-независимая логика
│   │   └── src/
│   │       ├── license.rs            # формат лицензии, канонизация, проверка (4.2)
│   │       ├── canonical.rs          # JCS + строгие схемы + test vectors
│   │       ├── policy.rs             # Policy Bundle, revocation, Update PKI (4.3, 4.5)
│   │       ├── state.rs              # Active/pending state и recovery (4.4)
│   │       ├── protocols.rs          # activation/renewal/transfer schemas (7)
│   │       ├── state_machine.rs      # машина состояний (раздел 5)
│   │       └── lib.rs
│   ├── license-core-platform/        # трейты провайдеров
│   │   └── src/lib.rs
│   ├── license-core-windows/         # WindowsProvider (CNG/NCrypt, TPM NV-counter)
│   ├── license-core-macos/           # MacOSProvider (Keychain/SE)
│   ├── license-core-linux/           # LinuxProvider (TPM/Secret Service)
│   ├── license-core-ios/             # IOSProvider + Swift bridge
│   ├── license-core-android/         # AndroidProvider + Kotlin/JNI bridge
│   ├── license-core-poc-cli/         # activate/import/check/fault-injection CLI
│   └── license-authority-poc/        # offline test issuer/update signer; не production LA
├── test-vectors/                     # canonical bytes, signatures, corrupt fixtures
└── schemas/                          # JSON Schemas всех signed artifacts
```

### 8.2 Трейты

```rust
pub enum KeyProtection { HardwareBacked, OsProtected, SoftwareOnly }
pub enum RollbackProtection { HardwareCounter, ProtectedSoftwareCounter, None }
pub enum AttestationLevel { VerifiedHardware, LocalUnverified, None }
pub enum Virtualization { Physical, Virtual, Unknown }

pub enum KeyAlgorithm { P256, Ed25519 }
pub enum KeyPurpose { Identity, LicenseBinding, StateSigning }

pub struct SecurityCapabilities {
    pub key_protection: KeyProtection,
    pub rollback_protection: RollbackProtection,
    pub attestation: AttestationLevel,
    pub virtualization: Virtualization,
    pub key_algorithm: KeyAlgorithm,
    pub attestation_crl_as_of: Option<String>,
}

pub enum TransientCode {
    DeviceLocked,
    TpmBusy,
    WriterBusy,
    TemporaryIo,
}

pub enum PermanentCode {
    KeyMissing,
    CounterMissing,
    CounterAlreadyExists,
    CounterReset,
    CounterAdvancedUnexpectedly,
    CounterExhausted,
    Unsupported,
    CorruptSecureStorage,
}

pub enum ProviderError {
    Transient { code: TransientCode, detail: String },
    Permanent { code: PermanentCode, detail: String },
}

pub trait DeviceKeyProvider {
    fn probe_capabilities(&self) -> Result<SecurityCapabilities, ProviderError>;
    fn generate_key(
        &self,
        scope_id: &str, // installation_id для Identity, activation_id для остальных
        purpose: KeyPurpose,
    ) -> Result<KeyHandle, ProviderError>;
    fn open_key(
        &self,
        scope_id: &str,
        purpose: KeyPurpose,
    ) -> Result<KeyHandle, ProviderError>;
    fn public_key(&self, handle: &KeyHandle) -> Result<Vec<u8>, ProviderError>;
    fn sign(&self, handle: &KeyHandle, message: &[u8]) -> Result<Vec<u8>, ProviderError>;
    fn destroy_key(&self, handle: &KeyHandle) -> Result<(), ProviderError>;
}

pub trait StateSigner {
    fn sign_state(
        &self,
        handle: &KeyHandle,
        canonical_bytes: &[u8],
    ) -> Result<Vec<u8>, ProviderError>;
    fn verify_state(
        &self,
        public_key: &[u8],
        canonical_bytes: &[u8],
        signature: &[u8],
    ) -> Result<(), ProviderError>;
}

pub trait RollbackCounterProvider {
    // После успеха read(handle) ОБЯЗАН вернуть logical 0.
    // Повторный create для того же activation_id → CounterAlreadyExists.
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError>;
    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError>;
    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError>;
    // Нормализованное logical значение; TPM raw baseline скрыт provider-ом.
    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError>;
    // Ровно один increment. CAS/expected-check НЕ обещается.
    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError>;
    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError>;
}

pub trait PlatformAttestation {
    fn attest(&self, challenge: &[u8]) -> Result<AttestationObject, ProviderError>;
    fn verify_local(
        &self,
        challenge: &[u8],
        obj: &AttestationObject,
        policy: &AttestationPolicy,
    ) -> Result<AttestationResult, ProviderError>;
}
```

`CreatedCounter` содержит `handle` и неизменяемый `counter_id`; provider при необходимости хранит TPM raw baseline в защищённой metadata и нормализует первое логическое значение к `0`. Трейты не содержат `write_counter(value)` или ложного hardware CAS: core реализует safe read/check/increment/read protocol 4.4.4. Stable aliases и `open_key/open_counter` обязательны, иначе состояние невозможно восстановить после перезапуска. Все публичные byte formats нормализуются platform adapter-ом до форматов 4.1.

### 8.3 Рекомендации по реализации провайдеров

| Платформа | Крейт/подход | Примечание |
|---|---|---|
| Linux (TPM) | `tss-esapi` | Обёртка над TSS 2.0 ESAPI; зависит от системных библиотек tpm2-tss |
| Windows | `windows-sys`/`windows-rs`: CNG для ключей; TBS/raw TPM command layer для NV-counter | CNG key API и TPM NV-counter — разные подсистемы |
| macOS/iOS (Keychain + Secure Enclave) | `security-framework` | Зрелые, широко используемые биндинги к Apple Security.framework |
| Android (Keystore/StrongBox) | Tauri-плагин с собственным Kotlin-слоем + JNI-мост | Нужны key alias, `getSecurityLevel`, certificate chain и AEAD counter record; готовые keyring-плагины не считаются достаточными без PoC |
| SQLCipher | `rusqlite` с SQLCipher-фичей, **только для некриптографического кэша/метаданных** (раздел 3) | Community Edition (BSD-style) — легально в закрытом коммерческом продукте, требуется только указание копирайта |

Android JNI-мост — отдельный элемент архитектуры: дополнительная граница TCB (раздел 3), тестируемая отдельно от остальных провайдеров (раздел 10).

### 8.4 Публичный API ядра

Минимальный контракт:

```rust
pub trait LicenseCore {
    fn create_activation_request(&self, product_id: &str) -> Result<Vec<u8>, CoreError>;
    fn import_license(&self, bytes: &[u8]) -> Result<LicenseDecision, CoreError>;
    fn import_policy_update(&self, bytes: &[u8]) -> Result<PolicyDecision, CoreError>;
    fn check(&self) -> Result<LicenseDecision, CoreError>;
    fn entitlement(&self, module: &str) -> Result<AuthorizationLease, CoreError>;
}
```

`AuthorizationLease` существует только в памяти, привязан к process nonce, истекает не позднее чем через `RUNTIME_RECHECK_INTERVAL` и никогда не сериализуется. UI получает стабильный status/error code, но не может самостоятельно переводить state.

Поля и конструктор `AuthorizationLease` закрыты внутри `license-core`; lease также содержит `lease_epoch`. Каждый protected entry-point обязан проверять process nonce, epoch, expiry и entitlement в момент вызова. Обнаружение anomaly, suspend/resume, импорт license/policy и любой fail-closed результат увеличивают общий process-local epoch до I/O, немедленно инвалидируя выданные ранее lease.

Для conformance protected entry-points являются **единственным публичным API** соответствующего бизнес-модуля: raw implementation и её конструкторы остаются private/crate-private, а Tauri/mobile command handlers не экспортируют обходной путь. Эти границы модулей и конкретные gate call sites входят в TCB и проверяются integration tests. Если такую инкапсуляцию обеспечить нельзя, допустимый claim понижается до: «Library выдаёт lease; application enforcement не входит в гарантии License Core» — и пункт 12 о полном PoC DoD не считается выполненным.

### 8.5 Локальное размещение и файловая безопасность

```text
<platform-app-data>/license-core/
├── activation.json              # только aliases/ids, без secret bytes
├── license.dat
├── license.pending
├── policy.bundle
├── policy.pending
├── state-{license_id}.dat
├── state-{license_id}.pending
└── writer.lock
```

- Unix directory mode `0700`, files `0600`; Windows ACL — app user + SYSTEM/Administrators по выбранной installation model.
- Открытие security-critical файлов запрещает symlink/reparse traversal и проверяет owner/type/size до parse.
- Максимумы PoC: state/request/license — 1 MiB каждый; Policy Bundle — 16 MiB; update package — 512 MiB распакованных данных и не более 128 entries.
- Temp/pending создаются в том же filesystem/directory, что и active target, через create-new.
- Секреты не записываются в эти файлы: software root secret и key aliases находятся в platform secure storage.
- Backup/restore приложения не должен обещать перенос activation keys; `ThisDeviceOnly`/non-exportable resources намеренно делают восстановление на другом устройстве реактивацией.

---

## 9. Операционные аспекты

### 9.1 Backup ключа License Authority

- Production LA key создаётся как non-exportable в HSM. Backup выполняется vendor-supported wrapped backup/кластерной репликацией HSM под отдельным Backup KEK.
- Альтернатива для малого deployment: seed генерируется на air-gapped ceremony, сразу делится Shamir m-of-n и импортируется в HSM; plaintext seed уничтожается. Выбранная модель фиксируется runbook-ом — нельзя одновременно утверждать «ключ никогда не экспортируется» и делать неописанный Shamir-export из HSM.
- Backup KEK, LA signing key и Update Root — разные ключи.
- Части/backup-модули хранятся географически раздельно под контролем разных лиц.
- Recovery drill проверяет восстановление в запасной HSM и сверку public key без выпуска production-лицензии.

### 9.2 Backup Update PKI

- Offline Recovery Root создаётся отдельной m-of-n церемонией и никогда не присутствует на release build-host.
- Release Update Key хранится в отдельном HSM slot/устройстве и имеет короткую делегацию.
- Потеря Release Key решается новой делегацией Recovery Root; компрометация Recovery Root требует выпуска нового приложения через platform code-signing channel и не может быть исправлена обычным policy package.

### 9.3 Процедура компрометации ключа

**LA key:**

1. Прекратить выпуск, определить affected key/license set.
2. Recovery/update ceremony выпускает Policy Bundle: LA key revoked, `min_license_epoch` повышен, новый LA key добавлен.
3. Переиздать затронутые лицензии с новым epoch/revision.
4. Распространить bundle и лицензии; измерить offline exposure window.

**Release Update Key:**

1. Не принимать ротацию, подписанную только скомпрометированным Release Key.
2. Offline Recovery Root подписывает отзыв и делегацию нового Release Key.
3. Новый Release Key подписывает Policy Bundle с большим sequence.
4. Клиенты проверяют обе подписи и anti-rollback.

### 9.4 Emergency update package

PoC использует простой потоковый контейнер без ZIP/TAR и symlink semantics:

```text
8 bytes   magic = "LCUPD01\0"
u32 BE    manifest_length
N bytes   UTF-8 manifest JSON
repeated in exact manifest payload order:
  u16 BE  name_length
  N bytes ASCII payload name
  u64 BE  payload_length
  N bytes payload
```

Manifest из 4.5 содержит размер и SHA-256 каждого payload. Имена соответствуют ASCII regex `[a-z0-9][a-z0-9._-]{0,127}` и являются только идентификаторами, не filesystem paths. Абсолютные пути, `/`, `\`, NUL, а также отдельные компоненты `.` или `..` запрещены явно, даже если будущая версия расширит regex. Дубликаты, лишний/trailing payload, несовпадающий порядок/размер/hash и integer overflow блокируют пакет. Если payload содержит Policy Bundle, `policy_sequence` и `product_id` внутри его подписанного payload обязаны точно равняться значениям manifest, а его SHA-256 — объявленному payload hash. Извлечение идёт только в новый staging directory с лимитами 8.5. Payload может быть Policy Bundle, client binary или platform installer metadata.

---

## 10. Критерии приёмки для PoC

### 10.1 Уровни приёмки

| Уровень | Что блокирует | Объём |
|---|---|---|
| **MUST-PASS PoC** | Передачу первого PoC | Фазы 1–4 полностью; фаза 5A на in-memory reference provider, одном выбранном physical TPM provider и одном `protected_software_counter` provider |
| **SHOULD-PASS hardening** | Platform beta/production release, но не первый PoC | Фаза 5B: полная матрица Windows/macOS/Linux/iOS/Android, mobile attestation/CRL, JNI/Swift bridges, platform-specific durability и hardware labs |

**Рекомендуемый порядок реализации:**
1. Строгие схемы, JCS и golden vectors.
2. In-memory/mock platform: модель state machine, two-phase state transaction и fault injection.
3. Один desktop provider с physical TPM counter + один выбранный software-counter provider.
4. Lifecycle protocols и Update PKI.
5. Полная platform matrix, Android JNI/Kotlin и iOS/Swift bridges — отдельные hardening work packages после core PoC.

Все строки ниже — автоматизированные pass/fail tests своего уровня. Результаты «в лучшем случае» и «измерить» не являются acceptance criterion.

### 10.2 MUST-PASS PoC

#### Фаза 1 — форматы, подписи и полная валидация

| Сценарий | Обязательный результат |
|---|---|
| Golden payload на Rust/LA PoC даёт одинаковые JCS bytes/signature | **PASS**, byte-for-byte |
| Duplicate JSON key, unknown top-level field, invalid UTF-8/Base64/timestamp, trailing data | **BLOCKED** до бизнес-валидации |
| Изменённый license/state/policy payload | `TAMPER_DETECTED` |
| Неизвестный/отозванный/просроченный signing key | `REVOKED_OR_UNTRUSTED` |
| `product_id` другого продукта | `WRONG_PRODUCT` |
| Клиент ниже `minimum_client_version` | `UPDATE_REQUIRED` |
| `license_id` в `revoked_licenses` | `REVOKED` |
| `license_epoch < min_license_epoch` | `LICENSE_REISSUE_REQUIRED` |
| State с другим device/license/activation/key/counter id | `STATE_BINDING_MISMATCH` |
| Version выше поддерживаемой | `UPDATE_REQUIRED`, без partial parse |
| Активация/renewal/check без сети | **PASS** |

#### Фаза 2 — bootstrap, crash consistency и concurrency

| Сценарий | Обязательный результат |
|---|---|
| Bootstrap создаёт state=0/counter=0, первая проверка | `INITIALIZED → NORMAL`, без rollback |
| Crash до записи pending | Старый active/counter принимаются |
| Crash после pending fsync, до counter increment | Pending удаляется, старый active принимается |
| Crash после increment, до active promote | Pending автоматически promote-ится |
| Crash после promote, до directory fsync | При любом допустимом FS outcome recovery находит ровно одно валидное поколение |
| `increment_once()` вернул ошибку, но counter фактически стал `c+1` | Recovery-read подтверждает commit и выполняет promote |
| Чужой increment между pre-read и собственным increment | `COUNTER_ADVANCED_UNEXPECTEDLY`, lease не выдаётся |
| Принудительная ошибка pending write | `TEMPORARILY_UNAVAILABLE`, старый state не повреждён |
| Transient counter error | Protected operations blocked, retry возможен, не `LOCKED` |
| Counter отсутствует после INITIALIZED | `COUNTER_MISSING`/`LOCKED`, не bootstrap |
| Active state старее counter и pending отсутствует | `STATE_ROLLBACK_DETECTED` |
| Counter старее active/заменён | `COUNTER_ROLLBACK_OR_RESET` |
| Два writer-процесса | Ровно один commit; второй `WRITER_BUSY` |
| `u64::MAX` counter | Fail-closed `COUNTER_EXHAUSTED`, без wrap |
| Crash до counter increment при первом soft-anomaly marker | Старый state остаётся подтверждённым, ни старый, ни новый lease не проходит в упавшем процессе; после restart условие измеряется заново |
| Crash после counter increment soft-anomaly marker | Recovery восстанавливает durable `CLOCK_ANOMALY`/`CAPABILITY_WARNING` |
| Renewal/policy import: crash после каждого возможного rename | Candidate-set по generation+hash выбирается однозначно независимо от canonical filename |

Fault injection выполняется после **каждого** write/fsync/increment/rename; после любого simulated crash система либо восстанавливает старое/новое подтверждённое поколение, либо выдаёт документированный fail-closed status — но не ложный необратимый lock из штатного crash-window.

#### Фаза 3 — время и state machine

| Сценарий | Обязательный результат |
|---|---|
| `now_monotonic < stored` при том же boot_id | `MONOTONIC_ANOMALY → LOCKED` |
| Wall rollback >600s | Durable `CLOCK_ANOMALY`; protected operations blocked |
| Перезапуск в `CLOCK_ANOMALY`, часы всё ещё неверны | `LOCKED` |
| Перезапуск в `CLOCK_ANOMALY`, часы исправлены | `NORMAL` |
| 100 последовательных откатов по 599s | `last_effective_time` ни разу не уменьшается; expiry не отодвигается |
| Положительный wall jump пересекает `valid_until` | Немедленно `EXPIRED`; jump не считается anomaly |
| Положительный wall jump >600s, лицензия ещё валидна | Новый effective high-water durable до выдачи следующего lease |
| Ошибка checkpoint после большого положительного jump | `TEMPORARILY_UNAVAILABLE`; старый lease не возобновляется |
| Capability mismatch, перезапуск, повтор mismatch | `CAPABILITY_WARNING → LOCKED` |
| Однократная transient недоступность TPM | `TEMPORARILY_UNAVAILABLE`, не capability downgrade |
| App работает через `valid_until` без restart | Не позже 300s protected lease перестаёт выдаваться, `EXPIRED` |
| Suspend/resume | Немедленная полная recheck до нового lease |
| Model-based traversal всех state/event пар | Нет неописанного перехода; terminal states не обходятся |

#### Фаза 4 — lifecycle и update anti-rollback

| Сценарий | Обязательный результат |
|---|---|
| Renewal revision `n+1`, затем возврат license revision `n` | `LICENSE_ROLLBACK_DETECTED` |
| Renewal уменьшает entitlements, затем возврат старой лицензии | Старые entitlements недоступны |
| Crash в каждой точке renewal import | Recovery выбирает согласованную пару license/state |
| Activation request повторён с тем же request_id | LA возвращает тот же результат или idempotent duplicate, не вторую лицензию |
| License для второго device без transfer | `DEVICE_MISMATCH` |
| Transfer без фактического удаления на старом device | **NOT GUARANTEED**, документированный residual risk |
| Policy sequence `n+1`, затем replay `n`/`n+1` | `UPDATE_ROLLBACK_DETECTED` |
| Manifest target/product/hash/size/path traversal неверны | **BLOCKED** до install |
| Release Key пытается назначить новый Release Key | **BLOCKED** без Recovery Root delegation |
| Скомпрометированный Release Key подписывает собственную «ротацию» | **BLOCKED** |
| Recovery Root отзывает Release Key и назначает новый | **PASS** |
| Клиент не получил свежий revocation bundle | **NOT BLOCKED**, явно фиксируется offline exposure window |
| После установки bundle с revocation | `REVOKED` |

#### Фаза 5A — минимальный provider conformance

| Сценарий | Обязательный результат |
|---|---|
| In-memory reference counter проходит полную fault matrix | **PASS** |
| Выбранный physical TPM provider: create/read/increment/reopen после reboot | Logical `0`, затем строгий `+1`; identifiers стабильны |
| Выбранный `protected_software_counter` provider: replay только state | **BLOCKED** |
| Совместный rollback state+software counter | **NOT GUARANTEED**, явно не маркируется как hardware protection |
| Исчерпание key/NV slots на выбранных providers | Честный независимый capability result, без silent upgrade |

### 10.3 SHOULD-PASS hardening

#### Фаза 5B — полная платформенная матрица

| Сценарий | Обязательный результат |
|---|---|
| Исчерпание HW key/NV slots | Независимое честное понижение соответствующего capability |
| Reopen всех ключей/counter после reboot | Public identifiers совпадают, signing/counter продолжаются |
| Windows CNG key + TPM counter | Оба механизма тестируются раздельно |
| macOS/iOS Keychain counter, простой replay только state | **BLOCKED** |
| Совместный rollback state+software counter | **NOT GUARANTEED**, не заявляется hardware-защитой |
| Android SOFTWARE/TEE/StrongBox | `getSecurityLevel` отображается без повышения |
| Android Ed25519 отсутствует несмотря на новый OS | Автоматический P-256 fallback без изменения формата протокола |
| Android stale CRL snapshot | Attestation не возвращает `verified_hardware` |
| JNI malformed/oversized response | **BLOCKED**, no panic/UB |
| iOS/Swift bridge malformed/oversized response | **BLOCKED**, no panic/UB |
| Platform-specific rename/directory durability deviation | Документирована и проходит эквивалентный crash-recovery harness |

### 10.4 Вне acceptance ядра

Anti-debug, self-integrity и обфускация остаются defense-in-depth production workstream. Пока для них не определены отдельные platform design и test harness, строки вида «integrity-check сработал» не выдаются за критерии приёмки ядра. Полный patching клиента и неограниченный reverse engineering остаются пределом разделов 2.3–2.4.

---

## 11. Открытые вопросы и ограничения

1. **Floating license.** В v1.4.1 — только статическое распределение мест (Device Limit). Настоящий concurrent-лицензинг требует LAN/online coordinator и находится вне offline-core.
2. **Renewal-портал.** Ручной обмен файлами (7.2) — осознанный trade-off. Self-service портал — отдельный on-premise модуль.
3. **Rollback без hardware counter.** Простой replay state блокируется, пока software counter остаётся актуальным; совместный privileged rollback обоих артефактов не гарантированно обнаруживается.
4. **vTPM/snapshot.** Полный snapshot может откатить vTPM. `virtualization=unknown` нельзя продавать как доказанную snapshot-resistant гарантию.
5. **Mobile attestation.** Локальная App Attest/Key Attestation verification остаётся self-check. Без внешнего verifier и свежей revocation информации она не равна `verified_hardware`.
6. **Recovery drill cadence.** Конкретная периодичность HSM/Recovery Root drill — операционное решение до production; PoC обязан доказать саму процедуру.
7. **Ed25519 на Android.** Это только runtime bonus. Базовый межплатформенный HW algorithm остаётся P-256.
8. **Checkpoint interval.** PoC-константа 6 часов задаёт максимальное окно незаписанного runtime и нагрузку на NV-counter. Перед production требуется выбрать интервал по результатам wear/performance тестов; безопасность времени внутри работающего процесса обеспечивается пятиминутным lease независимо от checkpoint.
9. **Полный reverse engineering.** При неограниченном времени обход локального клиента неизбежен; anti-tamper повышает стоимость, но не меняет формальные свойства offline trust.
10. **Transfer без доказуемого удаления.** Accepted residual risk. Локальный transfer-pending повышает стоимость случайного повторного использования, но root-атакующий может восстановить старый snapshot.
11. **Offline revocation latency.** До физической доставки нового Policy Bundle отзыв неизвестен клиенту. SLA доставки и максимальное приемлемое окно должны быть утверждены продуктом.
12. **iOS binary updates.** USB-пакет не заменяет разрешённый Apple distribution channel. Нужно заранее выбрать App Store, Custom Apps/MDM или enterprise deployment.
13. **Physical/vTPM identification.** Платформенные эвристики не являются криптографическим доказательством. Тариф, критичный к snapshot, должен либо требовать администрируемое окружение, либо внешний verifier.
14. **`key_id` 128 бит.** Первые 16 байт SHA-256 достаточны как идентификатор, но не как отдельная security primitive; при совпадении ID реализация обязана дополнительно сравнить полный public key.

---

## 12. Definition of Done

### 12.1 MUST — передача core PoC

Core PoC считается готовым, когда:

1. Все схемы и golden vectors находятся в репозитории и проходят cross-crate tests.
2. In-memory reference provider проходит весь state-machine и crash matrix раздела 10.
3. Минимум один физический TPM provider и один software-counter provider проходят одинаковый conformance suite.
4. Ни один protected operation не выполняется без действующего in-process `AuthorizationLease`.
5. Все file writes используют temp/create-new, size limits, `fsync`, atomic rename и directory `fsync` там, где платформа это поддерживает; platform deviations документированы и протестированы.
6. Нет `unwrap`, panic или silent fallback на входных данных/ошибках provider в security-critical path.
7. Secret key bytes не логируются, не сериализуются и zeroize-ятся в software-only реализации.
8. CI запускает unit, property, fuzz corpus, fault-injection и protocol golden-vector tests; conformance suite выбранного physical TPM provider запускается отдельно на dedicated runner.
9. Threat claims P1–P9 имеют прямой автоматизированный тест либо явно маркированное offline limitation.
10. Результат security review не содержит открытых Critical/High дефектов в license verification, state transaction, Update PKI или platform key/counter adapters.

### 12.2 SHOULD — hardening до platform beta; MUST до production

1. Все заявленные Windows/macOS/Linux/iOS/Android providers проходят фазу 5B на поддерживаемых OS/hardware combinations.
2. Полная fault-injection matrix выполнена для каждой platform-specific durability реализации либо для документированного эквивалентного recovery harness.
3. Android Key Attestation, локальный CRL snapshot и JNI boundary; iOS Keychain/Secure Enclave и Swift boundary проходят отдельные негативные и malformed-input suites.
4. Проведены NV wear/performance tests и выбран production `DURABLE_CHECKPOINT_INTERVAL`.
5. Утверждены runbooks для HSM/Recovery Root ceremony, offline revocation distribution, iOS/Android distribution channels и recovery drills.
6. Defense-in-depth workstream (anti-debug, self-integrity, обфускация) имеет отдельную модель угроз и platform test harness либо явно исключён из release claims.
7. Product/security owners письменно принимают residual risks раздела 11 и offline exposure window.

---

## 13. Нормативные и платформенные источники

- RFC 8785 — JSON Canonicalization Scheme: https://www.rfc-editor.org/rfc/rfc8785
- RFC 5869 — HKDF: https://www.rfc-editor.org/rfc/rfc5869
- RFC 8032 — Ed25519: https://www.rfc-editor.org/rfc/rfc8032
- RFC 4648 — Base64: https://www.rfc-editor.org/rfc/rfc4648
- RFC 3339 — timestamps: https://www.rfc-editor.org/rfc/rfc3339
- TPM 2.0 Library Part 3 — `TPM2_NV_Increment`: https://trustedcomputinggroup.org/resource/tpm-library-specification/
- Android hardware-backed Keystore/KeyMint: https://source.android.com/docs/security/features/keystore
- Android Key Attestation verification and roots: https://developer.android.com/privacy-and-security/security-key-attestation
- Apple Secure Enclave key protection: https://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave
- Apple App Attest guidance: https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity
- Semantic Versioning 2.0.0: https://semver.org/spec/v2.0.0.html

При расхождении краткого описания платформы в этой спецификации с обязательным поведением актуального platform SDK/OS применяется официальная платформенная документация, а фактическая capability всегда подтверждается runtime probe и conformance test, а не названием версии ОС.
