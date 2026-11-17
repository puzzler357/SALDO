@echo off
REM Builds a debug SALDO (production CSP, devtools open) and starts it.
cd /d "%~dp0.."
echo Building debug SALDO, log: test-run\csp-build.log
powershell -NoProfile -ExecutionPolicy Bypass -Command ". .\scripts\setup-env.ps1; npm run tauri:build:debug -- --no-bundle" > test-run\csp-build.log 2>&1
echo EXIT=%ERRORLEVEL%>> test-run\csp-build.log
if exist src-tauri\target\debug\saldo.exe start "" src-tauri\target\debug\saldo.exe
