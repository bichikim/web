fn main() {
    println!("cargo:rerun-if-env-changed=POFFO_COMPANION_API_ORIGIN");
    tauri_build::build();
}
