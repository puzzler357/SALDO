# SALDO - полный прогон автоматических проверок
# Запуск: двойной щелчок по test-run\run-all-tests.bat
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8; chcp 65001 > $null } catch {}
$Host.UI.RawUI.WindowTitle = 'SALDO - прогон тестов'
$here = $PSScriptRoot
$root = Split-Path -Parent $here
Set-Location $root
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $here "log-$stamp.txt"
$summary = Join-Path $here 'summary.txt'
Start-Transcript -Path $log | Out-Null
$buildOut = Join-Path $env:TEMP "saldo-build-check-$stamp"
# Сервер лицензий общий для KADRA и SALDO и живёт в KADRA (D:\ОК\KADRA\license-server).
$licenseManager = if ($env:LICENSE_MANAGER_DIR) { $env:LICENSE_MANAGER_DIR } else { Join-Path (Split-Path -Qualifier $root) 'ОК\KADRA' }
$licenseServer = Join-Path $licenseManager 'license-server'

$steps = @(
  @{ n='1/8  Схема БД и репозитории (check:db)';        d='.';              c='npm run check:db' },
  @{ n='2/8  Журнал, сальдо, импорт (check:ledger)';     d='.';              c='npm run check:ledger' },
  @{ n='3/8  Даты и закрытие года (check:dates)';        d='.';              c='npm run check:dates' },
  @{ n='4/8  Сервер лицензий (общий, KADRA) - тесты';   d=$licenseServer;   c='npm test' },
  @{ n='5/8  Сервер лицензий (общий, KADRA) - типы';     d=$licenseServer;   c='npm run typecheck' },
  @{ n='6/8  Сервер синхронизации - тесты';              d='server';         c='npm test' },
  @{ n='7/8  Приложение - проверка типов TypeScript';    d='.';              c='npx tsc --noEmit -p .' },
  @{ n='8/8  Приложение - сборка (во временную папку)';  d='.';              c="npx vite build --outDir `"$buildOut`" --emptyOutDir" }
)

Write-Host ''
Write-Host '  SALDO - полный прогон автоматических проверок' -ForegroundColor Yellow
Write-Host ("  Node: " + (node -v) + "   npm: " + (cmd /c 'npm -v')) -ForegroundColor DarkGray
Write-Host ("  Лог: $log") -ForegroundColor DarkGray

$results = @()
foreach ($s in $steps) {
  Write-Host ''
  Write-Host ('=' * 72) -ForegroundColor Cyan
  Write-Host ("  " + $s.n) -ForegroundColor Cyan
  Write-Host ("  [" + $s.d + "] > " + $s.c) -ForegroundColor DarkGray
  Write-Host ('=' * 72) -ForegroundColor Cyan
  Push-Location $(if ([IO.Path]::IsPathRooted($s.d)) { $s.d } else { Join-Path $root $s.d })
  $sw = [Diagnostics.Stopwatch]::StartNew()
  cmd /c ($s.c + ' 2>&1') | Out-Host
  $code = $LASTEXITCODE
  $sw.Stop()
  Pop-Location
  $ok = ($code -eq 0)
  $t = [math]::Round($sw.Elapsed.TotalSeconds, 1)
  if ($ok) { Write-Host ("  >>> ПРОЙДЕНО  ($t c)") -ForegroundColor Green }
  else     { Write-Host ("  >>> ОШИБКА, код $code  ($t c)") -ForegroundColor Red }
  $results += [pscustomobject]@{ Step=$s.n; Ok=$ok; Code=$code; Sec=$t }
}

Write-Host ''
Write-Host ('#' * 72) -ForegroundColor Yellow
Write-Host '  ИТОГ' -ForegroundColor Yellow
Write-Host ('#' * 72) -ForegroundColor Yellow
$lines = @()
foreach ($r in $results) {
  $mark = if ($r.Ok) { 'OK  ' } else { 'FAIL' }
  $line = "  [$mark] $($r.Step)  ($($r.Sec) c, код $($r.Code))"
  $lines += $line
  if ($r.Ok) { Write-Host $line -ForegroundColor Green } else { Write-Host $line -ForegroundColor Red }
}
$pass = ($results | Where-Object Ok).Count
Write-Host ''
Write-Host ("  Пройдено: $pass из " + $results.Count) -ForegroundColor Yellow
Stop-Transcript | Out-Null
(@("Прогон $stamp", "Лог: $log") + $lines + @("Пройдено: $pass из $($results.Count)", 'DONE')) | Out-File -FilePath $summary -Encoding utf8
if (Test-Path $buildOut) { Remove-Item -Recurse -Force $buildOut -ErrorAction SilentlyContinue }
Write-Host '  Окно можно закрыть.' -ForegroundColor DarkGray
