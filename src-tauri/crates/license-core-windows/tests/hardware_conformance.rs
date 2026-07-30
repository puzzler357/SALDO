use std::env;

use base64::prelude::{Engine as _, BASE64_STANDARD};
use license_core_platform::RollbackCounterProvider;
use license_core_windows::{WindowsTpmNvConfig, WindowsTpmNvCounterProvider};
use zeroize::Zeroizing;

#[test]
#[ignore = "requires a dedicated physical TPM NV index and authorization; mutates TPM state"]
fn physical_tpm_create_read_increment_reopen_destroy() {
    let nv_index = env::var("LICENSE_CORE_TPM_NV_INDEX")
        .expect("set dedicated LICENSE_CORE_TPM_NV_INDEX, for example 0x01c10100");
    let nv_index = u32::from_str_radix(nv_index.trim_start_matches("0x"), 16)
        .expect("LICENSE_CORE_TPM_NV_INDEX must be hexadecimal");
    let owner_auth = decode_secret("LICENSE_CORE_TPM_OWNER_AUTH_B64");
    let index_auth = decode_secret("LICENSE_CORE_TPM_INDEX_AUTH_B64");
    assert!(!owner_auth.is_empty(), "TPM owner authorization is empty");
    assert_eq!(
        index_auth.len(),
        32,
        "TPM index authorization must decode to 32 bytes"
    );
    let provider = WindowsTpmNvCounterProvider::new(WindowsTpmNvConfig {
        nv_index,
        owner_authorization: owner_auth,
        index_authorization: index_auth,
    })
    .expect("provider");
    let activation_id = "550e8400-e29b-41d4-a716-446655440000";
    let created = provider
        .create_counter(activation_id)
        .expect("define dedicated TPM NV counter");
    assert_eq!(provider.read(&created.handle).expect("initial read"), 0);
    provider
        .increment_once(&created.handle)
        .expect("single increment");
    assert_eq!(provider.read(&created.handle).expect("second read"), 1);
    let reopened = provider
        .open_counter(activation_id, &created.counter_id)
        .expect("reopen");
    assert_eq!(provider.read(&reopened).expect("reopened read"), 1);
    provider
        .destroy_counter(&reopened)
        .expect("undefine dedicated test index");
}

fn decode_secret(name: &str) -> Zeroizing<Vec<u8>> {
    let encoded = env::var(name).unwrap_or_else(|_| panic!("set {name}"));
    Zeroizing::new(
        BASE64_STANDARD
            .decode(encoded)
            .expect("TPM authorization must be padded standard Base64"),
    )
}
