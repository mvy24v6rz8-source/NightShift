use std::{
    cmp::Ordering,
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
    path::{Component, Path, PathBuf},
    time::{Duration, Instant},
};

use anyhow::{Context, Result, anyhow, bail, ensure};
use reqwest::{
    StatusCode, Url,
    blocking::{Client, Response},
    redirect::Policy,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tempfile::NamedTempFile;
use zip::ZipArchive;

use crate::{config::Config, process};

/// All builds use NightShift's stable feed, including builds outside CI.
pub const REPO: &str = "mvy24v6rz8-source/NightShift";

#[derive(Clone, Copy, Debug)]
struct Source {
    repo: &'static str,
    name: &'static str,
}

const MAIN: Source = Source { repo: REPO, name: "NightShift on GitHub" };

impl Source {
    fn api(self) -> String {
        format!("https://api.github.com/repos/{}/releases/latest", self.repo)
    }

    fn latest_page(self) -> String {
        format!("https://github.com/{}/releases/latest", self.repo)
    }
}

pub const ASSET_NAME: &str = "NightShift-win64.zip";
pub const CHECKSUMS_NAME: &str = "SHA256SUMS.txt";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

const MAX_RELEASE_ZIP: u64 = 256 * 1024 * 1024;
const MAX_RELEASE_MEMBER: u64 = 128 * 1024 * 1024;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_url: String,
    pub notes: String,
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
    pub checksums_url: Option<String>,
    /// [`Source::name`] of the release.
    pub source: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub stage: String,
    pub message: String,
    pub bytes: u64,
    pub total: Option<u64>,
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

impl GitHubRelease {
    fn asset(&self, name: &str) -> Option<&GitHubAsset> {
        self.assets.iter().find(|a| a.name.eq_ignore_ascii_case(name))
    }
}

#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: u64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct SemVer {
    major: u64,
    minor: u64,
    patch: u64,
    pre: String,
}

impl Ord for SemVer {
    fn cmp(&self, other: &Self) -> Ordering {
        (self.major, self.minor, self.patch)
            .cmp(&(other.major, other.minor, other.patch))
            .then_with(|| match (self.pre.is_empty(), other.pre.is_empty()) {
                (true, true) => Ordering::Equal,
                (true, false) => Ordering::Greater,
                (false, true) => Ordering::Less,
                (false, false) => compare_pre(&self.pre, &other.pre),
            })
    }
}

/// The parts after the `-` one by one, numbers as numbers: `marc.4` is before `marc.10`, and `rc2` before `rc10`
/// (which plain semver, comparing letters, has the other way round).
fn compare_pre(a: &str, b: &str) -> Ordering {
    fn key(part: &str) -> (&str, Option<u64>) {
        let word = part.trim_end_matches(|c: char| c.is_ascii_digit());
        match part[word.len()..].parse() {
            Ok(number) => (word, Some(number)),
            Err(_) => (part, None),
        }
    }
    // A number alone has no word, which sorts it before every part that has one, as semver does.
    a.split('.').map(key).cmp(b.split('.').map(key))
}

impl PartialOrd for SemVer {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

fn parse_semver(raw: &str) -> Option<SemVer> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let (core, pre) = match stripped.split_once('-') {
        Some((c, p)) => (c, p.to_owned()),
        None => (stripped, String::new()),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().unwrap_or("0").parse().ok()?;
    let patch = parts.next().unwrap_or("0").parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some(SemVer {
        major,
        minor,
        patch,
        pre,
    })
}

pub fn is_newer(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(cur), Some(lat)) => lat > cur,
        _ => false,
    }
}

// Read the stamp without running the configured executable. Development
// builds have no unique release ID and must not authorize an automatic repair.
pub(crate) fn installed_build_id(path: &Path) -> Option<String> {
    let file = File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    if !meta.is_file() || meta.len() > MAX_RELEASE_MEMBER {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(MAX_RELEASE_MEMBER + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() as u64 != meta.len() || !bytes.starts_with(b"MZ") {
        return None;
    }
    let mut stamp = None;
    for (offset, _) in bytes.iter().enumerate().filter(|(_, b)| **b == b'T') {
        let Some(id) = bytes[offset..]
            .strip_prefix(b"TEQUILA-BUILD-ID:")
            .and_then(|t| t.get(..28))
        else {
            continue;
        };
        if id[..12].iter().all(u8::is_ascii_hexdigit)
            && id[12] == b'-'
            && id[13..27].iter().all(u8::is_ascii_digit)
            && id[27] == b';'
        {
            if stamp.is_some_and(|previous| previous != id) {
                return None;
            }
            stamp = Some(id);
        }
    }
    Some(std::str::from_utf8(&stamp?[..27]).ok()?.to_owned())
}

fn parse_checksum(contents: &str, filename: &str) -> Option<String> {
    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next().unwrap_or("").trim_start_matches('*');
        if hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
            && (name.eq_ignore_ascii_case(filename)
                || Path::new(name)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.eq_ignore_ascii_case(filename)))
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn allowed_update_url(url: &str) -> bool {
    let Ok(url) = Url::parse(url) else { return false };
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let path = url.path().to_ascii_lowercase();
    let repo = REPO.to_ascii_lowercase();
    match url.host_str() {
        Some("api.github.com") => path == format!("/repos/{repo}/releases/latest"),
        Some("github.com") => path.starts_with(&format!("/{repo}/releases/")),
        Some("objects.githubusercontent.com" | "release-assets.githubusercontent.com") => true,
        _ => false,
    }
}

fn http_client(timeout: Duration) -> Result<Client> {
    Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(timeout)
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() >= 10 || !allowed_update_url(attempt.url().as_str()) {
                attempt.error("Unexpected updater redirect")
            } else {
                attempt.follow()
            }
        }))
        .user_agent(format!("NightShift-Launcher/{CURRENT_VERSION}"))
        .build()
        .context("Creating HTTP client for updater")
}

/// Remove any `.old` / `.new` launcher artifact left behind by a previous self-update.
pub fn cleanup_old_launcher() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let old = append_suffix(&exe, ".old");
    if old.is_file() {
        let _ = fs::remove_file(&old);
    }
    let staged = append_suffix(&exe, ".new");
    if staged.is_file() {
        let _ = fs::remove_file(&staged);
    }
}

/// NightShift: the launcher is `NightShift.exe` since 1.1. One that an updater of 1.0 put under the old name
/// copies itself there once, so that the folder holds the program under its own name too.
pub fn adopt_new_name() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let old = exe
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("tequila-launcher.exe"));
    let named = exe.with_file_name("NightShift.exe");
    if old && !named.exists() {
        let _ = fs::copy(&exe, &named);
    }
}

// Older updaters can only write the original filenames. After their rollback
// journal is settled, promote exactly the reviewed payload, never a user's EXE.
const LEGACY_RUNTIME: [(&str, &str, &str); 3] = [
    ("native/tequila-native.exe", "native/NightShift-Native.exe", "f1c17b16e5b3c01ff66fc3ee31424b689e0d1051faa90104e32004aad741fd2b"),
    ("native/tequila_native.dll", "native/NightShift-Native.dll", "05a1ec2bcf08d57ccc6e57384122f2a2eadb608f89e407c334f3940eed5b65c1"),
    ("tequila.exe", "NightShift-Runtime.exe", "df27a95bfc980d96ce11538bb3aa2fdf7afaeb5041377691b923f76353ac5cc4"),
];

fn plain_file(path: &Path) -> Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(m) => {
            ensure!(m.is_file() && !m.is_symlink(), "Unexpected link or folder at {}", path.display());
            Ok(true)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.into()),
    }
}

fn promote_runtime(root: &Path) -> Result<()> {
    if !root.join("tequila.exe").try_exists()? { return Ok(()); }
    let _lock = install_lock(root)?;
    let folder = root.join("native");
    if folder.try_exists()? {
        let meta = fs::symlink_metadata(&folder)?;
        ensure!(meta.is_dir() && !meta.is_symlink(), "Unexpected native folder");
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            ensure!(meta.file_attributes() & 0x400 == 0, "Native folder is redirected");
        }
    }
    let mut pending = Vec::new();
    for (old, new, hash) in LEGACY_RUNTIME {
        let (src, dest) = (root.join(old), root.join(new));
        if !plain_file(&src)? { continue; }
        if fs::metadata(&src)?.len() > MAX_RELEASE_MEMBER || sha_hex(&fs::read(&src)?) != hash {
            continue;
        }
        let exists = plain_file(&dest)?;
        if exists && (fs::metadata(&dest)?.len() > MAX_RELEASE_MEMBER || sha_hex(&fs::read(&dest)?) != hash) {
            continue;
        }
        pending.push((src, dest, exists));
    }
    // Publish every new name before retiring any old name. A retry after
    // interruption accepts identical files, and never overwrites a conflict.
    for (src, dest, exists) in &pending {
        if !exists {
            let mut tmp = NamedTempFile::new_in(dest.parent().unwrap())?;
            std::io::copy(&mut File::open(src)?, tmp.as_file_mut())?;
            tmp.as_file().sync_all()?;
            tmp.persist_noclobber(dest)?;
        }
    }
    for (src, dest, _) in pending {
        if fs::read(&src)? == fs::read(&dest)? {
            fs::remove_file(src)?;
        }
    }
    Ok(())
}

pub fn adopt_runtime_names() -> Result<()> {
    let exe = std::env::current_exe()?;
    let root = exe.parent().context("Missing launcher folder")?;
    promote_runtime(root)?;
    // Only retire the old launcher when we are running the matching canonical copy.
    let old = root.join("tequila-launcher.exe");
    if exe.file_name().is_some_and(|n| n.eq_ignore_ascii_case("NightShift.exe"))
        && plain_file(&old)? && fs::metadata(&old)?.len() == fs::metadata(&exe)?.len()
        && fs::read(&old)? == fs::read(&exe)?
    {
        let _ = fs::remove_file(old);
    }
    Ok(())
}

fn append_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut os = path.as_os_str().to_os_string();
    os.push(suffix);
    PathBuf::from(os)
}

pub fn check() -> Result<UpdateInfo> {
    check_source(MAIN)
}

fn check_source(source: Source) -> Result<UpdateInfo> {
    let client = http_client(Duration::from_secs(20))?;
    let response = client
        .get(source.api())
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .with_context(|| format!("Checking {} for NightShift updates", source.name))?;
    // Follow /latest without fetching the release HTML or spending another API request.
    check_response(source, response, || {
        client.head(source.latest_page()).send()
    })
}

// Only accept one version segment from the configured repository. Never splice
// arbitrary redirect paths, credentials or query strings into download URLs.
fn github_release_tag<'a>(repo: &str, url: &'a Url) -> Option<&'a str> {
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    let path = url.path().strip_suffix('/').unwrap_or(url.path());
    let (prefix, tag) = path.rsplit_once("/releases/tag/")?;
    if !prefix.strip_prefix('/')?.eq_ignore_ascii_case(repo)
        || !tag
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
        || tag.ends_with('-')
    {
        return None;
    }
    if tag.contains('-') { return None; }
    parse_semver(tag)?;
    Some(tag)
}

// Adapted from VK v0.8.0 / larp-more-better v0.7.0, GPL-3.0-or-later.
// Pin both downloads to the same tag. The normal SHA-256 check is mandatory
// even when the REST API could not supply asset metadata.
fn github_page_info(source: Source, page: Response) -> Result<UpdateInfo> {
    ensure!(
        page.status().is_success(),
        "GitHub releases page returned HTTP {}",
        page.status()
    );
    let tag = github_release_tag(source.repo, page.url())
        .context("GitHub did not redirect to a valid release tag for this repository")?;
    let version = tag.trim_start_matches(['v', 'V']);
    let releases = format!("https://github.com/{}/releases", source.repo);
    Ok(UpdateInfo {
        current_version: CURRENT_VERSION.to_owned(),
        latest_version: version.to_owned(),
        update_available: is_newer(CURRENT_VERSION, version),
        release_name: tag.to_owned(),
        release_url: format!("{releases}/tag/{tag}"),
        notes: String::new(),
        asset_url: Some(format!("{releases}/download/{tag}/{ASSET_NAME}")),
        asset_size: None,
        checksums_url: Some(format!("{releases}/download/{tag}/{CHECKSUMS_NAME}")),
        source: source.name.to_owned(),
    })
}

fn check_response(
    source: Source,
    response: Response,
    latest_page: impl FnOnce() -> reqwest::Result<Response>,
) -> Result<UpdateInfo> {
    let name = source.name;
    let status = response.status();
    if !status.is_success() {
        if matches!(
            status,
            StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS
        ) || response
            .headers()
            .get("x-ratelimit-remaining")
            .is_some_and(|v| v == "0")
        {
            return latest_page()
                .context("Resolving the latest GitHub release")
                .and_then(|page| github_page_info(source, page))
                .map_err(|e| {
                    anyhow!("{name} API returned HTTP {status}. Release fallback failed: {e:#}")
                });
        }
        bail!("{name} returned HTTP {status}");
    }
    let body = response
        .text()
        .with_context(|| format!("Reading the {name} release response"))?;
    let release: GitHubRelease = serde_json::from_str(&body)
        .with_context(|| format!("Parsing the {name} release metadata"))?;
    let tag = &release.tag_name;
    ensure!(!release.draft && !release.prerelease && !tag.contains('-') && parse_semver(tag).is_some(),
        "Expected a stable NightShift release");
    let root = format!("https://github.com/{}/releases", source.repo);
    ensure!(release.html_url.is_empty() || release.html_url == format!("{root}/tag/{tag}"),
        "Unexpected release page");
    for file in [ASSET_NAME, CHECKSUMS_NAME] {
        let asset = release.asset(file).with_context(|| format!("Missing {file}"))?;
        ensure!(asset.browser_download_url == format!("{root}/download/{tag}/{file}"),
            "Unexpected NightShift asset URL for {file}");
    }
    Ok(release_info(source, release, CURRENT_VERSION))
}

fn release_info(source: Source, release: GitHubRelease, current: &str) -> UpdateInfo {
    let latest_version = release
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_owned();
    let asset = release.asset(ASSET_NAME);
    let checksums = release.asset(CHECKSUMS_NAME);
    let update_available = is_newer(current, &latest_version) && asset.is_some();

    UpdateInfo {
        current_version: current.to_owned(),
        latest_version,
        update_available,
        asset_url: asset.map(|a| a.browser_download_url.clone()),
        asset_size: asset.map(|a| a.size),
        checksums_url: checksums.map(|a| a.browser_download_url.clone()),
        release_name: if release.name.trim().is_empty() {
            release.tag_name
        } else {
            release.name
        },
        release_url: if release.html_url.is_empty() {
            source.latest_page()
        } else {
            release.html_url
        },
        notes: release.body,
        source: source.name.to_owned(),
    }
}

fn emit_progress(app: &AppHandle, stage: &str, message: impl Into<String>, bytes: u64, total: Option<u64>) {
    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: stage.to_owned(),
            message: message.into(),
            bytes,
            total,
        },
    );
}

fn verify_release_manifest(bytes: &[u8], signature: &[u8], version: &str) -> Result<()> {
    let key = ring::signature::UnparsedPublicKey::new(
        &ring::signature::RSA_PSS_2048_8192_SHA256,
        include_bytes!("../../../scripts/nightshift-release.der").as_slice(),
    );
    key.verify(bytes, signature).map_err(|_| anyhow!("Invalid NightShift release signature"))?;
    let text = std::str::from_utf8(bytes)?;
    ensure!(text.lines().next() == Some(format!("# NightShift v{version}").as_str()), "Signed release version mismatch");
    Ok(())
}

fn fetch_verified_manifest(client: &Client, url: &str, version: &str) -> Result<String> {
    let read = |target: &str, limit: u64| -> Result<Vec<u8>> {
        ensure!(allowed_update_url(target), "Unexpected release host");
        let mut data = Vec::new();
        client.get(target).send()?.error_for_status()?.take(limit+1).read_to_end(&mut data)?;
        ensure!(data.len() as u64 <= limit, "Release metadata too large");
        Ok(data)
    };
    let sums = read(url, 65536)?;
    let sig = read(&format!("{url}.sig"), 1024).context("Missing NightShift release signature")?;
    verify_release_manifest(&sums, &sig, version)?;
    Ok(String::from_utf8(sums)?)
}

fn download_verified_zip(
    app: &AppHandle,
    client: &Client,
    info: &UpdateInfo,
    dir: &Path,
) -> Result<NamedTempFile> {
    let asset_url = info
        .asset_url
        .as_deref()
        .context("Release is missing NightShift-win64.zip")?;
    ensure!(
        allowed_update_url(asset_url),
        "Refusing download from an unknown host"
    );

    let checksums_url = info
        .checksums_url
        .as_deref()
        .context("Release is missing SHA256SUMS.txt — cannot verify update integrity")?;
    ensure!(
        allowed_update_url(checksums_url),
        "Refusing checksums from an unknown host"
    );

    emit_progress(
        app,
        "checking",
        format!("Fetching checksums for v{}…", info.latest_version),
        0,
        info.asset_size,
    );
    let sums_text = fetch_verified_manifest(client, checksums_url, &info.latest_version)?;
    let expected_hash = parse_checksum(&sums_text, ASSET_NAME)
        .with_context(|| format!("SHA256SUMS.txt did not contain a SHA-256 entry for {ASSET_NAME}"))?;

    emit_progress(
        app,
        "downloading",
        format!("Downloading NightShift v{}…", info.latest_version),
        0,
        info.asset_size,
    );
    let mut response = client
        .get(asset_url)
        .send()
        .context("Downloading NightShift-win64.zip")?;
    ensure!(
        response.status().is_success(),
        "Update download returned HTTP {}",
        response.status()
    );
    let total = response.content_length().or(info.asset_size);
    if let Some(len) = total {
        ensure!(len <= MAX_RELEASE_ZIP, "Update archive exceeds size limit");
    }

    let mut temp = NamedTempFile::new_in(dir)
        .or_else(|_| NamedTempFile::new())
        .context("Creating temporary download file")?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    let mut downloaded = 0u64;
    let mut last_emit = Instant::now();
    loop {
        let n = response
            .read(&mut buffer)
            .context("Reading update archive")?;
        if n == 0 {
            break;
        }
        downloaded += n as u64;
        ensure!(
            downloaded <= MAX_RELEASE_ZIP,
            "Update archive exceeded size limit"
        );
        hasher.update(&buffer[..n]);
        temp.write_all(&buffer[..n])
            .context("Writing update archive")?;
        if last_emit.elapsed() >= Duration::from_millis(100) {
            emit_progress(
                app,
                "downloading",
                format!("Downloading NightShift v{}…", info.latest_version),
                downloaded,
                total,
            );
            last_emit = Instant::now();
        }
    }
    temp.flush().context("Flushing update archive")?;
    temp.as_file_mut().seek(SeekFrom::Start(0))?;

    emit_progress(
        app,
        "verifying",
        "Verifying SHA-256 checksum…",
        downloaded,
        total,
    );
    let actual_hash = format!("{:x}", hasher.finalize());
    ensure!(
        actual_hash.eq_ignore_ascii_case(&expected_hash),
        "SHA-256 mismatch for {ASSET_NAME}: expected {expected_hash}, got {actual_hash}"
    );

    Ok(temp)
}

// Restrict shader-pack extraction to an explicit safe allowlist of current and
// planned plain-text declaration extensions (never a denylist that could miss
// shell-handled formats like .msc/.sct/.msix). apply_archive also requires
// a nonempty, matching DXIL in the same ZIP.
fn update_shader_name(name: &str) -> bool {
    let Some(ext) = crate::pcsetup::shader_extension(name) else {
        return false;
    };
    !name.bytes().any(|b| b.is_ascii_uppercase())
        && matches!(
            ext,
            "dxil"
                | "views"
                | "interface"
                | "cbvs"
                | "srvs"
                | "tsrvs"
                | "tuavs"
                | "uavs"
                | "samplers"
                | "roots"
                | "bindings"
                | "meta"
                | "manifest"
                | "json"
                | "toml"
                | "txt"
                | "cfg"
        )
}

/// Relative path allowed to be extracted from a TEQUILA release archive.
/// Never touches `data/`, `cache/`, runtime DLL folders, `launcher-config.json`, or game files. Of
/// `native/`, only the release's own files: what a start made there from the game (`render.pack` and
/// its like) stays, and `tequila.exe` makes it again where a new version asks for that.
fn allowed_release_entry(raw: &str) -> Option<PathBuf> {
    let normalized = raw.replace('\\', "/");
    let trimmed = normalized.trim_start_matches("./");
    if trimmed.is_empty() || trimmed.ends_with('/') {
        return None;
    }
    let path = Path::new(trimmed);
    let mut clean = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Normal(part) => clean.push(part),
            _ => return None,
        }
    }
    let mut iter = clean.components();
    let first = iter.next()?.as_os_str().to_str()?;
    let second = iter.next();
    match (first, second) {
        (
            "NightShift-Runtime.exe" | "tequila.exe" | "NightShift.exe" | "tequila-launcher.exe" | "LICENSE" | "ATTRIBUTION.md" | "README.md"
            | "CHANGELOG.md",
            None,
        ) => Some(clean),
        ("shader-replace", Some(file)) => {
            let name = file.as_os_str().to_str()?;
            let name = if crate::pcsetup::SHADER_SUBDIRS.contains(&name) {
                iter.next()?.as_os_str().to_str()?
            } else {
                name
            };
            (iter.next().is_none() && update_shader_name(name)).then_some(clean)
        }
        ("scripts" | "licenses" | "docs", Some(_)) => Some(clean),
        ("native", Some(_)) => (crate::native::SHIPPED.contains(&trimmed) || matches!(trimmed, "native/tequila_native.dll" | "native/tequila-native.exe")).then_some(clean),
        _ => None,
    }
}

fn write_atomic_file(dest: &Path, bytes: &[u8]) -> Result<()> {
    let parent = dest
        .parent()
        .context("Missing destination parent directory")?;
    fs::create_dir_all(parent)
        .with_context(|| format!("Creating folder {}", parent.display()))?;
    let mut temp = NamedTempFile::new_in(parent)
        .with_context(|| format!("Creating temp file in {}", parent.display()))?;
    temp.write_all(bytes)
        .with_context(|| format!("Writing {}", dest.display()))?;
    temp.flush()?;
    temp.as_file().sync_all()?;
    match temp.persist(dest) {
        Ok(_) => Ok(()),
        Err(err) => {
            // On Windows `persist` fails if destination is read-only or locked; try explicit replace.
            let file = err.file;
            if dest.exists() {
                fs::remove_file(dest).with_context(|| {
                    format!(
                        "Could not replace {} — close NightShift / the game before updating",
                        dest.display()
                    )
                })?;
            }
            file.persist(dest)
                .map(|_| ())
                .map_err(|e| anyhow!("Replacing {}: {}", dest.display(), e.error))
        }
    }
}

// Keep the previous package until the new launcher actually starts.
// Publish the rollback directory with one rename, before the first live write.
const JOURNAL: &str = ".tequila-rollback";
#[derive(Serialize, Deserialize)]
struct Journal {
    launcher_sha: String,
    // Backups use indices, never paths from the ZIP.
    files: Vec<(PathBuf, Option<String>)>,
}

fn install_lock(root: &Path) -> Result<File> {
    let file = File::options().read(true).write(true).create(true).truncate(false)
        .open(root.join(".tequila-install.lock"))?;
    file.try_lock().context("Another NightShift installation is running")?;
    Ok(file)
}

fn sha_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn plan_rollback(root: &Path, launcher_sha: &str, paths: &[PathBuf]) -> Result<()> {
    let temp = tempfile::Builder::new().prefix(".tequila-backup-").tempdir_in(root)?;
    let mut files = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        ensure!(seen.insert(path.as_os_str().to_ascii_lowercase()), "Duplicate update destination");
        let dest = root.join(path);
        let original = if dest.try_exists()? {
            let bytes = fs::read(&dest)?;
            let mut copy = File::create(temp.path().join(files.len().to_string()))?;
            copy.write_all(&bytes)?;
            copy.sync_all()?;
            Some(format!("{:x}", Sha256::digest(&bytes)))
        } else {
            None
        };
        files.push((path.clone(), original));
    }
    let journal = Journal { launcher_sha: launcher_sha.to_owned(), files };
    let mut manifest = File::create(temp.path().join("index.json"))?;
    serde_json::to_writer(&mut manifest, &journal)?;
    manifest.sync_all()?;
    drop(manifest);
    fs::rename(temp.path(), root.join(JOURNAL))?;
    Ok(())
}

fn recover(root: &Path, launched: Option<&Path>) -> Result<()> {
    let dir = root.join(JOURNAL);
    if !dir.try_exists()? { return Ok(()); }
    let info: Journal = serde_json::from_slice(&fs::read(dir.join("index.json"))?)?;
    let committed = match launched {
        Some(exe) => dir.join("complete").is_file() && format!("{:x}", Sha256::digest(fs::read(exe)?)) == info.launcher_sha,
        None => false,
    };
    if !committed {
        for (i, (path, old)) in info.files.iter().enumerate().rev() {
            let checked = allowed_release_entry(path.to_str().context("Invalid update path")?);
            // The journal also covers nested retired variants and pack markers.
            let retired = path.strip_prefix("shader-replace").is_ok_and(|inner| {
                inner
                    .components()
                    .all(|c| matches!(c, Component::Normal(_)))
                    && inner
                        .file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|name| {
                            name == ".shader-pack-version"
                                || update_shader_name(&name.to_ascii_lowercase())
                        })
            });
            ensure!(
                (checked.as_ref() == Some(path) || retired)
                    && path != Path::new("tequila-launcher.exe")
                    && path != Path::new("NightShift.exe"),
                "Unexpected rollback destination"
            );
            let dest = root.join(path);
            if let Some(expected) = old {
                let bytes = fs::read(dir.join(i.to_string()))?;
                ensure!(&format!("{:x}", Sha256::digest(&bytes)) == expected, "Damaged update backup");
                if fs::read(&dest).ok().as_ref() != Some(&bytes) {
                    write_atomic_file(&dest, &bytes)?;
                }
            } else if dest.try_exists()? {
                fs::remove_file(dest)?;
            }
        }
    }
    // A second interruption during cleanup can only leave an inert temp dir.
    let retired = tempfile::Builder::new().prefix(".tequila-done-").tempdir_in(root)?;
    fs::rename(dir, retired.path().join("completed"))?;
    Ok(())
}

pub fn recover_installation() -> Result<()> {
    let exe = std::env::current_exe()?;
    let root = exe.parent().context("Missing install directory")?;
    if root.join(JOURNAL).try_exists()? {
        let _lock = install_lock(root)?;
        recover(root, Some(&exe)).context("Restoring an interrupted NightShift update")?;
    }
    Ok(())
}
fn self_replace_executable(current_exe: &Path, new_bytes: &[u8]) -> Result<()> {
    let parent = current_exe
        .parent()
        .context("Current launcher path has no parent directory")?;
    let staged = append_suffix(current_exe, ".new");
    let backup = append_suffix(current_exe, ".old");

    {
        let mut f = File::create(&staged)
            .with_context(|| format!("Staging {}", staged.display()))?;
        f.write_all(new_bytes)
            .with_context(|| format!("Writing {}", staged.display()))?;
        f.sync_all()?;
    }

    if backup.exists() {
        let _ = fs::remove_file(&backup);
    }

    // Windows allows renaming a running executable on the same volume.
    fs::rename(current_exe, &backup).with_context(|| {
        format!(
            "Backing up running launcher in {} before replacement",
            parent.display()
        )
    })?;

    if let Err(err) = fs::rename(&staged, current_exe) {
        let _ = fs::rename(&backup, current_exe);
        let _ = fs::remove_file(&staged);
        return Err(err).with_context(|| format!("Installing updated {}", current_exe.display()));
    }

    Ok(())
}

// Walk only the packaged trees. Retired shaders use the same rollback
// journal as overwritten files. Never follow a symlink or junction.
fn collect_retired_shaders(
    root: &Path,
    relative: &Path,
    incoming: &std::collections::HashSet<std::ffi::OsString>,
    destinations: &mut Vec<PathBuf>,
) -> Result<()> {
    let dir = root.join("shader-replace").join(relative);
    let metadata = match fs::symlink_metadata(&dir) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        result => result?,
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        ensure!(
            metadata.file_attributes() & 0x400 == 0,
            "Linked shader directory {}",
            dir.display()
        );
    }
    ensure!(
        metadata.is_dir(),
        "Invalid shader directory {}",
        dir.display()
    );
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let rel = relative.join(&name);
        let kind = entry.file_type()?;
        if (relative.as_os_str().is_empty()
            && crate::pcsetup::SHADER_SUBDIRS
                .iter()
                .any(|d| name.eq_ignore_ascii_case(d)))
            || (!relative.as_os_str().is_empty() && kind.is_dir())
        {
            collect_retired_shaders(root, &rel, incoming, destinations)?;
        } else if kind.is_file()
            && name.to_str().is_some_and(|n| {
                update_shader_name(&n.to_ascii_lowercase()) || n == ".shader-pack-version"
            })
            && !incoming.contains(&rel.as_os_str().to_ascii_lowercase())
        {
            destinations.push(Path::new("shader-replace").join(rel));
        }
    }
    Ok(())
}

/// Extract validated payload entries from `archive_file` into `install_dir`.
/// Returns any new `tequila-launcher.exe` bytes separately so the caller can perform
/// self-replacement only after every non-launcher file (including `tequila.exe`) succeeds.
fn apply_archive(archive_file: File, install_dir: &Path) -> Result<(Option<Vec<u8>>, bool)> {
    ensure!(!install_dir.join(JOURNAL).try_exists()?, "Restart NightShift to recover the previous update");
    let mut archive = ZipArchive::new(archive_file).context("Opening downloaded ZIP archive")?;
    let mut entries: Vec<(PathBuf, Vec<u8>)> = Vec::new();
    let mut launcher_bytes: Option<Vec<u8>> = None;
    let mut installed_tequila_exe = false;

    for i in 0..archive.len() {
        let mut member = archive.by_index(i).context("Reading ZIP entry")?;
        if member.is_dir() {
            continue;
        }
        let Some(rel) = allowed_release_entry(member.name()) else {
            // 0.5.1: a later release's new shader-replace/ folder is skipped, never the whole
            // update: 0.4.3 refused 0.5.0 that way for shader-replace/raw/. Nothing outside the
            // allow-list is written either way.
            if member.name().replace('\\', "/").trim_start_matches("./").starts_with("shader-replace/") {
                eprintln!("updater: skipping shader pack entry {} this launcher does not know", member.name());
            }
            continue;
        };
        ensure!(
            member.size() <= MAX_RELEASE_MEMBER,
            "Archive member {} exceeds size limit",
            rel.display()
        );
        let mut bytes = Vec::with_capacity(member.size().min(MAX_RELEASE_MEMBER) as usize);
        member
            .by_ref()
            .take(MAX_RELEASE_MEMBER + 1)
            .read_to_end(&mut bytes)
            .with_context(|| format!("Extracting {}", rel.display()))?;
        ensure!(
            bytes.len() as u64 <= MAX_RELEASE_MEMBER,
            "Archive member {} exceeded size limit",
            rel.display()
        );
        // NightShift: the launcher comes under its name and, for launchers of 1.0, under the old one. Both are the
        // same program, and neither is written here: the running one is replaced on its own, below.
        if rel == Path::new("NightShift.exe") || rel == Path::new("tequila-launcher.exe") {
            launcher_bytes = Some(bytes);
        } else {
            if rel == Path::new("NightShift-Runtime.exe") || rel == Path::new("tequila.exe") {
                installed_tequila_exe = true;
            }
            entries.push((rel, bytes));
        }
    }

    ensure!(
        !entries.is_empty() || launcher_bytes.is_some(),
        "Downloaded release archive contained no NightShift files"
    );

    // Replace tequila.exe first so if an external game process holds a lock we abort cleanly
    // before touching shader-replace/ or the launcher executable.
    // The native version's files come next, for the same reason.
    entries.sort_by_key(|(rel, _)| match rel {
        rel if rel == Path::new("NightShift-Runtime.exe") || rel == Path::new("tequila.exe") => 0,
        rel if rel.starts_with(crate::native::FOLDER) => 1,
        _ => 2,
    });

    // Track shipped shader-replace/ files so retired .dxil/.views files left over from
    // older releases are pruned once the new release is written.
    let mut new_shader_files = std::collections::HashSet::new();
    let mut destinations = Vec::new();
    for (rel, bytes) in &entries {
        destinations.push(rel.clone());
        if let Ok(inner) = rel.strip_prefix("shader-replace") {
            ensure!(!bytes.is_empty(), "Empty shader file {}", inner.display());
            new_shader_files.insert(inner.as_os_str().to_ascii_lowercase());
        }
    }
    let retained = destinations.len();
    if !new_shader_files.is_empty() {
        for name in &new_shader_files {
            let dxil = Path::new(name).file_name().context("Missing shader name")?;
            ensure!(
                new_shader_files.contains(Path::new(dxil).with_extension("dxil").as_os_str()),
                "Orphaned shader file {}",
                Path::new(name).display()
            );
        }
        collect_retired_shaders(
            install_dir,
            Path::new(""),
            &new_shader_files,
            &mut destinations,
        )?;
    }

    // The journal names the launcher that must start for the update to count: the new
    // one, or the running one when the archive carries none.
    let launcher_sha = match &launcher_bytes {
        Some(bytes) => sha_hex(bytes),
        None => sha_hex(&fs::read(std::env::current_exe()?)?),
    };
    plan_rollback(install_dir, &launcher_sha, &destinations)?;
    for (rel, bytes) in entries {
        write_atomic_file(&install_dir.join(rel), &bytes)?;
    }
    for rel in &destinations[retained..] {
        fs::remove_file(install_dir.join(rel))?;
    }
    File::create(install_dir.join(JOURNAL).join("complete"))?.sync_all()?;
    Ok((launcher_bytes, installed_tequila_exe))
}

/// Download, SHA-256 verify, extract, self-replace, and relaunch NightShift from the release [`check`] offers.
pub fn install_and_restart(
    app: &AppHandle,
    base: &Path,
    core_exe: &Path,
) -> Result<UpdateInfo> {
    let info = check()?;
    if !info.update_available {
        bail!("NightShift v{} is already up to date", info.current_version);
    }

    let current_exe = std::env::current_exe().context("Locating current launcher executable")?;
    let install_dir = if !core_exe.as_os_str().is_empty() {
        core_exe
            .parent()
            .map(Path::to_owned)
            .or_else(|| current_exe.parent().map(Path::to_owned))
            .context("Could not determine NightShift install directory")?
    } else {
        current_exe
            .parent()
            .map(Path::to_owned)
            .context("Could not determine NightShift install directory")?
    };

    let client = http_client(Duration::from_secs(300))?;
    let temp = download_verified_zip(app, &client, &info, &install_dir)?;

    emit_progress(
        app,
        "installing",
        format!("Installing NightShift v{}…", info.latest_version),
        0,
        None,
    );
    let archive_file = temp.reopen().context("Reopening downloaded update archive")?;
    let lock = install_lock(&install_dir)?;
    ensure!(!install_dir.join(JOURNAL).try_exists()?, "Restart to finish the previous update");
    let applied = apply_archive(archive_file, &install_dir).and_then(|(launcher_bytes, installed)| {
        if let Some(new_launcher) = &launcher_bytes {
            self_replace_executable(&current_exe, new_launcher)?;
        }
        Ok((launcher_bytes, installed))
    });
    let (launcher_bytes, installed_tequila_exe) = match applied {
        Ok(done) => done,
        Err(error) => {
            recover(&install_dir, None).context("Update failed and recovery needs a restart")?;
            return Err(error);
        }
    };
    drop(temp);
    drop(lock);

    if installed_tequila_exe {
        if let Ok(mut cfg) = Config::load(base) {
            if crate::config::migrate_core_exe(&mut cfg.paths, Some(&install_dir)) {
                let _ = cfg.save(base);
            }
        }
    }

    let mut relaunch_target = current_exe.clone();
    if let Some(new_launcher) = launcher_bytes {
        let canonical_launcher = install_dir.join("NightShift.exe");
        if canonical_launcher != current_exe && write_atomic_file(&canonical_launcher, &new_launcher).is_ok() {
            relaunch_target = canonical_launcher;
        }
        // NightShift: where the launcher still lies under its old name, it is kept in step, so that an old
        // shortcut opens this version too.
        let old_name = install_dir.join("tequila-launcher.exe");
        if old_name != current_exe && old_name.is_file() {
            let _ = write_atomic_file(&old_name, &new_launcher);
        }
    }

    emit_progress(
        app,
        "restarting",
        format!("Updated to v{} — restarting NightShift…", info.latest_version),
        0,
        None,
    );

    process::command(&relaunch_target)
        .spawn()
        .with_context(|| format!("Relaunching {}", relaunch_target.display()))?;
    app.exit(0);
    Ok(info)
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::ResponseBuilderExt;
    use tauri::http;
    use zip::write::SimpleFileOptions;


    #[test]
    fn old_and_new_downloads_have_separate_checksums() {
        let a = "a".repeat(64);
        let b = "b".repeat(64);
        let sums = format!("{a}  tequila-win64.zip\n{b}  NightShift-win64.zip\n");
        assert_eq!(parse_checksum(&sums, ASSET_NAME).unwrap(), b);
        assert_eq!(parse_checksum(&sums, "tequila-win64.zip").unwrap(), a);
        let mut data = release(MAIN, "v3.0.0");
        let assets = data["assets"].as_array_mut().unwrap();
        let mut old = assets[0].clone();
        old["name"] = "tequila-win64.zip".into();
        old["browser_download_url"] = format!("https://github.com/{REPO}/releases/download/v3.0.0/tequila-win64.zip").into();
        assets.insert(0, old);
        let info = release_info(MAIN, serde_json::from_value(data).unwrap(), "2.1.2");
        assert!(info.update_available && info.asset_url.unwrap().ends_with("/NightShift-win64.zip"));
    }

    #[test]
    #[ignore = "needs the signed package"]
    fn signed_archive_and_tamper_checks() {
        let dir = PathBuf::from(std::env::var_os("NIGHTSHIFT_RELEASE_DIR").unwrap());
        let mut sums = fs::read(dir.join(CHECKSUMS_NAME)).unwrap();
        let sig = fs::read(dir.join("SHA256SUMS.txt.sig")).unwrap();
        verify_release_manifest(&sums, &sig, CURRENT_VERSION).unwrap();
        assert!(verify_release_manifest(&sums, &sig, "0.0.0").is_err());
        assert!(verify_release_manifest(&sums, &[], CURRENT_VERSION).is_err());
        sums[0] ^= 1;
        assert!(verify_release_manifest(&sums, &sig, CURRENT_VERSION).is_err());
    }

    #[test]
    #[ignore = "needs the published signed release"]
    fn live_signed_manifest() {
        let info = check().unwrap();
        let client = http_client(Duration::from_secs(25)).unwrap();
        let text = fetch_verified_manifest(&client, &info.checksums_url.unwrap(), &info.latest_version).unwrap();
        assert!(parse_checksum(&text, ASSET_NAME).is_some());
    }

    #[test]
    fn v4_offer_uses_branded_zip_and_does_not_repeat() {
        let data = release(MAIN, "v4.0.0");
        for current in ["3.0.0", "4.0.0"] {
            let info = release_info(MAIN, serde_json::from_value(data.clone()).unwrap(), current);
            assert_eq!(info.update_available, current == "3.0.0");
            assert!(info.asset_url.unwrap().ends_with("/NightShift-win64.zip"));
            assert!(info.checksums_url.unwrap().ends_with("/SHA256SUMS.txt"));
        }
    }

    #[test]
    fn migration_preserves_unknown_files() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        fs::write(root.join("tequila.exe"), b"custom runtime").unwrap();
        fs::write(root.join("NightShift-Runtime.exe"), b"custom build").unwrap();
        promote_runtime(root).unwrap();
        assert_eq!(fs::read(root.join("tequila.exe")).unwrap(), b"custom runtime");
        assert_eq!(fs::read(root.join("NightShift-Runtime.exe")).unwrap(), b"custom build");
    }

    #[test]
    #[ignore = "needs both built release archives"]
    fn upgrade_legacy_then_apply_branded_archive() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let dir = PathBuf::from(std::env::var_os("NIGHTSHIFT_RELEASE_DIR").unwrap());
        let sums = fs::read_to_string(dir.join(CHECKSUMS_NAME)).unwrap();
        let mine = ["cache/shaders/test.bin", "cache/pipelines/test.bin", "native/render.pack",
            "native/render.pipelines", "native/tequila.exe", "mods/UiKit.dll", "plugins/Kerosene.asi",
            "plugins/EnhancedTriggers.ini", "packages/atm_mod/vise.mod.json", "scripts/dirty_work.luau",
            "ModLibrary/state.json", "ViceHook.dll", "xinput1_4.dll", "vise.ini", "data/settings.ini", "bindings.ini"];
        for name in mine {
            fs::create_dir_all(root.join(name).parent().unwrap()).unwrap();
            fs::write(root.join(name), name).unwrap();
        }
        let mut config = Config::default();
        config.paths.larp_exe = root.join("tequila.exe");
        config.paths.cache_dir = root.join("cache");
        config.launch.ds_speaker = "police".into();
        config.launch.ds_haptics = true;
        config.save(root).unwrap();
        let mut expected = config.clone();
        expected.paths.larp_exe = root.join("NightShift-Runtime.exe");
        for archive in ["tequila-win64.zip", ASSET_NAME] {
            let path = dir.join(archive);
            assert_eq!(parse_checksum(&sums, archive).unwrap(), sha_hex(&fs::read(&path).unwrap()));
            let (bytes, installed) = apply_archive(File::open(path).unwrap(), root).unwrap();
            let launcher = root.join("NightShift.exe");
            assert!(installed);
            fs::write(&launcher, bytes.unwrap()).unwrap();
            recover(root, Some(&launcher)).unwrap();
            promote_runtime(root).unwrap();
            promote_runtime(root).unwrap();
            for (old, new, hash) in LEGACY_RUNTIME {
                assert!(!root.join(old).exists());
                assert_eq!(sha_hex(&fs::read(root.join(new)).unwrap()), hash);
            }
            crate::config::migrate_core_exe(&mut config.paths, Some(root));
            assert_eq!(serde_json::to_value(&config).unwrap(), serde_json::to_value(&expected).unwrap());
            for name in mine { assert_eq!(fs::read(root.join(name)).unwrap(), name.as_bytes()); }
        }
    }

    #[test]
    fn shader_variant_folders_are_allowed() {
        for sub in ["nvidia-od", "raw"] {
            let entry = format!("shader-replace/{sub}/0123456789abcdef.compute.dxil");
            assert!(allowed_release_entry(&entry).is_some(), "{entry}");
        }
        assert!(allowed_release_entry("shader-replace/other/0123456789abcdef.compute.dxil").is_none());
        assert!(allowed_release_entry("shader-replace/raw/x/0123456789abcdef.compute.dxil").is_none());
    }
    #[test]
    fn latest_redirect_extracts_the_original_version_segment() {
        for (suffix, tag) in [
            ("v0.4.4", "v0.4.4"),
            ("V1.2.3/", "V1.2.3"),
            ("1.2.3?ref=latest#notes", "1.2.3"),
        ] {
            let url = Url::parse(&format!(
                "https://github.com/Owner/Port/releases/tag/{suffix}"
            ))
            .unwrap();
            assert_eq!(github_release_tag("owner/port", &url), Some(tag));
        }
    }

    #[test]
    fn latest_redirect_rejects_wrong_origin_repo_and_unsafe_tags() {
        for raw in [
            "http://github.com/o/p/releases/tag/v1",
            "https://github.com.evil.example/o/p/releases/tag/v1",
            "https://evil@github.com/o/p/releases/tag/v1",
            "https://github.com:8443/o/p/releases/tag/v1",
            "https://github.com/other/p/releases/tag/v1",
            "https://github.com/o/p2/releases/tag/v1",
            "https://github.com/o/p/releases/latest",
            "https://github.com/o/p/releases/tag/",
            "https://github.com/o/p/releases/tag/nightly",
            "https://github.com/o/p/releases/tag/v1.2.3-/file",
            "https://github.com/o/p/releases/tag/v1.2.3-rc%2Ffile",
            "https://github.com/o/p/releases/tag/v1.2.3-rc%5Cfile",
            "https://github.com/o/p/releases/tag/v1.2.3-",
        ] {
            assert_eq!(
                github_release_tag("o/p", &Url::parse(raw).unwrap()),
                None,
                "{raw}"
            );
        }
    }

    fn page_response(status: u16, path: &str) -> Response {
        http::Response::builder()
            .status(status)
            .url(Url::parse(&format!("https://github.com/{REPO}/releases/{path}")).unwrap())
            .body("")
            .unwrap()
            .into()
    }

    #[test]
    fn github_rate_limit_pins_both_downloads_to_the_redirect_tag() {
        for status in [403, 429, 503] {
            let mut api = http::Response::builder().status(status);
            if status == 503 {
                api = api.header("x-ratelimit-remaining", "0");
            }
            let info = check_response(MAIN, api.body("limited").unwrap().into(), || {
                Ok(page_response(200, "tag/v99.1.2?ref=latest"))
            })
            .unwrap();
            let base = format!("https://github.com/{REPO}/releases");
            assert!(info.update_available);
            assert_eq!(info.latest_version, "99.1.2");
            assert_eq!(info.release_name, "v99.1.2");
            assert_eq!(info.release_url, format!("{base}/tag/v99.1.2"));
            assert_eq!(
                info.asset_url.unwrap(),
                format!("{base}/download/v99.1.2/NightShift-win64.zip")
            );
            assert_eq!(
                info.checksums_url.unwrap(),
                format!("{base}/download/v99.1.2/SHA256SUMS.txt")
            );
            assert_eq!(info.asset_size, None);
            assert_eq!(info.source, MAIN.name);
        }
        for version in ["0.0.0", CURRENT_VERSION] {
            let page = page_response(200, &format!("tag/v{version}"));
            assert!(!github_page_info(MAIN, page).unwrap().update_available);
        }
    }

    #[test]
    fn github_fallback_reports_both_failures() {
        for (page, expected) in [
            (page_response(404, "tag/v1"), "404"),
            (page_response(200, "latest"), "valid release tag"),
        ] {
            let api = http::Response::builder().status(403).body("").unwrap();
            let err = check_response(MAIN, api.into(), || Ok(page)).unwrap_err();
            let message = err.to_string();
            assert!(
                message.contains("403") && message.contains(expected),
                "{message}"
            );
        }
    }

    #[test]
    fn github_preserves_successful_metadata_and_unrelated_errors() {
        let no_page = || panic!("unexpected release fallback");
        let mut metadata = release(MAIN, "v99.1.2");
        metadata["body"] = "notes".into();
        let body = metadata.to_string();
        // The final request in the quota is still a successful API response.
        let api = http::Response::builder()
            .header("x-ratelimit-remaining", "0")
            .body(body)
            .unwrap();
        let info = check_response(MAIN, api.into(), no_page).unwrap();
        assert_eq!(info.notes, "notes");
        assert_eq!(info.asset_size, Some(42));
        assert!(info.asset_url.as_deref().is_some_and(allowed_update_url));
        assert!(info.checksums_url.as_deref().is_some_and(allowed_update_url));
        for status in [200, 401, 404, 500, 503] {
            let api = http::Response::builder()
                .status(status)
                .body("invalid")
                .unwrap();
            assert!(check_response(MAIN, api.into(), no_page).is_err());
        }
    }

    #[test]
    fn semver_ordering_handles_v_prefix_and_prereleases() {
        assert!(is_newer("0.1.1", "0.2.0"));
        assert!(is_newer("0.1.1", "v0.2.0"));
        assert!(is_newer("0.2.9", "0.2.10"));
        assert!(is_newer("0.7.2-marc.9", "0.7.2-marc.10"));
        assert!(is_newer("0.7.2-marc.10", "0.7.2"));
        assert!(is_newer("0.2.0-beta.1", "0.2.0"));
        assert!(!is_newer("0.2.0", "0.2.0"));
        assert!(!is_newer("0.2.0", "0.1.9"));
        assert!(!is_newer("0.2.0", "0.2.0-rc.1"));
        assert!(!is_newer("0.2.0", "not-a-version"));
    }

    #[test]
    fn release_candidates_are_ordered_by_number_with_and_without_a_dot() {
        let order = [
            "0.8.0", "0.8.1-1", "0.8.1-beta9", "0.8.1-rc", "0.8.1-rc.1", "0.8.1-rc.9", "0.8.1-rc.10", "0.8.1-rc1",
            "0.8.1-rc1.1", "0.8.1-rc2", "0.8.1-rc3", "0.8.1-rc10", "0.8.1", "0.8.2-rc1",
        ];
        for (i, a) in order.iter().enumerate() {
            for (j, b) in order.iter().enumerate() {
                assert_eq!(is_newer(a, b), i < j, "{a} -> {b}");
            }
        }
    }

    fn release(source: Source, tag: &str) -> serde_json::Value {
        let file = |name| serde_json::json!({
            "name": name, "size": 42,
            "browser_download_url": format!("https://github.com/{}/releases/download/{tag}/{name}", source.repo),
        });
        serde_json::json!({
            "tag_name": tag, "draft": false, "prerelease": tag.contains('-'), "assets": [file(ASSET_NAME), file(CHECKSUMS_NAME)],
        })
    }

    #[test]
    fn only_stable_nightshift_releases_with_both_assets_are_accepted() {
        assert_eq!(MAIN.api(), "https://api.github.com/repos/mvy24v6rz8-source/NightShift/releases/latest");
        let check = |data: serde_json::Value| {
            let api = http::Response::builder().body(data.to_string()).unwrap();
            check_response(MAIN, api.into(), || panic!("unexpected fallback"))
        };
        let valid = release(MAIN, "v99.0.0");
        assert!(check(valid.clone()).unwrap().update_available);
        for field in ["draft", "prerelease"] {
            let mut bad = valid.clone();
            bad[field] = true.into();
            assert!(check(bad).is_err());
        }
        for index in [0usize, 1] {
            let mut bad = valid.clone();
            bad["assets"][index]["browser_download_url"] = "https://github.com/other/project/releases/download/v99/file".into();
            assert!(check(bad).is_err());
            let mut bad = valid.clone();
            bad["assets"].as_array_mut().unwrap().remove(index);
            assert!(check(bad).is_err());
        }
        assert!(check(release(MAIN, "v99.0.0-rc1")).is_err());
        assert!(github_page_info(MAIN, page_response(200, "tag/v99.0.0-rc1")).is_err());
        let foreign = Url::parse("https://github.com/other/project/releases/tag/v99.0.0").unwrap();
        assert!(github_release_tag(REPO, &foreign).is_none());
    }

    // Run the exact updater replacement/launch path in a disposable directory.
    // A child running from the installed name replaces its own mapped image,
    // then launches the new one to process the committed journal.
    #[test]
    #[cfg(windows)]
    fn live_self_replace_and_relaunch() {
        const NAME: &str = "updater::tests::live_self_replace_and_relaunch";
        let exe = std::env::current_exe().unwrap();
        if exe.file_name().is_some_and(|n| n == "NightShift.exe")
            && exe.parent().unwrap().file_name().is_some_and(|n| n.to_string_lossy().starts_with("tequila-test-"))
        {
            let root = exe.parent().unwrap();
            if root.join(JOURNAL).exists() {
                recover_installation().unwrap();
                assert!(!root.join(JOURNAL).exists());
                assert_eq!(fs::read(root.join("NightShift-Runtime.exe")).unwrap(), b"new core");
                fs::write(root.join("restarted"), b"ok").unwrap();
                return;
            }
            let mut bytes = fs::read(&exe).unwrap();
            // Harmless PE overlay distinguishes the two process images.
            bytes.extend_from_slice(b"TEQUILA test fixture");
            let lock = install_lock(root).unwrap();
            plan_rollback(root, &sha_hex(&bytes), &[PathBuf::from("NightShift-Runtime.exe")]).unwrap();
            write_atomic_file(&root.join("NightShift-Runtime.exe"), b"new core").unwrap();
            fs::write(root.join(JOURNAL).join("complete"), b"").unwrap();
            self_replace_executable(&exe, &bytes).unwrap();
            drop(lock);
            assert!(process::command(&exe).args(["--exact", NAME]).status().unwrap().success());
            return;
        }
        let temp = tempfile::Builder::new().prefix("tequila-test-").tempdir().unwrap();
        let target = temp.path().join("NightShift.exe");
        fs::copy(exe, &target).unwrap();
        fs::write(temp.path().join("NightShift-Runtime.exe"), b"old core").unwrap();
        assert!(process::command(&target).args(["--exact", NAME]).status().unwrap().success());
        assert_eq!(fs::read(temp.path().join("restarted")).unwrap(), b"ok");
        assert!(append_suffix(&target, ".old").is_file());
    }

    #[test]
    fn recovery_is_repeatable_and_keeps_the_active_release_coherent() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let core = root.join("tequila.exe");
        let launcher = root.join("tequila-launcher.exe");
        let added = root.join("README.md");
        fs::write(&core, b"original").unwrap();
        fs::write(&launcher, b"old launcher").unwrap();
        let paths = vec![PathBuf::from("tequila.exe"), PathBuf::from("README.md")];
        plan_rollback(root, &sha_hex(b"next"), &paths).unwrap();
        fs::write(&core, b"incomplete").unwrap();
        fs::write(&added, b"partial").unwrap();
        recover(root, Some(&launcher)).unwrap();
        recover(root, Some(&launcher)).unwrap();
        assert_eq!(fs::read(&core).unwrap(), b"original");
        assert!(!added.exists());
        plan_rollback(root, &sha_hex(b"next"), &paths).unwrap();
        fs::write(&core, b"complete").unwrap();
        fs::write(root.join(JOURNAL).join("complete"), b"").unwrap();
        fs::write(&launcher, b"next").unwrap();
        recover(root, Some(&launcher)).unwrap();
        assert_eq!(fs::read(&core).unwrap(), b"complete");
        assert!(!root.join(JOURNAL).exists());
        let _lock = install_lock(root).unwrap();
        assert!(install_lock(root).is_err());
    }

    #[test]
    fn parses_sha256sums_lines() {
        let hash = "6d8e088e9e26c112fccf49f4655b974637f537947412da59fe8942ec71a720ae";
        let text = format!("# release sums\n{hash}  NightShift-win64.zip\n");
        assert_eq!(parse_checksum(&text, ASSET_NAME).as_deref(), Some(hash));
        let star = format!("{} *dist/NightShift-win64.zip\n", hash.to_uppercase());
        assert_eq!(parse_checksum(&star, ASSET_NAME).as_deref(), Some(hash));
        assert_eq!(parse_checksum("badhash  NightShift-win64.zip", ASSET_NAME), None);
    }

    #[test]
    fn release_stamps_reject_mixed_or_development_binaries() {
        let temp = tempfile::tempdir().unwrap();
        let exe = temp.path().join("tequila.exe");
        let id = "123456abcdef-20261216000000";
        fs::write(&exe, format!("MZ...TEQUILA-BUILD-ID:{id};")).unwrap();
        assert_eq!(installed_build_id(&exe).as_deref(), Some(id));
        fs::write(
            &exe,
            format!("MZ...TEQUILA-BUILD-ID:{id};TEQUILA-BUILD-ID:000000abcdef-20261216000000;"),
        )
        .unwrap();
        assert_eq!(installed_build_id(&exe), None);
        fs::write(&exe, "MZ...TEQUILA-BUILD-ID:0.2.0-dev;").unwrap();
        assert_eq!(installed_build_id(&exe), None);
    }

    #[test]
    fn orphaned_sidecars_abort_before_the_update_is_published() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        fs::write(root.join("tequila.exe"), b"original").unwrap();
        let zip = root.join("partial.zip");
        let mut archive = zip::ZipWriter::new(File::create(&zip).unwrap());
        archive
            .start_file("tequila.exe", SimpleFileOptions::default())
            .unwrap();
        archive.write_all(b"replacement").unwrap();
        archive
            .start_file(
                "shader-replace/0123456789abcdef.compute.tuavs",
                SimpleFileOptions::default(),
            )
            .unwrap();
        archive.write_all(b"declaration").unwrap();
        drop(archive.finish().unwrap());
        let error = apply_archive(File::open(zip).unwrap(), root).unwrap_err();
        assert!(error.to_string().contains("Orphaned shader file"));
        assert_eq!(fs::read(root.join("tequila.exe")).unwrap(), b"original");
        assert!(!root.join(JOURNAL).exists());
    }

    #[test]
    fn shader_update_prunes_retired_variants_and_rolls_back_all_changes() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let dir = root.join("shader-replace");
        fs::create_dir_all(dir.join("nvidia-od/old")).unwrap();
        let stale = [
            "123456789abcdef0.compute.cbvs",
            "nvidia-od/123456789abcdef0.compute.dxil",
            "nvidia-od/old/123456789abcdef0.compute.views",
            ".shader-pack-version",
        ];
        for name in stale {
            fs::write(dir.join(name), b"old").unwrap();
        }
        fs::write(dir.join("notes.txt"), b"keep").unwrap();
        let zip = root.join("release.zip");
        let mut archive = zip::ZipWriter::new(File::create(&zip).unwrap());
        let stem = "191ecaed66eea3b1.compute";
        for ext in [
            "dxil",
            "cbvs",
            "srvs",
            "tsrvs",
            "tuavs",
            "views",
            "interface",
        ] {
            archive
                .start_file(
                    format!("shader-replace/{stem}.{ext}"),
                    SimpleFileOptions::default(),
                )
                .unwrap();
            archive.write_all(b"new").unwrap();
        }
        archive
            .start_file(
                format!("shader-replace/nvidia-od/{stem}.dxil"),
                SimpleFileOptions::default(),
            )
            .unwrap();
        archive.write_all(b"variant").unwrap();
        drop(archive.finish().unwrap());
        apply_archive(File::open(zip).unwrap(), root).unwrap();
        for name in stale {
            assert!(!dir.join(name).exists());
        }
        assert_eq!(fs::read(dir.join("notes.txt")).unwrap(), b"keep");
        assert_eq!(
            fs::read(dir.join(format!("nvidia-od/{stem}.dxil"))).unwrap(),
            b"variant"
        );
        recover(root, None).unwrap();
        for name in stale {
            assert_eq!(fs::read(dir.join(name)).unwrap(), b"old");
        }
        assert!(!dir.join(format!("nvidia-od/{stem}.dxil")).exists());
    }

    /// A package as scripts/build-release.ps1 made it, over an older install: everything in it arrives, what it no longer
    /// has goes, and what is the player's stays. TEQUILA_TEST_ZIP names the package.
    #[test]
    #[ignore = "needs a built package"]
    fn a_built_package_updates_an_older_install() {
        let zip = std::env::var_os("TEQUILA_TEST_ZIP").expect("TEQUILA_TEST_ZIP");
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let put = |name: &str, bytes: &[u8]| {
            fs::create_dir_all(root.join(name).parent().unwrap()).unwrap();
            fs::write(root.join(name), bytes).unwrap();
        };
        let mine = ["cache/shaders/test.bin", "cache/pipelines/test.bin", "native/render.pack", "native/render.pack.from", "native/tequila.exe", "native/prepared.txt", "mods/some.dll", "dlss/nvngx_dlss.dll", "ultrawide/uw-options.ini", "bindings.ini"];
        // Use a synthetic ID. The old test ID is part of the current pack.
        let retired = ["dxil", "cbvs", "srvs", "tsrvs"].map(|ext| format!("shader-replace/0123456789abcdef.pixel.{ext}"));
        let shipped = crate::native::SHIPPED;
        for name in mine.into_iter().chain(retired.iter().map(String::as_str)).chain(shipped).chain(["NightShift-Runtime.exe"]) {
            put(name, b"old");
        }
        let (launcher, installed) = apply_archive(File::open(&zip).unwrap(), root).unwrap();
        assert!(installed && launcher.is_some_and(|bytes| bytes.starts_with(b"MZ")));
        let mut archive = ZipArchive::new(File::open(&zip).unwrap()).unwrap();
        let (mut arrived, mut left_out) = (0, Vec::new());
        for i in 0..archive.len() {
            let mut member = archive.by_index(i).unwrap();
            let (name, mut bytes) = (member.name().to_owned(), Vec::new());
            member.read_to_end(&mut bytes).unwrap();
            if fs::read(root.join(&name)).is_ok_and(|there| there == bytes) { arrived += 1 } else { left_out.push(name) }
        }
        left_out.sort();
        assert_eq!(left_out, ["NightShift.exe"], "the launcher is replaced separately");
        assert!(arrived > 400, "{arrived}");
        assert!(retired.iter().all(|name| !root.join(name).exists()));
        assert!(mine.iter().all(|name| fs::read(root.join(name)).unwrap() == b"old"));
        recover(root, None).unwrap();
        assert!(retired.iter().all(|name| fs::read(root.join(name)).unwrap() == b"old"));
        assert!(shipped.iter().all(|name| fs::read(root.join(name)).unwrap() == b"old"));
    }

    #[test]
    fn archive_extraction_updates_release_files_and_preserves_user_data() {
        let dir = tempfile::tempdir().unwrap();
        let data_dir = dir.path().join("data");
        fs::create_dir_all(&data_dir).unwrap();
        let save_file = data_dir.join("settings.ini");
        fs::write(&save_file, b"heat_haze=off\n").unwrap();

        let native = dir.path().join("native");
        fs::create_dir_all(&native).unwrap();
        for made in ["render.pack", "render.pipelines", "tequila.exe"] {
            fs::write(native.join(made), b"MADE").unwrap();
        }
        fs::write(native.join("tequila_native.dll"), b"OLD").unwrap();

        let zip_path = dir.path().join("release.zip");
        {
            let f = File::create(&zip_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();
            zw.start_file("tequila.exe", opts).unwrap();
            zw.write_all(b"NEW-TEQUILA-CORE").unwrap();
            zw.start_file("tequila-launcher.exe", opts).unwrap();
            zw.write_all(b"NEW-LAUNCHER").unwrap();
            zw.start_file("shader-replace/0123456789abcdef.pixel.dxil", opts)
                .unwrap();
            zw.write_all(b"SHADER").unwrap();
            for name in crate::native::SHIPPED {
                zw.start_file(name, opts).unwrap();
                zw.write_all(b"NEW-NATIVE").unwrap();
            }
            // What a native start makes on the player's PC is never a release's to bring.
            for name in ["native/render.pack", "native/tequila.exe", "native/D3D12/other.dll", "native/x/tequila_native.dll"] {
                zw.start_file(name, opts).unwrap();
                zw.write_all(b"OVERWRITE").unwrap();
            }
            // Disallowed entries (traversal and user data) must be ignored.
            zw.start_file("../escape.txt", opts).unwrap();
            zw.write_all(b"NOPE").unwrap();
            zw.start_file("data/settings.ini", opts).unwrap();
            zw.write_all(b"OVERWRITE").unwrap();
            zw.finish().unwrap();
        }

        let (launcher, installed_tequila) =
            apply_archive(File::open(&zip_path).unwrap(), dir.path()).unwrap();
        assert!(installed_tequila);
        assert_eq!(launcher.as_deref(), Some(b"NEW-LAUNCHER".as_slice()));
        assert_eq!(fs::read(dir.path().join("tequila.exe")).unwrap(), b"NEW-TEQUILA-CORE");
        assert_eq!(
            fs::read(dir.path().join("shader-replace/0123456789abcdef.pixel.dxil")).unwrap(),
            b"SHADER"
        );
        for name in crate::native::SHIPPED {
            assert_eq!(fs::read(dir.path().join(name)).unwrap(), b"NEW-NATIVE", "{name}");
        }
        for made in ["render.pack", "render.pipelines", "tequila.exe"] {
            assert_eq!(fs::read(native.join(made)).unwrap(), b"MADE", "{made}");
        }
        assert!(!native.join("D3D12/other.dll").exists() && !native.join("x").exists());
        // User data untouched!
        assert_eq!(fs::read(&save_file).unwrap(), b"heat_haze=off\n");
        assert!(!dir.path().parent().unwrap().join("escape.txt").exists());
    }

    #[test]
    fn allowed_github_hosts_rejects_untrusted_urls() {
        assert!(allowed_update_url(&MAIN.api()));
        assert!(allowed_update_url(&MAIN.latest_page()));
        assert!(allowed_update_url("https://release-assets.githubusercontent.com/abc"));
        assert!(!allowed_update_url("https://github.com/other/project/releases/latest"));
        assert!(!allowed_update_url("https://api.github.com/repos/other/project/releases/latest"));
        assert!(!allowed_update_url("http://github.com/other/project"));
        assert!(!allowed_update_url("https://evil.example.com/NightShift-win64.zip"));
    }

    /// Network: `cargo test -- --ignored github_release_is_usable`.
    #[test]
    #[ignore]
    fn github_release_is_usable() {
        let client = http_client(Duration::from_secs(20)).unwrap();
        for source in [MAIN] {
            let limited = http::Response::builder().status(403).body("").unwrap();
            let fallback = check_response(source, limited.into(), || {
                client.head(source.latest_page()).send()
            })
            .expect("GitHub release redirect");
            for url in [&fallback.asset_url, &fallback.checksums_url] {
                let response = client.head(url.as_deref().unwrap()).send().unwrap();
                assert!(response.status().is_success(), "{}", response.status());
            }
            for info in [
                fallback,
                check_source(source).expect("GitHub release check"),
            ] {
                assert_eq!(info.source, source.name);
                assert!(info.asset_url.as_deref().is_some_and(allowed_update_url));
                assert!(
                    info.checksums_url
                        .as_deref()
                        .is_some_and(allowed_update_url)
                );
                println!(
                    "{} latest v{} {:?}",
                    source.repo, info.latest_version, info.asset_url
                );
            }
        }
    }
}
