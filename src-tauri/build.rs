fn main() {
    // A release build that trusts no signing key rejects every licence and
    // opens every customer's books read-only. Stop it here instead: run
    // `node tools/gas-license keygen` and add the key to license-keys.json.
    // (The dev key in license-keys.dev.json is compiled into debug builds only.)
    println!("cargo:rerun-if-changed=license-keys.json");
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        let keys = std::fs::read_to_string("license-keys.json").unwrap_or_default();
        let listed = serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&keys)
            .map(|keys| keys.keys().any(|kid| kid != "dev"))
            .unwrap_or(false);
        if !listed {
            panic!(
                "license-keys.json lists no release signing key. \
                 Generate one with `node tools/gas-license keygen` before a release build."
            );
        }
    }

    tauri_build::build()
}
