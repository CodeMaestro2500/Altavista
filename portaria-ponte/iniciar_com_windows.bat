@echo off
cd /d "%~dp0"
schtasks /Create /F /TN "ALTAVISTA Ponte da portaria" /SC ONLOGON /RL LIMITED /TR "\"%~dp0iniciar.bat\""
if errorlevel 1 (echo Nao consegui criar a tarefa. Rode como administrador.) else (echo OK: a ponte vai abrir sozinha quando o Windows entrar.)
pause
