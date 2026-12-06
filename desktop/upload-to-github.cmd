@echo off
REM Send the publish folder (license.json, prices.json and app updates) to GitHub (double-click this file).
REM GitHub Pages serves it at https://mohamesaid.github.io/wasla-prices/publish/ - shops see changes within minutes.
REM Only the publish folder is committed; other changed files in the project are left as they are.
cd /d "%~dp0.."
if not exist .nojekyll type nul > .nojekyll
git add -A publish .nojekyll
git commit -m "Publish: prices / licenses / app update" -- publish .nojekyll
git push
echo.
pause
