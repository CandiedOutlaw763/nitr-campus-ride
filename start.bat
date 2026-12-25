@echo off
cd /d "%~dp0"
start "" http://localhost:5210/
python serve.py 5210
pause
