# License Core progress

Last updated: 2026-07-29

## Current stage

`LicenseController` exists: one component owns the store, the provider
registries, the time and boot sources and the lease authority, and runs
§4.4.2 → §4.4.3 → §5 in the normative order to produce a single decision.
`entitlement()` always runs a fresh full check before issuing a lease, so the
gate is genuinely closed for the first time — previously every mechanism was
present but nothing composed them.

Composition surfaced three defects that unit tests on the individual mechanisms
could not (ADR 0008):

- **Recovery was applying revocation.** §4.4.2 verifies signature and schema
  only. Because key status, `revoked_licenses` and `min_license_epoch` ran
  during candidate selection, installing a Policy Bundle that revoked the active
  license made the device **unrecoverable** — permanent
  `ARTIFACT_STATE_MISMATCH` instead of `REVOKED`. Those checks moved to
  `verify_license_for_runtime`, which is §4.2 steps 3, 6 and 7.
- **Fail-closed was a process-lifetime latch.** It hid `REVOKED` and `EXPIRED`
  behind `InvalidState` forever without tightening the gate. A full check now
  clears it on entry and re-establishes it if the condition holds; it still
  covers the §4.4.6 anomaly window.
- **Rollback strength was being read from the device-key provider.** §4.1
  forbids that inference. `RollbackCounterSlotFactory::rollback_protection()` is
  now required, with no default.

Earlier in this stage, running the generation-0 flow on the real
`WindowsDurableStore` also fixed `activation.intent` missing from the store's
artifact allowlist and `CheckpointEngine` rejecting trait-object providers.

The controller now also drives activation (ADR 0009): `RandomSource` is an
injected CSPRNG seam backing identifiers and the process nonce,
`create_activation_request()` performs §7.1 in one writer session,
`import_activation_license()` commits generation 0 under the ADR 0007 witness,
and `import_license()` picks activation or renewal from durable state so the
caller cannot choose. Blocking §5 states are written as durable checkpoints.
`ControllerLicenseCore` adapts the controller to the plugin's public DTOs and
only translates.

**GAS still registers `UnconfiguredLicenseCore`, and that is now a data blocker
rather than a code one.** Wiring needs the pinned Release Update Key and the
signed sequence-0 factory Policy Bundle, which only a real License Authority can
produce; `src-tauri/protocol-artifacts/` holds schemas and test vectors only.
Final DoD status remains **blocked**, not complete.

## Implemented

- `license-protocol`: strict JSON, RFC 8785, exact-I-JSON integer guard, signed
  DTOs, tagged keys, IDs, seven schemas and golden/invalid vectors.
- `license-core-platform`: exact provider boundaries with typed transient and
  permanent errors, independent capability observations, private exact
  key/counter/attestation context bindings; idempotent `CounterSlot`
  provisioning, `DeviceKeyRegistry`/`RollbackCounterRegistry` resolution, and
  release receipts constructible only from a provider's post-destroy absence
  probe.
- `license-core-reference`: deterministic keys/counter/time/attestation,
  operation-level storage crashes, provider fault injection, activation-scoped
  counter slots and a combined provider registry.
- `license-core`: exhaustive state model, effective time, anomaly/lease model,
  exact candidate recovery, two-phase checkpoint, offline verification,
  lifecycle request/import plans and Update PKI/container; separate
  counter/signer checkpoint ownership; bound four-source capability composer;
  strict `activation.json` v1 codec; two-stage `activation.intent` +
  `activation.pending` journal; resumable installation/staging provisioning;
  typed `ActivationCommitWitness` and `RetirementReceipt` authorization.
- `license-core-windows`: raw Windows TBS TPM 2.0 NV adapter, pooled
  `WindowsTpmNvSlotFactory` with reservation-aware allocation, and opt-in
  hardware harness; production `WindowsDurableStore` with fixed-disk/path
  allowlist, owner-first protected-DACL normalization, retained non-replaceable
  path handles, reparse rejection, process lock, bounded reads, create-new
  writes and handle-bound atomic promotion/removal; persistent hardware-only
  `WindowsCngKeyProvider` with stable P-256 aliases, signing-only/non-exportable
  policy, full property/blob validation, per-alias mutation serialization,
  reopen/destroy semantics and raw low-S signatures.
- `license-core-software-counter`: Windows current-user DPAPI-wrapped counter
  mechanics with atomic replace and tamper/replay tests, plus a
  `DpapiCounterSlotFactory` that gives each activation its own record. Machine
  scope is rejected. Its capability probe deliberately reports rollback `none`
  until a controller supplies a verifiably trusted owner-only storage root.
- `tauri-plugin-license-core`: narrow commands/permissions, generated public
  DTOs, Rust-only gate and private protected report service.
- `license-core-react`: React 19 provider/hooks/components, actual-capability
  display, offline warnings and opaque lifecycle file exchange.
- GAS Tauri hardening: local-only production CSP, no global Tauri object and no
  shell/fs/opener/dialog/notification Rust plugins or permissions.

## Executed results

- Rust workspace format: PASS.
- Rust workspace clippy with warnings denied: PASS.
- Rust workspace tests: PASS, 151 automated tests including the 2 compile-fail
  doctests.
- A 14-test controller suite on real signed artifacts and the real
  `OfflineVerifier` — normal check plus module-scoped leases, honest capability
  snapshot, lease revocation on every later check, no lease without activation,
  expiry, the two-observation clock-anomaly mark-then-lock path and its
  recovery, policy install with revocation surviving a restart, policy replay
  refusal, renewal high-water advance with stale-revision refusal, transient
  provider failure staying retryable, end-to-end activation through the
  controller's own API surviving a restart, a repeated activation request
  keeping the same staged resources, and refusal of a license bound to another
  device.
- Plugin adapter test: an unactivated `ControllerLicenseCore` fails closed with
  no protected side effect and never renders an enabled entitlement.
- 18 activation-journal tests and a 7-test generation-0 bootstrap/reactivation
  suite on the memory store, covering intent staging, idempotent
  re-provisioning, witness rejection, provider-verified retirement and a
  crash-after-every-operation first-installation matrix.
- A 4-test Windows-filesystem bootstrap suite —
  first-installation survives a genuine store reopen; crash after **every**
  store mutation never makes a partial installation authoritative and always
  repairs to a clean root; an interrupted installation resumes onto the exact
  same identity key and counter; reactivation retires, releases and drops the
  previous activation while the committed one survives. Each successful
  bootstrap is confirmed by the real `CheckpointEngine` recovery, so the
  activation record and the artifact set are proven to agree at generation 0.
- Focused Windows store tests: PASS, including real-filesystem reopen,
  traversal/reparse/type/size checks, root/lock replacement denial, unwind
  recovery and fault-after-every-mutation recovery.
- Hardware tests: 2 ignored (TPM NV and Platform CNG), not counted as PASS.
- Standalone strict React package typecheck: PASS (previous record; no frontend
  source changed in this stage).
- Rust-derived TypeScript snapshot/internal-type deny test: PASS.
- Production Vite build and debug Tauri MSI/NSIS bundles: PASS (previous
  records; no frontend or bundle input changed in this stage).
- Root TypeScript check: FAIL on pre-existing GAS/Storybook issues.

## Open blockers

1. Physical TPM NV create/increment/reboot/reopen evidence on a dedicated
   physical runner, now including pooled multi-index allocation and
   `reserve_slots` behaviour.
2. Platform Crypto Provider execution plus a two-phase Platform-KSP
   restart/reboot reopen record for the implemented CNG
   Identity/Binding/State keys. The passing private software-KSP
   fresh-process suite is functional persistence evidence only, not hardware
   or reboot evidence.
3. Windows store is not yet owned by a production controller. Its file and
   directory barriers still require a physical power-loss or equivalent
   platform harness; unsupported directory flush fails closed. The new
   bootstrap matrix injects faults after real store mutations, which is
   process-death evidence, not power-loss evidence.
4. `DpapiCounterSlotFactory` per-activation directories are implemented but have
   no executed Windows filesystem/ACL record of their own; the Windows bootstrap
   matrix still drives the reference counter provider.
5. DPAPI counter placement is not yet backed by the opaque trusted-root
   capability required to claim `protected_software_counter`.
6. **Authority artifacts for GAS registration.** `ControllerLicenseCore` is
   implemented and tested, but wiring it needs a pinned Release Update Key and a
   signed sequence-0 factory Policy Bundle that only a real License Authority
   can produce. This is a data blocker, not a code one; placeholders would
   present a cryptographically meaningless configuration as a working one.
7. Migration of all protected GAS data reads/mutations from browser storage to
   the Rust gate.
8. Update staging/platform code-signing and transfer completion. Reactivation is
   implemented and covered by the Windows bootstrap suite.
9. External Authority interoperability/pinned protocol artifact and fuzz/CI
   work.
10. Versioned resolution for full uint64 values under RFC 8785.
11. Attestation is not requested during activation; the controller composes
    `attestation=none`. Mobile attestation stays §12.2 hardening.

Closed previously: resumable counter provisioning without `counter_id` loss,
activation-scoped slot factories, the ambiguous partial first-install intent,
the missing cross-artifact bootstrap commit witness, and unproven retirement
cleanup.

Closed this stage: the generation-0 path is proven on the production Windows
store, `activation.intent` is a first-class store artifact, the checkpoint
engine composes with registry-resolved trait-object providers, and
`LicenseController` closes the gate with recovery/check separation, a
non-sticky fail-closed latch and factory-owned rollback strength.

Also closed this stage: the CSPRNG seam, the controller's activation path,
durable checkpoints for the blocking §5 states, and the plugin facade adapter.

See `security-review.md`, `final-dod-audit.md`, `hardware-conformance.md`,
`integration-guide.md`, `adr/0007-resumable-provisioning-and-commit-witness.md`,
`adr/0008-license-controller-and-check-ordering.md` and
`adr/0009-csprng-seam-activation-path-and-facade.md`.

## Next atomic step

Two independent tracks, both now unblocked by the controller:

1. **Authority artifacts** — produce the Release Update Key and the signed
   sequence-0 factory Policy Bundle for `com.gas.accounting`, pin them into the
   build, and register `ControllerLicenseCore` in GAS. This is what makes the
   integration real rather than advisory.
2. **Protected-operation migration** — move GAS business operations from
   browser storage behind lease-gated Rust entry points, which is the remaining
   §12.1(4) blocker.

Track 1 is the shorter path to a working end-to-end product; track 2 is what
`requirements-traceability.md` still marks `blocked`.
