#requires -Version 7
# Use the public key in a trusted copy of this repository.
param([Parameter(Mandatory)][string]$Dist)
$ErrorActionPreference='Stop'
$dir=(Resolve-Path -LiteralPath $Dist).Path
$file=Join-Path $dir SHA256SUMS.txt
$bytes=[IO.File]::ReadAllBytes($file)
$rsa=[Security.Cryptography.RSA]::Create()
try {
    $rsa.ImportFromPem((Get-Content "$PSScriptRoot/nightshift-release.pem" -Raw))
    if (!$rsa.VerifyData($bytes,[IO.File]::ReadAllBytes("$file.sig"),[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pss)) {throw 'Invalid NightShift release signature'}
} finally {$rsa.Dispose()}
$lines=[Text.Encoding]::ASCII.GetString($bytes).Trim() -split '\r?\n'
if ($lines.Count -ne 3 -or $lines[0] -notmatch '^# NightShift v[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$') {throw 'Expected version and both release entries'}
$checked=0
foreach ($name in 'NightShift-win64.zip','tequila-win64.zip') {
    $path=Join-Path $dir $name
    if (!(Test-Path -LiteralPath $path)) {continue}
    $hash=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    if ($lines -notcontains "$hash  $name") {throw "Checksum mismatch for $name"}
    $checked++
    Write-Host "Verified signed checksum for $name"
}
if (!$checked) {throw 'No NightShift ZIP found'}
