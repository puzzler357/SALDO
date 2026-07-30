# ADR 0003: Recovery Root delegation bytes

Status: accepted for PoC

The v1.4.1 architecture requires a Recovery Root signature over every Update
Release Key, but does not define the exact signed byte string. The PoC therefore
uses a domain-separated, deterministic encoding:

```text
"license-core/update-delegation/v1\0" ||
JCS({
  key_id,
  public_key,
  valid_from,
  valid_until,
  product_id,
  max_policy_sequence
})
```

`recovery_root_delegation` is excluded because it is the signature being
calculated. A Release Key cannot create a successor: every entry in an incoming
Policy Bundle must independently verify under the pinned Recovery Root.

This encoding must be implemented identically by any external update-authority
tool before interoperability can be claimed. Changing it requires a versioned
delegation format and new vectors.
