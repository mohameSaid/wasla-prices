@echo off
REM Publish an app update for the shops' "update app" button in Settings (double-click this file).
REM - Takes the current invoice.html + images + vendor, raises the version number if needed,
REM   signs the update and writes it to ..\publish\app
REM - Then double-click upload-to-github.cmd to send it to GitHub (shops see it within minutes).
REM - Try it first on this PC: try-app.cmd serves ..\publish too.
cd /d "%~dp0"
node scripts\publish-update.js %*
echo.
pause
