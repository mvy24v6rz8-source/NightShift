# Repackage the verified NightShift runtime with only its embedded overlay image changed.
param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$Launcher,
    [string]$Dist = 'dist'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$expected = 'bc76d27970385495719de696023f5980cf4c8abc9cd04574ef1717482934890a'
if ((Get-FileHash -LiteralPath $Archive).Hash -ne $expected) { throw 'Unexpected v1.1.0 archive' }
$version = (Get-Content launcher/package.json -Raw | ConvertFrom-Json).version
if ((Get-Item $Launcher).VersionInfo.ProductVersion -ne $version) { throw 'Launcher version mismatch' }
$marker = 'TEQUILA-BUILD-ID:b6c340285d92-20261229045859;'
if (![Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes((Resolve-Path $Launcher))).Contains($marker)) {
    throw 'Launcher and frozen runtime have different build IDs'
}
$null = New-Item -ItemType Directory -Force $Dist
$zip = Join-Path $Dist 'tequila-win64.zip'
if (Test-Path $zip) { throw 'Use an empty output directory' }
Copy-Item -LiteralPath $Archive -Destination $zip
$files = @{
    'NightShift.exe' = $Launcher
    'tequila-launcher.exe' = $Launcher
    'README.md' = 'README.md'
    'CHANGELOG.md' = 'CHANGELOG.md'
    'ATTRIBUTION.md' = 'ATTRIBUTION.md'
}
# Only these two exact binaries contain the shared 320 x 156 overlay sprite.
# Pin both sides so a new archive, shifted resource or unrelated edit fails closed.
$overlays = @{
    'tequila.exe' = @{
        Offset = 41769032
        Footer = 41768820
        Before = 'DF01D3CC80B9FB32707651373A2B57311229DB64242CD3A69C7D646F1FB82A01'
        After = 'DF27A95BFC980D96CE11538BB3AA2FDF7AFAEB5041377691B923F76353AC5CC4'
    }
    'native/tequila_native.dll' = @{
        Offset = 16632104
        Footer = 16631943
        Before = 'AD46E8E75956A23070D4A0E44E8F0AA0780578DF4C642A8FA2FF728D73438241'
        After = '05A1EC2BCF08D57CCC6E57384122F2A2EADB608F89E407C334F3940EED5B65C1'
    }
}
$logo = [IO.File]::ReadAllBytes((Resolve-Path 'docs/nightshift/art/overlay.rgba.zlib'))
if ($logo.Length -ne 63036) { throw 'Overlay image must fit the original slot exactly' }

function Set-NightShiftOverlay($entry, $spec) {
    $stream = $entry.Open()
    try {
        if ((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $spec.Before) {
            throw "Unsupported runtime file $($entry.FullName)"
        }
        $stream.Position = $spec.Offset
        $stream.Write($logo, 0, $logo.Length)
        $footer = [Text.Encoding]::ASCII.GetBytes('NightShift HUD')
        $stream.Position = $spec.Footer
        $stream.Write($footer, 0, $footer.Length)
        if ($entry.FullName -eq 'tequila.exe') {
            $help = [Text.Encoding]::ASCII.GetBytes('NightShift - High-throughput')
            $stream.Position = 40918603
            $stream.Write($help, 0, $help.Length)
        }
    } finally { $stream.Dispose() }
}
$out = [IO.Compression.ZipFile]::Open((Resolve-Path $zip), 'Update')
try {
    foreach ($name in $overlays.Keys) { Set-NightShiftOverlay ($out.GetEntry($name)) $overlays[$name] }
    foreach ($name in $files.Keys) {
        $out.GetEntry($name).Delete()
        $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($out, (Resolve-Path $files[$name]), $name)
    }
} finally { $out.Dispose() }

function Get-EntryHash($entry) {
    $stream = $entry.Open()
    try { (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash } finally { $stream.Dispose() }
}
$before = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $Archive))
$after = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $zip))
try {
    if ($before.Entries.Count -ne $after.Entries.Count) { throw 'Archive entry count changed' }
    foreach ($entry in $before.Entries) {
        $name = $entry.FullName
        $hash = if ($overlays.ContainsKey($name)) { $overlays[$name].After }
        elseif ($files.ContainsKey($name)) { (Get-FileHash $files[$name]).Hash } else { Get-EntryHash $entry }
        if ((Get-EntryHash $after.GetEntry($name)) -ne $hash) { throw "Unexpected content in $name" }
    }
    Write-Host "Verified all $($after.Entries.Count) entries against the runtime and launcher."
} finally { $before.Dispose(); $after.Dispose() }
& (Join-Path $PSScriptRoot "package-nightshift.ps1") -Dist $Dist
