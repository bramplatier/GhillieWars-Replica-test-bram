@echo off
title Ghillie Wars - 5P Online Server + Unity 6 HDRP Client
echo Starting 5-Player WebSocket Server on ws://localhost:3001/ws ...
start "Ghillie Wars 5P Server" cmd /k "cd /d %~dp0 && node server/multiplayerServer.mjs"
timeout /t 2 /nobreak >nul
call "%~dp0play-unity.bat"
