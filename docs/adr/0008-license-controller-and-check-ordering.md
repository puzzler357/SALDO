# ADR 0008 — The license controller and where each check belongs

Date: 2026-07-29
Status: accepted
Normative source: `license-core-architecture-v1.4.1.md` §4.2, §4.4.2, §4.4.3, §4.4.6, §5, §8.4

## Context

Every mechanism the spec requires existed — candidate recovery, effective time,
the capability composer, the anomaly protocol, the lease authority — but nothing
ran them together. `UnconfiguredLicenseCore` was the only `LicenseCoreFacade`,
so no decision was ever actually made and no lease was ever actually issued.

Composing them surfaced two ordering defects that no unit test could have shown,
because both only appear when the mechanisms interact.

## Decision

### `LicenseController` owns the order

One component holds the store, the provider registries, the time and boot
sources and a `LeaseAuthority`, and runs §4.4.2 → §4.4.3 → §5 in that order:

1. take the store's exclusive writer lock through the activation journal;
2. recover the activation record, then open the committed activation's keys and
   counter through the registries;
3. recover the confirmed artifact set with `recover_with_activation_writer`, so
   recovery shares the one writer session rather than racing for it;
4. compute effective time from the confirmed state's anchor;
5. re-verify the license *at that effective time*, compose capabilities, and
   apply the anomaly protocol;
6. only then issue a lease.

`entitlement()` has no cached path: it always runs a full check first, so a
stale success can never authorize an operation.

### Recovery verifies signature and schema; the check verifies policy

§4.4.2's pseudo-code says `verify_license_signature_and_schema`. The
implementation was instead applying revocation, epoch and minimum-client-version
during candidate selection. The consequence was concrete and severe: installing
a Policy Bundle that revokes the active license made the device
**unrecoverable** — recovery could no longer confirm any candidate set, so the
device reported `ARTIFACT_STATE_MISMATCH` forever instead of `REVOKED`.

`verify_license_recovery` now performs signature, schema, trust-store lookup,
`product_id` and both device bindings — the immutable identity of the artifact.
Key status, `revoked_licenses`, `min_license_epoch` and client-version minimums
moved to `verify_license_for_runtime`, which is §4.2 steps 3, 6 and 7 and is
where they were always specified to run.

### Fail-closed is a latch for the anomaly window, not for the process

`enter_fail_closed` was sticky for the process lifetime. Because every check
re-derives its verdict from durable artifacts, that latch made the controller
permanently report `InvalidState` after any hard failure — hiding `REVOKED` and
`EXPIRED` from the caller without tightening the gate at all, since no lease is
ever issued without a fresh successful check.

A full check now clears the latch on entry and re-establishes it if the
condition still holds. The latch still covers exactly what §4.4.6 needs: the
window between detecting a soft anomaly and durably committing its marker.

### Persistent §5 states are decisions, not errors

`EXPIRED`, `REVOKED`, `UPDATE_REQUIRED` and `LICENSE_REISSUE_REQUIRED` are
returned as blocked `LicenseDecision` values so a caller can render them.
`NOT_YET_VALID` stays an error: it is not a persistent state and resolves by
itself once effective time reaches `valid_from`.

### Counter strength belongs to the counter factory

`RollbackCounterSlotFactory::rollback_protection()` is required and has no
default. §4.1 is explicit that `key_protection=hardware_backed` does not imply
`rollback_protection=hardware_counter`, and an early draft of the controller
did exactly that by reading rollback strength from the device-key provider.
The reference factory reports `protected_software_counter`, the TPM factory
`hardware_counter`, and the DPAPI factory `none`.

## Consequences

- The gate is real for the first time: a protected operation is reachable only
  through `entitlement()`, which requires a fresh `NORMAL` decision.
- A revoking Policy Bundle now installs and the device reports `REVOKED` across
  restarts, instead of bricking itself.
- Writing durable checkpoints for the blocking §5 states is **not** implemented.
  Those verdicts are re-derived from the artifacts on every check, so omitting
  the checkpoint cannot weaken the gate; it only means the state is invisible
  between checks. Soft-anomaly markers, where persistence *is*
  security-critical, are committed durably.
- Activation (`create_activation_request`, first-install driving) is not part of
  this controller yet: it needs a CSPRNG for `request_id`/`activation_id`, which
  is a dependency decision of its own.
- `LicenseCoreFacade` in the Tauri plugin is still backed by
  `UnconfiguredLicenseCore`; wiring is the next step.
