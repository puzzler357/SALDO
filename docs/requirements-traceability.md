# License Core requirements traceability

Status values: `pass`, `partial`, `blocked`, `limitation`, `not-started`.
No row is `pass` without an executed automated check.

| Requirement | Evidence | Status |
|---|---|---|
| P1 license authenticity | Strict signed parse, Ed25519 verification, tamper/trust tests | pass |
| P2 device binding | Device ID and constant-time full tagged-key tests | pass |
| P3 state integrity | Signed state verification in exact candidate recovery; every fresh signature is self-verified before counter increment | pass |
| P4 state freshness | Counter/state rollback, pre-write license-ID binding and crash matrices; activation slots cannot reuse counter identities | pass |
| P5 clock consistency | 7 rollback/jump/overflow tests | pass |
| P6 key/license revocation | LA status, license list and epoch tests | pass |
| P7 capability consistency | Four independent fail-fast probes; exact installation/activation/key/counter/evidence/challenge/product bindings; protocol cross-checks; partial-order policy and lease anomaly model | partial |
| P8 license rollback | Strict renewal revision and entitlement-reduction tests | pass |
| P9 update rollback | Sequence/root-delegation/container tests | pass |
| §4.1 tagged keys/IDs | Ed25519/P-256, key/device IDs | pass |
| §4.1 Windows persistent P-256 keys | Hardware-only Platform-KSP adapter implemented; private software-KSP suite passes strict aliases, all three independent purposes, concurrent create-only behavior, fresh-process reopen, private-export denial, raw low-S sign/verify and destroy. Platform execution/reboot and controller reactivation remain pending | partial |
| §4.2 schema/JCS/golden vector | 13 strict protocol tests and committed artifacts | pass |
| Full JSON uint64 under RFC 8785 | ADR 0002 exact-I-JSON boundary | blocked |
| §4.3 policy/trust store | Policy schema, signatures, status, epoch, revocation | pass |
| §4.4 authenticated state | Two-phase checkpoint plus memory and Windows-filesystem recovery harnesses; counter and state signer are independent and each new signature is verified before counter increment | partial |
| §4.4.1 bootstrap generation 0 | ADR 0007 two-stage intent, resumable provisioning and cross-artifact commit witness, with crash-after-every-mutation first-installation matrices on **both** the memory store and the real `WindowsDurableStore`; each Windows bootstrap is confirmed by a live `CheckpointEngine` recovery. Power-loss and hardware counter evidence remain absent | partial |
| §4.5 Update PKI | ADR 0003, root/release/manifest/container tests | pass |
| §4.4.3 check ordering | ADR 0008 `LicenseController`: one writer session, recovery before effective time, runtime re-verification at the exact effective time, §4.4.6 anomaly protocol; 11 controller tests on real signed artifacts | partial |
| §5 state machine | Exhaustive 150 state/event pairs | pass |
| §5 persistent blocking states | `EXPIRED`/`REVOKED`/`UPDATE_REQUIRED`/`LICENSE_REISSUE_REQUIRED` are reported as decisions and written as durable checkpoints; a checkpoint failure is propagated | pass |
| §7.1 activation driving | ADR 0009 injected CSPRNG seam, single-writer-session request, durable plan before export, idempotent repeat, generation-0 commit under the ADR 0007 witness; end-to-end tests on the reference provider | partial |
| §8.4 single gated entry | `entitlement()` requires a fresh full check and is the only lease source; `ControllerLicenseCore` translates without widening. GAS registration awaits Authority artifacts | partial |
| §7 activation | Signed offline request, exact capability-resource binding, strict versioned activation record, two-stage intent recovery, idempotent resource provisioning and witness/receipt-gated commits; full bootstrap controller is absent | partial |
| §7 renewal | Signed request and transactional import plan | pass |
| §7 transfer | Strict DTO only; two-key builder/pending flow absent | partial |
| §8.2 provider traits | Exact independent traits, separate `StateSigner`/counter ownership, typed capability probes and reference conformance; the normative counter trait still exposes no write/CAS surface | pass |
| §8.2 resumable provisioning seam | ADR 0007 idempotent slot/key provisioning, stable provider registries, activation-scoped slot factories and probe-derived release receipts; reference-provider evidence only | partial |
| §8.4 lease | Private Rust-only type, runtime tests and compile-fail doctest | pass |
| §8.5 production artifact filesystem | Windows fixed-disk store plus versioned `activation.intent`/`activation.json`/`activation.pending` journal: exact allowlist with per-artifact limits, owner-first protected ACL, retained path/pending handles, reparse checks, lock, file flush, handle-bound replace/delete, restart matrices and a full generation-0 bootstrap matrix; not wired and power-loss lab pending | partial |
| §10 phase 1 | Formats/crypto/trust decisions | pass |
| §10 phase 2 | Memory crash suite plus Windows fault-after-every-store-mutation/reopen matrices for both checkpoint and generation-0 bootstrap | partial |
| §10 phase 3 | Time/lease/model suite | pass |
| §10 phase 4 | Lifecycle/update verification; transfer/apply incomplete | partial |
| §10 phase 5A reference | Provider and memory fault matrix | pass |
| §10 phase 5A Windows CNG keys | Software-KSP functional/fresh-process suite passes; Platform Crypto Provider test is compiled but ignored/not run, and no Platform restart/reboot record exists | blocked |
| §10 phase 5A physical TPM | TBS adapter; destructive/reboot test ignored | blocked |
| §10 phase 5A software counter | 5 Windows DPAPI mechanics/binding tests pass, but the capability is fail-closed `none` until an opaque trusted owner-only root exists | partial |
| §12.1(4) protected GAS operations | Existing React/Dexie paths bypass Rust | blocked |
| Reusable gated report reference | Zero-side-effect negative test, private raw service | pass |
| IPC schema excludes internal types | ts-rs snapshot and deny checks | pass |
| §12.2 platform hardening | macOS/Linux/iOS/Android matrix | not-started |

## Explicit limitations

- Full VM/vTPM snapshot rollback: `NOT GUARANTEED`.
- Joint privileged rollback of state and protected software counter:
  `NOT GUARANTEED`.
- The current DPAPI adapter is not yet allowed to claim
  `protected_software_counter`; its storage-root trust boundary is incomplete.
- Resumable provisioning, the two-stage first-install intent, the cross-artifact
  commit witness and provider-verified retirement are proven on the real Windows
  durable store, but always with the reference key/counter provider. The pooled
  TPM and per-activation DPAPI slot factories have no executed hardware record,
  so production activation remains disabled.
- The Windows bootstrap matrix injects faults after real store mutations. That
  is process-death evidence; it is not a power-loss guarantee.
- The blocking §5 states are re-derived on every check rather than written as
  durable checkpoints. This cannot weaken the gate, but the state is not
  observable between checks.
- The controller's activation path is proven on the reference provider only. It
  has never run against real device keys or a real counter.
- GAS registration of `ControllerLicenseCore` is blocked on Authority artifacts —
  a pinned Release Update Key and a signed sequence-0 factory Policy Bundle —
  not on code. Until they exist the GAS integration stays advisory.
- Activation requests carry `attestation=none`; no attestation evidence is
  produced or claimed.
- The commit witness proves durability and consistency at the commit point. It
  does not replace the checkpoint engine's recovery for any later generation.
- Transfer without provable deletion: `NOT GUARANTEED`.
- Revocation before offline Policy Bundle delivery: `NOT BLOCKED`; exposure
  window remains.
- Local mobile attestation without an external verifier is not
  `verified_hardware`.
- Existing GAS frontend route/UI checks are not a security boundary.
- Microsoft Platform Crypto Provider availability or its hardware flag does not
  prove a physical TPM, key attestation, or snapshot resistance.
- Binary updates remain disabled until staging and platform code-signing checks
  are implemented.
