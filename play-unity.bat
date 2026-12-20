@echo off
title Ghillie Wars - Unity 6 HDRP Edition (Windows)
set EXE=%~dp0unity-game\Builds\Windows\GhillieWars.exe
if not exist "%EXE%" set EXE=%~dp0unity-game\Builds\GhillieWars.exe
if exist "%EXE%" (
  echo Launching Ghillie Wars (Unity 6 HDRP - DirectX 12)...
  start "" "%EXE%" -screen-width 1600 -screen-height 900 -screen-fullscreen 0
) else (
  echo GhillieWars.exe not found. Open %~dp0unity-game in Unity 6 and run:
  echo   Menu: Ghillie Wars ^> Build Cross-Platform All
  pause
)
