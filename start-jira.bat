@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "RT_KIND="
set "RT_EXE="
set "RT_DIR="
set "RT_VER="

if exist "%~dp0.runtime\node\node.exe" (
  set "RT_KIND=node"
  set "RT_EXE=%~dp0.runtime\node\node.exe"
  set "RT_DIR=%~dp0.runtime\node"
  goto :HaveRuntime
)
if exist "%USERPROFILE%\.bun\bin\bun.exe" (
  set "RT_KIND=bun"
  set "RT_EXE=%USERPROFILE%\.bun\bin\bun.exe"
  set "RT_DIR=%USERPROFILE%\.bun\bin"
  goto :HaveRuntime
)
where node >nul 2>&1
if %errorlevel% equ 0 (
  for /f "delims=" %%I in ('where node 2^>nul') do (
    for /f "usebackq tokens=1-6 delims=|" %%A in (`"%%~I" "%~dp0scripts\runtime-resolver.mjs" --print-best 2^>nul`) do (
      set "RT_KIND=%%A"
      set "RT_EXE=%%B"
      set "RT_VER=%%C"
      set "RT_DIR=%%D"
      goto :HaveRuntime
    )
  )
)

echo [jira-controller] Downloading portable Node.js LTS into .runtime\node (0%% Admin required)...
mkdir "%~dp0.runtime\_tmp" >nul 2>&1
curl.exe -fsSL "https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip" -o "%~dp0.runtime\_tmp\node.zip"
if %errorlevel% equ 0 (
  tar.exe -xf "%~dp0.runtime\_tmp\node.zip" -C "%~dp0.runtime\_tmp"
  if exist "%~dp0.runtime\_tmp\node-v22.14.0-win-x64\node.exe" (
    if exist "%~dp0.runtime\node" rmdir /s /q "%~dp0.runtime\node"
    move "%~dp0.runtime\_tmp\node-v22.14.0-win-x64" "%~dp0.runtime\node" >nul
    rmdir /s /q "%~dp0.runtime\_tmp" >nul 2>&1
    set "RT_KIND=node"
    set "RT_EXE=%~dp0.runtime\node\node.exe"
    set "RT_DIR=%~dp0.runtime\node"
    goto :HaveRuntime
  )
)
echo [jira-controller] Khong tim thay Node.js 22.5+ hoac Bun. Hay cai Node 22.5+ hoac giai nen vao .runtime\node\
pause
exit /b 1

:HaveRuntime
if not "%RT_DIR%"=="" set "PATH=%RT_DIR%;%PATH%"
if exist "%USERPROFILE%\.bun\bin\bun.exe" set "PATH=%USERPROFILE%\.bun\bin;%PATH%"

if exist "node_modules\jiti\lib\jiti.mjs" goto DepsReady
echo [jira-controller] Installing dependencies on first run...
where bun >nul 2>&1
if %errorlevel% equ 0 (
  call bun install
  if exist "node_modules\jiti\lib\jiti.mjs" goto DepsReady
)
where yarn >nul 2>&1
if %errorlevel% equ 0 (
  call yarn install
  if exist "node_modules\jiti\lib\jiti.mjs" goto DepsReady
)
where npm >nul 2>&1
if %errorlevel% equ 0 (
  call npm install --no-audit --no-fund
  if exist "node_modules\jiti\lib\jiti.mjs" goto DepsReady
)
echo [jira-controller] Failed to install dependencies ^(npm/yarn/bun^).
pause
exit /b 1

:DepsReady
call "%RT_EXE%" scripts/restart-cleanup.mjs
where bun >nul 2>&1
if %errorlevel% equ 0 (
  call bun run server/build.ts --build-only >nul 2>&1
)

if "%RT_KIND%"=="bun" (
  start "jira-controller" /min "%RT_EXE%" run server.ts --open
) else (
  start "jira-controller" /min "%RT_EXE%" bin/serve.mjs --open
)
endlocal
exit /b 0
