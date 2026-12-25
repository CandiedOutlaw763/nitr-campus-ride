@echo off
cd /d "%~dp0"
echo Keep this window open. Your phone must be on the same Wi-Fi.
python serve.py 5211 --lan
pause
