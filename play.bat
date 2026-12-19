@echo off
title Ghillie Wars Replica Launcher
cd /d "%~dp0"

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

if not exist "assets\textures\dry_grass_tuft.png" (
  echo [2/3] Generating game assets...
  call node scripts/generate-assets.mjs
)

echo [3/3] Starting Multiplayer Server and Game Client...
start "Ghillie Wars MP Server" cmd /k "node server/multiplayerServer.mjs"
timeout /t 1 /nobreak >nul
start "" "http://localhost:5173"
call npm run dev -- --port 5173
