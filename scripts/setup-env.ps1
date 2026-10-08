# Sets up the MSVC + Windows SDK environment required for Tauri/Rust builds.
# Run this once per terminal session (or dot-source it: . .\scripts\setup-env.ps1)

$vsPath = "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Tools\MSVC\14.50.35717"
$sdk    = "C:\Program Files (x86)\Windows Kits\10"
$sdkVer = "10.0.26100.0"

$env:PATH    = "$env:USERPROFILE\.cargo\bin;$vsPath\bin\Hostx64\x64;$sdk\bin\$sdkVer\x64;$env:PATH"
$env:LIB     = "$vsPath\lib\x64;$sdk\Lib\$sdkVer\um\x64;$sdk\Lib\$sdkVer\ucrt\x64"
$env:INCLUDE = "$vsPath\include;$sdk\Include\$sdkVer\ucrt;$sdk\Include\$sdkVer\um;$sdk\Include\$sdkVer\shared"

Write-Host "OK: MSVC environment ready" -ForegroundColor Green
Write-Host "  Rust   : $(rustc --version 2>$null)" -ForegroundColor Cyan
Write-Host "  MSVC   : $vsPath" -ForegroundColor Cyan
Write-Host "  SDK    : $sdk\$sdkVer" -ForegroundColor Cyan
