@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
    echo Start failed. Please install Node.js 22 or newer.
    if "%~1"=="" pause
    exit /b 1
)
node scripts/dev.mjs %*
if errorlevel 1 (
    echo Start failed. Check Node.js 22+ and Git.
    if "%~1"=="" pause
    exit /b 1
)
