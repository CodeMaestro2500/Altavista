@echo off
cd /d "%~dp0"
call .venv\Scripts\activate.bat
echo Coloque fotos ou videos em .\teste (ou .\teste\cam1, .\teste\cam3 ...)
python -m ponte --config config.yaml --teste teste
pause
