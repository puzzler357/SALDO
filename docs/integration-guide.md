# Integrating License Core into another Tauri v2 project

## 1. Add the crates

Keep one pinned `license-protocol` source for the client and issuing tools.
For a repository-local integration:

```toml
[workspace]
members = [
  "src-tauri",
  "src-tauri/crates/license-protocol",
  "src-tauri/crates/license-core-platform",
  "src-tauri/crates/license-core",
  "src-tauri/crates/license-core-tauri",
]

[dependencies]
license-core = { path = "crates/license-core", version = "=0.1.0" }
license-core-platform = { path = "crates/license-core-platform", version = "=0.1.0" }
license-core-tauri = {
  package = "tauri-plugin-license-core",
  path = "crates/license-core-tauri",
  version = "=0.1.0"
}
```

Choose providers independently:

- Windows artifact store and TPM NV counter: `license-core-windows`;
- Windows DPAPI software counter: `license-core-software-counter`;
- deterministic test-only provider: `license-core-reference`.

Never ship `license-core-reference` as a hardware/security claim.

For the selected per-user Windows model, first obtain/create the trusted
application-specific app-data directory through Tauri, then pass that existing
directory to the store:

```rust
let store = license_core_windows::WindowsDurableStore::open(app_data_dir)?;
```

The constructor creates and owns only the `license-core` child. It rejects a
missing/reparse/relative/UNC/non-fixed-disk app-data base and arbitrary artifact
paths, then retains stable ancestor/root handles for its lifetime. Do not
replace it with a broad Tauri filesystem permission or expose its paths over
IPC.

### Select Windows device-key protection explicitly

For hardware-backed Windows device keys, use the public CNG provider backed
only by Microsoft Platform Crypto Provider. It creates independent persisted
P-256 keys under these exact aliases:

```rust
let device_keys = license_core_windows::WindowsCngKeyProvider::open()?;
```

```text
license-core/{installation_id}/identity
license-core/{activation_id}/license-binding
license-core/{activation_id}/state-signing
```

Persist the canonical UUID v4 installation/activation identifiers through the
controller transaction, then reopen existing keys by alias after restart.
Never treat an open failure as permission to regenerate a key. Preserve the
identity alias across ordinary reactivation; create new activation aliases and
destroy the previous activation keys only after commit.

The production provider has no automatic software-KSP fallback. The software
KSP constructor used by automated tests is private to `cfg(test)` and is not a
deployable `os_protected` provider. If product policy allows an OS-protected
fallback, select a separately implemented and reviewed provider explicitly and
record the resulting downgrade.

Keys are current-user scoped because creation intentionally omits
`NCRYPT_MACHINE_KEY_FLAG`. The controller and every later reopen must run under
the same Windows account/profile; changing to a service account or another user
is a missing-key condition, not a reason to regenerate identity.

The CNG adapter normalizes public material to
`0x02 || compressed-P-256-SEC1` and signatures to low-S SHA-256 ECDSA raw
`r || s` (64 bytes). Private keys are persisted as sign-only and
non-exportable. Do not expose key aliases or generic signing commands over IPC.

Probe capabilities independently. This key provider reports hardware-backed
P-256 only after checking the Platform Crypto Provider implementation, but it
reports rollback protection `none`, attestation `none` and virtualization
`unknown`. Only the controller may combine this with a separately probed TPM NV
or software counter. Neither the provider name nor the hardware flag proves a
physical TPM.

### Configure rollback providers conservatively

`WindowsTpmNvCounterProvider` requires a dedicated owner-range NV index, the
real TPM owner authorization needed to define/undefine that index, and an
independent high-entropy index authorization used for read/increment. Never
guess an index, assume empty/default owner authorization, or share index
authorization between activations. The index must be assigned so it cannot
collide with another TPM consumer.

Keep both authorization values out of `ActivationRecordV1`, Authenticated
State, logs, error details and IPC. The index authorization must instead live
in provider-private OS-protected metadata that survives restart; the owner
authorization should be supplied only by the secure provisioning/destruction
workflow. Retain both values in zeroizing memory for the shortest possible
time. If the same authorization and exact NV identity cannot be recovered,
return a typed provider error; do not regenerate an index or retry with empty
authorization.

Microsoft Platform Crypto Provider key success does not satisfy these TPM NV
requirements. TPM counter provisioning is a separate operation, and
`virtualization=physical` still requires separate trustworthy evidence.

`DpapiSoftwareCounterProvider` protects the record's confidentiality and
integrity and performs durable atomic replacement, but it cannot prevent a
privileged joint rollback of the state and DPAPI ciphertext. More importantly,
the current `DpapiRollbackCapabilityProbe` cannot prove that its caller supplied
the reviewed owner-only storage root. It therefore deliberately reports
`rollback_protection=none`, not `protected_software_counter`. Do not overwrite
that result in the controller. A future adapter may report
`protected_software_counter` only after an explicit typed trusted-root/ACL
witness is implemented and reviewed. Until then, a license requiring protected
software rollback must fail its capability check instead of relabelling this
provider.

### Compose one typed, activation-bound capability snapshot

Do not copy fields from `DeviceKeyProvider::probe_capabilities()` into a public
DTO or construct raw capability observations in production. Use the four
approved, independently owned probes:

```rust
let key_probe = license_core::BoundUniformDeviceKeyCapabilityProbe::new(
    &device_keys,
    installation_id,
    activation_id,
    &identity_key,
    &binding_key,
    &state_signing_key,
);

let rollback_probe = license_core_windows::WindowsTpmRollbackCapabilityProbe::new(
    &tpm_counter,
    activation_id,
    counter_id,
    &counter,
);

let attestation_probe = license_core::NoAttestationProbe;
let virtualization_probe = license_core::UnknownVirtualizationProbe;

let capabilities = license_core::CapabilityComposer::new(
    &key_probe,
    &rollback_probe,
    &attestation_probe,
    &virtualization_probe,
)
.probe()?;
```

For the DPAPI provider, substitute
`license_core_software_counter::DpapiRollbackCapabilityProbe`; its current
result remains the conservative `none` described above.

`BoundUniformDeviceKeyCapabilityProbe` reopens the exact Identity, License
Binding and State Signing aliases for the recorded installation/activation,
checks handle roles, validates and distinguishes all three public keys, and
uses only the key protection/algorithm fields owned by the key provider. It is
for a uniform provider such as the current hardware-only Windows CNG adapter.
A future mixed hardware/software fallback needs a separate reviewed per-key
probe; it must not reuse the uniform adapter.

Both rollback probes reopen the exact recorded activation/counter identity,
compare the returned handle and ID, and perform a fresh read before reporting
their provider-specific strength. They are activation-bound; a probe from an
old or staging activation cannot be reused for a new request.

Use `NoAttestationProbe` only when the activation request carries no
attestation. Where local attestation exists, use
`LocalAttestationCapabilityProbe` with the exact challenge, evidence object and
policy. It binds the successful result to the evidence digest, challenge
digest and product ID, and local verification is never allowed to claim
`verified_hardware`. Do not replace either adapter with a fixed/raw observation
in production.

`CapabilityComposer` is sequential and fail-fast. A transient key, counter,
attestation or virtualization error stops composition and becomes
`TEMPORARILY_UNAVAILABLE`; later probes are not run. Never turn that error into
`none`/`unknown`, reuse a previous successful snapshot, or create a capability
anomaly marker. Probe again at activation and at every complete runtime check.
`ProbedSecurityCapabilities` is an ephemeral, resource-bound value: do not
serialize, persist, cache or send it over IPC. The activation request builder
must receive the same installation ID, activation ID, key handles, counter
handle/ID and attestation evidence used by the probes.

### Hold one activation journal writer session

Start installation/reactivation recovery with:

```rust
let journal = license_core::ActivationJournal::new(&store);
let writer = journal.lock()?;
let recovery = writer.recover_record()?;
```

`ActivationWriter` holds the store's exclusive process/file writer lock for
its entire lifetime. Retain that same session while reconciling journal state,
provider resources and pending artifacts. When `CheckpointEngine` must recover
under this session, call `recover_with_activation_writer(&writer)`; do not try
to acquire the non-reentrant writer lock again, and never combine a writer from
another store.

An active activation record is authoritative. A pending record can be
auto-promoted only for the exact first-installation intent with no active or
pending license. Otherwise `recover_record()` returns the abandoned pending
metadata for explicit reconciliation or fails closed. Do not delete it before
matching key/counter/artifact staging has been classified.

`prepare_record()` durably writes `activation.pending` without changing the
active commit witness. `commit_prepared()` verifies exact canonical bytes and
atomically promotes them. Do not use the convenience `replace_record()` for a
multi-resource activation commit, and never destroy retired keys/counters
until committed metadata and artifacts have been recovered successfully.

The current primitives are intentionally not yet a complete bootstrap
controller. In particular:

- counter creation is not resumable after a crash between the provider side
  effect and the `ResourcesReady` journal update; retry cannot yet prove that
  an already-existing TPM/DPAPI resource belongs to this staging operation;
- the current TPM and DPAPI provider instances each expose one counter slot,
  so safe reactivation cannot keep the committed counter while staging a new
  one without activation-scoped provider factories;
- `commit_prepared()` accepts metadata directly and does not yet require a
  typed artifact commit witness produced only after the matching verified
  license, policy and generation-zero signed state are durable and recoverable.

**Do not wire or register a production `LicenseCoreFacade` until both resumable
counter provisioning and the typed artifact commit witness exist with crash
tests.** Keep `UnconfiguredLicenseCore` as the fail-closed application wiring
until that gate is closed.

## 2. Implement the Rust facade after the bootstrap gate

Implement `LicenseCoreFacade` over a production controller that owns the
providers, durable store, `CheckpointEngine`, `OfflineVerifier`,
`UpdatePkiVerifier` and `LeaseAuthority`. The facade must:

- invalidate the lease epoch before import/suspend/anomaly I/O;
- validate policy before license;
- obtain fresh capabilities and effective time before granting an entitlement;
- execute the callback passed to `with_entitlement` only after validating a
  process/epoch/expiry/module-bound lease;
- expose no setters for state, counter, status or arbitrary signatures.

The included `UnconfiguredLicenseCore` is fail-closed wiring for this GAS
workspace, not a production backend.

Register the plugin:

```rust
tauri::Builder::default()
    .plugin(license_core_tauri::init(std::sync::Arc::new(core_facade)))
```

## 3. Minimize Tauri permissions

Add only:

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": ["core:default", "license-core:default"]
}
```

Do not add shell, HTTP, updater, opener or broad filesystem permissions unless
the application has a separately reviewed need. Keep production CSP local-only;
the GAS example is in `src-tauri/tauri.conf.json`.

## 4. Put protected effects behind Rust

The protected service implementation and constructors must be private or
crate-private. Its only public command calls `LicenseCoreFacade::with_entitlement`
inside Rust. Never pass a lease, key handle, counter handle or signed-state
transaction object through IPC.

The reference `protected_reports_generate` command demonstrates the boundary.
Its negative test confirms that an unlicensed call does not increment the
service side-effect counter. Existing browser/Dexie operations must be migrated
behind equivalent Rust entry points before claiming enforcement.

## 5. Generate frontend bindings

Rust DTOs are authoritative. Regenerate and verify:

```powershell
cargo run -p tauri-plugin-license-core --bin export-bindings -- `
  ..\license-core-react\src\generated.ts
cargo test -p tauri-plugin-license-core
```

The snapshot test fails if generated DTOs drift and explicitly checks that
internal lease/key/counter types are absent.

## 6. Add the React package

Wrap the application:

```tsx
import { LicenseProvider } from './license-core-react/src';

root.render(<LicenseProvider><App /></LicenseProvider>);
```

Use `useLicenseStatus`, `usePublicCapabilities` and
`useEntitlementView(module)` for presentation only. Route hiding is not a
security gate. Activation/license/renewal/policy components exchange opaque
bytes with Rust and do not parse trusted artifacts or calculate expiry.

The package declares React 19 and Tailwind CSS v4 peers. The current GAS host is
still on Tailwind 3.4; its utility subset builds, but upgrading the host is
required before claiming a supported Tailwind v4 integration.

## 7. Required release checks

Run the Rust workspace gates, standalone React strict typecheck, production
frontend build and the physical runner commands. Do not mark the release
complete if the CNG Platform Crypto Provider or TPM NV test is ignored, root
TypeScript baseline fails, or any protected effect remains reachable in JS.
