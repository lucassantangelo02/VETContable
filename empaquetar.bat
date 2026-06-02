@echo off
REM ============================================================
REM  VetCobranzas — script de empaquetado para Windows
REM
REM  Qué hace, paso a paso:
REM    1. Instala/actualiza dependencias npm
REM    2. Compila el frontend (Vite) + el binario nativo (Tauri/Rust)
REM    3. Verifica que el .exe haya quedado en su lugar
REM    4. Invoca a Inno Setup para producir el instalador final
REM
REM  ¿Querés un instalador CON tus datos pre-cargados (para que el
REM  destinatario no tenga que configurar el JSON de Drive ni nada)?
REM  Usá `empaquetar_con_datos.bat` en lugar de este.
REM
REM  Requisitos previos (una sola vez por equipo de build):
REM    - Node.js >= 18
REM    - Rust (rustup) + MSVC C++ Build Tools
REM    - Inno Setup 6 (https://jrsoftware.org/isdl.php)
REM
REM  Uso:
REM    Desde la carpeta raíz del proyecto, doble-clic o:
REM      > empaquetar.bat
REM
REM  Resultado:
REM    installer\VetCobranzas_Setup_<version>.exe
REM ============================================================

setlocal enabledelayedexpansion
cd /d "%~dp0"

echo.
echo ========================================
echo  VetCobranzas - Empaquetado
echo ========================================
echo.

REM ---------- 1. Dependencias npm ----------
echo [1/4] Instalando dependencias npm...
call npm install
if errorlevel 1 (
    echo.
    echo ERROR: npm install fallo. Revisa la salida de arriba.
    pause
    exit /b 1
)
echo.

REM ---------- 2. Compilar la app con Tauri ----------
echo [2/4] Compilando aplicacion (Vite + Tauri)...
echo       La primera vez puede tardar 5-10 minutos: Cargo compila
echo       todas las dependencias nativas. Despues son segundos.
echo.
call npm run tauri:build
if errorlevel 1 (
    echo.
    echo ERROR: tauri:build fallo. Revisa la salida de arriba.
    echo Causas tipicas:
    echo   - Falta Rust toolchain (rustup default stable)
    echo   - Falta MSVC C++ Build Tools
    echo   - Conflicto con antivirus en src-tauri\target
    pause
    exit /b 1
)
echo.

REM ---------- 3. Verificar el .exe ----------
set "EXE_PATH=src-tauri\target\release\vetcobranzas.exe"
echo [3/4] Verificando binario en %EXE_PATH%...
if not exist "%EXE_PATH%" (
    echo.
    echo ERROR: no se encontro %EXE_PATH%
    echo Algo fallo en el paso de Tauri.
    pause
    exit /b 1
)
echo       OK — binario listo.
echo.

REM ---------- 4. Inno Setup ----------
echo [4/4] Generando instalador con Inno Setup...

REM Buscar ISCC.exe en las rutas conocidas
set "ISCC="
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"  set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe"       set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles(x86)%\Inno Setup 5\ISCC.exe"  set "ISCC=%ProgramFiles(x86)%\Inno Setup 5\ISCC.exe"

if "%ISCC%"=="" (
    echo.
    echo ERROR: Inno Setup no encontrado.
    echo Descargalo de: https://jrsoftware.org/isdl.php
    echo Despues de instalarlo, volve a correr este script.
    pause
    exit /b 1
)

echo       Usando: %ISCC%
echo.
"%ISCC%" installer.iss
if errorlevel 1 (
    echo.
    echo ERROR: Inno Setup fallo al compilar el instalador.
    pause
    exit /b 1
)
echo.

REM ---------- Fin ----------
echo ========================================
echo  Empaquetado finalizado correctamente
echo ========================================
echo.
echo Instalador generado en: installer\
dir /b installer\*.exe 2>nul
echo.
pause
endlocal
