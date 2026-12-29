//! Local evidence only. Do not load plugins or send paths or log lines to the webview.
use super::{digest, tail};
use serde_json::{Value, json};
use std::{collections::BTreeMap, fs, io::Read, path::Path, time::UNIX_EPOCH};

fn file(p: &Path) -> Option<fs::Metadata> {
    let m = p.symlink_metadata().ok()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    m.is_file().then_some(m)
}

fn stamp(p: &Path) -> Option<u64> {
    Some(
        file(p)?
            .modified()
            .ok()?
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_secs(),
    )
}

fn fingerprint(p: &Path) -> Option<String> {
    let n = file(p)?.len();
    if n == 0 || n > 16 << 20 {
        return None;
    }
    let mut bytes = Vec::new();
    fs::File::open(p)
        .ok()?
        .take(n + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() as u64 == n).then(|| digest(&bytes))
}

fn parse(text: &str) -> Value {
    let marker = "[INFO] vise_core bootstrap started";
    let start = text.rfind(marker);
    let mut groups = BTreeMap::<String, (u32, u64, u64)>::new();
    let (mut errors, mut failed, mut loaded, mut overlay, mut bridge) = (0, 0, 0, 0, false);
    for line in text[start.unwrap_or(0)..].lines() {
        if line.starts_with("[ERROR]") || line.starts_with("[FATAL]") {
            errors += 1;
        }
        if line.contains("[Kerosene] menu open but ViceHook's overlay isn't showing") {
            overlay += 1;
        }
        if line.starts_with("[INFO] attached ViceHook compatibility bridge") {
            bridge = true;
        }
        if line.starts_with("[INFO] plugin directory load complete:")
            || line.starts_with("[INFO] package plugin load complete:")
        {
            for part in line.split_whitespace() {
                let Some((key, n)) = part.trim_end_matches(',').split_once('=') else {
                    continue;
                };
                let Ok(n) = n.parse::<u16>() else { continue };
                match key {
                    "loaded" => loaded += u64::from(n),
                    "failed" => failed += u64::from(n),
                    _ => (),
                }
            }
        }
        let Some((total, top)) = line
            .strip_prefix("[WARN] perf hitch: severe ")
            .and_then(|s| s.split_once("us top "))
        else {
            continue;
        };
        let Some((name, own)) = top
            .split(',')
            .next()
            .and_then(|s| s.strip_suffix("us"))
            .and_then(|s| s.rsplit_once(' '))
        else {
            continue;
        };
        let (Ok(total), Ok(own)) = (total.parse::<u32>(), own.parse::<u32>()) else {
            continue;
        };
        if name.is_empty() || name.len() > 96 || total == 0 || own > total {
            continue;
        }
        let key = if groups.len() >= 64 && !groups.contains_key(name) {
            "Other"
        } else {
            name
        };
        let row = groups.entry(key.to_owned()).or_default();
        row.0 += 1;
        row.1 = row.1.max(total.into());
        row.2 += u64::from(own);
    }
    let mut rows = groups.into_iter().collect::<Vec<_>>();
    rows.sort_by_key(|(_, r)| std::cmp::Reverse(r.0));
    json!({"partial":start.is_none(),"groups":rows,"errors":errors,"failed":failed,"loaded":loaded,"overlay":overlay,"bridge":bridge})
}

pub(super) fn scan(root: &Path) -> Value {
    let path = root.join("vise.log");
    let report = root.join("ModLibrary/diagnostics.json");
    let mut data = parse(&if file(&path).is_some() {
        tail(&path, 4 << 20)
    } else {
        String::new()
    });
    data["at"] = json!(stamp(&path));
    data["dll"] = json!([
        fingerprint(&root.join("ViceHook.dll")),
        fingerprint(&root.join("native/ViceHook.dll"))
    ]);
    if file(&report).is_some_and(|m| m.len() <= 1 << 20) {
        if let Ok(v) = serde_json::from_str::<Value>(&tail(&report, 1 << 20)) {
            if let Some(entries) = v["view"]["packages"].as_array() {
                data["inventory"] = json!({"at":stamp(&report),"count":entries.len(),
                    "active":entries.iter().filter(|v|v["enabled"]==true).count(),
                    "missing":v["view"]["missing"].as_object().map(|m|m.len()),
                    "safe":v["view"]["safe"].as_bool()});
            }
        }
    }
    data
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn isolates_latest_boot_and_counts_only_leaders() {
        let v = parse(
            "[ERROR] old\n[INFO] vise_core bootstrap started\n[INFO] plugin directory load complete: loaded=6, failed=1, plain=5\n[WARN] perf hitch: severe 63158us top Wardrobe Studio pause row 28190us, vise-vfs 12741us\n[WARN] perf hitch: severe 18000us top vise-vfs 15000us, X 800us\n[WARN] perf hitch: severe 19000us top vise-vfs 9000us\n[WARN] perf hitch: severe 1us top fake 99us\n[INFO] [Kerosene] menu open but ViceHook's overlay isn't showing",
        );
        assert_eq!(
            v["groups"],
            json!([
                ["vise-vfs", [2, 19000, 24000]],
                ["Wardrobe Studio pause row", [1, 63158, 28190]]
            ])
        );
        assert_eq!(v["failed"], 1);
        assert_eq!(v["loaded"], 6);
        assert_eq!(v["errors"], 0);
        assert_eq!(v["overlay"], 1);
    }
    #[test]
    fn different_equal_size_dlls_and_bad_json() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        assert!(scan(root)["at"].is_null());
        fs::create_dir(root.join("native")).unwrap();
        fs::create_dir(root.join("ModLibrary")).unwrap();
        fs::write(root.join("ModLibrary/diagnostics.json"), "broken").unwrap();
        fs::write(root.join("native/ViceHook.dll"), "abc").unwrap();
        fs::write(root.join("ViceHook.dll"), "def").unwrap();
        let v = scan(root);
        assert_ne!(v["dll"][0], v["dll"][1]);
        assert!(v["inventory"].is_null());
        assert_eq!(v["partial"], true);
    }
    #[test]
    #[ignore = "read-only fixture from the December test session"]
    fn session_fixture() {
        let v = scan(Path::new(&std::env::var("NS_FIXTURE").unwrap()));
        assert_eq!(v["groups"][0][1][0], 11);
        assert_eq!(v["groups"][1][1][0], 2);
        assert_eq!(v["groups"][2][1][0], 1);
        assert_eq!(v["inventory"]["active"], 21);
        assert_eq!(v["overlay"], 3);
    }
}
