@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GLOBE ARENA - local server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
echo.
echo Server stopped.
pause
