@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ???? GitHub ???? (127.0.0.1:8899)...
start "gh-route-proxy" /min node "%~dp0gh-route-proxy.mjs"
timeout /t 2 >nul
echo.
echo ??????git push / VS Code ?????????
timeout /t 3 >nul