@echo off
title HADAL
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto single
if not exist "dist\index.html" goto build
:run
node tools\serve.mjs
if errorlevel 1 goto single
exit /b
:build
echo Ilk kurulum yapiliyor, bir iki dakika surebilir...
call npm install
if errorlevel 1 goto single
call npm run build
if errorlevel 1 goto single
goto run
:single
if exist "HADAL.html" (
  start "" "HADAL.html"
  exit /b
)
echo Site acilamadi. Node.js gerekiyor: https://nodejs.org
pause
