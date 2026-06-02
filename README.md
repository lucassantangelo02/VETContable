# VetCobranzas Desktop

Sistema de gestión de cobranzas para Laboratorio Dorronsoro. Aplicación de escritorio basada en **Tauri + React + TypeScript**.

---

## Cómo arrancar — modo desarrollo en navegador

Esto es lo que ya venías usando. Sirve para iterar rápido en la UI.

```bash
npm install
npm run dev
# abrir http://localhost:5173
```

---

## Cómo arrancar — modo Tauri (ventana de escritorio)

Requisitos previos en Windows (sólo la primera vez):

### 1. Microsoft C++ Build Tools

Tauri compila código nativo, así que necesita el compilador de C++ de Microsoft.

1. Descargar: https://visualstudio.microsoft.com/visual-cpp-build-tools/
2. Ejecutar el instalador.
3. En el wizard, marcar la opción **"Desarrollo para escritorio con C++"** (Desktop development with C++).
4. Confirmar y esperar (~10-15 min, descarga ~3 GB).

### 2. Rust (toolchain de compilación)

1. Descargar: https://www.rust-lang.org/tools/install
2. Bajar `rustup-init.exe` y ejecutarlo.
3. Cuando pregunte, elegí la opción **1) Proceed with installation** (default).
4. Esperá a que termine (~3-5 min).
5. **Cerrá y abrí la terminal de nuevo** para que tome la nueva variable de PATH.

Verificá que está todo:

```cmd
rustc --version
cargo --version
```

Tienen que devolver una versión (ej. `rustc 1.83.0`). Si dicen "no se reconoce", reiniciá la terminal.

### 3. WebView2

Viene preinstalado en Windows 10 21H2 y Windows 11. Si tu Windows es más viejo, bajalo de https://developer.microsoft.com/microsoft-edge/webview2/.

### 4. Correr la app en modo desarrollo

Una vez que tengas Rust + Build Tools instalados:

```cmd
cd C:\dev\vetcobranzas
npm install
npm run tauri:dev
```

**Importante:** la primera vez tarda **5-10 minutos** porque Cargo descarga y compila todas las dependencias de Rust de Tauri. Las siguientes veces arranca en 5 segundos.

Cuando termine, vas a ver una ventana nativa de Windows con tu app.

### 5. Generar el `.exe` instalable

Cuando esté todo andando bien y quieras la versión "para instalar":

```cmd
npm run tauri:build
```

Esto produce **dos** instaladores en `src-tauri/target/release/bundle/`:

- `msi/VetCobranzas_0.1.0_x64_es-ES.msi` — instalador estilo Windows clásico
- `nsis/VetCobranzas_0.1.0_x64-setup.exe` — instalador estilo NSIS (más liviano)

Cualquiera sirve. El `.exe` es más chico, el `.msi` es más "corporativo". Pasale uno a tu mamá y al dueño y lo instalan como cualquier programa.

El bundle final pesa **~10-15 MB** (vs los 150 MB de Electron).

---

## Estructura del proyecto

```
vetcobranzas/
├── package.json              ← deps de npm + scripts
├── vite.config.ts            ← config de Vite (con ajustes para Tauri)
├── index.html
├── public/
│   └── logo-dorronsoro.png   ← logo procesado con transparencia
├── src/                      ← TODO el frontend (React + TS)
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── components/           ← Sidebar, Modal, Icon, AlertaDesconocidos…
│   ├── pages/                ← 11 pantallas
│   ├── modals/               ← Configuración, Historial, AgregarVeterinario
│   ├── store/                ← Zustand: config, historial, mock data
│   └── lib/                  ← format helpers
└── src-tauri/                ← TODO el backend nativo (Rust)
    ├── Cargo.toml            ← deps de Rust
    ├── tauri.conf.json       ← config de la app empaquetada
    ├── build.rs
    ├── src/
    │   ├── main.rs           ← entry point
    │   └── lib.rs            ← donde van plugins y comandos custom
    ├── capabilities/
    │   └── default.json      ← permisos otorgados al frontend
    └── icons/                ← iconos generados desde el logo
```

---

## ¿Dónde se guardan los datos?

**A partir de la Fase 3 (actual), todo va a SQLite.**

| Tipo de dato | Tabla | Ubicación física |
|---|---|---|
| Maestro de veterinarios | `veterinarios` | `%APPDATA%\com.dorronsoro.vetcobranzas\vetcobranzas.db` |
| Resumen consolidado por vet | `resumen` | (idem) |
| Viajantes | `viajantes` | (idem) |
| Pagos sin viajante (DESCONOCIDOS) | `desconocidos` | (idem) |
| Faltantes (sin resumen subido) | `faltantes` | (idem) |
| Snapshots del historial mensual | `snapshots` | (idem) |
| Logs del sistema | `logs` | (idem) |
| Configuración del usuario | `config` (key-value) | (idem) |

La DB se crea automáticamente la primera vez que abrís la app. En modo navegador (`npm run dev`) usa un mock in-memory — los datos se pierden al refrescar pero te deja desarrollar UI sin Tauri.

**Migración automática desde la versión anterior:** la primera vez que abrís la app post-SQLite, detecta si hay datos viejos en `localStorage` (configuración + snapshots de historial) y los importa solos. No tenés que hacer nada.

**Backup:** copiando el archivo `vetcobranzas.db` a otro lugar tenés un backup completo. La app no se da cuenta si lo movés/copiás (la DB no está abierta cuando la app está cerrada).

---

## ¿Dónde se guardan los datos? (estado anterior, para referencia)

Hasta la Fase 2 todo estaba dividido entre `data.ts` (los 246 vets embebidos en el bundle) y `localStorage` (config + historial). Eso quedó atrás.

---

## Roadmap

### ✅ Fase 0 — Frontend funcional
- 11 pantallas portadas a React + TypeScript
- Modo oscuro funcional
- Modal de configuración + historial mensual + agregar veterinarios
- Filtros de aging y desconocidos
- Datos reales del Excel embebidos para validación contra AppSheet

### ✅ Fase 1 — Empaquetado nativo (Tauri)
- Setup de Tauri 2 con todos los archivos de configuración
- Iconos generados desde el logo del laboratorio
- HashRouter (compatible con `tauri://` scheme)
- Scripts npm `tauri:dev` y `tauri:build`

### ✅ Fase 3 — SQLite (esta versión)
- Plugin `tauri-plugin-sql` integrado
- Schema con 8 tablas (veterinarios, viajantes, resumen, snapshots, logs, etc.)
- Adapter universal `getDb()` que enruta a SQLite real (Tauri) o in-memory (navegador)
- Seeder automático: la primera vez carga los 246 vets del Excel
- Migración automática desde localStorage de la versión anterior
- BootLoader con splash screen mientras la DB inicializa
- Logs y snapshots persistidos en DB

### 🔜 Fase 2 — Drive + parser real
- Plugin `tauri-plugin-oauth` para autenticar con Google
- Plugin `tauri-plugin-http` para llamar a Drive API v3
- Listado y descarga de archivos de las carpetas configuradas
- Portar el parser de Apps Script a TypeScript:
  - `procesarResumenesCuenta`: detección de FC/DI/ND/NC/REC/CI con descuento de NC sobre buckets de aging
  - `procesarCobranzas`: lectura de archivos de pagos
  - `normalizarNombre`, `limpiarMonto`, `calcularTramoAging` (ya están portados, falta cablearlos)
- Tests para validar que los números coinciden con AppSheet
- **Setup previo necesario:** ver `DRIVE_SETUP.md` para los pasos de Google Cloud Console.

### 🔜 Fase 4 — File watcher + reportes
- Plugin `notify` para detectar archivos nuevos en las carpetas
- Sincronización automática al detectar cambios
- Generación de PDFs con `pdf-lib`
- Exportación a Excel con `xlsx`

---

## Troubleshooting

### "rustc no se reconoce"
Reiniciá la terminal después de instalar Rust. Si seguís con el problema, agregá manualmente al PATH: `C:\Users\<usuario>\.cargo\bin`.

### "linker `link.exe` not found"
Falta Microsoft C++ Build Tools. Volvé al paso 1.

### `tauri:dev` queda colgado en "Compiling"
Es normal la primera vez (5-10 min). Si tarda mucho más, abrí Task Manager y mirá si `cargo.exe` está usando CPU. Si no está corriendo, cancelá con Ctrl+C y reintentá.

### El antivirus bloquea el `.exe` empaquetado
Pasa con builds no firmados. Para producción real conviene firmar el binario con un certificado de code signing (lo vemos en una fase posterior si hace falta). Mientras tanto, agregar la carpeta como excepción.

---

© 2026 — Desarrollo a medida para Laboratorio Dorronsoro
