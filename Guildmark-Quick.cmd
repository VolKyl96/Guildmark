@echo off
title Guildmark
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" quick %*
if errorlevel 1 (
  pause
  exit /b 1
)
timeout /t 1 /nobreak >nul
exit /b 0
