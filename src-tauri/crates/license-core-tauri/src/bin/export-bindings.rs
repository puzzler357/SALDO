use std::env;
use std::fs;
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let output = env::args_os().nth(1).map(PathBuf::from).ok_or(
        "usage: export-bindings <output.ts>; output must be an explicit non-directory path",
    )?;
    if output.file_name().is_none() || output.is_dir() {
        return Err("output must be a TypeScript file path".into());
    }
    let bindings = tauri_plugin_license_core::generated_typescript_bindings()?;
    fs::write(output, bindings)?;
    Ok(())
}
