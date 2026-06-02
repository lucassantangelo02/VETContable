// Módulo de integración con Google Drive vía Service Account.
//
// Flujo:
//   1. Frontend pega el JSON de la service account → guardado en SQLite.
//   2. Frontend pide listar/descargar archivos.
//   3. Acá generamos un JWT firmado con RSA-SHA256 usando la llave privada.
//   4. Cambiamos ese JWT por un access token contra oauth2.googleapis.com.
//   5. Cacheamos el access token en memoria hasta que expire (~1h).
//   6. Llamamos a Drive API v3 con el token.
//
// La llave privada nunca sale de Rust: el frontend solo recibe los IDs de
// archivos, los nombres y los bytes descargados.

use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use serde::{Deserialize, Serialize};
use thiserror::Error;

const DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.readonly";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const DRIVE_FILES_URL: &str = "https://www.googleapis.com/drive/v3/files";

/* ────────────────────────── tipos ────────────────────────── */

#[derive(Debug, Error)]
pub enum DriveError {
    #[error("json inválido: {0}")]
    InvalidJson(String),
    #[error("error firmando JWT: {0}")]
    JwtSign(String),
    #[error("error de red: {0}")]
    Http(String),
    #[error("respuesta inesperada de Google: {0}")]
    GoogleApi(String),
}

impl serde::Serialize for DriveError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        ser.serialize_str(&self.to_string())
    }
}

/// JSON tal como Google lo entrega al crear la service account.
#[derive(Debug, Deserialize)]
struct ServiceAccountJson {
    client_email: String,
    private_key: String,
    token_uri: Option<String>,
    project_id: Option<String>,
}

#[derive(Debug, Serialize)]
struct JwtClaims {
    iss: String,
    scope: String,
    aud: String,
    iat: u64,
    exp: u64,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
}

/// Archivo de Drive. Sirve tanto para deserializar respuestas de Google
/// (que vienen en camelCase: `mimeType`, `modifiedTime`) como para serializar
/// hacia el frontend. Como el frontend de TypeScript usa snake_case en `drive.ts`,
/// hago la conversión manualmente devolviendo un objeto plano si hace falta.
/// Por ahora dejamos el camelCase de Google y el frontend se adapta.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveFile {
    pub id: String,
    pub name: String,
    pub mime_type: String,
    #[serde(default)]
    pub modified_time: Option<String>,
    #[serde(default)]
    pub size: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ListResponse {
    files: Vec<DriveFile>,
    #[serde(rename = "nextPageToken")]
    next_page_token: Option<String>,
}

/// Resultado de validar las credenciales: lo que el frontend muestra al usuario.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialsInfo {
    pub valid: bool,
    pub client_email: String,
    pub project_id: String,
}

/// Bytes descargados de un archivo, codificados en base64 para cruzar la frontera Tauri↔JS.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedFile {
    pub id: String,
    pub name: String,
    pub mime_type: String,
    /// bytes en base64 estándar (no URL-safe)
    pub content_b64: String,
}

/* ────────────────────────── cache de token ────────────────────────── */

struct CachedToken {
    token: String,
    expires_at: u64, // epoch seconds
}

/// Cache global de access tokens (uno por client_email).
/// Como tenemos UNA service account, alcanza un slot. Si en el futuro
/// queremos varias, esto se convierte en HashMap<String, CachedToken>.
static TOKEN_CACHE: Mutex<Option<CachedToken>> = Mutex::new(None);

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/* ────────────────────────── auth ────────────────────────── */

/// Parsea el JSON, lo valida superficialmente, y devuelve la info para mostrar.
/// No persiste nada; eso lo hace el frontend en SQLite.
#[tauri::command]
pub fn drive_validate_credentials(json_str: String) -> Result<CredentialsInfo, DriveError> {
    let sa: ServiceAccountJson = serde_json::from_str(&json_str)
        .map_err(|e| DriveError::InvalidJson(e.to_string()))?;

    if !sa.private_key.contains("BEGIN PRIVATE KEY") && !sa.private_key.contains("BEGIN RSA PRIVATE KEY") {
        return Err(DriveError::InvalidJson(
            "El campo 'private_key' no parece una llave RSA válida.".into(),
        ));
    }
    if sa.client_email.is_empty() {
        return Err(DriveError::InvalidJson("Falta 'client_email'.".into()));
    }

    Ok(CredentialsInfo {
        valid: true,
        client_email: sa.client_email,
        project_id: sa.project_id.unwrap_or_default(),
    })
}

/// Devuelve un access token válido, generándolo o usando el cache.
async fn get_access_token(json_str: &str) -> Result<String, DriveError> {
    // 1. Si tenemos uno cacheado vigente (con margen de 60s), lo reusamos.
    {
        let cache = TOKEN_CACHE.lock().unwrap();
        if let Some(t) = cache.as_ref() {
            if t.expires_at > now_secs() + 60 {
                return Ok(t.token.clone());
            }
        }
    }

    // 2. Parsear la service account
    let sa: ServiceAccountJson = serde_json::from_str(json_str)
        .map_err(|e| DriveError::InvalidJson(e.to_string()))?;
    let token_uri = sa.token_uri.unwrap_or_else(|| TOKEN_URL.into());

    // 3. Construir y firmar el JWT
    let now = now_secs();
    let claims = JwtClaims {
        iss: sa.client_email.clone(),
        scope: DRIVE_SCOPE.into(),
        aud: token_uri.clone(),
        iat: now,
        exp: now + 3600, // 1 hora, máximo permitido por Google
    };
    let header = Header::new(Algorithm::RS256);
    let key = EncodingKey::from_rsa_pem(sa.private_key.as_bytes())
        .map_err(|e| DriveError::JwtSign(format!("llave RSA inválida: {}", e)))?;
    let jwt = jsonwebtoken::encode(&header, &claims, &key)
        .map_err(|e| DriveError::JwtSign(e.to_string()))?;

    // 4. Cambiar JWT por access token
    let client = reqwest::Client::new();
    let resp = client
        .post(&token_uri)
        .form(&[
            ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
            ("assertion", jwt.as_str()),
        ])
        .send()
        .await
        .map_err(|e| DriveError::Http(e.to_string()))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(DriveError::GoogleApi(format!(
            "token endpoint respondió {}: {}",
            status, body
        )));
    }

    let tr: TokenResponse = resp
        .json()
        .await
        .map_err(|e| DriveError::GoogleApi(e.to_string()))?;

    // 5. Cachear
    {
        let mut cache = TOKEN_CACHE.lock().unwrap();
        *cache = Some(CachedToken {
            token: tr.access_token.clone(),
            expires_at: now + tr.expires_in,
        });
    }

    Ok(tr.access_token)
}

/// Comando expuesto al frontend para forzar test de conexión.
#[tauri::command]
pub async fn drive_test_connection(credentials_json: String) -> Result<String, DriveError> {
    let token = get_access_token(&credentials_json).await?;
    Ok(format!("OK · token de {} caracteres", token.len()))
}

/// Devuelve el JSON de la service account embebido en tiempo de compilación.
///
/// El JSON NO está en el código fuente (el repo es público). Se inyecta al
/// compilar vía la variable de entorno `VC_DRIVE_SA_JSON` (un secreto de
/// GitHub Actions). `option_env!` la lee en compile-time: si no está definida
/// (builds locales sin el secreto), devuelve "" y la app pide configurar Drive
/// a mano como siempre.
#[tauri::command]
pub fn drive_embedded_credentials() -> String {
    option_env!("VC_DRIVE_SA_JSON").unwrap_or("").to_string()
}

/* ────────────────────────── listar carpeta ────────────────────────── */

#[tauri::command]
pub async fn drive_list_folder(
    credentials_json: String,
    folder_id: String,
) -> Result<Vec<DriveFile>, DriveError> {
    let token = get_access_token(&credentials_json).await?;
    let client = reqwest::Client::new();

    let mut all_files = Vec::new();
    let mut page_token: Option<String> = None;

    loop {
        // Query Drive: archivos hijos directos de folder_id que no estén en papelera.
        let q = format!("'{}' in parents and trashed = false", folder_id);
        let mut req = client
            .get(DRIVE_FILES_URL)
            .bearer_auth(&token)
            .query(&[
                ("q", q.as_str()),
                ("fields", "nextPageToken, files(id, name, mimeType, modifiedTime, size)"),
                ("pageSize", "100"),
                ("supportsAllDrives", "true"),
                ("includeItemsFromAllDrives", "true"),
            ]);

        if let Some(t) = &page_token {
            req = req.query(&[("pageToken", t.as_str())]);
        }

        let resp = req.send().await.map_err(|e| DriveError::Http(e.to_string()))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(DriveError::GoogleApi(format!(
                "list folder respondió {}: {}",
                status, body
            )));
        }
        let lr: ListResponse = resp
            .json()
            .await
            .map_err(|e| DriveError::GoogleApi(e.to_string()))?;
        all_files.extend(lr.files);
        match lr.next_page_token {
            Some(t) => page_token = Some(t),
            None => break,
        }
    }

    Ok(all_files)
}

/* ────────────────────────── descargar archivo ────────────────────────── */

#[tauri::command]
pub async fn drive_download_file(
    credentials_json: String,
    file_id: String,
    // Opcionales: si el frontend ya tiene el mimeType y el nombre del listado,
    // los pasa para evitar el round-trip extra de metadata (una llamada HTTP
    // menos por archivo → la sync de cientos de resúmenes baja muchísimo).
    // Si vienen en None, se hace el fetch de metadata como antes (compatible).
    mime_type: Option<String>,
    name: Option<String>,
) -> Result<DownloadedFile, DriveError> {
    let token = get_access_token(&credentials_json).await?;
    let client = reqwest::Client::new();

    // 1. Resolver name + mimeType: del parámetro si vino, si no de metadata.
    let meta: DriveFile = match (mime_type, name) {
        (Some(mt), Some(nm)) => DriveFile {
            id: file_id.clone(),
            name: nm,
            mime_type: mt,
            modified_time: None,
            size: None,
        },
        _ => {
            let meta_resp = client
                .get(format!("{}/{}", DRIVE_FILES_URL, file_id))
                .bearer_auth(&token)
                .query(&[
                    ("fields", "id, name, mimeType"),
                    ("supportsAllDrives", "true"),
                ])
                .send()
                .await
                .map_err(|e| DriveError::Http(e.to_string()))?;

            if !meta_resp.status().is_success() {
                let status = meta_resp.status();
                let body = meta_resp.text().await.unwrap_or_default();
                return Err(DriveError::GoogleApi(format!(
                    "metadata respondió {}: {}",
                    status, body
                )));
            }
            meta_resp
                .json()
                .await
                .map_err(|e| DriveError::GoogleApi(e.to_string()))?
        }
    };

    // 2. Descarga: si es Google Sheets, exportamos a XLSX. Si es archivo binario, alt=media.
    let bytes = if meta.mime_type == "application/vnd.google-apps.spreadsheet" {
        let resp = client
            .get(format!("{}/{}/export", DRIVE_FILES_URL, file_id))
            .bearer_auth(&token)
            .query(&[(
                "mimeType",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )])
            .send()
            .await
            .map_err(|e| DriveError::Http(e.to_string()))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(DriveError::GoogleApi(format!(
                "export respondió {}: {}",
                status, body
            )));
        }
        resp.bytes()
            .await
            .map_err(|e| DriveError::Http(e.to_string()))?
    } else {
        let resp = client
            .get(format!("{}/{}", DRIVE_FILES_URL, file_id))
            .bearer_auth(&token)
            .query(&[("alt", "media"), ("supportsAllDrives", "true")])
            .send()
            .await
            .map_err(|e| DriveError::Http(e.to_string()))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(DriveError::GoogleApi(format!(
                "download respondió {}: {}",
                status, body
            )));
        }
        resp.bytes()
            .await
            .map_err(|e| DriveError::Http(e.to_string()))?
    };

    Ok(DownloadedFile {
        id: meta.id,
        name: meta.name,
        mime_type: meta.mime_type,
        content_b64: B64.encode(&bytes),
    })
}
