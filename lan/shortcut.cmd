@echo off
rem Makes the icon "Brieltje game server" on your desktop: double-click (lan/shortcut.ps1). Options: -Build, -Remove.
setlocal
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0shortcut.ps1" %*
pause
