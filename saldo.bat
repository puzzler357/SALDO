@echo off
REM Quick launchers — double-click or call from cmd

REM Default action: start dev environment on double-click
if "%~1"=="" (
    start "SALDO Dev" powershell -ExecutionPolicy Bypass -NoExit -Command ". .\scripts\setup-env.ps1; npm run tauri:dev"
    goto :eof
)

REM Start dev server + Tauri window
if "%1"=="dev" (
    start "SALDO Dev" powershell -ExecutionPolicy Bypass -NoExit -Command ". .\scripts\setup-env.ps1; npm run tauri:dev"
    goto :eof
)

REM Build release installer (both variants)
if "%1"=="build" (
    powershell -ExecutionPolicy Bypass -Command ". .\scripts\setup-env.ps1; npm run tauri:build:classic"
    powershell -ExecutionPolicy Bypass -Command ". .\scripts\setup-env.ps1; npm run tauri:build:minimal"
    goto :eof
)

REM Build single specified variant: saldo.bat build-variant classic|minimal
if "%1"=="build-variant" (
    powershell -ExecutionPolicy Bypass -Command ". .\scripts\setup-env.ps1; npm run tauri:build:%2"
    goto :eof
)

echo Usage:
echo   saldo.bat                      - start Tauri dev window
echo   saldo.bat dev                  - start Tauri dev window
echo   saldo.bat build                - build both installers (classic + minimal)
echo   saldo.bat build-variant [name] - build one variant (classic or minimal)
