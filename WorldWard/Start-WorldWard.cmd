@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-WorldWard.ps1" %*
set "irgsExit=%ERRORLEVEL%"
if not "%irgsExit%"=="0" pause
exit /b %irgsExit%


