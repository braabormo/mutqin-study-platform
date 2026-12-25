@echo off
title Mutqin Local Server (http://localhost:8080)
echo ============================================================
echo   Mutqin Study Platform - Local HTTP Server
echo   URL: http://localhost:8080
echo   (Required for ES Modules & Google Drive OAuth locally)
echo ============================================================
start "" "http://localhost:8080"
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8080
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  npx --yes serve -l 8080 .
  goto :eof
)
echo Please install Python 3 or Node.js to run the local server.
pause
