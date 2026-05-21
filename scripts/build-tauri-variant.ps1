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
$sourceSvg = Join-Path $iconsDir ("app-icon-" + $Variant + ".svg")
$targetSvg = Join-Path $iconsDir "app-icon.svg"

if (-not (Test-Path $sourceSvg)) {
  throw "Icon source not found: $sourceSvg"
}

Copy-Item $sourceSvg $targetSvg -Force
Write-Host "Using icon variant: $Variant" -ForegroundColor Cyan

npx tauri icon $targetSvg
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
    $newNsis = Join-Path $nsisDir ("GAS_1.0.0_x64-setup-" + $Variant + ".exe")
    Copy-Item $nsis.FullName $newNsis -Force
    Write-Host "Created: $newNsis" -ForegroundColor Green
  }

  if ($msi) {
    $newMsi = Join-Path $msiDir ("GAS_1.0.0_x64_en-US-" + $Variant + ".msi")
    Copy-Item $msi.FullName $newMsi -Force
    Write-Host "Created: $newMsi" -ForegroundColor Green
  }
}
