@echo off
title Ghillie Wars - Unity 6 HDRP Edition
set EXE=%~dp0unity-game\Builds\GhillieWars.exe
if exist "%EXE%" (
  echo Launching Ghillie Wars (Unity 6 HDRP)...
  start "" "%EXE%" -screen-width 1600 -screen-height 900 -screen-fullscreen 0
) else (
  echo GhillieWars.exe not found at %EXE%.
  echo Open %~dp0unity-game in Unity 6 (6000.4+) and run:
  echo   Menu: Ghillie Wars ^> Build All ^(Import, Materials, Scene ^& Windows .exe^)
  pause
)
