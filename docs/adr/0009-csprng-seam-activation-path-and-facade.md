# ADR 0009 — CSPRNG seam, the controller's activation path, and the plugin facade

Date: 2026-07-29
Status: accepted
Normative source: `license-core-architecture-v1.4.1.md` §4.1, §4.4.1, §7.1, §7.2, §8.4

## Context

`LicenseController` (ADR 0008) could decide and gate, but it could not bring a
device into existence: activation needs unpredictable identifiers, and nothing
in the workspace produced them. The Tauri plugin still had only
`UnconfiguredLicenseCore`, so no integration could reach a real decision.

## Decision

### Randomness is an injected seam, never a global call

`RandomSource` lives in `license-core-platform` with a required `fill` and a
provided `uuid_v4` that sets the version and variant bits itself. `getrandom`
backs the production `OsRandomSource`; `DeterministicRandomSource` in the
reference crate makes tests reproducible.

Injection rather than a global call matters for two reasons: tests must be
deterministic without weakening production, and a platform must be able to
substitute a vetted CSPRNG. A partial fill is a failure, never a shorter result.

The **process nonce** that binds every lease now comes from this source too, so
no build can accidentally ship a constant nonce.

### The controller drives activation

`create_activation_request()` performs §7.1 in a single writer session: stage-one
intent if this is a first installation, identity provisioning, a staged
activation plan, resource provisioning, a durable record of that plan, then the
signed request. `import_activation_license()` verifies the Authority's answer,
writes generation-0 artifacts, and commits under the ADR 0007 witness.

Two properties fall out of the existing design rather than being added:

- **the plan is durable before the request leaves the device**, so the Authority
  can never be handed resource identities this device forgot;
- **a repeated request keeps the same activation and device identity**, because
  every provisioning call rediscovers. Only `request_id` differs, which is what
  the Authority keys idempotency on.

`import_license()` chooses activation or renewal from durable state. The caller
never selects the mode, so a renewal can never be smuggled in as an activation.

`ControllerConfig` gains the sequence-0 `factory_policy_bundle` compiled into the
binary (§4.3) — the only policy in force until an offline update installs a
newer one — plus the `provider_id` values this installation binds to.

### The plugin facade only translates

`ControllerLicenseCore` implements `LicenseCoreFacade` over an
`Arc<LicenseController>`. It maps decisions to public DTOs and nothing else: it
holds no state, makes no judgement, and cannot widen what the controller
refused. `with_entitlement` obtains the lease from the controller and passes it
straight to the protected operation.

## Consequences

- A device can now be activated, checked, renewed and re-policied entirely
  through the controller's own API, proven end to end on the reference provider.
- **GAS registration remains on `UnconfiguredLicenseCore`, and this is a data
  blocker rather than a code one.** Wiring requires two artifacts that do not
  exist yet: the pinned Release Update Key and the signed sequence-0 factory
  Policy Bundle, both of which only a real License Authority can produce.
  `src-tauri/protocol-artifacts/` currently holds schemas and test vectors only.
  Registering the adapter with self-generated placeholders would present a
  cryptographically meaningless configuration as a working one.
- Durable checkpoints for the blocking §5 states are now written, so `EXPIRED`,
  `REVOKED`, `UPDATE_REQUIRED` and `LICENSE_REISSUE_REQUIRED` survive between
  checks instead of only being re-derived. A checkpoint failure is propagated,
  not swallowed.
- Attestation is not requested during activation: the controller composes
  `attestation=none`. Mobile attestation remains §12.2 hardening.
