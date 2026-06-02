# Configuración de Google Drive API

Esta guía explica cómo crear las credenciales de Google que la app va a usar para conectarse a Drive y descargar los archivos de las carpetas configuradas. **Es una sola vez en la vida**, después la app se conecta sola.

Tiempo estimado: **15-20 minutos**.

---

## Paso 1 · Crear un proyecto en Google Cloud Console

1. Andá a https://console.cloud.google.com/ e iniciá sesión con la cuenta de Google del laboratorio (la misma donde están las carpetas de Drive).
2. Arriba a la izquierda, junto al logo "Google Cloud", hay un selector de proyecto. Click ahí → **"Nuevo proyecto"**.
3. Nombre del proyecto: `VetCobranzas` (o el que prefieras).
4. Organización: dejá en blanco si no usás Google Workspace.
5. Click **"Crear"**. Tarda 10-30 segundos.
6. Cuando aparezca la notificación "Crear proyecto: VetCobranzas... Listo", click en **"SELECCIONAR PROYECTO"** o seleccionalo desde el dropdown de arriba.

✅ Verificación: arriba dice "VetCobranzas" en el selector.

---

## Paso 2 · Habilitar la Google Drive API

1. En el menú de la izquierda (☰): **APIs y servicios** → **Biblioteca**.
2. En la barra de búsqueda, escribí `Google Drive API`.
3. Click en el resultado **"Google Drive API"**.
4. Click en el botón azul **"HABILITAR"**.
5. Esperá ~10 segundos. Te lleva a la página de la API habilitada.

✅ Verificación: arriba dice "API habilitada" con un check verde.

---

## Paso 3 · Configurar la pantalla de consentimiento OAuth

Antes de crear las credenciales, Google pide configurar qué información ven los usuarios cuando autorizan la app.

1. Menú izquierdo: **APIs y servicios** → **Pantalla de consentimiento de OAuth**.
2. Tipo de usuario: elegí **"Externo"**. Click "Crear".
3. Información de la app:
   - Nombre de la app: `VetCobranzas`
   - Correo electrónico de asistencia: tu mail
   - Logotipo: opcional, podés saltarlo
4. Información de contacto del desarrollador: tu mail. Click "Guardar y continuar".
5. **Scopes**: click "Agregar o quitar permisos". Filtrá por `drive` y marcá:
   - `.../auth/drive.readonly` — Ver y descargar archivos de Drive
   
   Click "Actualizar" → "Guardar y continuar".
6. **Usuarios de prueba**: agregá los mails que van a usar la app (el tuyo, el de tu mamá, el del dueño). Click "Guardar y continuar".
7. Resumen → "Volver al panel".

⚠️ Mientras la app esté en modo "En prueba" (que es como viene por default), sólo los mails listados como usuarios de prueba pueden conectarse. Si más adelante necesitás que cualquiera pueda usarla, hay que pasarla a "En producción" y Google revisa la app (~1 semana). Para uso interno con 3 personas, "En prueba" alcanza y sobra.

✅ Verificación: en "Pantalla de consentimiento de OAuth" dice estado "En prueba" y aparecen los usuarios de prueba.

---

## Paso 4 · Crear las credenciales OAuth

1. Menú izquierdo: **APIs y servicios** → **Credenciales**.
2. Click **"+ CREAR CREDENCIALES"** → **"ID de cliente de OAuth"**.
3. Tipo de aplicación: **"Aplicación de escritorio"** (NO web, NO Android).
4. Nombre: `VetCobranzas Desktop`.
5. Click **"Crear"**.

Te muestra una ventana con dos valores que vas a usar:

```
ID de cliente:   123456789012-abc...apps.googleusercontent.com
Secreto del cliente:  GOCSPX-xxxxxxxxxxxx
```

6. **Click en "DESCARGAR JSON"** y guardalo en un lugar seguro. El archivo se llama tipo `client_secret_xxxx.json`.

⚠️ Tratalo como una contraseña: no lo subas a internet, no lo compartas por mail, no lo pongas en un repo público. Es tu llave para acceder al Drive del laboratorio.

✅ Verificación: tenés el archivo JSON descargado y los dos valores anotados (o el JSON listo para abrir).

---

## Paso 5 · Identificar las carpetas de Drive

Necesitás los **IDs** de las carpetas donde caen los resúmenes y las cobranzas. El ID es la parte de la URL después de `/folders/`.

Ejemplo:
```
https://drive.google.com/drive/folders/1rGTUWOcDktxxTpQH1lDVyeNCNZDzreiu
                                       └────────── este es el ID ─────────┘
```

Anotá ambos:
- ID carpeta resúmenes de cuenta: `__________________________________`
- ID carpeta cobranzas / pagos:    `__________________________________`

(Si ya los tenés del sistema AppSheet anterior, son los mismos.)

---

## Paso 6 · (Cuando esté implementado) · Pegar las credenciales en la app

En la app:
1. Sidebar → "Configuración" → tab "Carpetas Drive".
2. Vas a ver dos campos nuevos: `Client ID` y `Client Secret`. Pegá ahí los valores del paso 4.
3. Pegá los IDs de las carpetas del paso 5.
4. Click **"Conectar Google"**.
5. Se abre el navegador con la pantalla de consentimiento de Google. Logueate con la cuenta del laboratorio.
6. Aceptá los permisos de "Ver archivos de Drive".
7. La pestaña del navegador muestra "Conexión exitosa, podés cerrar esta ventana".
8. Volvé a la app: ahora dice "Conectado como xxx@gmail.com".

A partir de ahí, el botón "Sincronizar ahora" del sidebar descarga todos los archivos de las carpetas y los procesa.

⚠️ **Aclaración sobre la implementación actual:** Hoy la app NO tiene esta funcionalidad implementada todavía. La interfaz dice "pendiente". El paso 6 funciona en cuanto agreguemos el plugin OAuth en la próxima fase. Mientras tanto, dejá las credenciales guardadas en un lugar seguro (el JSON del paso 4).

---

## Troubleshooting

### "Esta app no está verificada"
Aparece la primera vez que autorizás. Es normal mientras la app esté en modo "En prueba".
Click en "Configuración avanzada" → "Ir a VetCobranzas (no seguro)" → continuar.

### "Acceso denegado: usuario no autorizado"
Tu mail no está en la lista de usuarios de prueba. Volvé al Paso 3, punto 6, y agregalo.

### "El proyecto excedió la cuota"
Drive API tiene límites generosos (cientos de requests por minuto). Si los ves, es porque algo está mal en el código (loop infinito) — no es algo que tengas que pagar ni nada parecido.

### Perdí el archivo JSON con las credenciales
Volvé a https://console.cloud.google.com/ → APIs y servicios → Credenciales. Click en el ID de cliente OAuth que creaste. Podés descargarlo de nuevo o copiar el secret.

---

© 2026 — Laboratorio Dorronsoro
