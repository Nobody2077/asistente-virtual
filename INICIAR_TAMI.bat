@echo off
REM ==================================================================
REM  TAMI - orientadora virtual de UNIFRANZ
REM  Enciende las 4 piezas en orden y abre a Tami en el escritorio:
REM   1. Cerebro: llama-server (llama.cpp, Vulkan) + Qwen3.5-9B  (8080)
REM   2. Memoria de Unifranz: cerebro\servidor_tami.py           (8766)
REM   3. Voz: voz\servidor_voz.py con Kokoro                     (8767)
REM   4. Tami: Electron (src\tami\main.js)
REM  Ya NO necesita LM Studio (ver DOCUMENTACION.md).
REM ==================================================================
title Tami - Unifranz
set "T=%~dp0"
set "R=%T%..\"
set "TAMI_SEDE=El Alto"
set "TAMI_MOTOR=llamacpp"
set "TAMI_LLM_URL="
REM  Configuracion personal (cada uno la suya, NO va a git): copiar config_local.ejemplo.bat
if exist "%T%config_local.bat" call "%T%config_local.bat"
if defined TAMI_LLM_URL goto cerebro_propio

REM  --- Elegir cerebro segun la maquina (como Capri) ---
REM  TAMI_CEREBRO=9b o 3b en config_local.bat lo fuerza. Si no: 9B solo con >=16 GB de RAM y el archivo presente.
set "M9=%T%modelos\Qwen3.5-9B-Q4_K_M.gguf"
set "M3=%R%modelos\qwen2.5-3b-instruct-q4_k_m.gguf"
set "RAMGB=0"
for /f %%a in ('powershell -NoProfile -Command "[int]((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB)"') do set "RAMGB=%%a"
if not defined TAMI_CEREBRO (
    set "TAMI_CEREBRO=3b"
    if exist "%M9%" if %RAMGB% geq 15 set "TAMI_CEREBRO=9b"
)
REM  TAMI_GPU=0 apaga la tarjeta de video (todo en CPU). Por defecto: GPU si hay una dedicada
REM  (NVIDIA / Radeon RX / Arc; llama.cpp Vulkan sirve para las tres), si no, CPU.
set "GPUDED=0"
for /f %%g in ('powershell -NoProfile -Command "if (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA|Radeon RX|Arc' }) { 1 } else { 0 }"') do set "GPUDED=%%g"
if not defined TAMI_GPU (
    set "TAMI_GPU=0"
    if "%GPUDED%"=="1" set "TAMI_GPU=99"
)
if /i "%TAMI_CEREBRO%"=="9b" (
    set "MODELO_GGUF=%M9%"
    set "TAMI_MODELO=qwen3.5-9b"
) else (
    set "MODELO_GGUF=%M3%"
    set "TAMI_MODELO=qwen2.5-3b"
)
echo [1/4] Cerebro %TAMI_MODELO% (RAM %RAMGB% GB, capas en GPU: %TAMI_GPU%)...
echo       Desde un USB tarda 1-3 minutos en cargar: es normal.
curl -sf http://127.0.0.1:8080/health >nul 2>&1 || (
    start "Tami - cerebro" /min "%T%motor\llama-b12198\llama-server.exe" -m "%MODELO_GGUF%" -c 8192 -ngl %TAMI_GPU% -np 1 -fa auto --reasoning off --cache-ram 1024 --load-mode none --no-webui --host 127.0.0.1 --port 8080 --alias %TAMI_MODELO%
)
REM  -ngl capas en la GPU / -np 1 una ranura (usa su cache) / --reasoning off sin modo pensamiento
REM  --cache-ram 1024: a lo sumo 1 GB de RAM para recordar prompts (por defecto eran 8 GB)
REM  --load-mode none: carga el modelo entero a la RAM una vez (si no, leeria del USB lento mientras piensa)
REM  (en llama.cpp b12198 ya no existe --no-mmap: se reemplazo por --load-mode)
goto memoria

:cerebro_propio
echo [1/4] Cerebro propio: %TAMI_LLM_URL%  modelo: %TAMI_MODELO%
echo       (tiene que estar encendido: Ollama, LM Studio, etc.)

:memoria

echo [2/4] Memoria de Unifranz (Chroma)...
curl -sf http://127.0.0.1:8766/estado >nul 2>&1 || (
    set "PYTHONPATH=%R%windows\libs;%R%windows\rag_libs"
    set "PYTHONNOUSERSITE=1"
    start "Tami - memoria" /min "%R%windows\python\python.exe" "%T%cerebro\servidor_tami.py"
)

echo [3/4] Voz (Kokoro)...
REM la voz usa otro Python (3.13). Portatil: windows\python_voz + librerias de voz\.venv\Lib\site-packages
REM (el .venv solo no viaja: apunta al Python de uv de la PC donde se creo)
set "PYTHONPATH="
set "PYVOZ=%T%voz\.venv\Scripts\python.exe"
if exist "%R%windows\python_voz\python.exe" (
    set "PYVOZ=%R%windows\python_voz\python.exe"
    set "PYTHONPATH=%T%voz\.venv\Lib\site-packages"
    set "PYTHONNOUSERSITE=1"
)
curl -sf http://127.0.0.1:8767/estado >nul 2>&1 || (
    start "Tami - voz" /min "%PYVOZ%" -u "%T%voz\servidor_voz.py"
)
set "PYTHONPATH="

echo       Esperando a que el cerebro, la memoria y la voz esten listos...
set /a n=0
:esperar
REM ping espera ~1 s; timeout falla si la ventana no tiene teclado
ping -n 2 127.0.0.1 >nul
set /a n+=1
REM  300 vueltas (~5 min): desde un USB lento los Python tardan en leer sus librerias
if %n% geq 300 goto fallo
if defined TAMI_LLM_URL goto esperar_propio
curl -sf http://127.0.0.1:8080/health >nul 2>&1 || goto esperar
goto esperar_resto
:esperar_propio
curl -sf "%TAMI_LLM_URL%/models" >nul 2>&1 || goto esperar
:esperar_resto
curl -sf http://127.0.0.1:8767/estado >nul 2>&1 || goto esperar
curl -s http://127.0.0.1:8766/estado 2>nul | findstr /c:"true" >nul || goto esperar

echo [4/4] Abriendo a Tami...
cd /d "%T%"
REM  %* pasa las opciones: INICIAR_TAMI.bat --stand  = pantalla completa para la feria
REM  electron.exe directo: no necesita Node.js instalado (npx si)
if exist "node_modules\electron\dist\electron.exe" (
    "node_modules\electron\dist\electron.exe" src\tami\main.js %*
) else (
    call npx electron src\tami\main.js %*
)
exit /b 0

:fallo
echo [ERROR] Algo no arranco en 5 minutos. Mira las ventanas minimizadas "Tami - ...".
pause
exit /b 1
