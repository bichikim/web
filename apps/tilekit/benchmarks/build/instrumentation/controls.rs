use super::validate;

pub fn prepare(source: &str, stress: bool) -> Result<String, String> {
    let entry = if source.contains("    pub fn start_layout(") {
        "    pub fn start_layout("
    } else {
        "    pub fn spawn("
    };
    validate("controls", source, entry, 1)?;
    let source = source.replace(
        entry,
        &format!("    pub fn benchmark_memory(&self) -> usize {{ self.lua.used_memory() }}\n    pub fn benchmark_stop_gc(&self) {{ self.lua.gc_stop(); }}\n    pub fn benchmark_collect_gc(&self) -> mlua::Result<()> {{ self.lua.gc_collect() }}\n{entry}"),
    );
    let source = if stress {
        ["MAX_COMMANDS", "MAX_HANDLERS"]
            .iter()
            .try_fold(source, |source, name| {
                let original = format!("const {name}: usize = 16;");
                validate("stress", &source, &original, 1)?;
                Ok::<_, String>(source.replace(&original, &format!("const {name}: usize = 1024;")))
            })?
    } else {
        source
    };
    let source = source.replace(entry, &format!("    #[cfg(feature = \"diagnostic\")]\n    pub fn benchmark_trace_gc(&self) -> mlua::Result<()> {{ unsafe {{ self.lua.exec_raw::<()>((), |state| crate::trace_gc(state)) }} }}\n{entry}"));
    Ok(source)
}
