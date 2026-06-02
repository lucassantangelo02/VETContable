; ============================================================
;  VetCobranzas - configuracion de Inno Setup
;
;  Este archivo le dice a Inno Setup como construir el instalador
;  .exe final que el usuario va a ejecutar para instalar la app.
;
;  Para compilar: abrir con Inno Setup Compiler (ISCC) o correr
;  el script empaquetar.bat que lo hace todo automatico.
; ============================================================

#define MyAppName        "VetCobranzas"
#define MyAppVersion     "0.1.0"
#define MyAppPublisher   "Laboratorio Dorronsoro"
#define MyAppURL         "https://laboratoriodorronsoro.com"
#define MyAppExeName     "vetcobranzas.exe"
#define MyAppDescription "Sistema de gestion de cobranzas"

[Setup]
; AppId: UUID unico de la aplicacion. Inno Setup lo usa para identificar
; la instalacion al desinstalar/upgradear. NO CAMBIAR entre versiones
; (si cambia, Windows piensa que es otra app distinta).
AppId={{B3F8D8A2-7C4E-4F2B-9A1C-DC5E1F8B9A23}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
AppCopyright=© 2026 {#MyAppPublisher}

; Carpeta de instalacion por defecto: C:\Program Files\VetCobranzas
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
DisableWelcomePage=no

; Requiere permisos de admin para instalar en Program Files.
PrivilegesRequired=admin

; Donde queda el instalador final + como se llama.
OutputDir=installer
OutputBaseFilename=VetCobranzas_Setup_{#MyAppVersion}

; Compresion y velocidad: lzma2 con solid es el balance estandar para apps
; chicas (~10-15 MB). Si quisieras builds mas rapidos podes bajar a "zip".
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

; Icono del instalador y del programa instalado.
SetupIconFile=src-tauri\icons\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}

; Mostrar el splash de Inno Setup en el wizard (look mas moderno).
ShowLanguageDialog=no

; Solo Windows 10+ (Tauri WebView2 lo requiere).
MinVersion=10.0

; Arquitectura: solo x64. Si en algun momento hay que hacer build para ARM
; o 32-bit, se agregan aca con los binarios correspondientes.
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
; Tareas opcionales que el usuario marca/desmarca en el wizard.
Name: "desktopicon";   Description: "Crear un acceso directo en el &escritorio";       GroupDescription: "Iconos adicionales:"; Flags: checkedonce
Name: "quicklaunchicon"; Description: "Crear acceso en la &barra de inicio rapido";   GroupDescription: "Iconos adicionales:"; Flags: unchecked

[Files]
; El binario principal — viene de la salida de `tauri:build`.
Source: "src-tauri\target\release\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

; SEMILLA DE BASE DE DATOS (opcional).
; Si existe `seed\vetcobranzas.db` en la carpeta del proyecto al momento de
; compilar el instalador, se copia a `%APPDATA%\com.dorronsoro.vetcobranzas\`
; del usuario que corre el instalador. Esto sirve para distribuirle a alguien
; una versión "pre-poblada" con todos los datos y credenciales ya cargadas,
; así abre la app y no tiene que configurar nada.
;
; Flags importantes:
;   onlyifdoesntexist     → si el usuario ya tiene una DB, NO se pisa. Esto
;                           protege en futuras actualizaciones: la primera
;                           instalación siembra, las siguientes no tocan.
;   skipifsourcedoesntexist → si compilás el instalador SIN haber generado
;                           la semilla, no falla — simplemente no incluye
;                           seed y la app arranca vacía en la PC destino.
;
; Para generar la semilla, correr `empaquetar_con_datos.bat` en vez de
; `empaquetar.bat`. El script de "con datos" copia tu DB actual de AppData
; a `seed\` antes de compilar.
Source: "seed\vetcobranzas.db"; DestDir: "{userappdata}\com.dorronsoro.vetcobranzas"; Flags: onlyifdoesntexist skipifsourcedoesntexist uninsneveruninstall

; NOTA: Tauri 2 produce un binario standalone — todas las dependencias
; nativas (sqlite, jsonwebtoken, reqwest, etc.) van compiladas dentro
; del .exe. El unico requisito externo es WebView2 Runtime, que viene
; preinstalado en Windows 10 21H2+ y Windows 11.
;
; Si en algun momento hay que distribuir a un Windows mas viejo, agregar
; aca el bootstrap de WebView2:
;   Source: "MicrosoftEdgeWebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
; Menu Inicio
Name: "{group}\{#MyAppName}";              Filename: "{app}\{#MyAppExeName}"; Comment: "{#MyAppDescription}"
Name: "{group}\Desinstalar {#MyAppName}";  Filename: "{uninstallexe}"

; Escritorio (opcional, tarea desktopicon)
Name: "{autodesktop}\{#MyAppName}";        Filename: "{app}\{#MyAppExeName}"; Comment: "{#MyAppDescription}"; Tasks: desktopicon

; Quick Launch (opcional, tarea quicklaunchicon)
Name: "{userappdata}\Microsoft\Internet Explorer\Quick Launch\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: quicklaunchicon

[Run]
; Ofrecer al usuario abrir la app al terminar la instalacion.
Filename: "{app}\{#MyAppExeName}"; Description: "Iniciar {#MyAppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Limpieza opcional al desinstalar. La base de datos de SQLite vive en
; %APPDATA%\com.dorronsoro.vetcobranzas\ — la dejamos intacta a proposito
; para que el usuario pueda reinstalar sin perder datos. Si quisieras un
; "clean uninstall", descomentar la linea siguiente:
;
; Type: filesandordirs; Name: "{userappdata}\com.dorronsoro.vetcobranzas"

[Code]
// Procedimiento que corre antes de instalar.
// Si la app esta corriendo, intentamos cerrarla silenciosamente para evitar
// el error tipico de "archivo en uso" cuando el .exe esta lockeado por Windows.
function InitializeSetup(): Boolean;
var
  ResultCode: Integer;
begin
  Result := True;
  // Tratar de matar instancias previas si las hay (silencioso, sin error si no existen).
  Exec('taskkill.exe', '/F /IM ' + '{#MyAppExeName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;
