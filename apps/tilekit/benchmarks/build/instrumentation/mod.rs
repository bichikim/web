mod controls;
mod events;
mod script;
mod versions;

#[cfg(test)]
mod tests;

pub use controls::prepare;

struct Patch {
    id: &'static str,
    anchor: &'static str,
    replacement: &'static str,
}

/// Transforms owned copies only; timing sites and statement order belong to each contract.
pub fn instrument(version: &str, source: &str, events: &str) -> Result<(String, String), String> {
    let contract = versions::VERSIONS
        .iter()
        .find_map(|(name, contract)| (*name == version).then_some(*contract))
        .ok_or_else(|| format!("unknown instrumentation version: {version}"))?;
    let mut entries = contract.lines();
    let source = apply(version, source, script::PATCHES, &mut entries)?;
    let events = apply(version, events, events::PATCHES, &mut entries)?;
    if entries.next().is_some() {
        return Err(format!(
            "{version}: unexpected instrumentation contract entries"
        ));
    }
    validate(version, &source, "crate::record_phase(\"path\"", 1)?;
    validate(version, &events, "crate::record_phase(\"dispatch\"", 1)?;
    let phases: &[&str] = if events.contains("runner.call::<()>") {
        &["runner", "scope"]
    } else {
        &["event", "callback", "scope"]
    };
    for phase in phases {
        validate(
            version,
            &events,
            &format!("crate::measure_phase(\"{phase}\""),
            1,
        )?;
    }
    Ok((source, events))
}

fn apply<'a>(
    version: &str,
    source: &str,
    patches: &[Patch],
    entries: &mut impl Iterator<Item = &'a str>,
) -> Result<String, String> {
    patches.iter().try_fold(source.to_owned(), |source, patch| {
        let entry = entries.next().and_then(|line| line.split_once('='));
        let (expected, replace) = match entry {
            Some((id, count)) if id == patch.id => {
                let replace = !count.starts_with("keep:");
                count
                    .trim_start_matches("keep:")
                    .parse::<usize>()
                    .ok()
                    .map(|count| (count, replace))
            }
            _ => None,
        }
        .ok_or_else(|| format!("{version}: invalid contract for {}", patch.id))?;
        let actual = source.matches(patch.anchor).count();
        if actual != expected {
            return Err(format!(
                "{version}: {} expected {expected} anchor(s), found {actual}",
                patch.id
            ));
        }
        Ok(if replace {
            source.replace(patch.anchor, patch.replacement)
        } else {
            source
        })
    })
}

fn validate(version: &str, source: &str, marker: &str, expected: usize) -> Result<(), String> {
    let actual = source.matches(marker).count();
    if actual != expected {
        return Err(format!(
            "{version}: {marker} expected {expected}, found {actual}"
        ));
    }
    Ok(())
}
