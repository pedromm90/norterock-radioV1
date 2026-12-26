// ==========================================
// CONFIGURACIÓN DE LA TRANSMISIÓN (Caster.fm)
// ==========================================
// Señal de audio en vivo de Caster.fm (HTTPS + CORS).
// El token de la URL es el token público de escucha del reproductor de
// Caster.fm; NO es la contraseña de fuente de la emisora.
// Si Caster.fm renueva el token, actualiza STREAM_URL aquí.
const STREAM_URL =
  "https://morcast.caster.fm:16023/lg0B0?token=6cf81b6d02b5635057edd14b648f0ffa";

// Metadatos en vivo (título, artista, emisora) del mismo servidor Icecast.
const STREAM_METADATA_URL =
  "https://morcast.caster.fm:16023/status-json.xsl";

// Nombre de la emisora para reconocer y quitar prefijos en los títulos.
const STREAM_STATION_NAME = "Norte Rock Radio";
