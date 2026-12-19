@echo off
title Ghillie Wars — 5-Player Online Host
cd /d "%~dp0"

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo [2/3] Building production bundle for single-port hosting...
call npm run build
if errorlevel 1 (
  pause
  exit /b 1
)

echo [3/3] Starting 5-Player Online Server on port 3001...
start "" "http://localhost:3001"
node server/multiplayerServer.mjs
