//! A local, opt-in snapshot of the two Classic indexes only. Never replace a live file.
use crate::{Config, Launcher, Reply, game_state, native, reply};
use anyhow::{Result, ensure};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};
use tauri::State;

const NAMES: [&str; 2] = ["created-shaders.bin", "created-pipelines.bin"];
const BUILD: &str = env!("TEQUILA_BUILD_ID");
const VAULT: &str = ".nightshift-index-backup";

fn plain(path: &Path, dir: bool) -> Result<()> {
    let m = path.symlink_metadata()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        ensure!(m.file_attributes() & 0x400 == 0, "Redirected cache path");
    }
    ensure!(
        if dir { m.is_dir() } else { m.is_file() },
        "Unexpected cache entry"
    );
    Ok(())
}

fn bytes(p: &Path, limit: u64) -> Result<Vec<u8>> {
    plain(p, false)?;
    let mut buf = Vec::new();
    fs::File::open(p)?.take(limit + 1).read_to_end(&mut buf)?;
    ensure!(
        !buf.is_empty() && buf.len() as u64 <= limit,
        "Invalid cache index size"
    );
    Ok(buf)
}

fn indexes(dir: &Path) -> Result<Vec<Vec<u8>>> {
    NAMES
        .iter()
        .map(|n| bytes(&dir.join(n), 128 << 20))
        .collect()
}

fn receipt(data: &[Vec<u8>], build: &str) -> Vec<u8> {
    let mut sha = Sha256::new();
    sha.update(build.as_bytes());
    for buf in data {
        sha.update((buf.len() as u64).to_le_bytes());
        sha.update(buf);
    }
    sha.finalize().to_vec()
}

fn operate(cache: &Path, restore: bool, build: &str) -> Result<String> {
    ensure!(
        cache.is_absolute() && !build.is_empty(),
        "Choose a cache folder first"
    );
    plain(cache, true)?;
    let live = cache.join("pipelines");
    plain(&live, true)?;
    let vault = cache.join(VAULT);
    if !restore {
        ensure!(
            !vault.try_exists()?,
            "A checkpoint already exists. Keep it or archive its folder manually first."
        );
        let data = indexes(&live)?;
        let tmp = tempfile::tempdir_in(cache)?;
        for (n, buf) in NAMES.iter().zip(&data) {
            fs::write(tmp.path().join(n), buf)?;
        }
        fs::write(tmp.path().join("receipt"), receipt(&data, build))?;
        ensure!(
            indexes(tmp.path())? == data && indexes(&live)? == data,
            "Indexes changed during backup"
        );
        fs::rename(tmp.path(), &vault)?;
        return Ok("Both Classic indexes are backed up in .nightshift-index-backup inside your cache folder.".into());
    }
    plain(&vault, true)?;
    let data = indexes(&vault)?;
    ensure!(
        bytes(&vault.join("receipt"), 32)? == receipt(&data, build),
        "Checkpoint damaged or made with another engine build"
    );
    let mut pending = Vec::new();
    for (n, buf) in NAMES.iter().zip(&data) {
        let dest = live.join(n);
        if dest.try_exists()? {
            ensure!(
                bytes(&dest, 128 << 20)? == *buf,
                "A current index differs. No files restored."
            );
        } else {
            let mut tmp = tempfile::NamedTempFile::new_in(&live)?;
            tmp.write_all(buf)?;
            tmp.as_file().sync_all()?;
            pending.push((tmp, dest));
        }
    }
    let count = pending.len();
    for (tmp, dest) in pending {
        tmp.persist_noclobber(dest)?;
    }
    Ok(format!(
        "Restored {count} missing indexes. All existing files were kept."
    ))
}

pub(crate) fn present(cache: &Path) -> bool {
    cache.is_absolute() && cache.join(VAULT).join("receipt").is_file()
}

#[tauri::command]
pub(crate) async fn index_checkpoint(state: State<'_, Launcher>, restore: bool) -> Reply<String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        reply((|| {
            let _guard = state
                .operations
                .try_lock()
                .map_err(|_| anyhow::anyhow!("Another operation is in progress"))?;
            let config = Config::parse_saved(&fs::read(state.base.join("launcher-config.json"))?)?;
            ensure!(
                !state.runner.busy()
                    && game_state::sample(None, None).is_none()
                    && !native::folder(&config.paths.larp_exe).is_some_and(|d| native::at_work(&d)),
                "Close the game and shader jobs first"
            );
            operate(&config.paths.cache_dir, restore, BUILD)
        })())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_conflicts_and_rejects_damaged_or_incompatible_checkpoints() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        let live = p.join("pipelines");
        fs::create_dir(&live).unwrap();
        for n in NAMES {
            fs::write(live.join(n), n).unwrap();
        }
        operate(p, false, "one").unwrap();
        assert!(operate(p, false, "one").is_err());
        fs::remove_file(live.join(NAMES[0])).unwrap();
        assert!(operate(p, true, "two").is_err());
        fs::write(live.join(NAMES[1]), "new").unwrap();
        assert!(operate(p, true, "one").is_err());
        assert!(!live.join(NAMES[0]).exists());
        assert_eq!(fs::read(live.join(NAMES[1])).unwrap(), b"new");
        fs::write(live.join(NAMES[1]), NAMES[1]).unwrap();
        operate(p, true, "one").unwrap();
        assert_eq!(fs::read(live.join(NAMES[0])).unwrap(), NAMES[0].as_bytes());
        fs::write(p.join(VAULT).join(NAMES[0]), "bad").unwrap();
        assert!(operate(p, true, "one").is_err());
    }
}
