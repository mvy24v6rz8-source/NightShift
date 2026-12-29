# Releasing NightShift

## Project signatures since 4.1

For a manual download, put the ZIP, SHA256SUMS.txt and SHA256SUMS.txt.sig from the same release together. In a trusted checkout, run **pwsh -File scripts/verify-nightshift.ps1 -Dist PATH**. The public key is scripts/nightshift-release.pem. The launcher embeds the matching PKCS#1 public key from scripts/nightshift-release.der. Compare the PEM file SHA-256 (LF line endings) with 8FB295E77B3B12ED60D9E6E89B9CBC273073708BEA7C70FD0135DD5BA561C044. The detached RSA-PSS signature covers the exact checksum file including its version line. This is independent of a Windows publisher certificate.

GitHub Actions prepares a draft. Test the two ZIPs locally, check the version and commit, then run **pwsh -File scripts/sign-nightshift.ps1 -Dist PATH** with both archives and the original SHA256SUMS.txt on the signing PC. Use the existing Windows user and CNG key NightShift.Release.v1. Compare both ZIP digests against the draft, verify the signature with the packaged updater test signed_archive_and_tamper_checks, upload SHA256SUMS.txt.sig unchanged and publish all four assets together. Recheck live_signed_manifest after publication. Never use Initialize to replace a lost key.

The private key is non-exportable. Retain access to the Windows profile. Before moving systems, ship a transition release signed with the current key that trusts the next public key. Loss of the key without a transition requires a manually verified launcher replacement. Starting with 4.1, clients refuse automatic installation if the signature is unavailable, malformed or for another version.

## Default Windows release

NightShift publishes its own stable releases. Credit the Tequila v0.8.2 base in [ATTRIBUTION.md](../../ATTRIBUTION.md) and the launcher. No upstream merge is required.

1. Update the version in the launcher package, npm lock, Tauri configuration, launcher Cargo manifest and launcher lock entry. Add a section to the [root changelog](../../CHANGELOG.md) starting with the status of shaders and pipelines. The README, release workflow and portable distribution all use this changelog.
2. With Node.js 22 and the Windows MSVC Rust toolchain installed, run `npm ci`, `npm test` and `npm run build` in `launcher`. Run `cargo test --release --locked` in `launcher/src-tauri`. Verify the protected Git trees and inspect the working tree. Never regenerate the engine lock to clear a failing test.
3. Run **Release Windows x64** on main with the matching version and **reuse_runtime** enabled. The workflow checks the pinned NightShift 1.1.0 archive and keeps its runtime build ID. The launcher uses the same build ID.
4. For local packaging, set `TEQUILA_BUILD_ID` to `b6c340285d92-20261229045859` before `cargo build --release --locked` in `launcher/src-tauri`. From the repository root run `scripts/package-launcher.ps1` with `-Archive` pointing to the official NightShift 1.1.0 ZIP and `-Launcher` pointing to the built launcher. Set `TEQUILA_TEST_ZIP` to the absolute path of NightShift-win64.zip. Run `cargo test --release --locked a_built_package_updates_an_older_install -- --ignored` in the launcher Rust directory.
5. Set `NIGHTSHIFT_RELEASE_DIR` to the absolute output folder and run `cargo test --release --locked upgrade_legacy_then_apply_branded_archive -- --ignored`. Verify the legacy ZIP with the previous launcher’s package test. Publish `NightShift-win64.zip`, the compatibility asset `tequila-win64.zip` and the versioned `SHA256SUMS.txt` with `SHA256SUMS.txt.sig` together after signing and testing as described above. Verify the latest release endpoint, asset digests and update detection.

## Overlay image and cache compatibility

The compact wordmark in `art/overlay.rgba.zlib` uses two lines of Unbounded lettering in NightShift colors. It decodes to a 320 × 156 premultiplied RGBA image. The shader progress card, performance panel and in-game menu share this image.

Since 2.1.2, the portable packager checks both original binaries, replaces the 63,036-byte image in each, updates the fixed-width HUD and command help labels in 3.0.0 and checks both complete result hashes. The offsets apply only to the pinned archive. Every other runtime entry must match the original. Never use the offsets on another build. No installed game files are inputs to release packaging.

Keep the executable name, native directory, app identifier, build ID and cache paths stable. Verify that shader replacements and pipeline data remain identical. A driver change or the first launch on a new system can still require shader compilation.

## Full source builds

Use a disposable checkout and the [Windows release workflow](../../.github/workflows/release.yml) with **reuse_runtime** disabled only for a reviewed engine release. Record performance and cache compatibility first. The workflow uses Rust MSVC, Windows SDK, Clang, DXC, pnpm and Node.js 22. In each build checkout, `python scripts/set-version.py <version>` stages the version and the NightShift overlay image before compilation. This step changes files in the build checkout. Keep protected engine sources unchanged on the launcher branch.

## Compatibility names

Use NightShift.exe, NightShift-Runtime.exe and native/NightShift-Native.exe plus native/NightShift-Native.dll. The pre-3.0 updater accepts only earlier names. scripts/package-nightshift.ps1 derives the branded ZIP from this compatibility archive and checks each file. On upgrade the launcher promotes only reviewed runtime hashes. Review LEGACY_RUNTIME and test both archives before any engine change. Preserve the internal Native generator names, app ID, Tequila credits, old profile import and engine log parsing.
