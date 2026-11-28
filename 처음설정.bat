@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   발걸음 이야기 - 처음 설정 (한 번만)
echo ==========================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js 가 없습니다. 열리는 홈페이지에서 LTS 를 설치한 뒤 다시 눌러 주세요.
  start https://nodejs.org/ko
  pause
  exit /b
)
call npx --yes wrangler@4 whoami 2>nul | findstr /C:"logged in" >nul
if errorlevel 1 (
  echo     브라우저가 열리면 Cloudflare 에 로그인하고 [Allow] 를 눌러 주세요.
  call npx --yes wrangler@4 login
)
echo.
echo [1/4] 사이트 자리 만들기...
call npx --yes wrangler@4 pages project create balgeoum --production-branch main > setup_result.txt 2>&1
echo [2/4] 기록 보관함 만들기...
call npx --yes wrangler@4 kv namespace create balgeoum-walk >> setup_result.txt 2>&1
type setup_result.txt
echo.
echo ------------------------------------------
echo [3/4] 여행 번호 정하기 (8자리 숫자)
echo   "Enter a secret value" 가 나오면 여행 번호 8자리를 적고 Enter.
echo   글자가 보이지 않아도 정상입니다. 수첩에 꼭 적어 두세요.
echo   채팅에는 쓰지 마세요.
echo.
call npx --yes wrangler@4 pages secret put ACCESS_CODE --project-name balgeoum
echo.
echo ------------------------------------------
echo [4/4] 받아쓰기 키 (자서전 앱과 같은 OpenAI 키, sk- 로 시작)
echo   "Enter a secret value" 가 나오면 붙여넣고 (마우스 오른쪽 버튼) Enter.
echo.
call npx --yes wrangler@4 pages secret put OPENAI_API_KEY --project-name balgeoum
echo.
echo 끝났습니다. Claude 에게 "처음설정 했어" 라고 알려 주세요.
echo (setup_result.txt 에 적힌 보관함 번호를 Claude 가 읽어서 설정에 넣습니다.)
echo.
pause
