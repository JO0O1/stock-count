@echo off
rem Settings stay on this PC only: %LOCALAPPDATA%\mes-stock\mes.json
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0mes.ps1" button "%LOCALAPPDATA%\mes-stock\mes.json"
