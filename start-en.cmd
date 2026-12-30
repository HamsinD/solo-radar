@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
tools\launch.cmd serve --lang en %*
