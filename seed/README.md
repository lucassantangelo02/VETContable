# Carpeta `seed/`

Esta carpeta se usa para distribuir un instalador con **datos pre-cargados**.

## Cómo funciona

Cuando ejecutás `empaquetar_con_datos.bat` (en lugar de `empaquetar.bat`), el
script copia tu base de datos actual de
`%APPDATA%\com.dorronsoro.vetcobranzas\vetcobranzas.db` a este lugar como
`seed\vetcobranzas.db`.

Después corre el empaquetado normal. El `installer.iss` detecta el archivo
gracias al flag `skipifsourcedoesntexist` y lo incluye dentro del `.exe` final.

Cuando el destinatario instala la app:

- Si **NO tiene** una DB previa en su `%APPDATA%`, se le copia esta semilla
  y abre la app con todos los datos cargados (credenciales de Drive, vets,
  viajantes, configuración, etc).
- Si **YA tiene** una DB previa (porque ya usó la app antes), no se le toca
  nada. El flag `onlyifdoesntexist` protege sus datos.

Al terminar el empaquetado, el script borra `seed\vetcobranzas.db`
automáticamente para que la DB con credenciales no quede en el código fuente.

## ⚠️ Seguridad

La DB contiene:

- El JSON de credenciales de la **service account de Google** (con private key).
- Todos los datos financieros (vets, pagos, viajantes).

El `.exe` generado con seed lo lleva embebido. **No lo subas a un link público
ni lo compartas con cualquiera.** Para Mediafire usá un link privado y
mandáselo solo al destinatario. Si en algún momento el .exe se filtra, rotá
la service account desde Google Cloud Console.

## Workflow normal

Para vos mismo cuando hacés releases:
```
empaquetar.bat
```
Genera un instalador sin semilla. Quien lo instale tiene que configurar
Drive por su cuenta.

Para la primera instalación a alguien que no quiere configurar nada:
```
empaquetar_con_datos.bat
```
Genera un instalador con TU DB embebida.
