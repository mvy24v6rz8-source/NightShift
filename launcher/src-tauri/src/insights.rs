//! NightShift 2.1. Read-only game diagnostics and optional isolated PresentMon capture.
use crate::{
    Config, Launcher, Reply, game_state, pcsetup, process, reply, runtimes, sessions, settings,
};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Seek, SeekFrom},
    path::Path,
    sync::Mutex,
    time::Duration,
};
use tauri::State;

#[path = "health.rs"]
mod health;

const MANIFEST: &str = include_str!("../../../docs/nightshift/shader-files.sha256");
const PM: &str =
    "https://github.com/GameTechDev/PresentMon/releases/download/v2.6.1/PresentMon-2.6.1-x64.exe";
const HASH: &str = "809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a";
fn digest(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

pub(crate) fn backup(path: &Path, next: &[u8]) {
    let Ok(old) = fs::read(path) else { return };
    if old.is_empty() || old == next {
        return;
    }
    if path.ends_with("launcher-config.json") && Config::parse_saved(&old).is_err() {
        return;
    }
    if let Err(e) = settings::atomic_write(&path.with_extension("nightshift.previous"), &old) {
        eprintln!("NightShift could not save the previous configuration: {e}");
    }
}

#[cfg(windows)]
fn hdr() -> Option<Value> {
    use windows::{
        Win32::Graphics::Dxgi::{Common::DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020, *},
        core::Interface,
    };
    // SAFETY: enumerate attached DXGI outputs using their owning COM interfaces.
    unsafe {
        let factory = CreateDXGIFactory1::<IDXGIFactory1>().ok()?;
        for a in (0..).map_while(|i| factory.EnumAdapters1(i).ok()) {
            for o in (0..).map_while(|i| a.EnumOutputs(i).ok()) {
                let Some(d) = o
                    .cast::<IDXGIOutput6>()
                    .ok()
                    .and_then(|x| x.GetDesc1().ok())
                else {
                    continue;
                };
                if d.AttachedToDesktop.as_bool()
                    && d.DesktopCoordinates.left == 0
                    && d.DesktopCoordinates.top == 0
                {
                    let active = d.ColorSpace == DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020;
                    return Some(json!({"active":active,"bits":d.BitsPerColor,
                        "peak":(active && (80.0..=10000.0).contains(&d.MaxLuminance)).then(||d.MaxLuminance.round() as u32)}));
                }
            }
        }
    }
    None
}
#[cfg(not(windows))]
fn hdr() -> Option<Value> {
    None
}

fn number(s: &str, key: &str) -> Option<f64> {
    let n: f64 = s
        .split_ascii_whitespace()
        .find_map(|v| v.strip_prefix(key))?
        .trim_end_matches(',')
        .parse()
        .ok()?;
    n.is_finite().then_some(n)
}
fn base_fps(line: &str) -> Option<f64> {
    let n: f64 = line
        .split_once("larp_gpu::host: ")?
        .1
        .split_once(" fps,")?
        .0
        .parse()
        .ok()?;
    (n > 0. && n < 5000.).then_some(n)
}
fn summary(s: &sessions::Session) -> Value {
    let mut fps = Vec::new();
    let mut pauses = Vec::new();
    let mut worst = 0.;
    let mut count = 0;
    let mut memory = None;
    let mut fg = None;
    let mut dlss = false;
    let mut rr = false;
    let mut peak: Option<f64> = None;
    let mut pressure = false;
    let mut cap = None;
    let mut display = None;
    let mut resolution = None;
    let mut slow = 0;
    for l in s.text.lines() {
        if let Some(n) = base_fps(l) {
            fps.push(n)
        }
        if l.contains("frame generation: running") {
            fg = number(l, "presented_each=").map(|x| x as u32)
        }
        if l.contains("fg_boot ") {
            cap = number(l, "shown_cap=")
        }
        if l.contains("DLSS: first frame evaluated") || l.contains("DLSS: feature made") {
            dlss = true;
            resolution = l
                .split_ascii_whitespace()
                .find_map(|v| v.strip_prefix("output="));
        }
        if l.contains("ray_reconstruction=true")
            || l.contains("Ray Reconstruction: hit distance rings changed")
        {
            rr = true
        }
        if l.contains("HDR mode: enabled") {
            display = Some(true)
        }
        if l.contains("HDR mode: disabled") {
            display = Some(false)
        }
        if l.contains("card memory summary") {
            let used = number(l, "card_mb=");
            let budget = number(l, "budget_mb=");
            pressure |= number(l, "at_budget_samples=").unwrap_or(0.) > 0.
                || used
                    .zip(budget)
                    .is_some_and(|(u, b)| b > 0. && u / b >= 0.95);
            peak = Some(
                number(l, "peak_card_mb=")
                    .or(used)
                    .unwrap_or(0.)
                    .max(peak.unwrap_or(0.)),
            );
            memory = Some(json!({"used":used,"budget":budget,"peak":peak,"pressure":pressure}));
        }
        if l.contains("hitch:")
            && let Some(dt) = number(l, "dt_ms=")
        {
            count += 1;
            if dt >= 1000. {
                slow += 1
            }
            let (label, cost) = [
                ("DLSS presentation", "dlssfg_ms="),
                ("Present", "present_ms="),
                ("GPU wait", "gpu_wait_ms="),
                ("Pipeline wait", "pso_wait_ms="),
                ("Preparation", "prep_ms="),
                ("Reflex", "reflex_ms="),
                ("Residency", "residency_ms="),
            ]
            .into_iter()
            .map(|(k, v)| (k, number(l, v).unwrap_or(0.)))
            .max_by(|a, b| a.1.total_cmp(&b.1))
            .unwrap();
            if dt > worst {
                worst = dt;
                pauses.push(json!({"ms":dt,"label":if cost>=dt*0.4{label}else{"Mixed or unknown"},"cost":cost,"pso":number(l,"pso_wait_ms=")}));
            }
        }
    }
    let facts = s.facts();
    let mean = (!fps.is_empty()).then(|| fps.iter().sum::<f64>() / fps.len() as f64);
    let step = fps.len().div_ceil(180).max(1);
    let times: Vec<_> = fps
        .chunks(step)
        .map(|v| 1000. / v.iter().copied().fold(f64::INFINITY, f64::min))
        .collect();
    json!({"at":s.started(),"end":s.end().name(),"code":s.exit_code(),"engine":s.renderer(),
        "problem":s.verdict().filter(|_|!matches!(s.end(),sessions::End::Closed|sessions::End::Running)).map(|v|v.chars().take(240).collect::<String>()),
        "fps":mean,"times":times,"n":fps.len(),"hitches":count,"worst":pauses.last(),"freezes":slow,
        "fg":fg,"cap":cap,"dlss":dlss,"rr":rr,"output":resolution,"hdr":display.or_else(||facts.get("hdr")?.as_bool()),
        "memory":memory,"padAudio":s.text.contains("haptics: first Pad (speaker) frame"),"padReady":s.text.contains("haptics: playing on the Bluetooth DualSense") || s.text.contains("haptics: playing on the controller") || s.text.contains("haptics: first PadHaptics"),"padConflict":s.text.contains("dualsense-ps5.dll is in the mods"),"mods":s.mods().map(|m|m.len())})
}
fn tail(path: &Path, limit: u64) -> String {
    let read = || -> std::io::Result<Vec<u8>> {
        let mut f = fs::File::open(path)?;
        f.seek(SeekFrom::Start(f.metadata()?.len().saturating_sub(limit)))?;
        let mut out = Vec::new();
        f.take(limit).read_to_end(&mut out)?;
        Ok(out)
    };
    String::from_utf8_lossy(&read().unwrap_or_default()).into_owned()
}
fn cache(config: &Config, root: &Path) -> Value {
    let folder = pcsetup::resolve_shader_replace_dir(config, root);
    let mut missing = 0;
    let mut changed = 0;
    for (hash, name) in MANIFEST.lines().filter_map(|l| l.split_once("  ")) {
        let file = folder.as_ref().map(|f| f.join(name));
        match file.and_then(|p| fs::File::open(p).ok()) {
            Some(f) => {
                let mut bytes = Vec::new();
                if f.take(16 << 20).read_to_end(&mut bytes).is_err() || digest(&bytes) != hash {
                    changed += 1
                }
            }
            None => missing += 1,
        }
    }
    let cache = &config.paths.cache_dir;
    let present = |path: &Path| {
        path.is_absolute() && path.metadata().is_ok_and(|m| m.is_file() && m.len() > 0)
    };
    let buckets = (0..256)
        .filter(|i| {
            let dir = cache.join(format!("shaders/{i:02x}"));
            dir.is_absolute()
                && fs::read_dir(dir)
                    .is_ok_and(|entries| entries.flatten().take(8).any(|e| present(&e.path())))
        })
        .count();
    let sizes: Vec<_> = ["created-shaders.bin", "created-pipelines.bin"]
        .iter()
        .map(|name| {
            let p = cache.join("pipelines").join(name);
            present(&p)
                .then(|| p.metadata().ok().map(|m| m.len()))
                .flatten()
        })
        .collect();
    json!({"missing":missing,"changed":changed,"total":MANIFEST.lines().count(),"checkpoint":crate::checkpoint::present(cache),"buckets":buckets,"sizes":sizes,
        "native":present(&root.join("native/render.pack"))})
}

fn inspect(base: &Path, config: &Config) -> Value {
    let logs = base.join("logs");
    let mut runs = sessions::last(&logs.join("launcher.log"));
    let native_logs: Vec<_> = crate::native::logs(&crate::native::log_beside(
        &logs.join(crate::native::START_LOG),
    ))
    .into_iter()
    .take(4)
    .collect();
    crate::report::add_native(&mut runs, &native_logs);
    let ini = settings::path(&config.paths.data_dir);
    if ini.is_absolute() {
        sessions::add_crashes(
            &mut runs,
            &sessions::crash_records(&tail(&ini.with_file_name("crashes.log"), 2 << 20)),
        );
    }
    let history: Vec<_> = runs
        .iter()
        .filter(|s| s.play)
        .take(5)
        .map(summary)
        .collect();
    let root = process::runtime_dir(&config.paths.larp_exe).ok();
    json!({"health":root.as_deref().map(health::scan),"controller":controller(),"hdr":hdr(),"history":history,"cache":root.as_deref().map(|p|cache(config,p)),
        "runtimes":runtimes::list(root.as_deref()),"tool":base.join("PresentMon-2.6.1.exe").is_file(),
        "configBackup":base.join("launcher-config.nightshift.previous").is_file(),
        "iniBackup":ini.with_extension("nightshift.previous").is_file()})
}
#[tauri::command(async)]
pub(crate) fn pc_insights(state: State<'_, Launcher>, config: Config) -> Value {
    inspect(&state.base, &config)
}

// Raw Input lists active devices only. Never open a write handle or change the Windows sound device.
#[cfg(windows)]
fn controller() -> Value {
    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Device {
        handle: isize,
        kind: u32,
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetRawInputDeviceList(dev: *mut Device, count: *mut u32, size: u32) -> u32;
        fn GetRawInputDeviceInfoW(
            handle: isize,
            command: u32,
            buffer: *mut u16,
            len: *mut u32,
        ) -> u32;
    }
    let mut usb = false;
    let mut bt = false;
    let mut count = 0;
    let size = std::mem::size_of::<Device>() as u32;
    // SAFETY: user32 gets the count, size and capacity of each writable buffer.
    unsafe {
        if GetRawInputDeviceList(std::ptr::null_mut(), &mut count, size) != 0 || count > 4096 {
            return Value::Null;
        }
        let mut devices = vec![Device::default(); count as usize];
        let n = GetRawInputDeviceList(devices.as_mut_ptr(), &mut count, size);
        if n as usize > devices.len() {
            return Value::Null;
        }
        for d in &devices[..n as usize] {
            if d.kind != 2 {
                continue;
            }
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let n = GetRawInputDeviceInfoW(d.handle, 0x20000007, buf.as_mut_ptr(), &mut len);
            if n as usize > buf.len() {
                continue;
            }
            let name = String::from_utf16_lossy(&buf[..n as usize]).to_ascii_uppercase();
            if !(name.contains("PID_0CE6")
                || name.contains("PID_0DF2")
                || name.contains("PID&0CE6")
                || name.contains("PID&0DF2"))
            {
                continue;
            }
            usb |= name.contains("VID_054C");
            bt |= name.contains("VID&0002054C") || name.contains("VID&0001054C");
        }
    }
    let audio = crate::audio::audio_outputs()
        .iter()
        .any(|o| o.name.to_lowercase().contains("dualsense"));
    json!({"usb":usb,"bt":bt,"audio":audio})
}
#[cfg(not(windows))]
fn controller() -> Value {
    Value::Null
}

fn metrics(csv: &str) -> Result<Value> {
    let mut lines = csv.lines();
    let header: Vec<_> = lines
        .next()
        .context("No frame data. Check Windows trace permissions.")?
        .split(',')
        .collect();
    let col = |key: &str| header.iter().position(|x| x.eq_ignore_ascii_case(key));
    let dt = col("DisplayedTime")
        .or_else(|| col("MsBetweenDisplayChange"))
        .context("Missing display timing column")?;
    let chain = col("SwapChainAddress").context("Missing swap chain")?;
    let kind = col("FrameType");
    let mut chains: HashMap<&str, Vec<(f64, &str)>> = HashMap::new();
    for l in lines {
        let row: Vec<_> = l.split(',').collect();
        if row.len() != header.len() {
            continue;
        }
        if let Ok(ms) = row[dt].parse::<f64>()
            && ms.is_finite()
            && ms > 0.
            && ms <= 60000.
        {
            chains
                .entry(row[chain])
                .or_default()
                .push((ms, kind.map(|i| row[i]).unwrap_or("")));
        }
    }
    let frames = chains
        .into_values()
        .max_by_key(Vec::len)
        .context("No displayed frames. Keep the game visible during capture.")?;
    let n = frames.len();
    ensure!(
        n >= 60,
        "Too few displayed frames. Try again during gameplay."
    );
    let mut sorted: Vec<_> = frames.iter().map(|p| p.0).collect();
    sorted.sort_by(|a, b| b.total_cmp(a));
    let avg = |s: &[f64]| 1000. * s.len() as f64 / s.iter().sum::<f64>();
    let low = |d: usize| (n >= d).then(|| avg(&sorted[..n.div_ceil(d)]));
    let rendered = frames.iter().filter(|(_, k)| *k == "Application").count();
    let generated = frames
        .iter()
        .filter(|(_, k)| matches!(*k, "Intel XeSS-FG" | "AMD AFMF" | "NVIDIA DLSS-FG"))
        .count();
    // Some drivers label every frame Application even with interpolation. Never infer a split from that.
    let classified = rendered > 0 && generated > 0 && rendered + generated == n;
    let seconds = sorted.iter().sum::<f64>() / 1000.;
    let points: Vec<_> = frames
        .chunks(n.div_ceil(180))
        .map(|c| c.iter().map(|p| p.0).fold(0., f64::max))
        .collect();
    let threshold = (sorted[n / 2] * 2.5).max(33.33);
    Ok(
        json!({"fps":avg(&sorted),"n":n,"one":low(100),"tenth":low(1000),"ms":sorted[0],
        "seconds":seconds,"times":points,"stutters":sorted.iter().filter(|v|**v>threshold).count(),
        "rendered":classified.then(||rendered as f64/seconds),"generated":classified.then(||generated as f64/seconds)}),
    )
}

static RECORDING: Mutex<()> = Mutex::new(());
fn capture(base: &Path, prompt: bool) -> Result<Value> {
    let _guard = RECORDING
        .try_lock()
        .map_err(|_| anyhow::anyhow!("A capture is already running"))?;
    let game = game_state::sample(None, None)
        .context("Start the game, then return to My PC to capture a run.")?;
    let tool = base.join("PresentMon-2.6.1.exe");
    let verified = |p: &Path| {
        p.metadata().is_ok_and(|m| m.len() == 980320)
            && fs::read(p).is_ok_and(|data| digest(&data) == HASH)
    };
    if !tool.exists() {
        let mut bytes = Vec::new();
        reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(40))
            .build()?
            .get(PM)
            .send()?
            .error_for_status()?
            .take(1_000_000)
            .read_to_end(&mut bytes)?;
        ensure!(
            digest(&bytes) == HASH,
            "PresentMon download failed integrity verification"
        );
        settings::atomic_write(&tool, &bytes)?;
    }
    ensure!(
        verified(&tool),
        "PresentMon checksum mismatch. Remove the changed copy from NightShift app data to download it again."
    );
    let tmp = tempfile::tempdir()?;
    let path = tmp.path().join("timings.csv");
    ensure!(
        game_state::sample(None, None)
            .is_some_and(|g| g.pid == game.pid && g.started_at == game.started_at),
        "Game exited before capture"
    );
    let mut cmd = process::command(&tool);
    if prompt {
        cmd.arg("--restart_as_admin");
    }
    let output = cmd
        .current_dir(tmp.path())
        .args([
            "--process_id",
            &game.pid.to_string(),
            "--session_name",
            &format!("NightShift-{}", std::process::id()),
            "--no_console_stats",
            "--no_track_input",
            "--track_frame_type",
            "--v2_metrics",
            "--delay",
            "10",
            "--timed",
            "60",
            "--terminate_after_timed",
            "--terminate_on_proc_exit",
            "--output_file",
        ])
        .arg(&path)
        .output()?;
    ensure!(
        output.status.code() != Some(6),
        "Windows denied the trace. Use Capture with Windows prompt to approve Intel PresentMon for one run."
    );
    ensure!(
        output.status.success(),
        "PresentMon could not capture this run. Check Windows performance logging permissions. {}",
        String::from_utf8_lossy(&output.stderr)
            .chars()
            .take(220)
            .collect::<String>()
    );
    ensure!(path.metadata().context("No capture file. Keep the game visible and check Windows performance logging permissions.")?.len()<32<<20,"Unexpected capture size");
    let mut data = metrics(&String::from_utf8_lossy(&fs::read(path)?))?;
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_secs();
    let log = tail(&base.join("logs/launcher.log"), 8 << 20);
    let samples: Vec<_> = log
        .lines()
        .filter(|l| {
            sessions::time_in(l)
                .is_some_and(|t| t >= at.saturating_sub(60).max(game.started_at) && t <= at)
        })
        .filter_map(base_fps)
        .collect();
    if !samples.is_empty() {
        data["engineFps"] = json!(samples.iter().sum::<f64>() / samples.len() as f64)
    }
    data["at"] = json!(at);
    Ok(data)
}
#[tauri::command]
pub(crate) async fn capture_frames(state: State<'_, Launcher>, prompt: bool) -> Reply<Value> {
    let base = state.base.clone();
    tauri::async_runtime::spawn_blocking(move || reply(capture(&base, prompt)))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn timing() {
        let csv = format!(
            "SwapChainAddress,DisplayedTime,FrameType\nB,2,Application\nA,NA,Application\n{}A,100,Application\n",
            "A,10,Application\n".repeat(999)
        );
        let m = metrics(&csv).unwrap();
        assert_eq!(m["n"], 1000);
        assert_eq!(m["tenth"], 10.);
        assert_eq!(m["stutters"], 1);
        assert!(m["generated"].is_null());
        assert!(metrics("nothing").is_err());
        let split = metrics(&format!(
            "SwapChainAddress,DisplayedTime,FrameType\n{}",
            "A,5,Application\nA,5,Intel XeSS-FG\n".repeat(50)
        ))
        .unwrap();
        assert_eq!(split["generated"], 100.);
        assert_eq!(split["rendered"], 100.);
        assert!(split["tenth"].is_null());
    }
    #[test]
    fn diagnosis() {
        let s=sessions::Session{text:"larp_gpu::host: 40 fps, 25 ms/frame\nhitch: dt_ms=565.7 dlssfg_ms=541.4 pso_wait_ms=0.0\ncard memory summary card_mb=980 budget_mb=1000\nDLSS frame generation: running presented_each=4".into(),..Default::default()};
        let m = summary(&s);
        assert_eq!(m["worst"]["label"], "DLSS presentation");
        assert_eq!(m["fg"], 4);
        assert_eq!(m["memory"]["pressure"], true);
        assert_eq!(m["times"][0], 25.);
    }
    #[test]
    fn profiles_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        for (key, choices) in [
            ("hdr_peak_brightness", &["400", "500", "2000"][..]),
            ("frame_generation", &["2x", "3x", "4x"][..]),
        ] {
            for v in choices {
                let saved = settings::save(
                    tmp.path(),
                    &settings::Values::from([(key.into(), (*v).into())]),
                )
                .unwrap();
                assert_eq!(saved[key], *v);
            }
        }
        let saved = settings::save(
            tmp.path(),
            &settings::Values::from([("frame_generation".into(), "default".into())]),
        )
        .unwrap();
        assert!(!saved.contains_key("frame_generation"));
        assert_eq!(saved["hdr_peak_brightness"], "2000");
    }
    #[test]
    fn previous_copy() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("settings.ini");
        fs::write(&file, b"hdr = on").unwrap();
        backup(&file, b"hdr = off");
        assert_eq!(
            fs::read(file.with_extension("nightshift.previous")).unwrap(),
            b"hdr = on"
        );
        assert_eq!(fs::read(file).unwrap(), b"hdr = on");
    }
    #[test]
    #[ignore = "read-only local diagnostics"]
    fn local_pc() {
        let base = std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap())
            .join("app.nightshift.launcher");
        let mut cfg =
            Config::parse_saved(&fs::read(base.join("launcher-config.json")).unwrap()).unwrap();
        cfg.paths.larp_exe =
            std::path::PathBuf::from(std::env::var_os("NIGHTSHIFT_TEST_EXE").unwrap());
        let mut v = inspect(&base, &cfg);
        for h in v["history"].as_array_mut().unwrap() {
            h["times"] = Value::Null;
        }
        v["runtimes"] = Value::Null;
        println!("{v}");
        assert_eq!(v["cache"]["changed"], 0);
        assert_eq!(v["cache"]["missing"], 0);
    }
}
