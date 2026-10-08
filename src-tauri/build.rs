fn main() {
    // A release build that trusts no signing key rejects every licence and
    // opens every customer's books read-only. Stop it here instead: run
    // `node tools/saldo-license keygen` and add the key to license-keys.json.
    // (The dev key in license-keys.dev.json is compiled into debug builds only.)
    println!("cargo:rerun-if-changed=license-keys.json");
    println!("cargo:rerun-if-env-changed=LICENSE_SERVER_URL");
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        // The licence server's address is compiled in (5.2). A release without
        // it could never activate or refresh online; one over plain HTTP would
        // send every request past anyone on the network - except a server on
        // this very computer (loopback), which is how a test release is checked.
        let loopback = ["http://127.0.0.1", "http://localhost", "http://[::1]"];
        match std::env::var("LICENSE_SERVER_URL") {
            Ok(url) if url.starts_with("https://") => {}
            Ok(url) if loopback.iter().any(|p| {
                url.strip_prefix(p).is_some_and(|rest| rest.is_empty() || rest.starts_with([':', '/']))
            }) => {
                println!("cargo:warning=LICENSE_SERVER_URL {url} is on this computer only: a test build, not for customers");
            }
            Ok(url) => panic!("LICENSE_SERVER_URL must be https:// (or http:// on 127.0.0.1/localhost for a test build), got {url}"),
            Err(_) => panic!(
                "Set LICENSE_SERVER_URL (e.g. https://license.example.com/v1) for a release build."
            ),
        }

        let keys = std::fs::read_to_string("license-keys.json").unwrap_or_default();
        let listed = serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&keys)
            .map(|keys| keys.keys().any(|kid| kid != "dev"))
            .unwrap_or(false);
        if !listed {
            panic!(
                "license-keys.json lists no release signing key. \
                 Generate one with `node tools/saldo-license keygen` before a release build."
            );
        }
    }

    tauri_build::build()
}
