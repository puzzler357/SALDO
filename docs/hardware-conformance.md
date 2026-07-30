# Hardware conformance

## Observed host

On 2026-07-28 Windows enumerated:

```text
SecurityDevices: Trusted Platform Module 2.0
Instance: ACPI\MSFT0101\1
```

This is evidence that a TPM 2.0 device is exposed to the OS. It is not
cryptographic proof that the device is physical rather than a vTPM, so the
correct virtualization capability remains `unknown`.

## Windows CNG P-256 keys

ADR 0005 selects Microsoft Platform Crypto Provider as the only public
production KSP for the Windows `DeviceKeyProvider`/`StateSigner`. The provider
must runtime-check the hardware implementation flag, create independent
sign-only/non-exportable P-256 keys, reopen them by stable alias, and normalize
public keys and signatures at the platform boundary.

The automated functional suite may select Microsoft Software Key Storage
Provider only through a private `cfg(test)` path. That suite can prove alias
validation, create/reopen/destroy behavior, signing, low-S normalization,
public-key encoding and private-export denial. It cannot prove hardware-backed
storage.

The public-provider conformance test is intentionally separate and ignored by
default:

```powershell
cargo test -p license-core-windows --test cng_hardware_conformance -- --ignored --nocapture
```

Run it only on a controlled Windows runner because it creates and destroys
persisted test aliases. Record the provider properties, successful sign/verify,
fresh provider/native-handle reopen and cleanup for all three keys.

### First real-hardware run, 2026-07-30

The test was executed against the host's Microsoft Platform Crypto Provider
(`NCRYPT_IMPL_TYPE_PROPERTY` = `NCRYPT_IMPL_HARDWARE_FLAG`) and now passes. The
first run failed, because three provider assumptions held only for the
`cfg(test)` software KSP and had never been exercised against a real TPM:

| Observation | Software KSP | Platform KSP |
| --- | --- | --- |
| `NCRYPT_ALGORITHM_PROPERTY` | `ECDSA_P256` | `ECDSA` |
| `NCRYPT_ECC_CURVE_NAME_PROPERTY` | `NTE_NOT_FOUND` | `nistP256` |
| `NCRYPT_LENGTH_PROPERTY` | `256` | `0` |
| private-blob export, non-exportable key | `NTE_NOT_SUPPORTED` | `NTE_BAD_TYPE` |
| `NCryptDeleteKey` with `NCRYPT_SILENT_FLAG` | success | `NTE_BAD_FLAGS` |

`validate_key` therefore accepts either the qualified `ECDSA_P256` algorithm or
the generic `ECDSA` algorithm once the curve name is pinned to `nistP256`, and
enforces the reported key length only when the provider reports one. The
exported `BCRYPT_ECCPUBLIC_BLOB` magic and coordinate size remain the
authoritative P-256 test, so neither relaxation widens what is accepted as a
P-256 key.

`private_export_is_blocked` additionally treats `NTE_BAD_TYPE` as a refusal.
Only a *successful* export size query returns "exportable", which a control
measurement confirmed: the software KSP with export policy `3` still answers
success and returns a 104-byte private blob.

`NCryptDeleteKey` is now retried with no flags after `NTE_BAD_FLAGS`. Until this
fix every cleanup path — including `generate_key`'s rollback and
`destroy_key` — failed silently on real hardware and leaked TPM-resident key
slots; the failed runs left eight orphaned `license-core/<uuid>/<purpose>`
aliases that had to be purged out of band.

This is the reason a software-KSP-only suite cannot stand in for the ignored
test: all 15 unit tests passed throughout, before and after these fixes.

The current test cleans up every alias before returning. It is therefore
same-process provider-handle evidence only and cannot be followed by a reboot
reopen. A future two-phase harness must provision operator-supplied UUIDs,
persist only those non-secret IDs across a process restart/reboot, reopen and
sign, and then clean up. No such run has been recorded in this workspace.

Even when the ignored test passes, Microsoft Platform Crypto Provider plus a
hardware implementation flag does not establish whether the backing TPM is
physical or virtual, does not provide key attestation, and does not prove
snapshot resistance. Therefore the provider itself reports rollback `none`,
attestation `none` and virtualization `unknown`; counter evidence remains a
separate suite.

## Windows TPM NV provider

`license-core-windows` implements TBS commands for:

- `TPM2_NV_DefineSpace`;
- `TPM2_NV_ReadPublic`;
- `TPM2_NV_Read`;
- `TPM2_NV_Increment`;
- `TPM2_NV_UndefineSpace`.

The default test run exercises malformed-response, index-boundary and
authorization-boundary tests. The provider constructor requires a nonempty
provisioned owner authorization and an exact 32-byte application-held NV-index
authorization before hardware-counter use. The destructive conformance test is
still ignored unless an operator supplies those secrets and a dedicated
owner-range NV index. It was **not run** in this workspace: neither a dedicated
index nor owner authorization was available, and inventing an index could
collide with another TPM consumer.

Run only on a dedicated physical runner:

```powershell
$env:LICENSE_CORE_TPM_NV_INDEX = "0x01c10100"
$env:LICENSE_CORE_TPM_OWNER_AUTH_B64 = "<nonempty padded Base64>"
$env:LICENSE_CORE_TPM_INDEX_AUTH_B64 = "<padded Base64 encoding exactly 32 bytes>"
cargo test -p license-core-windows --test hardware_conformance -- --ignored --nocapture
```

The harness requires both authorization variables; a missing variable no longer
silently selects an empty password. Keep these secrets out of activation
metadata and run logs.

Only the index authorization may be freshly generated — the test assigns it to
the index it defines. The owner authorization may not: `TPM2_NV_DefineSpace` and
`TPM2_NV_UndefineSpace` run against `TPM_RH_OWNER`, so it must be the storage
hierarchy's existing `authValue`. Supplying a random value is a guaranteed
authorization failure, and each one advances the TPM's dictionary-attack
counter; enough of them lock the TPM and take BitLocker, Windows Hello and every
other TPM-backed credential on the host down with it. This still blocked the run
on 2026-07-30: the host's owner authorization was not retrievable without
elevation, so the test was again **not run** rather than run with a guess.

After that test, reboot the runner and add a non-destructive reopen/read step
before marking §10.2 phase 5A PASS. The current one-process create/reopen test is
not reboot evidence.

## DPAPI software-counter mechanics

`license-core-software-counter` stores a versioned counter record protected by
current-user Windows DPAPI. Machine-scope DPAPI is rejected because any local
user could decrypt such a record. Writes use create-new temp files in the same
directory, `sync_all`, and
`MoveFileExW(REPLACE_EXISTING | WRITE_THROUGH)`. Reparse/symlink ancestors are
rejected, handles bind activation and stable random counter IDs, and secret
plaintext buffers are zeroized.

Executed tests cover create/read/increment/reopen/destroy, ciphertext tamper and
replay of application state while the independent counter remains current.
They also cover exact activation/counter capability binding and machine-scope
configuration rejection.

The adapter does not yet prove that its caller supplied a trusted owner-only
storage root with the reviewed owner/DACL/fixed-disk and retained-handle
properties. Its capability probe therefore reports rollback protection `none`,
not `protected_software_counter`. Joint privileged rollback of both state and
the DPAPI ciphertext remains `NOT GUARANTEED`. The stronger software-counter
claim stays blocked until the adapter is composed with that trusted root and the
composition receives adversarial filesystem tests.
