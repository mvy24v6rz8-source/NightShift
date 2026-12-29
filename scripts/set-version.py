"""set-version.py <version, e.g. 0.8.0-rc1>, run in the checkout: writes it into every file scripts/build-release.ps1 compares.
The release action does this in its own checkout; nothing of it is committed. The newest section of CHANGELOG.md is taken for the version's."""
import hashlib
import pathlib
import re
import sys

NEW = sys.argv[1].removeprefix("v")
if not re.fullmatch(r"\d+\.\d+\.\d+(-[0-9a-z]+(\.[0-9a-z]+)*)?", NEW):
    sys.exit(f"not a version: {NEW}")


def change(name, pattern, most=None):
    path = pathlib.Path(name)
    text = path.read_bytes().decode()
    text, count = re.subn(pattern, lambda m: m[1] + NEW + m[2], text, flags=re.M)
    if not count or (most and count > most):
        sys.exit(f"{name}: the version stands there {count} times")
    path.write_bytes(text.encode())
    print(f"{name}: {NEW} ({count})")


OLD = re.search(r'^version = "(.+?)"', pathlib.Path("Cargo.toml").read_text("utf-8"), re.M)[1]
old = re.escape(OLD)
for name in ("Cargo.toml", "native/crates/tequila-overlay/Cargo.toml"):
    change(name, rf'^(version = "){old}(")', 1)
# The launcher already carries the NightShift version, checked before the build.
# Our own packages alone: one from a registry has a source, and may well have the same number.
for name in ("Cargo.lock", "native/Cargo.lock"):
    change(name, rf'^(name = "[^"]+"\r?\nversion = "){old}("\r?\n(?!source))')
# Full builds stage the same image as the portable packager in the disposable checkout.
logo = pathlib.Path("docs/nightshift/art/overlay.rgba.zlib").read_bytes()
if hashlib.sha256(logo).hexdigest() != "a9f5e76d014d99fbc6c027efb86651a746f00f2f213792062f8440fffea74eb9":
    sys.exit("Unexpected NightShift overlay image")
target = pathlib.Path("crates/larp-gpu/src/overlay/tequila_logo.rgba.zlib")
original = target.read_bytes()
if original != logo and hashlib.sha256(original).hexdigest() != "a740e7adf7b85fc16e6a9783849bb56eaefa75f7d07230bd9715e833a3d1423a":
    sys.exit("Unrecognized overlay source")
target.write_bytes(logo)

# Stage the same visible labels in the disposable full-build checkout.
for path, before, after in (
    ("crates/larp-gpu/src/overlay/tequila_ui.rs",
     'TEQUILA v{} · {theme_name}", env!("CARGO_PKG_VERSION")', 'NightShift HUD · {theme_name}"'),
    ("apps/larp/src/main.rs", "Tequila — High-performance Windows", "NightShift - High-throughput Windows"),
):
    source = pathlib.Path(path)
    data = source.read_bytes()
    if data.count(before.encode()) != 1:
        sys.exit(f"Unrecognized label in {path}")
    source.write_bytes(data.replace(before.encode(), after.encode()))
