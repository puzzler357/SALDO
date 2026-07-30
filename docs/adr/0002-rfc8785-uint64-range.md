# ADR 0002: Fail closed for non-exact RFC 8785 integers

Status: accepted mitigation; upstream specification clarification required.

## Problem

The v1.4.1 schemas use JSON `uint64` for counters, revisions and sequences while
also requiring RFC 8785 JCS. RFC 8785 uses the I-JSON/IEEE-754 number model.
For example, `18446744073709551615` and `18446744073709551614` canonicalize to
the same bytes with a conforming JCS serializer. A signature over those bytes
would not distinguish the two semantic values.

## Decision

The protocol boundary and canonicalizer reject integers outside
`[-9007199254740991, 9007199254740991]` with
`I_JSON_INTEGER_OUT_OF_RANGE`. This is fail-closed and prevents signature
ambiguity. It does not silently switch to a non-RFC canonicalizer.

## Consequences

- The current implementation cannot honestly claim the full JSON `uint64`
  domain in v1.4.1.
- Core can still detect a provider returning `u64::MAX` and return
  `COUNTER_EXHAUSTED` before serializing a new state.
- A future wire revision must represent security-critical uint64 values as
  canonical decimal strings or adopt another unambiguous signed format. That
  change requires a schema/protocol version bump and cross-version vectors.
- Until the normative specification adopts a versioned resolution, this item
  remains a DoD blocker rather than an undocumented compatibility change.

