@echo off
chcp 65001 >nul
title PrimeWiki - Warframe PWA
cd /d "%~dp0"

set "NODE_EXE="
if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not defined NODE_EXE (
  where node >nul 2>nul
  if not errorlevel 1 set "NODE_EXE=node"
)
if not defined NODE_EXE (
  echo Node.js not found. Install Node.js 22+ or add it to PATH.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Build not found: dist\index.html
  pause
  exit /b 1
)

echo.
echo Starting PrimeWiki ...
echo The browser will open automatically.
echo Keep this window open while using the app. To stop: Ctrl+C.
echo.
"%NODE_EXE%" scripts\serve-dist.mjs %*
if errorlevel 1 (
  echo.
  echo Failed to start. Make sure Node.js 22+ is available.
  pause
)
