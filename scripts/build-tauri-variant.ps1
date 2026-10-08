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

  $nsisDir = Join-Path $root "src-tauri/target/release/bundle/nsis"
  $msiDir = Join-Path $root "src-tauri/target/release/bundle/msi"

  $nsis = Get-ChildItem $nsisDir -Filter "*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $msi = Get-ChildItem $msiDir -Filter "*.msi" | Sort-Object LastWriteTime -Descending | Select-Object -First 1

  if ($nsis) {
    $newNsis = Join-Path $nsisDir ("SALDO_1.0.0_x64-setup-" + $Variant + ".exe")
    Copy-Item $nsis.FullName $newNsis -Force
    Write-Host "Created: $newNsis" -ForegroundColor Green
  }

  if ($msi) {
    $newMsi = Join-Path $msiDir ("SALDO_1.0.0_x64_en-US-" + $Variant + ".msi")
    Copy-Item $msi.FullName $newMsi -Force
    Write-Host "Created: $newMsi" -ForegroundColor Green
  }
}
