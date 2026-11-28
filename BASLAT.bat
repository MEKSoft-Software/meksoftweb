@echo off
cd /d "%~dp0"
echo MEKSoft Web: http://localhost:8080 adresinde calisiyor. Bu pencereyi kapatmayin.
start "" http://localhost:8080/index.html
python -m http.server 8080 --bind 127.0.0.1
 if errorlevel 1 py -m http.server 8080 --bind 127.0.0.1
pause
