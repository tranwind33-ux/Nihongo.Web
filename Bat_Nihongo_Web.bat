@echo off
title Nihongo Web Server (http://localhost:5178)
chcp 65001 >nul
echo ====================================================
echo   NIHONGO STUDIO WEB - http://localhost:5178
echo   De TAT may chu: bam Ctrl+C hoac dong cua so nay.
echo ====================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_web.ps1" -SkipFrontendBuild
pause
