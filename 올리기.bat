@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   발걸음 이야기 - Cloudflare 에 올리기
echo ==========================================
echo.
findstr /C:"LOCAL_TEST_ONLY" wrangler.toml >nul
if not errorlevel 1 (
  echo [!] 아직 처음설정이 끝나지 않았습니다. 처음설정.bat 을 먼저 눌러 주세요.
  pause
  exit /b
)
call npx --yes wrangler@4 whoami 2>nul | findstr /C:"logged in" >nul
if errorlevel 1 (
  echo     브라우저가 열리면 Cloudflare 에 로그인하고 [Allow] 를 눌러 주세요.
  call npx --yes wrangler@4 login
)
echo 올리는 중...
call npx --yes wrangler@4 pages deploy public --project-name balgeoum --branch main --commit-dirty=true
echo.
if errorlevel 1 (
  echo [!] 올리지 못했습니다. 이 창을 사진 찍어 Claude 에게 보여 주세요.
) else (
  echo 완료! https://walk.presencewalk.com 에서 확인하세요.
)
echo.
pause
