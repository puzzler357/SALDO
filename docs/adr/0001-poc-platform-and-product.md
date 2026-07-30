# ADR 0001: GAS product identity and PoC providers

Status: accepted for PoC, 2026-07-28.

## Decision

- `product_id`: `com.gas.accounting`, copied exactly from the current Tauri
  identifier.
- App identifier remains unchanged.
- Windows is the first PoC platform because it is the active implementation
  environment.
- The physical provider target is Windows TPM 2.0 through a TPM/TBS NV-counter
  layer.
- The software provider target is a separately reported Windows
  OS-protected counter. It must never report `hardware_counter`.
- Protected module IDs are the existing business route IDs listed in
  `docs/implementation-plan.md`.

## Consequences

TPM keys and TPM counters remain separate capabilities. A CNG hardware-backed
key does not imply an NV-counter. No mock, vTPM or software counter can satisfy
physical TPM acceptance. If hardware is unavailable, the conformance result is
`SKIPPED_NO_HARDWARE` and the MUST DoD remains blocked.

Because current GAS side effects run in JavaScript, this ADR does not claim that
those operations are gated. That requires explicit Rust service migration.

