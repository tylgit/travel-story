@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   발걸음 이야기 - 기록을 이 컴퓨터로 내려받기 (보관용)
echo ==========================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0내려받기.ps1"
echo.
pause
