# Actualizaciones automáticas y release

La app se actualiza sola: al abrirse chequea el último release de GitHub y, si
hay una versión nueva, avisa con un banner y la instala con un click. También
se puede buscar manualmente en **Configuración → Avanzado → Actualizaciones**.

Para que funcione hay que configurar **3 secretos** en el repo (una sola vez) y
después cada versión nueva se publica subiendo un tag.

## 1. Secretos del repositorio (una sola vez)

En GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
Crear estos tres:

| Secreto | Valor |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | El contenido del archivo `C:\dev\_vc_signing\vetcobranzas.key` (la clave privada de firma, pegada tal cual). |
| `VC_DRIVE_SA_JSON` | El JSON completo de la service account de Drive (el mismo que hoy se pega en la app). |

> No hace falta el secreto `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: la clave se
> generó sin contraseña, y GitHub no permite guardar un secreto vacío. El
> workflow lo resuelve solo (queda en blanco).

> ⚠️ La **clave pública** ya quedó embebida en `src-tauri/tauri.conf.json`
> (`plugins.updater.pubkey`). La **privada** vive sólo en `C:\dev\_vc_signing\`
> y en el secreto de GitHub — nunca se commitea. Si se pierde, las
> actualizaciones dejan de poder firmarse y hay que regenerar la clave y volver
> a sacar una versión.

## 2. Publicar una versión nueva

1. Subir el número de versión en **dos** archivos (tienen que coincidir):
   - `package.json` → `"version"`
   - `src-tauri/tauri.conf.json` → `"version"`
2. Commitear y crear el tag con la **misma** versión, con prefijo `v`:
   ```bash
   git add -A
   git commit -m "v0.2.0"
   git tag v0.2.0
   git push origin main --tags
   ```
3. GitHub Actions (workflow `.github/workflows/release.yml`) compila, firma y
   publica el release con el instalador y el archivo `latest.json`.
4. Las apps ya instaladas detectan la versión nueva al abrirse y se actualizan.

## 3. La primera instalación

La primera vez hay que instalar la app a mano (el instalador `.exe` que genera
el release, o el que ya tengas). A partir de ahí, las siguientes versiones se
actualizan solas — ya no hay que mandar el link de MediaFire.

## Notas

- El endpoint del updater apunta a
  `https://github.com/lucassantangelo02/VETContable/releases/latest/download/latest.json`.
  Si cambia el nombre/owner del repo, actualizar ese endpoint en `tauri.conf.json`.
- Como el repo es público, el `.exe` publicado contiene embebido el JSON de
  Drive (acceso de solo-lectura a las carpetas de resúmenes y cobranzas). Si
  alguna vez querés cortar ese acceso, rotás la service account en Google Cloud
  y sacás una versión nueva.
