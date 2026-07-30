# License Core implementation plan

Нормативная база: `license-core-architecture-v1.4.1.md`.

## Осмотр существующего приложения

- Tauri v2 package: `src-tauri`, package/lib `gas`/`gas_lib`.
- Tauri identifier и compiled `product_id`: `com.gas.accounting`.
- Существующий Rust IPC: только `get_app_version`; существующие команды сохраняются.
- Frontend: React 19.2, TypeScript, Vite; package manager проекта сейчас npm.
- Business state и side effects находятся в React-контекстах, Dexie/IndexedDB и
  `localStorage`, а не за Rust command boundary.
- Secure storage/SQLCipher/keyring dependencies отсутствуют.
- Bundle targets: `all`; фактически выбранная PoC-платформа — Windows.
- Windows physical TPM provider — обязательный отдельный hardware suite. До
  выполнения на физическом TPM его статус только `SKIPPED_NO_HARDWARE`/blocked.
- Windows protected-software provider планируется отдельно от TPM capability.
- CSP сейчас `null`; подключены shell/fs/opener plugins с широкими default
  permissions. Их hardening относится к этапу интеграции.

Protected module IDs, выведенные из существующих business routes:

`accounting`, `assets`, `compliance`, `contacts`, `inventory`, `invoices`,
`manufacturing`, `payroll`, `planning`, `pos`, `projects`, `purchases`,
`reports`, `treasury`.

`dashboard`, `auth`, `settings` не являются лицензионными module IDs. UI route
guard никогда не считается security gate.

## Integration claim

Текущий frontend напрямую изменяет browser storage. Поэтому до переноса
конкретных protected side effects за Rust entry points существующая GAS
интеграция является **advisory** и не выполняет §12.1(4). Reusable core,
plugin и новый reference protected service должны иметь строгие Rust gates;
существующие frontend operations нельзя объявлять защищёнными только на
основании UI checks.

## Этапы и exit criteria

1. **Protocol source, schemas, strict parser, JCS, vectors**
   - Один `license-protocol` crate является общей pinned implementation source.
   - Strict parse отклоняет duplicate/unknown/BOM/trailing/non-integer/oversize.
   - RFC 8785 canonical bytes, padded Base64, IDs, timestamps, semver и module
     IDs имеют positive/negative и golden tests.
   - Exit: `cargo test -p license-protocol`; fmt/clippy для crate.
2. **Reference providers and state-machine model**
   - Exact provider traits; deterministic keys/counter/time/capabilities.
   - Counter не имеет write/CAS API.
   - Model tests покрывают все state/event pairs.
3. **Filesystem transaction and recovery**
   - Candidate-set recovery по generation + exact artifact hashes.
   - pending → pre-read → increment_once → recovery-read → promote.
   - Fault injection после каждого write/fsync/increment/rename.
4. **Effective time, anomaly protocol, AuthorizationLease**
   - Точные константы и checked time algorithm.
   - Epoch revocation before I/O.
   - Lease private/non-serializable; stale/process/expiry/module tests.
5. **License/policy verification and lifecycle**
   - Проверка §4.2 в заданном порядке.
   - Activation/renewal/transfer/policy imports и anti-rollback.
6. **Update PKI/container**
   - Recovery Root delegation, release-key restrictions.
   - Streaming `LCUPD01\0` parser and manifest/payload validation.
7. **Windows persistent device keys and physical TPM counter**
   - Public production `DeviceKeyProvider`/`StateSigner` использует только
     Microsoft Platform Crypto Provider: три независимых persisted P-256 key,
     exact stable aliases, reopen без regeneration, sign-only/non-exportable.
   - Platform adapter нормализует public key в
     `0x02 || compressed SEC1`, signature в SHA-256 ECDSA raw `r || s`,
     64 bytes, low-S.
   - Capability ключей сообщает `hardware_backed/p256`, но независимо оставляет
     rollback `none`, attestation `none`, virtualization `unknown`.
   - Silent software fallback отсутствует. Microsoft Software KSP допустим
     только через private `cfg(test)` path и не считается production evidence.
   - TPM/TBS counter остаётся отдельным provider и проходит
     create/read/increment/reopen suite на physical runner.
   - Exit: automated create/open/reopen/destroy/sign/verify/format/private-export
     tests, ignored Platform Crypto Provider test на выделенном Windows runner и
     отдельный TPM NV reboot/reopen test. Без доступного hardware exit остаётся
     blocked.
8. **Windows protected software counter**
   - OS-protected key/counter metadata и common conformance suite.
   - Joint rollback limitation явно отражена.
9. **Tauri plugin and gated reference service**
   - Safe DTO-only IPC; no lease/schema/export type in JS.
   - Protected Rust report service имеет единственный public lease-gated entry.
   - Existing `get_app_version` и identifier сохранены.
10. **React integration**
    - Typed status/capability bindings, provider/hooks/components.
    - UI показывает Rust snapshot и offline limitations, не принимает решений.
11. **Audit and delivery**
    - Полный §10/§12 traceability audit.
    - Quality gates, security review, publish/integration guide.
    - GAS claim остаётся advisory, пока browser-storage mutations доступны без
      Rust gate.

Каждый этап завершается своими exit tests и обновлением
`requirements-traceability.md`/`progress.md` до начала следующего этапа.

## Post-audit remediation: stage 3 production filesystem

The 2026-07-28 audit showed that stage 3 had passed only on the deterministic
memory filesystem. The 2026-07-29 continuation re-opened that stage for the
selected Windows PoC platform with these exit criteria:

- local fixed-disk app-data root and exact artifact-name allowlist;
- current-user owner plus protected user/SYSTEM/Administrators DACL;
- retained no-delete-share ancestor/root handles plus handle-level reparse
  checks;
- process writer lock, bounded reads and create-new pending files;
- file flush plus source-handle-bound atomic replacement/removal;
- real-filesystem reopen and fault-after-every-mutation recovery matrix;
- fail-closed Windows directory barrier without a false power-loss claim.

This remediation is complete in code and automated tests, but remains
`partial` at the system level until a production controller uses the store and
a platform power-loss harness validates the Windows durability contract.

## Post-audit continuation: stage 4 persistent Windows CNG keys

ADR 0005 fixes the production boundary before facade wiring:

- Microsoft Platform Crypto Provider only, with no implicit software fallback;
- independent Identity, Binding and State P-256 keys under stable aliases;
- create-only generation, reopen after process restart and commit-ordered
  activation cleanup;
- sign-only/non-exportable private keys and normalized tagged public
  keys/raw-low-S signatures;
- independent capabilities: hardware key protection does not imply rollback,
  attestation or physical-TPM evidence;
- private software-KSP functional tests plus a separate ignored production-KSP
  conformance test.

The adapter and automated software-KSP suite are now complete. That suite
passes exact alias/property/blob checks, all three key purposes, sequential and
concurrent create-only behavior, fresh-native-handle and fresh-process reopen,
sign/verify, private-export denial, low-S rejection and destroy. It is
software-backend functional persistence evidence only. Platform-KSP execution
and restart/reboot, cross-process mutation-race testing and controller
commit-ordered reactivation remain blocked/pending.

## Post-audit continuation: controller composition and activation metadata

The composition seam is implemented:

- `CheckpointEngine` accepts independent `StateSigner` and
  `RollbackCounterProvider` implementations and verifies a newly produced state
  signature against the recorded public key before incrementing the counter;
- one fail-fast `CapabilityComposer` consumes independently owned key,
  rollback, attestation and virtualization probes and retains exact private
  bindings to installation/activation IDs, three handles, counter identity and
  attestation evidence/challenge/product;
- `activation.json` is a strict versioned non-secret record with installation,
  committed, staging and retirement slots;
- `activation.pending` provides same-directory create-new, file flush, atomic
  promotion and directory-barrier recovery under the same writer session;
- the active record is authoritative, only an exact first-install intent may
  be promoted when active metadata is absent, and retirement locators are not
  discarded before cleanup.

The seam is not a production activation controller. Its low-level commit does
not yet carry a typed witness for matching durable license/state artifacts,
provider-generated counter IDs can be orphaned by a crash before
`ResourcesReady`, and first-install create/write interruption can leave an
ambiguous partial intent that requires explicit repair proof. Retirement
cleanup is not provider-confirmed. Therefore `ProductionLicenseCoreFacade`
remains intentionally unwired.

## Post-audit continuation: resumable provisioning and commit authorization

ADR 0007 closes the four defects that blocked a controller:

- `RollbackCounterSlotFactory`/`provision_device_key` make provisioning
  idempotent and discoverable, so a crash before the identity is durable can
  never orphan or reset a resource;
- `DeviceKeyRegistry`/`RollbackCounterRegistry` resolve the stable
  `provider_id` values recorded in activation locators;
- activation-scoped slots let a staged activation coexist with the committed
  one, with `reserve_slots` protecting pool-backed platform resources;
- `activation.intent` gives first installation a durable stage one, which turns
  a previously ambiguous partial pending file into a classified, repairable or
  resumable outcome;
- `ActivationCommitWitness` and `RetirementReceipt` make it impossible to change
  the committed generation, or to forget retired locators, without re-verified
  durable artifacts, a live generation-`0` counter read and provider-confirmed
  resource absence.

Exit evidence: 18 activation-journal tests plus a 7-test generation-0
bootstrap/reactivation suite, including a crash-after-every-store-operation
first-installation matrix. Status is `partial` at the system level: all evidence
is from the deterministic reference provider, and the pooled TPM and
per-activation DPAPI slot factories remain unexecuted.

## Post-audit continuation: generation-0 bootstrap on the production store

Running the ADR 0007 flow against `WindowsDurableStore` exposed two defects the
memory-only harness could not:

- `activation.intent` was outside the store's exact artifact allowlist, so the
  two-stage first installation could not execute on the production store. It now
  has an allowlist entry, an `activation.intent` size limit and the retained
  pending-handle discipline it needs to be created, flushed and removed.
- `CheckpointEngine` demanded `Sized` providers, so the trait-object
  `CounterSlot` a controller resolves from a registry could not be handed to it.
  Store, verifier and both provider parameters are now `?Sized`.

Exit evidence: a 4-test Windows suite — reopen survival, a
crash-after-every-store-mutation first-installation matrix that always recovers
to either the exact committed generation or a repairable clean root, resumption
onto identical resources after an interruption, and reactivation with
provider-verified retirement. Every successful bootstrap is confirmed by a live
`CheckpointEngine` recovery, so the activation record and the artifact set are
proven to agree at generation 0.

Status stays `partial`: the counter and keys are still the reference provider,
and fault-after-mutation is process-death rather than power-loss evidence.

## Post-audit continuation: the license controller

ADR 0008 introduces `LicenseController`, the first component that runs the
mechanisms together in the normative order and actually issues leases.
Composition exposed three defects that no unit test on an individual mechanism
could have found:

- recovery was applying revocation, epoch and client-version rules, so a
  revoking Policy Bundle made the device permanently unrecoverable instead of
  `REVOKED`. Those checks moved to the runtime path where §4.2 puts them;
- the fail-closed flag latched for the process lifetime, hiding `REVOKED` and
  `EXPIRED` behind `InvalidState` without tightening anything;
- rollback strength was being inferred from the device-key provider, which §4.1
  explicitly forbids.

Exit evidence: 11 controller tests built on real signed license/policy artifacts
and the real `OfflineVerifier`, covering the normal path and leases, honest
capabilities, lease revocation, the unactivated device, expiry, the
two-observation clock anomaly and its recovery, policy install/replay, renewal
anti-rollback and transient-failure retryability.

## Post-audit continuation: activation path and plugin facade

ADR 0009 closes the remaining controller gaps:

- `RandomSource` is an injected CSPRNG seam (`getrandom` in production,
  deterministic in tests) backing identifiers and the lease process nonce;
- `create_activation_request()` performs §7.1 in one writer session and records
  the plan durably before the request leaves the device; a repeat keeps the same
  activation and device identity;
- `import_activation_license()` commits generation 0 under the ADR 0007 witness,
  and `import_license()` selects activation or renewal from durable state so the
  caller cannot choose;
- blocking §5 states are written as durable checkpoints, with failures
  propagated rather than swallowed;
- `ControllerLicenseCore` adapts the controller to the plugin DTOs and only
  translates.

Exit evidence: the controller suite grows to 14 tests including end-to-end
activation surviving a restart, repeated-request idempotency and refusal of a
license bound to another device, plus a plugin-adapter test proving an
unactivated core produces no protected side effect.

**GAS registration is now blocked on data, not code.** It needs a pinned Release
Update Key and a signed sequence-0 factory Policy Bundle for
`com.gas.accounting`; `src-tauri/protocol-artifacts/` holds only schemas and
test vectors.

Two independent tracks remain: producing those Authority artifacts and
registering the adapter, and migrating GAS protected operations behind
lease-gated Rust entry points (§12.1(4)).
