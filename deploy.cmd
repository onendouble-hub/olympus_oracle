@echo off
chcp 65001 >nul
rem 올림포스 오라클 Cloudflare 배포: 이 파일을 더블클릭하면 설치 - 로그인 확인 - 배포까지 진행해요.
cd /d "%~dp0"
echo [1/3] 패키지 설치
call npm install || goto :fail
echo [2/3] Cloudflare 로그인 확인
call npx wrangler whoami 2>nul | findstr /I /C:"logged in" >nul
if errorlevel 1 (
  echo 브라우저가 열리면 Cloudflare 에 로그인하고 [Allow] 를 눌러 주세요.
  call npx wrangler login || goto :fail
)
echo [3/3] 빌드와 배포
call npm run deploy || goto :fail
echo.
echo 배포가 끝났어요. 위에 나온 https://...workers.dev 주소로 들어가면 돼요.
pause
exit /b 0
:fail
echo.
echo 배포 중에 문제가 생겼어요. 위 메시지를 복사해서 Claude 에게 보내 주세요.
pause
exit /b 1
