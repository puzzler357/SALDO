# ADR 0005: Persistent Windows CNG device keys

Status: accepted and implemented; automated software-KSP validation including
fresh-process reopen passed; Platform-KSP restart/reboot validation pending,
2026-07-29.

## Context

The Windows PoC has independent rollback-counter and artifact-store adapters,
but it still needs the three persistent device-side keys from §4.1:

- Device Identity Key, retained across ordinary reactivation;
- License Binding Key, unique to an activation;
- State Signing Key, unique to an activation.

An alias must reopen the same private key after process restart. Generating a
replacement when an alias cannot be opened would silently change device or
activation identity. Key protection, rollback protection, attestation and
virtualization are independent capabilities and must not be inferred from one
another.

## Decision

### Production provider

The public Windows production provider uses only Microsoft Platform Crypto
Provider through CNG/NCrypt. It creates three independent persisted P-256 ECDSA
keys; it does not derive several logical keys from one hardware key.

The exact aliases are:

- `license-core/{installation_id}/identity`;
- `license-core/{activation_id}/license-binding`;
- `license-core/{activation_id}/state-signing`.

`installation_id` and `activation_id` are canonical UUID v4 values. The
provider validates the provider identity, alias grammar, scope and purpose
before opening or deleting a key. Generation is create-only: an existing alias
is an error, never an instruction to overwrite it. `open_key` reopens the
persisted key by the same alias and does not regenerate it.

Each persisted key is constrained to P-256 signing and a non-exportable private
key policy. Those algorithm, usage, export and name properties are checked
again after open. Public-key export remains allowed because protocol messages
must carry the public half.

There is no silent software-KSP or DPAPI fallback inside this provider. Failure
to open or verify Microsoft Platform Crypto Provider fails closed with a typed
provider error. A separately reviewed `os_protected` implementation may be
selected by an owning controller, but it is a different provider and capability
decision.

### Normalized protocol formats

CNG-specific representations do not cross the platform boundary:

- the provider hashes the message with SHA-256 before ECDSA;
- signatures are exactly 64 bytes of raw `r || s`;
- every emitted signature is normalized to low-S;
- verification rejects malformed or high-S signatures;
- the P-256 public key is compressed SEC1 (33 bytes);
- the protocol-facing public key is `0x02 || compressed_SEC1`, 34 bytes total.

The same persisted implementation backs `DeviceKeyProvider` and `StateSigner`.
`StateSigner` accepts only a handle whose validated purpose is
`state-signing`.

### Lifecycle

Ordinary reactivation retains the installation alias and Device Identity Key,
creates a new activation UUID and new Binding/State aliases, and destroys the
old activation aliases only after the new activation transaction commits.
Explicit identity reset destroys the installation key and establishes a new
installation/device identity.

The owning controller, not the CNG adapter, is responsible for committing the
installation and activation identifiers durably and for sequencing resource
cleanup. A missing persisted alias after commit is a permanent, fail-closed
condition.

### Capability reporting

The production provider returns:

- `key_protection=hardware_backed`;
- `key_algorithm=p256`;
- `rollback_protection=none`;
- `attestation=none`;
- `virtualization=unknown`;
- no attestation CRL timestamp.

It reports `hardware_backed` only after runtime verification that the opened
Platform Crypto Provider exposes the hardware implementation flag. The CNG
provider does not claim the separately implemented TPM NV counter. A controller
may raise the combined rollback capability only after independently probing and
opening that counter.

The Platform Crypto Provider name or hardware flag is not proof that the
machine has a physical TPM rather than a vTPM, is not key attestation, and is
not evidence of snapshot resistance.

### Test-only backend

Automated functional tests may use Microsoft Software Key Storage Provider
through a private `cfg(test)` constructor. That path must not be exported by the
crate, selected by production code, or reported as hardware-backed. It is useful
for testing alias grammar, create/open/destroy lifecycle, public formats,
sign/verify, low-S normalization and private-key export denial.

A separate ignored conformance test targets the public Platform Crypto Provider.
It is destructive to dedicated test aliases and must run on a controlled
Windows runner. Passing it proves the observed provider behavior only; it does
not by itself prove a physical TPM or reboot persistence.

## Consequences

- Private keys remain inside the selected CNG KSP and cannot be silently
  replaced when reopen fails.
- Protocol and core code see one stable P-256 representation independent of
  CNG blob details.
- A software fallback cannot accidentally preserve availability while
  overstating hardware protection.
- Key protection can be hardware-backed while rollback protection remains
  `none`.
- The automated software-KSP suite now covers all three purposes, strict
  aliases, create-only concurrency, reopen through fresh native handles and a
  fresh OS process,
  private-export denial, exact public/signature formats, low-S enforcement and
  destroy. Release qualification still requires a dedicated Platform Crypto
  Provider run, a two-phase Platform-KSP restart/reboot harness and
  controller-level lifecycle tests.
