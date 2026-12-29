# Repackage the verified NightShift runtime without building or regenerating any game files.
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
    'CHANGELOG.md' = 'docs/nightshift/CHANGELOG.md'
    'ATTRIBUTION.md' = 'ATTRIBUTION.md'
}
$out = [IO.Compression.ZipFile]::Open((Resolve-Path $zip), 'Update')
try {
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
        $hash = if ($files.ContainsKey($name)) { (Get-FileHash $files[$name]).Hash } else { Get-EntryHash $entry }
        if ((Get-EntryHash $after.GetEntry($name)) -ne $hash) { throw "Unexpected content in $name" }
    }
    Write-Host "Verified all $($after.Entries.Count) entries against the runtime and launcher."
} finally { $before.Dispose(); $after.Dispose() }
$sha = (Get-FileHash $zip).Hash.ToLowerInvariant()
Set-Content (Join-Path $Dist 'SHA256SUMS.txt') "$sha  tequila-win64.zip" -Encoding ASCII
