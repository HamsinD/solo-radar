#!/bin/sh
# Finder may see only Apple's bundled interpreter even with a newer Python installed.
set -eu
for candidate in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3 \
    /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do
    if command -v "$candidate" >/dev/null 2>&1 &&
       "$candidate" -E -s -B -c 'import sys, sqlite3; sys.exit(sys.version_info < (3, 11))' 2>/dev/null; then
        exec "$candidate" -E -s -B -m soloradar.launch "$@"
    fi
done
printf '%s\n' 'Install Python 3.11+ with SQLite, then open SoloRadar again. 请先安装带 SQLite 的 Python 3.11 或更新版本。' >&2
exit 1
