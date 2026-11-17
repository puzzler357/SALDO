@echo off
start "SALDO tests" powershell -NoProfile -ExecutionPolicy Bypass -NoExit -File "%~dp0run-all-tests.ps1"
