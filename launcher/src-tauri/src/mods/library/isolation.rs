//! Test one optional group at a time, with the existing library transaction and recovery journal.
use super::*;

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Trial {
    groups: Vec<(String, Vec<String>)>,
    step: usize,
    original: String,
}

impl Trial {
    pub(super) fn label(&self) -> String {
        self.groups
            .get(self.step)
            .map(|(label, _)| {
                format!(
                    "{} of {} · {} paused",
                    self.step + 1,
                    self.groups.len(),
                    label
                )
            })
            .unwrap_or_else(|| "Restore the original selection".into())
    }
}

// Only recognized leaf plugins. Never infer loader safety from the extension.
fn leaf(rel: &str) -> Option<&'static str> {
    let s = rel.to_ascii_lowercase();
    match s.strip_prefix("native/").unwrap_or(&s) {
        "plugins/wardrobestudio.asi" | "plugins/0-wardrobestudiorow.asi" => Some("Wardrobe Studio"),
        "plugins/mimis-emotes.asi" => Some("Mimi’s Emotes"),
        "plugins/enhancedtriggers.asi" => Some("Enhanced Triggers"),
        "plugins/waityourturn.asi" => Some("Wait Your Turn"),
        "plugins/kerosene.asi" => Some("Kerosene"),
        "scripts/dirty_work.luau" => Some("Dirty Work"),
        "scripts/real_guns.luau"
        | "scripts/real_guns_smoke.luau"
        | "scripts/real_guns_sound.luau" => Some("Real Guns"),
        "scripts/real_apps_vi.luau"
        | "scripts/real_brands_vi.luau"
        | "scripts/real_south_florida.luau"
        | "scripts/the_big_w.luau" => Some("Florida overhaul"),
        _ => None,
    }
}

fn groups(lib: &Library) -> Vec<(String, Vec<String>)> {
    let mut eligible = Map::<String, Vec<String>>::new();
    let mut blocked = Set::new();
    for p in lib.packages.values().filter(|p| p.enabled) {
        let mut names = Set::new();
        let mut unknown = false;
        for file in p.files.keys() {
            if let Some(group) = leaf(file) {
                names.insert(group.to_owned());
            } else if entrypoint(file)
                || file.ends_with(".dll")
                || file.ends_with(".asi")
                || file.ends_with(".luau")
                || file.ends_with(".lua")
                || file.ends_with("vise.mod.json")
            {
                unknown = true;
            }
        }
        if names.len() != 1 || unknown {
            blocked.extend(names);
            continue;
        }
        eligible
            .entry(names.into_iter().next().unwrap())
            .or_default()
            .push(p.id.clone());
    }
    eligible
        .into_iter()
        .filter(|(g, _)| !blocked.contains(g))
        .collect()
}

pub(super) fn advance(lib: &mut Library, op: &str) -> Result<String> {
    let trial = if op == "trial-start" {
        ensure!(
            lib.trial.is_none() && !lib.safe && lib.active != "Vanilla",
            "Leave Safe mode and Vanilla before testing"
        );
        let groups = groups(lib);
        ensure!(
            !groups.is_empty(),
            "No supported optional groups detected. Your loaders and unrecognized packages are left alone."
        );
        Trial {
            groups,
            step: 0,
            original: lib.active.clone(),
        }
    } else {
        let mut t = lib.trial.take().context("No isolation test is active")?;
        let (label, ids) = t.groups.get(t.step).context("Invalid trial step")?;
        for id in ids {
            let p = lib.packages.get_mut(id).context("Missing trial package")?;
            ensure!(
                !p.enabled && p.files.keys().any(|f| leaf(f) == Some(label.as_str())),
                "Trial package changed outside the launcher"
            );
            p.enabled = true;
        }
        t.step += 1;
        t
    };
    if op == "trial-stop" || trial.step >= trial.groups.len() {
        lib.active = trial.original;
        return Ok("Original selection restored. Compare the same route again to confirm.".into());
    }
    let (label, ids) = &trial.groups[trial.step];
    ensure!(
        groups(lib).iter().any(|(g, x)| g == label && x == ids),
        "Selection changed. Restore and start a new test."
    );
    for id in ids {
        lib.packages.get_mut(id).context("Missing package")?.enabled = false;
    }
    lib.active.clear();
    let note = trial.label();
    lib.trial = Some(trial);
    Ok(note)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reversible_across_restarts_with_original_loader_and_ini() -> Result<()> {
        let d = tempfile::tempdir()?;
        let root = d.path();
        for file in [
            "plugins/Kerosene.asi",
            "plugins/Kerosene.ini",
            "plugins/vise-vfs.asi",
            "scripts/real_guns_smoke.luau",
            "scripts/real_guns.luau",
            "scripts/other.luau",
            "native/scripts/real_guns.luau",
        ] {
            let p = root.join(file);
            fs::create_dir_all(p.parent().unwrap())?;
            fs::write(p, file)?;
        }
        action(root, "save", "Original", "")?;
        action(root, "trial-start", "", "")?;
        assert!(!root.join("plugins/Kerosene.asi").exists());
        assert!(action(root, "safe", "", "").is_err());
        action(root, "trial-next", "", "")?;
        assert!(root.join("plugins/Kerosene.asi").exists());
        assert!(!root.join("native/scripts/real_guns.luau").exists());
        assert!(!root.join("scripts/real_guns_smoke.luau").exists());
        for name in [
            "plugins/Kerosene.ini",
            "plugins/vise-vfs.asi",
            "scripts/other.luau",
        ] {
            assert_eq!(fs::read_to_string(root.join(name))?, name);
        }
        action(root, "trial-stop", "", "")?;
        assert_eq!(current(root)?.active, "Original");
        for name in [
            "scripts/real_guns.luau",
            "native/scripts/real_guns.luau",
            "scripts/real_guns_smoke.luau",
        ] {
            assert_eq!(fs::read_to_string(root.join(name))?, name);
        }
        Ok(())
    }
}
