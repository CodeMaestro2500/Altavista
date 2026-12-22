@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Instalando a Ponte da portaria ALTAVISTA ===
where py >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Instale o Python 3.11 ou mais novo em https://www.python.org/downloads/
  echo Marque "Add python.exe to PATH" na instalacao e rode este arquivo de novo.
  pause & exit /b 1
)
if not exist .venv py -3 -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install -r requirements.txt || (echo ERRO ao instalar bibliotecas & pause & exit /b 1)
if not exist "C:\Program Files\Tesseract-OCR\tesseract.exe" (
  echo Instalando o Tesseract OCR gratis - leitura de placas
  winget install -e --id UB-Mannheim.TesseractOCR --accept-source-agreements --accept-package-agreements
  if errorlevel 1 echo Nao consegui instalar sozinho. Baixe em https://github.com/UB-Mannheim/tesseract/wiki
)
python baixar_modelos.py || echo ATENCAO: modelos de rosto nao baixaram. A leitura de placa funciona; rosto fica desligado.
if not exist config.yaml copy config.exemplo.yaml config.yaml >nul
python -m ponte --config config.yaml --gerar-chave
echo.
echo Pronto. Agora abra o config.yaml no Bloco de Notas e cole: a URL, a chave da portaria,
echo o segredo local da ponte e a origem exata (Portaria - Configuracao) e as cameras.
echo Depois rode iniciar.bat. Para iniciar junto com o Windows, rode iniciar_com_windows.bat
pause
