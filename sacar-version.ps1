# =====================================================================
#  sacar-version.ps1  ·  Release LOCAL de VETContable
# ---------------------------------------------------------------------
#  Compila la app, la firma, genera el latest.json y (si tenés gh
#  instalado) crea el release en GitHub y sube los archivos.
#
#  Uso:
#     .\sacar-version.ps1
#     .\sacar-version.ps1 -DriveJsonPath "C:\ruta\service-account.json"
#
#  Antes de correrlo: subí el numero de version en package.json y en
#  src-tauri\tauri.conf.json (los dos iguales, ej 0.2.2).
# =====================================================================

param(
  # Ruta al JSON de la service account de Drive. Si el archivo existe, se embebe
  # en el instalador para que las PCs nuevas queden con Drive ya conectado.
  # Dejá tu JSON una vez en esta ruta y listo (está fuera del repo).
  [string]$DriveJsonPath = "C:\dev\_vc_signing\drive-sa.json",
  # Ruta a la clave privada de firma del updater.
  [string]$KeyPath = "C:\dev\_vc_signing\vetcobranzas.key",
  # Ruta al archivo con la contraseña de esa clave.
  [string]$PassPath = "C:\dev\_vc_signing\vetcobranzas.pass",
  # owner/repo de GitHub.
  [string]$Repo = "lucassantangelo02/VETContable"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# 1. Leer la version de tauri.conf.json
$version = (Get-Content "src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json).version
if (-not $version) { throw "No pude leer la version de src-tauri\tauri.conf.json" }
$tag = "v$version"
Write-Host "==> Sacando version $tag" -ForegroundColor Cyan

# 2. Chequear que la version de package.json coincida
$pkgVersion = (Get-Content "package.json" -Raw | ConvertFrom-Json).version
if ($pkgVersion -ne $version) {
  throw "Las versiones no coinciden: tauri.conf.json=$version pero package.json=$pkgVersion. Igualalas antes de seguir."
}

# 3. Preparar variables de firma (y Drive si se paso)
#    La clave tiene contraseña (la guardamos en $PassPath). Ojo: el `tauri build`
#    SIEMPRE pide la contraseña aunque la clave no tuviera, y en PowerShell
#    `$env:VAR = ""` BORRA la variable (no la deja vacia) -> por eso una
#    contraseña no-vacia es lo unico que funciona de forma confiable.
if (-not (Test-Path $KeyPath))  { throw "No encuentro la clave de firma en $KeyPath" }
if (-not (Test-Path $PassPath)) { throw "No encuentro la contraseña de la clave en $PassPath" }
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $KeyPath -Raw).Trim()
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content $PassPath -Raw).Trim()
if ($DriveJsonPath -ne "" -and (Test-Path $DriveJsonPath)) {
  $env:VC_DRIVE_SA_JSON = (Get-Content $DriveJsonPath -Raw)
  Write-Host "    (Drive embebido: SI - desde $DriveJsonPath)" -ForegroundColor DarkGray
} else {
  Write-Host "    (Drive embebido: NO - no encontre $DriveJsonPath)" -ForegroundColor Yellow
  Write-Host "    Para que las PCs nuevas queden con Drive conectado, dejá tu JSON ahi." -ForegroundColor Yellow
}

# 4. Compilar
Write-Host "==> Compilando (la primera vez tarda; despues es mas rapido)..." -ForegroundColor Cyan
npm run tauri:build
if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion." }

# 5. Ubicar el instalador NSIS y su firma
$nsisDir = "src-tauri\target\release\bundle\nsis"
$exe = Get-ChildItem "$nsisDir\*_${version}_*-setup.exe" | Select-Object -First 1
if (-not $exe) { throw "No encontre el instalador en $nsisDir" }
$sigFile = "$($exe.FullName).sig"
if (-not (Test-Path $sigFile)) { throw "No encontre la firma .sig (.gitattributes/clave de firma?). Buscaba: $sigFile" }
$signature = (Get-Content $sigFile -Raw).Trim()
Write-Host "==> Instalador: $($exe.Name)" -ForegroundColor Green

# 6. Armar latest.json
$pubDate = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$downloadUrl = "https://github.com/$Repo/releases/download/$tag/$($exe.Name)"
$latest = [ordered]@{
  version   = $version
  notes     = "VETContable $tag"
  pub_date  = $pubDate
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $signature
      url       = $downloadUrl
    }
  }
}
$outDir = "release-out"
# Limpiar la carpeta para que NO queden instaladores/latest.json de versiones
# anteriores (si no, al subir el release se mezclan y se sube uno viejo).
if (Test-Path $outDir) { Remove-Item "$outDir\*" -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$latestPath = Join-Path $outDir "latest.json"
$json = $latest | ConvertTo-Json -Depth 5
# IMPORTANTE: escribir UTF-8 SIN BOM. `Set-Content -Encoding utf8` en
# PowerShell 5.1 agrega un BOM al principio que rompe el parser de Tauri
# ("Could not fetch a valid release JSON"). Usamos .NET para evitarlo.
[System.IO.File]::WriteAllText($latestPath, $json, (New-Object System.Text.UTF8Encoding($false)))
Copy-Item $exe.FullName (Join-Path $outDir $exe.Name) -Force
Write-Host "==> Generado: $latestPath" -ForegroundColor Green

# 7. Publicar el release
$gh = Get-Command gh -ErrorAction SilentlyContinue
if ($gh) {
  Write-Host "==> Publicando release con gh..." -ForegroundColor Cyan
  gh release create $tag (Join-Path $outDir $exe.Name) $latestPath `
     --repo $Repo --title "VETContable $tag" --notes "Actualizacion $tag"
  if ($LASTEXITCODE -ne 0) { throw "gh fallo al crear el release." }
  Write-Host ""
  Write-Host "LISTO. Release $tag publicado. Las apps se van a actualizar solas." -ForegroundColor Green
} else {
  Write-Host ""
  Write-Host "===================================================================" -ForegroundColor Yellow
  Write-Host " gh no esta instalado. Subi los 2 archivos a mano (1 minuto):" -ForegroundColor Yellow
  Write-Host "===================================================================" -ForegroundColor Yellow
  Write-Host " 1. Entra a: https://github.com/$Repo/releases/new"
  Write-Host " 2. En 'Choose a tag' escribi: $tag  -> 'Create new tag'"
  Write-Host " 3. Arrastra estos DOS archivos de la carpeta '$outDir':"
  Write-Host "      - $($exe.Name)"
  Write-Host "      - latest.json"
  Write-Host " 4. Click en 'Publish release'."
  Write-Host ""
  Write-Host " (Tip: instala gh una vez con 'winget install GitHub.cli' y la"
  Write-Host "  proxima este script sube todo solo.)"
  Write-Host "===================================================================" -ForegroundColor Yellow
  # Abrir la carpeta para que arrastre facil
  Start-Process explorer.exe (Resolve-Path $outDir)
}
