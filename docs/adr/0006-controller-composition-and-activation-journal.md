# ADR 0006: Controller composition and activation journal

Status: accepted and fully implemented including production facade wiring,
2026-07-30.

## Context

The core already had authenticated-state recovery, platform key and counter
traits, persistent Windows CNG keys, and durable artifact storage. It did not
yet have a safe composition boundary for a production controller.

Two earlier assumptions were too broad:

- `CheckpointEngine` required one object to implement both state signing and
  rollback-counter operations, although those capabilities are independent and
  use different Windows subsystems.
- one aggregate capability report could be mistaken for evidence about every
  active resource and every independent security axis.

The controller also needs durable, restart-safe locators for installation and
activation resources. Those locators cannot be inferred safely after restart
and must not be regenerated when a committed key or counter is missing.
Reactivation additionally needs to retain the previous activation locators
until the new activation is committed and the old resources are destroyed.

## Decision

### Separate state-signing and rollback-counter ownership

`CheckpointEngine` owns independent references to a
`RollbackCounterProvider` and a `StateSigner`. The generic
`new_with_providers` constructor is the production composition seam. A
convenience constructor remains for deliberately combined reference providers,
but the engine no longer assumes that the two capabilities share an
implementation.

Counter identity, reads, and increments are performed only through the counter
provider. State signatures and their verification are performed only through
the state signer. This preserves the architectural distinction between key
protection and rollback protection and allows Windows CNG and TPM/TBS
implementations to be composed without a false common-provider abstraction.

### Four independent, fail-fast capability probes

`CapabilityComposer` accepts four typed probes:

1. active Identity, License Binding, and State Signing key capabilities;
2. rollback-counter capability;
3. attestation capability;
4. virtualization observation.

Every probe is executed independently. A transient or permanent probe error is
propagated; the composer does not turn unavailability into a synthetic
downgrade or infer one capability from another.

The active-key observation is bound to the exact installation ID, activation
ID, and three selected key handles. The rollback observation is bound to the
exact activation ID, counter handle, and immutable counter ID. Non-`none`
attestation is bound to the exact evidence, challenge digest, and product ID.
Virtualization remains an explicit independent observation. The composed
`ProbedSecurityCapabilities` can be used for an activation request only when
those bindings match the request's live activation context.

Key protection is the weakest observation across the three active keys, and
all three keys must use one protocol algorithm. Rollback protection,
attestation, and virtualization remain independent axes.

### Versioned activation record

`activation.json` is a local metadata record, not a signed protocol artifact.
Version 1 is strict JSON with unknown and duplicate fields, malformed UTF-8,
trailing data, non-canonical identifiers, and unsupported lifecycle
combinations rejected. Its maximum encoded size is 64 KiB. Encoding is
deterministic and canonical.

The record contains no secret bytes. It stores:

- a planned or ready installation identity, including the canonical
  installation UUID and Identity Key provider/alias;
- an optional committed activation;
- an optional planned or resource-ready staging activation;
- an optional retired committed activation;
- exact provider IDs, stable key aliases, state key ID, license ID, and
  immutable counter ID needed to reopen resources.

Canonical aliases are validated against their installation or activation UUID.
An activation lifecycle entry requires a ready installation. A retired
activation requires one committed activation and cannot coexist with staging.
Committed, staging, and retired activation UUIDs must be distinct.
Their counter provider/ID pairs and State Signing key IDs must also be
pairwise distinct, so retirement cleanup cannot target a resource reused by
the new committed activation.

Serialized handles and provider secrets are forbidden. A future controller
must reconstruct fresh handles with `open_key` and `open_counter`, then compare
the opened resources, public-key-derived IDs, counter ID, signed state
bindings, and verified license bindings before use. Persisted metadata is never
authority for a capability claim; capabilities are probed again.

### Atomic metadata journal

`activation.pending` is a deliberate extension of the illustrative file tree
in architecture specification Section 8.5. Rewriting `activation.json` in
place could truncate the only durable resource locators. The journal therefore
uses a same-directory create-new, write, file-flush, directory-flush, atomic
rename, and final directory-flush sequence:

```text
activation.pending
    -> durable complete next record
    -> atomic rename to activation.json
    -> durable namespace barrier
```

The active record is authoritative whenever it exists and parses successfully.
A pending record never overrides a valid active record. A malformed active
record fails closed and cannot fall back to pending.

When active and pending records coexist after interruption, recovery returns
the active record plus an explicit abandoned-pending disposition. The owning
controller must reconcile matching staged artifacts and resources before
discarding that locator.

Pending metadata may be promoted in the absence of an active record only when
it is the exact first-installation intent:

- installation phase is `planned`;
- committed, staging, and retired entries are absent;
- neither `license.dat` nor `license.pending` exists.

A pending committed activation is never used to recreate a missing active
record. Missing committed metadata or resources is fail-closed and is not
permission to bootstrap again.

### Commit and retirement authority

Preparing the next record does not change activation authority.
`activation.pending -> activation.json` is the metadata commit point. A
reactivation record moves the previous committed activation into `retired`;
that locator must remain durable until the new generation-zero candidate set
has been confirmed and the previous Binding Key, State Signing Key, and
rollback counter have been destroyed. Ordinary reactivation retains the
installation identity and Identity Key.

The `ActivationWriter` owns the process/file `WriterGuard` for its entire
lifetime. Metadata preparation, matching artifact preparation, the commit
rename, recovery, and eventual retirement sequencing are intended to execute
within one controller-owned writer session. No nested writer lock is acquired
by the journal.

### First-install durability sentinel

`activation.pending.sentinel` is durable proof that the accompanying
`activation.pending` is complete. It is written and flushed *after* the
pending record is fully flushed. Its presence means the pending is complete
and promotable when paired with a matching first-installation intent; its
absence means the pending is treated as an unfinished first installation, so
a crash between `create_new` and the final `fsync_file` cannot leave a
partial pending that would be mistaken for a promotable record.

Recovery promotes a pending without an active record only when:
- the intent authorizes the pending byte-for-byte;
- no contradictory license exists;
- the sentinel is present and matches the pending bytes.

A license conflict is detected before the sentinel check: a contradictory
license is tamper evidence regardless of the pending's completeness.

### Typed bootstrap witness

`BootstrapCommitWitness` proves a bootstrap (generation-zero) commit is
backed by durable artifacts whose flushes completed before the metadata
rename. This type can *only* be produced by `witness_bootstrap_commit`,
which re-verifies the exact durable state, license, and policy bytes and
enforces generation `0`. `ActivationCommitAuthorization::bootstrap()`
accepts it for first-installation commits where no committed activation yet
exists. A regular `ActivationCommitWitness` remains for reactivation
commits where a committed activation is being replaced.

## Resolved limitations

Earlier versions of this ADR listed open limitations. All are now resolved:

- **Typed bootstrap witness** — `BootstrapCommitWitness` can only be produced
  by `witness_bootstrap_commit`, which re-verifies the exact durable state,
  license, and policy bytes and enforces generation `0`. It is the
  controller-private proof that artifact preparation and flushes finished
  before the metadata rename. `ActivationCommitAuthorization::bootstrap()`
  accepts it for first-installation commits.
- **Resumable counter provisioning** — `RollbackCounterSlotFactory::discover_slot`
  provides read-only discovery of an existing slot without creating a new one.
  `provision_staged_counter` calls discover-before-create so a crash between
  provider-side counter creation and durable `counter_id` recording is
  recoverable by repeating the call. The factory's idempotency contract
  guarantees the same `counter_id` is returned on rediscovery.
- **First-install sentinel** — `activation.pending.sentinel` is a durable proof
  that the accompanying `activation.pending` is complete. Written and flushed
  after the pending record is fully flushed. Recovery promotes a pending only
  when its sentinel is present and matches, so a crash between `create_new` and
  the final `fsync_file` cannot leave a partial pending that would be mistaken
  for a promotable record.
- **Confirmed retirement cleanup** — `ActivationWriter::commit_retirement_cleanup`
  combines preparation and commit into one atomic operation: retired resources
  are proven released by a `RetirementReceipt` before the metadata forgets their
  locators. Resumable by construction: if the process dies after resource
  release but before this call, the still-present retired locator lets the
  controller retry.
- **Production facade wiring** — `WindowsProductionCore` in
  `license-core-windows::production` ties the CNG key registry, TPM counter
  registry, Windows time and boot sources, and per-user durable store into a
  live `LicenseController`. `src-tauri::build_license_core` initializes it on
  Windows and falls back to `UnconfiguredLicenseCore` if any platform component
  is unavailable.

## Current limitations

- Platform restart/reboot and power-loss qualification remain separate
  requirements; the in-memory crash matrix proves logical old-or-new journal
  behavior, not physical durability. Two hardware tests
  (`cng_hardware_conformance`, `physical_tpm_create_read_increment_reopen_destroy`)
  are ignored because they require physical TPM hardware and mutate TPM state
  (Platform KSP keys, NV indices). They cannot run in CI and must be executed
  manually on dedicated hardware with explicit authorization.

## Consequences

- State signing and rollback counting can be implemented and tested by
  genuinely independent providers.
- Capability reports are fail-fast, typed, and bound to the live resources
  they describe instead of being trusted as unrelated aggregate metadata.
- Installation and activation locators have a strict versioned durable format,
  with an explicit old-or-new metadata commit point.
- Interrupted replacement cannot silently select pending metadata over a valid
  active activation, and committed resource loss cannot trigger implicit
  regeneration.
- Previous activation locators survive the new metadata commit so cleanup can
  be retried after interruption.
- The production facade is wired: `WindowsProductionCore` initializes a live
  `LicenseController` on Windows, with graceful fallback to the unconfigured
  facade when platform components are unavailable.
- First-install crash recovery is closed: the pending sentinel distinguishes a
  complete pending from a partial one left by a crash, eliminating the previous
  fail-closed ambiguity.
- Bootstrap commits are type-safe: `BootstrapCommitWitness` can only be
  produced through a verified flow and is the only way to authorize a
  first-installation commit.
