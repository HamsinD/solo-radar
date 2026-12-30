@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0.." || exit /b 1
py -3 -X utf8 -E -s -B -c "import sys, sqlite3; sys.exit(sys.version_info < (3, 11))" >nul 2>&1
if not errorlevel 1 goto withpy
python -X utf8 -E -s -B -c "import sys, sqlite3; sys.exit(sys.version_info < (3, 11))" >nul 2>&1
if not errorlevel 1 goto withpython
echo Please install Python 3.11 or later with SQLite support.
goto problem
:withpy
py -3 -X utf8 -E -s -B -m soloradar.launch %*
goto result
:withpython
python -X utf8 -E -s -B -m soloradar.launch %*
:result
if not errorlevel 1 exit /b 0
:problem
pause
exit /b 1
