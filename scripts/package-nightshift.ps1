# SPDX-License-Identifier: GPL-3.0-or-later
# Old updaters request their original ZIP by name. Keep it as a separate
# compatibility asset, and produce a verified NightShift-only default ZIP.
param([Parameter(Mandatory)][string]$Dist)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$legacy = Join-Path $Dist 'tequila-win64.zip'
$primary = Join-Path $Dist 'NightShift-win64.zip'
$names = @{
    'tequila.exe' = 'NightShift-Runtime.exe'
    'native/tequila-native.exe' = 'native/NightShift-Native.exe'
    'native/tequila_native.dll' = 'native/NightShift-Native.dll'
}
function Get-PayloadHash($item) {
    $stream = $item.Open()
    try { (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash } finally { $stream.Dispose() }
}
$source = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $legacy))
try {
    if ((Get-PayloadHash $source.GetEntry('NightShift.exe')) -ne (Get-PayloadHash $source.GetEntry('tequila-launcher.exe'))) {
        throw 'The compatibility launcher must match NightShift.exe'
    }
    $expected = @{}
    $output = [IO.Compression.ZipFile]::Open([IO.Path]::GetFullPath((Join-Path (Resolve-Path $Dist) 'NightShift-win64.zip')), 'Create')
    try {
        foreach ($item in $source.Entries) {
            $name = $item.FullName
            if ($name -eq 'tequila-launcher.exe') { continue }
            if ($names.ContainsKey($name)) { $name = $names[$name] }
            if ($name -match 'tequila' -or $expected.ContainsKey($name)) { throw "Unexpected release path $name" }
            $expected[$name] = Get-PayloadHash $item
            $entry = $output.CreateEntry($name)
            $entry.LastWriteTime = $item.LastWriteTime
            $inputStream = $item.Open()
            $outputStream = $entry.Open()
            try { $inputStream.CopyTo($outputStream) }
            finally { $inputStream.Dispose(); $outputStream.Dispose() }
        }
    } finally { $output.Dispose() }
} finally { $source.Dispose() }
$check = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $primary))
try {
    foreach ($name in $names.Values) {
        if (!$check.GetEntry($name)) { throw "Missing $name" }
    }
    if ($check.Entries.Count -ne $expected.Count) { throw 'Archive entry count changed' }
    foreach ($item in $check.Entries) {
        if ((Get-PayloadHash $item) -ne $expected[$item.FullName]) { throw "Changed $($item.FullName)" }
    }
    Write-Host "Verified all $($check.Entries.Count) NightShift entries."
} finally { $check.Dispose() }
$checksums = foreach ($path in $primary, $legacy) {
    $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $(Split-Path $path -Leaf)"
}
$version = (Get-Content (Join-Path $PSScriptRoot '../launcher/package.json') -Raw | ConvertFrom-Json).version
Set-Content -LiteralPath (Join-Path $Dist 'SHA256SUMS.txt') -Value (@("# NightShift v$version") + $checksums) -Encoding ASCII
