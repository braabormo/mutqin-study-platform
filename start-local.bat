@echo off
title Mutqin Vite Dev Server (http://localhost:8080)
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
echo Starting Mutqin on http://localhost:8080 ...
call npm run dev
