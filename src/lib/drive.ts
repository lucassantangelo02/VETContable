/**
 * Cliente TypeScript de los comandos `drive_*` expuestos por Rust.
 *
 * El frontend nunca toca la llave privada: la pasa como string opaca
 * y Rust se encarga de firmar el JWT, cachear el token, llamar a Drive API.
 */

import { isTauri } from './db';

export interface CredentialsInfo {
  valid: boolean;
  clientEmail: string;
  projectId: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
}

export interface DownloadedFile {
  id: string;
  name: string;
  mimeType: string;
  /** bytes en base64 estándar */
  contentB64: string;
}

/** Helper para llamar invoke sólo si estamos en Tauri. */
async function invokeOrFail<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error('Drive solo funciona en la app de escritorio (Tauri). Usá `npm run tauri:dev`.');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/** Valida superficialmente el JSON de la service account, sin tocar la red. */
export async function validateCredentials(jsonStr: string): Promise<CredentialsInfo> {
  return invokeOrFail<CredentialsInfo>('drive_validate_credentials', { jsonStr });
}

/**
 * Devuelve el JSON de la service account embebido en el build (inyectado por
 * CI desde un secreto). Vacío si el build no lo incluyó o si no estamos en
 * Tauri. Sirve para que la app de mamá quede conectada a Drive sin configurar
 * nada a mano.
 */
export async function embeddedCredentials(): Promise<string> {
  if (!isTauri()) return '';
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('drive_embedded_credentials');
}

/** Pide un token de prueba (valida que la llave RSA sea correcta y Google la acepte). */
export async function testConnection(credentialsJson: string): Promise<string> {
  return invokeOrFail<string>('drive_test_connection', { credentialsJson });
}

/** Lista los archivos de una carpeta de Drive (no recursivo). */
export async function listFolder(credentialsJson: string, folderId: string): Promise<DriveFile[]> {
  return invokeOrFail<DriveFile[]>('drive_list_folder', { credentialsJson, folderId });
}

/**
 * Descarga un archivo. Devuelve los bytes en base64.
 *
 * Si se pasan `mimeType` y `name` (que el listado ya provee), el backend evita
 * una llamada HTTP extra de metadata por archivo. Esto acelera mucho la sync
 * cuando hay cientos de resúmenes.
 */
export async function downloadFile(
  credentialsJson: string,
  fileId: string,
  mimeType?: string,
  name?: string,
): Promise<DownloadedFile> {
  return invokeOrFail<DownloadedFile>('drive_download_file', {
    credentialsJson, fileId, mimeType, name,
  });
}

/** Helper: convierte el base64 a Uint8Array para pasar a SheetJS. */
export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
