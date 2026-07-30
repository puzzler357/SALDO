# ADR 0007 — Resumable activation provisioning and typed commit authorization

Date: 2026-07-29
Status: accepted
Normative source: `license-core-architecture-v1.4.1.md` §4.1, §4.4.1, §4.4.2, §7.1, §8.2

## Context

ADR 0006 delivered the controller-composition seam and a versioned
`activation.json` journal, but left four defects that made a production
activation controller unsafe to wire:

1. `RollbackCounterProvider::create_counter` is not resumable. A crash between a
   successful create and the durable recording of the provider-generated
   `counter_id` orphans the counter, and a retry answers
   `CounterAlreadyExists` — losing the identity permanently.
2. One provider instance owns one physical resource (a single TPM NV index, a
   single DPAPI record). Reactivation needs a staged counter while the committed
   counter stays authoritative, which that shape cannot express.
3. A first installation had one durable stage. Process death between
   `create_new(activation.pending)` and its complete flush left an
   empty/partial file that recovery could not distinguish from a deleted active
   record, so it retained the fragment and failed closed forever.
4. `commit_prepared` accepted any well-formed record. Nothing forced the caller
   to prove that the new generation's artifacts were durable, that the external
   counter really read generation `0`, or that retired resources were actually
   released before their locators were forgotten.

## Decision

### Provisioning is idempotent and discoverable, not merely retried

`license-core-platform` gains a `RollbackCounterSlotFactory` whose
`provision_slot(activation_id)` MUST return the same `counter_id` on repetition,
marked `ProvisionOutcome::Discovered`, and MUST NOT reset or replace a live
counter. `provision_device_key` gives keys the same open-then-generate shape.
The normative §8.2 traits are unchanged: no `write_counter`, no CAS, no
`increment(expected)`.

`CounterSlot` carries the live provider behind an `Arc`, so a factory can hold
the committed and staged slots simultaneously.

### Provider instances are addressable

`DeviceKeyRegistry` and `RollbackCounterRegistry` resolve the stable
`provider_id` recorded in activation locators, so a record written before a
restart can be reopened without hard-coded wiring.

### Pool-backed factories are told what is off limits

`reserve_slots` lets a controller declare every counter identity that durable
metadata still names. `WindowsTpmNvSlotFactory` needs this because its resources
are a fixed NV index pool; the reference and DPAPI factories key slots by
activation and ignore it. A defined but unreserved pooled index is adopted
rather than leaked: such an index can only come from an interrupted staging
attempt that never incremented, and the core independently refuses any staged
slot that does not read generation `0`.

### First installation has two durable stages

`activation.intent` is written and flushed **before** any installation resource
is provisioned. This makes the failure modes distinguishable:

| Durable state | Meaning | Recovery |
|---|---|---|
| no intent, no pending | nothing started | `UNINITIALIZED` |
| no intent, pending present | unauthorized metadata | `TAMPER_DETECTED` |
| partial/invalid intent | stage one died; no resource can exist | `InterruptedIntent`, discardable without cleanup proof |
| valid intent, no matching pending | provisioning may have started | `Unfinished(intent)`, names exactly what to reclaim |
| valid intent, exact matching pending | commit point reached | promote, then drop the intent |

This closes the ambiguity in defect 3 without inventing an external journal.

### Commits carry typed proof

`commit_prepared` now takes an `ActivationCommitAuthorization` and compares it
against the actual difference between the active and expected records:

- changing `committed` requires an `ActivationCommitWitness`, produced only by
  `witness_activation_commit`, which re-reads the live counter, verifies the
  signed state artifact against the activation's State Signing public key, and
  requires durable license and policy bytes whose digests match that state;
- clearing `retired` requires a `RetirementReceipt`, built only from
  `CounterReleaseReceipt`/`KeyReleaseReceipt` values that cannot be constructed
  without the provider's own post-destroy absence probe;
- `retired` may only ever become the committed activation it replaced, so later
  cleanup can never be aimed at an unrelated resource;
- the first authoritative record additionally requires its matching stage-one
  intent.

Witnesses are bound to exact record bytes by SHA-256, so a proof cannot be
reused for a different commit.

## Consequences

- Provisioning and retirement cleanup are both safe to repeat after a crash at
  any point, which is what makes a controller possible at all.
- `replace_record`/`commit_prepared` are breaking API changes; every caller now
  states what it is authorized to change.
- The TPM factory needs at least two NV indices configured. That is a
  deployment requirement, not a code default.
- The witness proves *durability and consistency at the commit point*. It is not
  a substitute for the checkpoint engine's own recovery, which still owns every
  later generation.
- `WindowsTpmNvSlotFactory` and `DpapiCounterSlotFactory` remain unexecuted
  against real hardware; their status stays `blocked`, unchanged by this ADR.

## Addendum — running the flow on `WindowsDurableStore`

Executing this design against the production store required two corrections that
the memory-only harness could not surface:

- `activation.intent` is now part of the store's exact artifact allowlist, with
  its own `MAX_ACTIVATION_INTENT_BYTES` limit, and counts as a pending artifact
  for retained-handle purposes: it is created fresh, flushed and later removed,
  even though it is never renamed.
- `CheckpointEngine`'s store, verifier and provider parameters are `?Sized`. A
  controller resolves providers from registries and holds them as trait objects
  inside `CounterSlot`; without this the seam did not actually compose.

Both are covered by the Windows bootstrap suite, which additionally confirms
every successful bootstrap through a live `CheckpointEngine` recovery rather
than trusting the activation record alone.
