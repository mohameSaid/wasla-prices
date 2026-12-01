@echo off
REM Try the Wasla desktop app on this PC WITHOUT installing it (double-click this file).
REM - Runs the current app (invoice.html + images + vendor) in the official Electron 22 program.
REM - Uses its own test profile in desktop\sandbox: your real data and trial are not touched.
REM   Delete the desktop\sandbox folder to start again like a brand-new installation.
REM - "GitHub" is simulated at http://127.0.0.1:8787/ from desktop\sandbox\github:
REM   save prices.json / license.json there instead of uploading them to GitHub.
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (
  echo Run "npm install" in this folder first.
  pause
  exit /b 1
)
if not exist sandbox\github mkdir sandbox\github
if not exist sandbox\github\prices.json copy /y ..\publish\prices.json sandbox\github\ >nul
if not exist sandbox\github\license.json copy /y ..\publish\license.json sandbox\github\ >nul
start "Wasla - GitHub stand-in" /min node scripts\fake-github.js
call node scripts\sync-app.js
set ELECTRON_RUN_AS_NODE=
set INVOICE_TEST_USERDATA=%~dp0sandbox\data
set INVOICE_TEST_LICDIR=%~dp0sandbox\license
start "" node_modules\electron\dist\electron.exe .
