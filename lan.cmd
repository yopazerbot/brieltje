@echo off
rem A LAN night on this computer: double-click. Starts the game in Docker and Caddy in front of it (lan/start.ps1,
rem lan/compose.yaml, lan/Caddyfile): asks once for the admin password, players type https://lan.brieltje.be, and
rem Enter twice stops it. This starts the game as it is in this folder; the icon on the desktop (lan\shortcut.cmd makes
rem it) keeps itself up to date. Options: -Address <ip>, -Domain <name>, -NewToken, -Staging, -Http [-Port 8090],
rem -Monitor [-MonitorPort 3030] (the server's dashboards on this computer only: lan/monitor/README.md).
rem Without Docker: cd web, then npm run lan.
rem Started from a PowerShell 7 window, Windows PowerShell inherits that one's module path and cannot load its own
rem security commands (start.ps1 then stops at ConvertTo-SecureString): its own path is used when the variable is empty.
setlocal
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0lan\start.ps1" %*
pause
