@echo off
chcp 65001 >nul
echo Dang tat may chu Nihongo Web...
taskkill /F /IM Nihongo.Api.exe >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*Nihongo.Api*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Da tat xong may chu Nihongo Web!
timeout /t 2 >nul
