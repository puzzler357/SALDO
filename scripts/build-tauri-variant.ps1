param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("classic", "minimal")]
  [string]$Variant,

  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$iconsDir = Join-Path $root "src-tauri/icons"
# Both variants share the SALDO logo; the variant only names the installers.
$sourceIcon = Join-Path $iconsDir "app-icon.png"

if (-not (Test-Path $sourceIcon)) {
  throw "Icon source not found: $sourceIcon"
}

Write-Host "Building variant: $Variant" -ForegroundColor Cyan

npx tauri icon $sourceIcon
if ($LASTEXITCODE -ne 0) {
  throw "Failed to generate icon set"
}

if (-not $SkipBuild) {
  npm run tauri:build
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to build installer"
  }

  # The installers are named after the version Tauri built, so take it from
  # the same file instead of writing it here: a hard-coded number labelled a
  # new build with the old version and overwrote the old installers.
  $tauriConf = Get-Content (Join-Path $root "src-tauri/tauri.conf.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $version = $tauriConf.version
  if (-not $version) {
    throw "No version in src-tauri/tauri.conf.json"
  }

  $nsisDir = Join-Path $root "src-tauri/target/release/bundle/nsis"
  $msiDir = Join-Path $root "src-tauri/target/release/bundle/msi"

  # Exactly this version's files: "the newest file in the folder" could be an
  # older build or the copy made for the other variant.
  $nsis = Join-Path $nsisDir ("SALDO_" + $version + "_x64-setup.exe")
  $msi = Join-Path $msiDir ("SALDO_" + $version + "_x64_en-US.msi")

  if (-not (Test-Path $nsis)) {
    throw "Installer not found: $nsis"
  }
  $newNsis = Join-Path $nsisDir ("SALDO_" + $version + "_x64-setup-" + $Variant + ".exe")
  Copy-Item $nsis $newNsis -Force
  Write-Host "Created: $newNsis" -ForegroundColor Green

  if (Test-Path $msi) {
    $newMsi = Join-Path $msiDir ("SALDO_" + $version + "_x64_en-US-" + $Variant + ".msi")
    Copy-Item $msi $newMsi -Force
    Write-Host "Created: $newMsi" -ForegroundColor Green
  }
  else {
    Write-Host "No MSI for $version (skipped): $msi" -ForegroundColor Yellow
  }
}
