# License Core security review

Review date: 2026-07-29

Scope: new protocol/core/provider/plugin/React code in this workspace. This is
a self-review, not an independent third-party assessment.

## Findings

### High — physical TPM conformance not executed

The TBS/NV adapter compiles, its parser tests pass, and its constructor now
rejects an empty owner authorization and any NV-index authorization that is not
exactly 32 bytes. These guards prevent a null-auth configuration from being
reported as a hardware counter. Create/increment, reboot/reopen and
physical-vs-vTPM evidence were still not available. This blocks the MUST PoC
hardware criterion and all `hardware_counter + physical` claims.

### High — persistent Windows CNG key path is not release-qualified

ADR 0005 fixes the intended production boundary: Microsoft Platform Crypto
Provider only, stable independent P-256 aliases, no implicit software fallback,
non-exportable/sign-only private keys and normalized raw low-S signatures. The
adapter is implemented, and the private software-KSP suite passes strict
aliases, all three purposes, concurrent create-only serialization,
fresh-native-handle and fresh-process reopen, private-export denial,
sign/verify/high-S rejection and destroy.

The private software-KSP test path can validate behavior but cannot support a
hardware claim. The separate Platform Crypto Provider test remains ignored/not
run, and it cleans up in the same process; a two-phase process-restart/reboot
reopen record is still required. Even a successful provider test does not prove
physical-vs-vTPM, attestation or rollback protection; those capabilities must
remain `unknown`/`none` until independently established.

### High — existing GAS protected effects bypass Rust

Accounting/report data remains in React, Dexie/IndexedDB and localStorage.
`protected_reports_generate` is a correctly gated reference command, but it is
not the only path to existing reports. GAS enforcement is therefore advisory.

### High — bootstrap commit lacks a typed resource witness

The versioned activation journal now separates planned, resources-ready,
committed and retired metadata and durably prepares an exact pending record
before replacement. However, `ActivationWriter::replace_record`,
`prepare_record` and `commit_prepared` still accept a raw, structurally valid
`ActivationRecordV1`. The requirement to recheck the exact keys, counter
identity/value zero and matching durable artifacts before the bootstrap commit
is only a documented call-order precondition.

A production controller must not be able to call the raw replacement seam
directly. The commit path still needs a typed bootstrap witness that can only be
created after those resource and artifact checks; raw replacement should then
be reduced to an internal journal primitive.

### High — first-install intent creation has an ambiguous crash window

On the first installation there is no authoritative `activation.json`.
Process death after create-new makes `activation.pending` visible but before
the complete planned record is written and flushed can therefore leave an
empty or partial pending file. Recovery correctly fails closed and retains
that file: automatically discarding it would make the state indistinguishable
from deletion of a formerly authoritative active record, while promoting it
would accept incomplete metadata.

The production controller needs a two-stage temporary intent/sentinel or an
explicit repair proof that makes this case distinguishable. The current
in-memory replacement crash matrix begins with an active record and does not
constitute process-crash evidence for this first-install create/write window.

### High — counter creation has an unjournaled identity crash window

The staged planned record can persist the counter provider ID, but the stable
`counter_id` is returned only after `create_counter` has performed its external
side effect. A crash after creation and before the returned identity is written
to the journal can leave a live counter that recovery cannot generically reopen,
identify or destroy.

The provider/controller boundary needs a recoverable pre-create reservation,
deterministic identity, or an idempotent create/reconcile protocol before
bootstrap orchestration is safe. The current TPM provider instance owns one NV
index and the DPAPI provider instance owns one `counter.bin`; neither can stage
a second activation-scoped counter while the committed counter remains
available for rollback-safe reactivation. Provider factories must allocate and
reopen distinct activation slots.

### High — retirement cleanup and the production controller are incomplete

Reactivation commit now keeps the previous committed activation in a durable
`retired` slot and blocks another staging/commit while that cleanup witness
exists. This prevents silent loss of old resource identities. There is still no
controller operation that destroys every retired provider resource, verifies
its absence and durably clears the witness.

More broadly, GAS still registers the fail-closed `UnconfiguredLicenseCore`.
No production facade drives journal recovery, resource staging, capability
composition, artifact bootstrap, retirement and runtime lease issuance
end-to-end. UI lifecycle actions correctly fail closed.

### High — Windows DurableStore is not wired or power-loss-qualified

A production Windows app-data adapter now enforces owner-first protected DACL
normalization, retained no-delete-share path handles, leaf reparse/type checks,
exact names/sizes, a non-replaceable process lock, and handle-bound atomic
rename/delete. A real-filesystem matrix exercises reopen, adversarial path/lock
replacement, unwind, and recovery after every logical store mutation. GAS still
does not construct this adapter through a production controller, and the
successful, fail-closed file/directory barrier path has no physical
power-loss/VM evidence. The filesystem requirement therefore remains partial
rather than passed.

### High — DPAPI counter has no trusted owner-only storage root

The DPAPI counter mechanics, atomic replacement, tamper detection and exact
activation/counter binding are implemented. Machine-scope DPAPI is rejected for
the selected per-user model. The adapter still accepts a caller-supplied
absolute directory without proving that it is an owner-only trusted root with
the required owner/DACL/fixed-disk and retained-handle properties.

The capability adapter therefore fails closed with rollback protection `none`.
It must not report `protected_software_counter` until counter I/O is composed
with a trusted Windows storage root and adversarial path/ACL tests cover that
composition.

### High — update apply/code-signing path incomplete

The update parser authenticates root delegation, release signature, target,
sequence, name, order, length and hash. It does not stage payloads into a secure
directory or invoke platform code-signature verification/install. Binary update
application must remain disabled.

### Medium — RFC 8785 cannot cover the full JSON uint64 domain

ADR 0002 rejects integers outside the exact I-JSON range. This prevents
signature collisions but is narrower than the v1.4.1 uint64 schema. A versioned
decimal-string field or a different canonical format is required.

### Medium — lifecycle/authority coverage is partial

Activation and renewal requests and transactional renewal/policy plans exist.
Transfer certificate production/two-key signing, full reactivation resource
cleanup, an offline Authority PoC and cross-product authority vectors are not
implemented.

### Medium — root frontend typecheck baseline is red

The strict `license-core-react` typecheck and production Vite build pass. Root
`tsc --noEmit` fails on pre-existing Storybook/application errors and duplicate
translation keys. These must be resolved for the requested global quality gate.

## Positive controls verified

- strict JSON/JCS/signature boundary and byte-exact vector;
- constant-time full tagged binding-key comparison;
- independent capability composition that requires exact active-key and
  activation-counter resource bindings, plus evidence/challenge binding for
  every non-`none` attestation observation;
- strict, versioned activation metadata with exact provider/alias/ID
  validation, an exclusive journal writer, durable pending replacement,
  active-wins recovery, exact first-install promotion, idempotent commit retry
  and old-or-new replacement crash-matrix coverage; incomplete first-install
  pending metadata fails closed and is retained for explicit repair; lifecycle
  slots cannot reuse counter or State Signing key identities;
- explicit state/event model and fail-closed priority;
- two-phase counter transaction with committed-but-error recovery;
- verified license-ID and freshly produced state-signature bindings are
  rejected before any pending write or irreversible counter increment;
- short process/epoch/expiry/module-bound, non-serializable leases;
- Recovery Root delegation and release-key self-rotation rejection;
- real current-user DPAPI counter mechanics with lifecycle/tamper tests,
  machine-scope rejection and a fail-closed `none` capability until its storage
  root is trusted;
- real Windows artifact-store recovery with retained path/source handles and
  owner/ACL/reparse/type/size checks;
- hardware-only Windows CNG adapter plus automated create/reopen/sign/destroy,
  exact-format, low-S, non-export and alias-race controls on the private
  software test backend;
- minimal Tauri permissions, local-only production CSP and no shell/fs/opener
  runtime plugins;
- generated Rust-to-TypeScript public DTO snapshot with internal-type deny
  checks;
- negative protected report test with zero side effect.

## Release disposition

No Critical issue was found in the implemented primitive paths. The open High
findings above prevent declaring the requested full core PoC or production GAS
integration complete.
