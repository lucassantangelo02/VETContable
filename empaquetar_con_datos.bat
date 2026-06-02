@echo off
REM ============================================================
REM  VetCobranzas - empaquetado CON DATOS pre-cargados
REM
REM  Para que sirve:
REM    Genera un instalador que YA INCLUYE tu base de datos actual
REM    (credenciales de Drive, vets, viajantes, todo lo configurado).
REM    Cuando la persona destino lo instala, abre la app y tiene
REM    todo listo SIN tener que cargar el JSON ni configurar nada.
REM
REM  Cuando usarlo:
REM    - Primera vez que le instalas la app a alguien (tu mama, otro vet).
REM    - Cuando alguien re-instala desde cero y queres que arranque
REM      con datos.
REM
REM  Cuando NO usarlo:
REM    - Para vos mismo (usa empaquetar.bat normal).
REM    - Para distribuir actualizaciones a alguien que YA tiene la app
REM      con sus propios datos (esos datos se respetan igual gracias al
REM      flag onlyifdoesntexist, pero si te equivocaste y pasaste a
REM      otra persona, podrias enviarle credenciales que no son las de
REM      ella).
REM
REM  Como funciona:
REM    1. Cierra la app si esta abierta (libera el archivo .db).
REM    2. Copia tu DB actual de %APPDATA% a la carpeta seed\ del proyecto.
REM    3. Llama a empaquetar.bat normal, que ahora va a incluir la semilla.
REM    4. Cuando termina, BORRA la semilla de seed\ para que no quede
REM       data sensible (credenciales de Google) en el codigo fuente.
REM
REM  IMPORTANTE - SEGURIDAD:
REM    El instalador generado contiene tu JSON de credenciales de Google
REM    embebido. No lo subas a un link publico ni lo compartas con
REM    cualquiera. Para Mediafire usa un link que solo le pases a la
REM    persona destino. Si en algun momento el .exe se filtra, rota la
REM    service account en Google Cloud Console.
REM ============================================================

setlocal enabledelayedexpansion
cd /d "%~dp0"

echo.
echo ========================================
echo  VetCobranzas - Empaquetado CON DATOS
echo ========================================
echo.

REM ---------- 1. Verificar que existe la DB de origen ----------
set "SOURCE_DB=%APPDATA%\com.dorronsoro.vetcobranzas\vetcobranzas.db"
echo [1/4] Buscando tu base de datos actual...
echo       Ruta: %SOURCE_DB%

if not exist "%SOURCE_DB%" (
    echo.
    echo ERROR: no se encontro tu DB en AppData.
    echo Esto significa que NUNCA abriste VetCobranzas en esta PC, o que
    echo la app usa otro identifier. Abri la app al menos una vez,
    echo configurala como queres, despues volve a correr este script.
    pause
    exit /b 1
)
echo       OK - DB encontrada.
echo.

REM ---------- 2. Cerrar la app si esta abierta ----------
echo [2/4] Cerrando VetCobranzas por si esta abierta...
REM /F = forzar, /IM = por nombre de imagen, redireccion para no llenar
REM la consola con "no se encontro el proceso" si no estaba abierta.
taskkill /F /IM vetcobranzas.exe >nul 2>&1
REM Pequena pausa para que Windows libere los handles del archivo.
timeout /t 1 /nobreak >nul
echo       OK.
echo.

REM ---------- 3. Copiar la DB a seed\ ----------
echo [3/4] Copiando DB a seed\vetcobranzas.db...
if not exist "seed" mkdir "seed"
copy /Y "%SOURCE_DB%" "seed\vetcobranzas.db" >nul
if errorlevel 1 (
    echo.
    echo ERROR: no se pudo copiar la DB. Capaz quedo lockeada por la app.
    echo Cerra VetCobranzas manualmente y volve a correr este script.
    pause
    exit /b 1
)

REM Tamano para verificar que se copio algo razonable
for %%A in ("seed\vetcobranzas.db") do set "DB_SIZE=%%~zA"
echo       OK - copiados !DB_SIZE! bytes.
echo.

REM ---------- 4. Llamar al empaquetar normal ----------
echo [4/4] Compilando con la semilla incluida...
echo.
call empaquetar.bat
set "BUILD_RESULT=%errorlevel%"

REM ---------- Cleanup - SIEMPRE borrar la semilla ----------
REM Esto corre haya pasado lo que haya pasado (exito o error) para no
REM dejar la DB con credenciales en el repo / carpeta del proyecto.
echo.
echo Limpiando: borrando seed\vetcobranzas.db del proyecto...
if exist "seed\vetcobranzas.db" del /Q "seed\vetcobranzas.db"
echo       OK - semilla eliminada.

if not "%BUILD_RESULT%"=="0" (
    echo.
    echo El empaquetado fallo. Revisa los mensajes de arriba.
    pause
    exit /b %BUILD_RESULT%
)

echo.
echo ========================================
echo  LISTO - instalador con datos generado
echo ========================================
echo.
echo El .exe esta en la carpeta installer\ y YA INCLUYE tu DB.
echo Cuando la persona destino lo instale:
echo   1. Va a abrir la app y va a tener TODOS los datos cargados.
echo   2. Va a tener el JSON de Drive conectado.
echo   3. Va a poder sincronizar de una sin configurar nada.
echo.
echo RECORDATORIO DE SEGURIDAD:
echo   El instalador contiene tus credenciales de Google. No lo subas a
echo   un link publico. Para Mediafire usa un link directo y mandaselo
echo   solo a la persona destino.
echo.
pause
endlocal
