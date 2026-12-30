@echo off
rem Ask the local model from the command line (profile: local-cli)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ask-local.ps1" %*
pause
