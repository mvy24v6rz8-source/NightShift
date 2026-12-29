#requires -Version 7
# Run on the release machine only. Private material stays in Windows CNG.
param([string]$Dist, [switch]$Initialize)
$ErrorActionPreference='Stop'
$name='NightShift.Release.v1'
$pub=Join-Path $PSScriptRoot 'nightshift-release.pem'
if ($Initialize -and !(Test-Path -LiteralPath $pub) -and ![Security.Cryptography.CngKey]::Exists($name)) {
    $params=[Security.Cryptography.CngKeyCreationParameters]::new()
    $params.KeyUsage=[Security.Cryptography.CngKeyUsages]::Signing
    $params.ExportPolicy=[Security.Cryptography.CngExportPolicies]::None
    $params.Parameters.Add([Security.Cryptography.CngProperty]::new('Length',[BitConverter]::GetBytes([int]3072),[Security.Cryptography.CngPropertyOptions]::None))
    $key=[Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::Rsa,$name,$params)
} else {
    $key=[Security.Cryptography.CngKey]::Open($name)
}
$rsa=[Security.Cryptography.RSACng]::new($key)
try {
    if ($Initialize -and !(Test-Path -LiteralPath $pub)) {
        [IO.File]::WriteAllText($pub,$rsa.ExportSubjectPublicKeyInfoPem())
    }
    if ((Get-Content $pub -Raw).Replace("`r","").Trim() -cne $rsa.ExportSubjectPublicKeyInfoPem().Replace("`r","").Trim()) {throw 'Wrong signing key'}
    if ($Initialize) {
        [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'nightshift-release.der'),$rsa.ExportRSAPublicKey())
        return
    }
    if ([Convert]::ToBase64String($rsa.ExportRSAPublicKey()) -cne [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'nightshift-release.der')))) {throw 'Updater key mismatch'}
    $dir=(Resolve-Path -LiteralPath $Dist).Path
    $file=Join-Path $dir SHA256SUMS.txt
    $bytes=[IO.File]::ReadAllBytes($file)
    $version=(Get-Content "$PSScriptRoot/../launcher/package.json" -Raw|ConvertFrom-Json).version
    $lines=[Text.Encoding]::ASCII.GetString($bytes).Trim() -split '\r?\n'
    if ($lines.Count -ne 3 -or $lines[0] -cne "# NightShift v$version") {throw 'Unexpected release version'}
    foreach ($asset in 'NightShift-win64.zip','tequila-win64.zip') {
        $hash=(Get-FileHash -LiteralPath (Join-Path $dir $asset) -Algorithm SHA256).Hash
        if ($lines -notcontains "$hash  $asset") {throw "Refusing to sign mismatched $asset"}
    }
    $sig=$rsa.SignData($bytes,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pss)
    [IO.File]::WriteAllBytes("$file.sig",$sig)
    & "$PSScriptRoot/verify-nightshift.ps1" -Dist $dir
} finally {
    $rsa.Dispose()
    $key.Dispose()
}
