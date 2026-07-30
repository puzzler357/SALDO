# Hardware Qualification

License Core использует два физических провайдера безопасности на Windows:

- **CNG (Cryptography API: Next Generation)** — P-256 ключи в Platform KSP
- **TPM 2.0 NV counter** — rollback-protected счётчик поколений

Логическая корректность доказана через reference provider и in-memory store
(160 unit- + integration-тестов). Physical durability — сохранность состояния
после перезагрузки и корректность реального оборудования — проверяется вручную
двумя тестами, которые требуют физический TPM.

## Что проверяют тесты

### `cng_hardware_conformance`

1. Открывает реальный Platform KSP
2. Генерирует три P-256 ключа (Identity, LicenseBinding, StateSigning)
3. Подписывает данные каждым ключом, проверяет подписи
4. Переоткрывает провайдер (имитация перезапуска)
5. Переоткрывает каждый ключ, проверяет что public key совпадает
6. Подписывает повторно переоткрытым ключом
7. Уничтожает state-ключ, проверяет что больше не открывается

### `hardware_conformance`

1. Определяет выделенный NV-индекс TPM и авторизационные секреты
2. Создаёт NV-индекс (counter, authwrite, authread)
3. Читает начальное значение (0), инкрементирует, читает (1)
4. Переоткрывает индекс, проверяет сохранность значения
5. Уничтожает NV-индекс

## Требования

| Тест | Требования                                                      |
| ---- | --------------------------------------------------------------- |
| CNG  | Windows с работающим Platform KSP (есть на большинстве машин)   |
| TPM  | TPM 2.0, выделенный NV-индекс, реальный owner auth, админ-права |

## Запуск

### CNG

```powershell
cd D:\projects\GAS\src-tauri
cargo test -p license-core-windows --test cng_hardware_conformance -- --ignored
```

### TPM

```powershell
cd D:\projects\GAS\src-tauri

# Выделенный NV-индекс (hex, в owner range)
$env:LICENSE_CORE_TPM_NV_INDEX = "0x01c10100"

# Owner authorization — НЕ генерируется, а берётся с машины (см. ниже)
$env:LICENSE_CORE_TPM_OWNER_AUTH_B64 = "<реальный owner auth этого TPM, base64>"

# Index authorization (base64, ровно 32 байта) — выбирается нами
$env:LICENSE_CORE_TPM_INDEX_AUTH_B64 = "<base64-encoded-32-bytes>"

cargo test -p license-core-windows --test hardware_conformance -- --ignored
```

### Генерация index authorization

Index auth — это секрет, который тест **назначает** новому NV-индексу, поэтому
его можно сгенерировать случайно:

```powershell
# Index auth (32 байта)
$index = [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Max 256 } | ForEach-Object { [byte]$_ }))
Write-Output "LICENSE_CORE_TPM_INDEX_AUTH_B64=$index"
```

### Owner authorization — случайное значение недопустимо

`TPM2_NV_DefineSpace` и `TPM2_NV_UndefineSpace` выполняются против
`TPM_RH_OWNER`, то есть owner auth — это **уже существующий authValue storage
hierarchy данного TPM**, а не секрет по нашему выбору. Сгенерированное случайное
значение — это гарантированно неудачная попытка авторизации.

Каждая такая попытка увеличивает dictionary-attack счётчик TPM. После
исчерпания лимита TPM уходит в lockout, и вместе с ним перестают работать все
TPM-зависимые механизмы машины: BitLocker, Windows Hello, TPM-backed
credentials. Восстановление требует lockout auth или полного сброса TPM
(что уничтожает существующие ключи BitLocker/Hello).

Получить owner auth можно только там, где он был сохранён при взятии владения
(elevated `Get-TpmOwnerAuth`, или
`HKLM\SYSTEM\CurrentControlSet\Services\TPM\WMI\Admin\OwnerAuthFull`, обе
операции требуют административных прав). На современных Windows 11 owner auth
часто **не сохраняется** и фактически пуст — а тест намеренно отвергает пустое
значение, поэтому на такой машине этот тест пройти не может и запускать его не
следует.

Запускать TPM-тест только на выделенном runner, где owner auth известен
достоверно.

## Ограничения

- Тесты **мутируют состояние оборудования** (создают и уничтожают ключи/NV-индексы)
- Не запускать на production-машинах без согласования
- TPM-тест требует **выделенного NV-индекса** — использование занятого индекса может нарушить работу другого ПО
- После успешного прохождения NV-индекс уничтожается; при сбое может потребоваться ручная очистка через `tpm2-tools` или сброс TPM

## Критерии прохождения

- Оба теста завершаются без `panic` и ошибок
- CNG: ключи сохраняются между переоткрытием провайдера, подписи проверяются
- TPM: значение счётчика сохраняется после переоткрытия (0 → 1)
- После прогона в Platform KSP не остаётся ключей `license-core/*`
  (тест обязан удалить всё, что создал)

### Прохождения тестов недостаточно для полной qualification

Оба теста выполняют create/reopen **в рамках одного процесса**. Это доказывает
персистентность через переоткрытие провайдера и native-хендла, но **не является
доказательством durability после перезагрузки** — а именно она и заявлена целью
physical durability.

Для полной qualification (§10.2 phase 5A PASS) нужен отдельный two-phase
прогон: provisioning с operator-supplied UUID/индексом, перезагрузка машины,
затем неразрушающий reopen/read/sign и только после этого очистка. Текущие
тесты такой сценарий не покрывают, поскольку сами удаляют свои ресурсы перед
возвратом. Ни одного такого прогона в этом workspace не зафиксировано.

## Диагностика сбоев

### `persisted key algorithm is "ECDSA", expected "ECDSA_P256"`

**Это был баг в `validate_key`, а не проблема оборудования. Исправлено
2026-07-30.** Раздел оставлен, потому что прежний диагноз здесь («провайдер не
поддерживает ECDSA P-256, смените машину») был неверным и мог отправить
оператора искать несуществующую проблему в железе.

Исправный hardware Platform KSP сообщает именно `ECDSA` + `ECCCurveName =
nistP256`; полное имя `ECDSA_P256` возвращает только software KSP. Прежняя
проверка требовала software-написание и поэтому падала на **любом** реальном
TPM. Менять машину не нужно — нужен код, принимающий оба варианта
(`validate_p256_algorithm`).

Если ошибка возникает снова — проверять, что `ECCCurveName` действительно
`nistP256`, а не что KSP «не поддерживает» P-256.

### `probe private-key export policy failed with status 0x8009000a`

`NTE_BAD_TYPE`. Platform KSP так отклоняет экспорт приватного блоба (у
TPM-резидентного ключа нет экспортируемого представления), тогда как software KSP
отвечает `NTE_NOT_SUPPORTED`. Это отказ, то есть желаемое поведение. Исправлено
2026-07-30 в `private_export_is_blocked`.

### `delete persisted key failed with status 0x80090009`

`NTE_BAD_FLAGS`. Platform KSP не принимает `NCRYPT_SILENT_FLAG` в
`NCryptDeleteKey`, хотя принимает его во всех остальных операциях. До
исправления 2026-07-30 из-за этого **молча падали все пути очистки**, включая
rollback в `generate_key` и `destroy_key`, оставляя осиротевшие ключи в TPM.

Если в KSP остались ключи `license-core/*` после прогона — их нужно удалить
вручную (`NCryptDeleteKey` с флагами `0`), иначе они занимают слоты TPM.

### `probe P-256 support failed` (status 0x...)

`NCryptIsAlgSupported` вернул ошибку — алгоритм не поддерживается данным KSP.

**Решение:** использовать машину с полной поддержкой ECDSA P-256 в Platform KSP.
