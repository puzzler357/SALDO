# ADR 0004: Windows artifact durability and filesystem boundary

Status: accepted for the Windows PoC, 2026-07-29.

## Context

`CheckpointEngine` previously had only `MemoryDurableStore`. That proved the
candidate-set algorithm but did not provide the production app-data boundary
required by §8.5. The selected PoC installation model is per-user Windows on a
local fixed disk.

## Decision

- `WindowsDurableStore::open` accepts an existing, trusted
  `<platform-app-data>` directory and owns only its dedicated `license-core`
  child. It never normalizes the ACL of the caller's app-data directory.
  A missing `license-core` child is created with its protected security
  descriptor in the create call.
- The root and artifacts must be owned by the current process user. Their
  protected DACL grants full access only to that user, `SYSTEM`, and built-in
  Administrators. Existing objects are owner/type checked before their DACL is
  normalized. Artifact handles are not inheritable.
- UNC, device, relative, non-fixed-disk and non-canonical roots are rejected.
  Every existing path component is opened from the volume root downward with
  `FILE_FLAG_OPEN_REPARSE_POINT`, checked, and retained without delete sharing
  for the store lifetime. The root and artifacts receive the same handle-level
  type/reparse checks.
- The store accepts only `activation.json`, `activation.pending`,
  `license.dat`, `license.pending`, `policy.bundle`, `policy.pending`, and
  canonical `state-<uuid>.{dat,pending}` names. `activation.pending` is the
  same-directory create-new journal entry used for atomic replacement of the
  versioned non-secret activation record. `writer.lock` is internal and no
  caller can select an arbitrary filesystem path.
- Pending files use `CREATE_NEW` in the same directory. Their exclusive handles
  remain open across `create_new → write_all → fsync_file → promote`.
  Write/flush failure closes the retained handle; same-instance recovery reads
  and removes a successfully flushed retained pending handle directly.
- Reads check regular-file type, owner, the schema-specific limit from §8.5,
  and a second bounded-read limit before returning bytes.
- The writer lock is an exclusive, fail-immediately `LockFileEx` byte-range
  lock held by an RAII guard. Its handle does not grant delete sharing, so the
  lock file cannot be renamed/recreated while the guard is live.
- Promotion and stale-file deletion use `SetFileInformationByHandle` on the
  verified source handle. This removes the pathname source swap in
  `MoveFileExW`/`remove_file`. Promotion is still single-file atomic; state
  remains the last promoted artifact, as enforced by `CheckpointEngine`.

## Windows directory durability contract

Win32 documents `FlushFileBuffers` for file handles and does not provide the
portable directory-`fsync` contract used by Unix.
`SetFileInformationByHandle` also has no `MOVEFILE_WRITE_THROUGH` equivalent.
The implementation therefore requires all of the following:

1. `FlushFileBuffers`/`File::sync_all` on every pending file;
2. handle-bound atomic rename/delete with retained, non-replaceable path
   component handles;
3. another file flush through the renamed/deletion handle;
4. a successful `FlushFileBuffers` on the retained directory handle;
5. exact generation/hash recovery after restart.

An unsupported/access/invalid directory flush is a permanent store error, not
a successful barrier. The core consequently stays fail-closed instead of
acknowledging a checkpoint with unconfirmed namespace durability.

The real-filesystem suite covers lock/root replacement attempts, reparse/type/
size failures, unwind recovery, reopen, and logical recovery after every
mutating store call. It is not a torn-write or physical power-cut test.
Despite the successful Windows barriers exercised by the suite,
platform-specific power-loss/VM crash testing remains required before
production durability is marked `pass`.

## Consequences

The production adapter now exists and can be reused by a controller, but GAS
still registers `UnconfiguredLicenseCore`. This ADR therefore moves §8.5 from
`blocked` to `partial`; it does not complete activation bootstrap, runtime
licensing, physical TPM conformance, or migration of browser-side protected
operations.
