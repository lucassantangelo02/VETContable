/**
 * Módulo de autenticación.
 *
 * Punto único donde se decide si un par (usuario, password) es válido.
 *
 * Estrategia actual: credenciales fijas hardcoded.
 *   Usuario:     admin
 *   Contraseña:  dorronsoro
 *
 * Para cambiarlas, editar las constantes de abajo. Si en el futuro hace
 * falta gestión de múltiples usuarios o cambio de contraseña desde la UI,
 * la firma de `validateCredentials` ya es async — sólo hay que reemplazar
 * la implementación por una consulta a SQLite (tabla `usuarios` o similar).
 *
 * Importante: estas credenciales viajan en el bundle del frontend, así que
 * NO son una protección criptográfica fuerte. Son una barrera operativa
 * suficiente para un sistema interno de oficina (impide que cualquiera
 * que abra el .exe vea los datos), pero un atacante con acceso al disco
 * de la PC puede leer la DB de SQLite directo. Si en el futuro se necesita
 * seguridad real, hay que cifrar la base con SQLCipher.
 */

const HARDCODED_USER = 'vetcontable';
const HARDCODED_PASS = '0320';

/**
 * Devuelve `true` si el par (user, pass) coincide con credenciales válidas.
 * Asíncrona por diseño: deja la puerta abierta a un futuro backend de auth
 * sin tener que tocar el componente Login.
 */
export async function validateCredentials(user: string, pass: string): Promise<boolean> {
  // Comparación case-insensitive en el usuario, exacta en la contraseña.
  return user.toLowerCase() === HARDCODED_USER.toLowerCase() && pass === HARDCODED_PASS;
}
