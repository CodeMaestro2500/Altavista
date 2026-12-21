@echo off
chcp 65001 >nul
cd /d "%~dp0"
call .venv\Scripts\activate.bat
:de_novo
python -m ponte --config config.yaml %*
echo A ponte parou. Reiniciando em 10 segundos (feche esta janela para parar de vez)...
timeout /t 10 >nul
goto de_novo
