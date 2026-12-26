// ==========================================
// 1. LOGO RADIAL GENÉRICO (SVG DINÁMICO)
// ==========================================
const GENERIC_RADIO_LOGO = `
<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
    <defs>
        <linearGradient id="radioGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#242424"/>
            <stop offset="100%" stop-color="#101010"/>
        </linearGradient>
    </defs>
    <rect width="200" height="200" fill="url(#radioGrad)"/>
    <!-- Ondas radiales -->
    <circle cx="100" cy="95" r="65" fill="none" stroke="#b8b8b8" stroke-width="3" stroke-opacity="0.25"/>
    <circle cx="100" cy="95" r="45" fill="none" stroke="#b8b8b8" stroke-width="4" stroke-opacity="0.5"/>
    <circle cx="100" cy="95" r="25" fill="none" stroke="#b8b8b8" stroke-width="5" stroke-opacity="0.85"/>
    <!-- Antena / Centro -->
    <circle cx="100" cy="95" r="10" fill="#e11d24"/>
    <line x1="100" y1="95" x2="100" y2="155" stroke="#f5f5f5" stroke-width="5" stroke-linecap="round"/>
    <text x="100" y="182" font-family="sans-serif" font-size="13" font-weight="bold" fill="#a3a3a3" text-anchor="middle" letter-spacing="2">SEÑAL RADIAL</text>
</svg>
`;

// ==========================================
// 2. MENÚ RESPONSIVE Y FORMULARIOS GLOBALES
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");

  if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
      navLinks.classList.toggle("active");
    });
  }

  // Manejo del formulario de contacto del footer
  const contactForm = document.getElementById("contactForm");
  if (contactForm) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      alert("¡Gracias por escribirnos! Tu mensaje ha sido enviado a cabina.");
      contactForm.reset();
    });
  }

  // Inicializar reproductor solo si estamos en index.html
  if (document.getElementById("radioStream")) {
    inicializarReproductor();
  }
});

function mostrarAviso(event, titulo) {
  event.preventDefault();
  alert(
    `${titulo}:\n\nOnda Viva FM cumple con las normativas vigentes de transmisión digital, protección de datos personales y derechos de autor.`,
  );
}

// ==========================================
// 3. REPRODUCTOR, METADATOS E HISTORIAL
// ==========================================

// Estados del badge y de la información mostrada en el reproductor
const ESTADO = {
  EN_VIVO: "en-vivo",
  CARGANDO: "cargando",
  SIN_SENAL: "sin-senal",
};

const TEXTO_ESTADO = {
  "en-vivo": "EN VIVO",
  cargando: "CARGANDO...",
  "sin-senal": "SIN SEÑAL",
};

// Si la señal tarda demasiado en llegar, se declara desconectada
const TIEMPO_MAX_CARGA = 15000;

let estadoSenal = ESTADO.CARGANDO; // Al abrir la página se está cargando
let ultimoTrack = null; // Últimos metadatos recibidos del servidor
let senalDetectada = null; // null = sin verificar, true/false tras consultar Icecast
let reproduciendo = false; // El audio está emitiendo sonido
let cargandoSenal = false; // Se pidió reproducir y aún no llega la señal
let detenido = false; // El usuario detuvo la transmisión por completo
let errorLocal = false; // El <audio> reportó error (stream caído o inválido)
let urlStream = ""; // URL real de la señal (leída desde index.html)
let timeoutCarga = null;
let intentoReproduccion = 0; // Número de intento de play (evita carreras)

// Estado de la búsqueda de álbum y carátula (iTunes Search API)
let claveTrackActual = ""; // Último track detectado en los metadatos
let solicitudEnriquecimiento = 0; // Permite descartar respuestas de tracks anteriores

const CACHE_METADATOS_KEY = "radioMetadataCacheV1";
const CACHE_METADATOS_TTL = 7 * 24 * 60 * 60 * 1000; // 7 días
const CACHE_NO_ENCONTRADO_TTL = 24 * 60 * 60 * 1000; // 1 día
const ITUNES_COUNTRIES = ["GB", "US"];

function inicializarReproductor() {
  const audio = document.getElementById("radioStream");
  const playPauseBtn = document.getElementById("playPauseBtn");
  const stopBtn = document.getElementById("stopBtn");
  const volumeSlider = document.getElementById("volumeSlider");

  // URL de la señal: se lee de js/stream.js (STREAM_URL); si no, del <source>
  const urlConfigurada =
    typeof STREAM_URL !== "undefined" && STREAM_URL
      ? String(STREAM_URL).trim()
      : "";
  const fuenteEl = audio.querySelector("source");

  if (urlConfigurada) {
    urlStream = urlConfigurada;
    if (fuenteEl) fuenteEl.setAttribute("src", urlStream);
  } else if (fuenteEl) {
    urlStream = fuenteEl.getAttribute("src") || fuenteEl.src || "";
  }

  if (!urlStream) {
    console.warn("Sin URL de transmisión: define STREAM_URL en js/stream.js.");
  } else if (!/^https?:\/\//i.test(urlStream)) {
    console.warn("STREAM_URL no es una URL válida:", urlStream);
  }

  // Volumen inicial según el valor del slider
  if (volumeSlider) audio.volume = Number(volumeSlider.value);

  // Si la fuente fue retirada por el botón de stop, se vuelve a montar
  function reconectarFuente() {
    if (!urlStream) return;
    const actual = audio.querySelector("source");
    if (actual) {
      if (!actual.getAttribute("src")) actual.setAttribute("src", urlStream);
      return;
    }
    const nuevaFuente = document.createElement("source");
    nuevaFuente.setAttribute("src", urlStream);
    nuevaFuente.setAttribute("type", "audio/mpeg");
    audio.appendChild(nuevaFuente);
  }

  // Play: pide la señal y muestra el estado CARGANDO hasta que suene
  function iniciarReproduccion() {
    reconectarFuente();
    const miIntento = ++intentoReproduccion;
    detenido = false;
    errorLocal = false;
    cargandoSenal = true;
    iniciarCargaSenal();
    sincronizarBotonPlay(); // Muestra el efecto de cargando

    try {
      audio.load();
    } catch (error) {
      // Algunos navegadores lanzan si aún no hay recursos que cargar
    }

    audio
      .play()
      .then(() => {
        if (intentoReproduccion !== miIntento) return;
        reproduciendo = true;
        cargandoSenal = false;
        cambiarEstadoSenal(ESTADO.EN_VIVO);
      })
      .catch((error) => {
        // Otro intento de reproducción reemplazó a este: se ignora
        if (intentoReproduccion !== miIntento) return;

        reproduciendo = false;
        cargandoSenal = false;
        sincronizarBotonPlay();
        console.log(
          "No fue posible reproducir la señal:",
          error ? error.name : "desconocido",
        );

        if (error && error.name === "NotAllowedError") {
          // Política de autoplay: el usuario debe volver a hacer clic
          alert("Haz clic nuevamente para iniciar la transmisión de audio.");
          cambiarEstadoSenal(
            senalDetectada === false ? ESTADO.SIN_SENAL : ESTADO.EN_VIVO,
          );
        } else {
          // La señal no llegó a sonar (stream caído, inválido o bloqueado)
          cambiarEstadoSenal(ESTADO.SIN_SENAL);
        }
      });
  }

  // Pausa: detiene el sonido pero mantiene viva la señal
  function pausarReproduccion() {
    audio.pause();
    reproduciendo = false;
    cargandoSenal = false;
    sincronizarBotonPlay();

    // Si aún no sonaba (clic para cancelar la carga), se resuelve el estado
    if (estadoSenal === ESTADO.CARGANDO) {
      cambiarEstadoSenal(
        senalDetectada === true ? ESTADO.EN_VIVO : ESTADO.SIN_SENAL,
      );
    }
  }

  // Stop: corta la transmisión por completo (retira la fuente del stream)
  function detenerTransmision() {
    clearTimeout(timeoutCarga);
    try {
      audio.pause();
    } catch (error) {
      // Sin reproducción activa
    }

    const fuente = audio.querySelector("source");
    if (fuente) fuente.remove();
    audio.removeAttribute("src");
    try {
      audio.load();
    } catch (error) {
      // Estado vacío: no hay nada que cargar
    }

    reproduciendo = false;
    cargandoSenal = false;
    detenido = true;
    errorLocal = false;
    sincronizarBotonPlay();
    cambiarEstadoSenal(ESTADO.SIN_SENAL);
  }

  // Control Play / Pause
  playPauseBtn.addEventListener("click", () => {
    if (reproduciendo) {
      pausarReproduccion();
    } else {
      iniciarReproduccion();
    }
  });

  // Control Stop: detiene la transmisión por completo
  if (stopBtn) {
    stopBtn.addEventListener("click", detenerTransmision);
  }

  // Control de Volumen
  volumeSlider.addEventListener("input", (e) => {
    audio.volume = e.target.value;
  });

  // --- EVENTOS DEL AUDIO: mantienen el badge y el botón sincronizados ---
  audio.addEventListener("waiting", () => {
    // Buffering: la señal dejó de llegar un momento (se conserva el icono de pausa)
    if (reproduciendo || cargandoSenal) iniciarCargaSenal();
  });

  audio.addEventListener("stalled", () => {
    if (reproduciendo || cargandoSenal) iniciarCargaSenal();
  });

  audio.addEventListener("loadstart", () => {
    if (cargandoSenal) iniciarCargaSenal();
  });

  audio.addEventListener("playing", () => {
    clearTimeout(timeoutCarga);
    reproduciendo = true;
    cargandoSenal = false;
    detenido = false;
    errorLocal = false;
    cambiarEstadoSenal(ESTADO.EN_VIVO);
  });

  audio.addEventListener("pause", () => {
    if (reproduciendo) {
      reproduciendo = false;
      sincronizarBotonPlay();
    }
  });

  // Captura (true): los errores del <source> no burbujean hasta el <audio>
  audio.addEventListener(
    "error",
    () => {
      // La señal se cayó o la URL del stream dejó de responder
      clearTimeout(timeoutCarga);
      reproduciendo = false;
      cargandoSenal = false;
      errorLocal = true;
      sincronizarBotonPlay();
      cambiarEstadoSenal(ESTADO.SIN_SENAL);
    },
    true,
  );

  // Cargar historial guardado y estado inicial: la señal aún se está cargando
  renderizarHistorial();
  iniciarCargaSenal();

  // Conexión real con el servidor Icecast de Caster.fm (status-json.xsl)
  obtenerMetadatosEnVivo();
  setInterval(obtenerMetadatosEnVivo, 25000);
}

// Iconos SVG (heredan el color del botón; evitan los emoji a color del sistema)
const ICONO_PLAY = `<svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>`;
const ICONO_PAUSA = `<svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;

// Sincroniza el botón play: icono play/pausa y efecto de cargando
function sincronizarBotonPlay() {
  const btn = document.getElementById("playPauseBtn");
  if (!btn) return;

  // Efecto de carga mientras se conecta la señal o durante un buffering
  const enCarga =
    cargandoSenal || (estadoSenal === ESTADO.CARGANDO && reproduciendo);

  btn.classList.toggle("btn-play--loading", enCarga);
  btn.setAttribute("aria-busy", enCarga ? "true" : "false");
  btn.innerHTML = reproduciendo ? ICONO_PAUSA : ICONO_PLAY;
}

// Cambia el estado del badge y el texto del reproductor
function cambiarEstadoSenal(nuevoEstado) {
  if (nuevoEstado === estadoSenal) {
    renderizarTrack();
    return;
  }

  estadoSenal = nuevoEstado;
  clearTimeout(timeoutCarga);

  const badge = document.getElementById("liveBadge");
  const badgeText = document.getElementById("liveBadgeText");

  if (badge && badgeText) {
    badge.classList.remove("live-badge--loading", "live-badge--offline");
    if (nuevoEstado === ESTADO.CARGANDO) {
      badge.classList.add("live-badge--loading");
    } else if (nuevoEstado === ESTADO.SIN_SENAL) {
      badge.classList.add("live-badge--offline");
    }
    badgeText.textContent = TEXTO_ESTADO[nuevoEstado];
  }

  renderizarTrack();
}

// Marca la señal como en carga (play recién pulsado o buffering)
function iniciarCargaSenal() {
  cambiarEstadoSenal(ESTADO.CARGANDO);

  clearTimeout(timeoutCarga);
  timeoutCarga = setTimeout(() => {
    // Si tras el tiempo máximo no llegó nada, no hay señal
    if (estadoSenal === ESTADO.CARGANDO) {
      reproduciendo = false;
      cargandoSenal = false;
      cambiarEstadoSenal(ESTADO.SIN_SENAL);
    }
  }, TIEMPO_MAX_CARGA);
}

// URL de los metadatos en vivo. En Caster.fm se configura explícitamente en
// js/stream.js (STREAM_METADATA_URL); si no, se intenta derivar de la señal.
function obtenerUrlMetadatos() {
  if (typeof STREAM_METADATA_URL !== "undefined" && STREAM_METADATA_URL) {
    return String(STREAM_METADATA_URL).trim();
  }
  const stream = (urlStream || "").split("?")[0];
  if (!stream) return "";
  return stream.replace(/\/stream\/?$/, "/status-json.xsl");
}

// Caster.fm puede devolver `source` como objeto, arreglo o indexado por mount.
function obtenerFuenteActiva(data) {
  const fuente = data && data.icestats && data.icestats.source;
  if (!fuente || typeof fuente !== "object") return null;

  if (Array.isArray(fuente)) {
    return (
      fuente.find(
        (item) =>
          item && (item["display-title"] || item.title || item.server_name),
      ) ||
      fuente[0] ||
      null
    );
  }

  const claves = Object.keys(fuente);
  if (claves.length > 0 && claves.every((clave) => clave.startsWith("/"))) {
    return fuente[claves[0]] || null;
  }

  return fuente;
}

function obtenerTituloFuente(fuente) {
  if (!fuente) return "";
  const metadata =
    fuente.metadata && typeof fuente.metadata === "object"
      ? fuente.metadata
      : {};
  const candidatos = [
    fuente["display-title"],
    fuente.title,
    fuente["current-song"],
    metadata.x_icy_title,
    metadata.title,
    metadata["display-title"],
  ];
  for (const candidato of candidatos) {
    if (typeof candidato === "string" && candidato.trim() !== "") {
      return candidato.trim();
    }
  }
  return "";
}

// Caster.fm suele anteponer "Estación - " o "Música - " al título.
function separarArtistaTitulo(titulo, estacion) {
  let bruto = String(titulo || "").trim();
  const prefijos = ["Música", "Musica"];
  const nombreEstacion = String(estacion || "").trim();
  if (nombreEstacion) prefijos.push(nombreEstacion);

  let cambio = true;
  while (cambio && bruto) {
    cambio = false;
    for (const prefijo of prefijos) {
      if (!prefijo) continue;
      const inicio = bruto.slice(0, prefijo.length);
      if (inicio.toLocaleLowerCase("es") !== prefijo.toLocaleLowerCase("es")) {
        continue;
      }
      const resto = bruto.slice(prefijo.length);
      if (/^\s*[-–—:]\s+/.test(resto)) {
        bruto = resto.replace(/^\s*[-–—:]\s+/, "").trim();
        cambio = true;
        break;
      }
    }
  }

  // Formato "Artista - Título" (el título puede contener más guiones).
  const separador = bruto.match(/^([\s\S]+?)\s+[-–—]\s+([\s\S]+)$/);
  if (separador) {
    return {
      artist: separador[1].trim(),
      title: separador[2].trim(),
    };
  }
  return { artist: "", title: bruto };
}

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function partesArtista(nombre) {
  return String(nombre || "")
    .split(/\s*(?:\/|&|,|;|\+|\bfeat\.?\b|\bft\.?\b|\bwith\b|\band\b)\s*/i)
    .map((parte) => normalizarTexto(parte))
    .filter(Boolean);
}

function normalizarTituloBase(titulo) {
  const sinParentesis = String(titulo || "").replace(
    /\([^)]*\)|\[[^\]]*\]/g,
    " ",
  );
  return normalizarTexto(sinParentesis);
}

// Quita sufijos como "- Live in Tokio '95" para buscar la canción base.
function tituloBaseEmisora(titulo) {
  const bruto = String(titulo || "").trim();
  return (
    bruto.replace(
      /\s+[-–—]\s+(?:live|en vivo|remix|remaster|acoustic|acústico|instrumental|versión|version)\b[\s\S]*$/i,
      "",
    ) || bruto
  );
}

function claveDeTrack(track) {
  return `${normalizarTexto(track && track.artist)}|${normalizarTexto(
    track && track.title,
  )}`;
}

function leerCacheMetadatos() {
  try {
    const bruto = localStorage.getItem(CACHE_METADATOS_KEY);
    const datos = bruto ? JSON.parse(bruto) : {};
    return datos && typeof datos === "object" ? datos : {};
  } catch (error) {
    return {};
  }
}

function guardarCacheMetadatos(cache) {
  try {
    localStorage.setItem(CACHE_METADATOS_KEY, JSON.stringify(cache));
  } catch (error) {
    // Sin localStorage la búsqueda simplemente se repite en cada track
  }
}

function ampliarPortadaItunes(url) {
  const limpia = String(url || "").trim();
  if (!/^https:\/\//i.test(limpia)) return "";
  return limpia.replace(/\/\d+x\d+bb\.(jpe?g|png)$/i, "/600x600bb.$1");
}

function puntuarResultadoItunes(
  resultado,
  artistasTrack,
  tituloBaseTrack,
  tituloCompletoTrack,
) {
  const artistaResultado = String(
    (resultado && resultado.artistName) || "",
  ).trim();
  const tituloResultado = String(
    (resultado && resultado.trackName) || "",
  ).trim();
  if (!tituloResultado) return -Infinity;

  const artistasResultado = partesArtista(artistaResultado);
  const artistaCompletoResultado = normalizarTexto(artistaResultado);
  const artistaCompletoTrack = artistasTrack.join(" ");

  let puntajeArtista = 0;
  if (
    artistaCompletoResultado &&
    artistaCompletoResultado === artistaCompletoTrack
  ) {
    puntajeArtista = 3;
  } else if (
    artistasResultado.some((parte) =>
      artistasTrack.some(
        (propia) =>
          parte === propia || parte.includes(propia) || propia.includes(parte),
      ),
    )
  ) {
    puntajeArtista = 2;
  }
  if (puntajeArtista === 0) return -Infinity;

  const tituloBaseResultado = normalizarTituloBase(tituloResultado);
  const tituloCompletoResultado = normalizarTexto(tituloResultado);
  let puntajeTitulo = 0;
  if (tituloBaseResultado && tituloBaseResultado === tituloBaseTrack) {
    puntajeTitulo = 3;
  } else if (
    tituloCompletoResultado &&
    (tituloCompletoResultado.includes(tituloBaseTrack) ||
      tituloBaseTrack.includes(tituloCompletoResultado))
  ) {
    puntajeTitulo = 2;
  }
  if (puntajeTitulo === 0) return -Infinity;

  const trackEsLive = /\blive\b|\ben vivo\b/.test(tituloCompletoTrack);
  const resultadoTexto = `${tituloCompletoResultado} ${normalizarTexto(
    resultado.collectionName || "",
  )}`;
  let bonus = 0;

  if (trackEsLive && /\blive\b/.test(resultadoTexto)) bonus += 1;
  if (!trackEsLive && /\blive\b/.test(resultadoTexto)) bonus -= 1;
  if (
    /\b(karaoke|tribute|instrumental)\b/.test(resultadoTexto) &&
    !/\b(karaoke|tribute|instrumental)\b/.test(tituloCompletoTrack)
  ) {
    bonus -= 5;
  }
  if (/\bremix\b/.test(tituloCompletoTrack) && /\bremix\b/.test(resultadoTexto)) {
    bonus += 1;
  }

  return puntajeArtista * 100 + puntajeTitulo * 50 + bonus;
}

function elegirMejorResultadoItunes(
  resultados,
  artistasTrack,
  tituloBaseTrack,
  tituloCompletoTrack,
) {
  let mejor = null;
  let mejorPuntaje = -Infinity;

  for (const resultado of resultados || []) {
    const puntaje = puntuarResultadoItunes(
      resultado,
      artistasTrack,
      tituloBaseTrack,
      tituloCompletoTrack,
    );
    if (puntaje > mejorPuntaje) {
      mejorPuntaje = puntaje;
      mejor = resultado;
    }
  }

  return mejor;
}

async function consultarItunes(termino, country) {
  const url =
    "https://itunes.apple.com/search?term=" +
    encodeURIComponent(termino) +
    "&entity=song&limit=10&country=" +
    encodeURIComponent(country);

  const controlador = new AbortController();
  const timeout = setTimeout(() => controlador.abort(), 8000);
  try {
    const respuesta = await fetch(url, { signal: controlador.signal });
    if (!respuesta.ok) return [];
    const datos = await respuesta.json();
    return Array.isArray(datos && datos.results) ? datos.results : [];
  } finally {
    clearTimeout(timeout);
  }
}

// Busca álbum y carátula en iTunes usando artista + título.
async function buscarAlbumYPortada(artist, title) {
  const artistasTrack = partesArtista(artist);
  const tituloLimpio = String(title || "").trim();
  if (artistasTrack.length === 0 || !tituloLimpio) return null;

  const tituloCompletoTrack = normalizarTexto(tituloLimpio);
  const baseEmisora = tituloBaseEmisora(tituloLimpio);
  const tituloBaseTrack = normalizarTituloBase(baseEmisora);
  if (!tituloBaseTrack) return null;

  const terminos = [`${artist} ${tituloLimpio}`.trim()];
  const terminoBase = `${artist} ${baseEmisora}`.trim();
  if (normalizarTexto(terminoBase) !== normalizarTexto(terminos[0])) {
    terminos.push(terminoBase);
  }

  for (const country of ITUNES_COUNTRIES) {
    for (const termino of terminos) {
      try {
        const resultados = await consultarItunes(termino, country);
        const mejor = elegirMejorResultadoItunes(
          resultados,
          artistasTrack,
          tituloBaseTrack,
          tituloCompletoTrack,
        );
        if (mejor) {
          return {
            album: String(mejor.collectionName || "").trim(),
            cover: ampliarPortadaItunes(mejor.artworkUrl100),
          };
        }
      } catch (error) {
        // Sin red o cuota temporal: se intenta el siguiente país/término
      }
    }
  }

  return null;
}

async function obtenerExtrasTrack(track) {
  const clave = claveDeTrack(track);
  const cache = leerCacheMetadatos();
  const entrada = cache[clave];
  const ahora = Date.now();

  if (entrada && typeof entrada === "object") {
    const ttl = entrada.noEncontrado
      ? CACHE_NO_ENCONTRADO_TTL
      : CACHE_METADATOS_TTL;
    if (ahora - Number(entrada.timestamp || 0) < ttl) {
      return {
        album: entrada.album || "",
        cover: entrada.cover || "",
      };
    }
  }

  const resultado = await buscarAlbumYPortada(track.artist, track.title);
  const nuevo = resultado
    ? {
        album: resultado.album || "",
        cover: resultado.cover || "",
        timestamp: ahora,
        noEncontrado: false,
      }
    : { album: "", cover: "", timestamp: ahora, noEncontrado: true };

  const cacheActual = leerCacheMetadatos();
  cacheActual[clave] = nuevo;

  // Limitar el caché a 80 tracks para no crecer indefinidamente
  const claves = Object.keys(cacheActual);
  if (claves.length > 80) {
    claves.sort(
      (a, b) =>
        Number(cacheActual[a].timestamp || 0) -
        Number(cacheActual[b].timestamp || 0),
    );
    for (const vieja of claves.slice(0, claves.length - 80)) {
      delete cacheActual[vieja];
    }
  }
  guardarCacheMetadatos(cacheActual);

  return { album: nuevo.album, cover: nuevo.cover };
}

async function enriquecerTrack(track) {
  const clave = claveDeTrack(track);
  const miSolicitud = ++solicitudEnriquecimiento;

  try {
    const extras = await obtenerExtrasTrack(track);
    if (miSolicitud !== solicitudEnriquecimiento) return;
    if (!ultimoTrack || claveDeTrack(ultimoTrack) !== clave) return;
    if (!extras.album && !extras.cover) return;
    if (
      ultimoTrack.album === (extras.album || "") &&
      ultimoTrack.cover === (extras.cover || "")
    ) {
      return;
    }

    ultimoTrack = {
      ...ultimoTrack,
      album: extras.album || "",
      cover: extras.cover || "",
    };
    renderizarTrack();
  } catch (error) {
    console.log("No fue posible obtener el álbum o la carátula del track.");
  }
}

// Función para obtener metadatos reales del servidor de streaming (JSON de Icecast)
async function obtenerMetadatosEnVivo() {
  const url = obtenerUrlMetadatos();
  if (!url) return;
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    const data = await response.json();
    const fuente = obtenerFuenteActiva(data);

    // Sin fuente = nadie está emitiendo → la señal está desconectada
    if (!fuente) {
      senalDetectada = false;
      errorLocal = false;
      cambiarEstadoSenal(ESTADO.SIN_SENAL);
      return;
    }

    senalDetectada = true;

    const tituloBruto = obtenerTituloFuente(fuente);
    const estacion = String(
      fuente.server_name ||
        (typeof STREAM_STATION_NAME !== "undefined" && STREAM_STATION_NAME) ||
        "Norte Rock Radio",
    ).trim();
    const { artist, title } = separarArtistaTitulo(tituloBruto, estacion);

    const trackBase = {
      title,
      artist: artist || estacion,
      album: "",
      cover: "",
    };

    const claveNueva = claveDeTrack(trackBase);
    let trackParaMostrar = trackBase;

    if (claveNueva === claveTrackActual && ultimoTrack) {
      // Misma canción: conservar el álbum/carátula ya consultados
      trackParaMostrar = {
        ...trackBase,
        album: ultimoTrack.album || "",
        cover: ultimoTrack.cover || "",
      };
    } else {
      claveTrackActual = claveNueva;
      enriquecerTrack(trackBase);
    }

    actualizarMetadatos(trackParaMostrar);

    // Si no hay reproducción en curso y no se pidió stop, la emisora está en vivo.
    // Durante un buffering (CARGANDO con audio activo) no se fuerza el estado.
    if (
      !detenido &&
      !errorLocal &&
      !cargandoSenal &&
      (estadoSenal === ESTADO.SIN_SENAL ||
        (estadoSenal === ESTADO.CARGANDO && !reproduciendo))
    ) {
      cambiarEstadoSenal(ESTADO.EN_VIVO);
    }
  } catch (error) {
    // Si hay bloqueo CORS o sin conexión, se mantiene el estado actual
    console.log("No fue posible consultar los metadatos del stream.");
  }
}

// Actualiza la UI y verifica si existen metadatos
function actualizarMetadatos(track) {
  ultimoTrack = track || null;
  renderizarTrack();
}

// Muestra la carátula como miniatura (o el logo radial si no hay/no carga)
function pintarPortada(artContainer, cover, tituloFinal) {
  const portada = String(cover || "").trim();
  const portadaSegura = /^https:\/\//i.test(portada) ? portada : "";
  const marca = portadaSegura || "__logo__";

  // Evita reconstruir la imagen en cada sondeo de metadatos
  if (artContainer.dataset.portada === marca) return;
  artContainer.dataset.portada = marca;
  artContainer.textContent = "";

  if (!portadaSegura) {
    artContainer.innerHTML = GENERIC_RADIO_LOGO;
    return;
  }

  const img = document.createElement("img");
  img.src = portadaSegura;
  img.alt = `Carátula de ${tituloFinal}`;
  img.decoding = "async";
  img.addEventListener(
    "error",
    () => {
      if (artContainer.dataset.portada !== marca) return;
      artContainer.textContent = "";
      artContainer.innerHTML = GENERIC_RADIO_LOGO;
    },
    { once: true },
  );
  artContainer.appendChild(img);
}

function escaparHtml(texto) {
  return String(texto || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Pinta la información del reproductor según el estado actual de la señal
function renderizarTrack() {
  const titleEl = document.getElementById("trackTitle");
  const artistEl = document.getElementById("trackArtist");
  const albumEl = document.getElementById("trackAlbum");
  const timeEl = document.getElementById("trackTime");
  const artContainer = document.getElementById("albumArtContainer");
  if (!titleEl || !artistEl || !albumEl || !timeEl || !artContainer) return;

  // El botón play refleja siempre el estado actual de la señal
  sincronizarBotonPlay();

  const track = ultimoTrack;
  const tieneMetadatos = !!(track && track.title && track.title.trim() !== "");

  let tituloFinal;
  let artistaFinal = "Norte Rock Radio";
  let albumFinal = "";

  if (estadoSenal === ESTADO.EN_VIVO) {
    tituloFinal = tieneMetadatos
      ? track.title
      : "Transmisión en Vivo - Sin Metadatos";
    if (track && track.artist && track.artist.trim() !== "") {
      artistaFinal = track.artist;
    }
    if (track && track.album && track.album.trim() !== "") {
      albumFinal = track.album;
    }
  } else if (estadoSenal === ESTADO.CARGANDO) {
    // Sin información hasta que la señal llegue
    tituloFinal = "Cargando señal...";
  } else {
    // Desconectado / detenido
    tituloFinal = "Sin Señal";
  }

  titleEl.textContent = tituloFinal;
  artistEl.textContent = artistaFinal;
  albumEl.textContent = albumFinal ? `Álbum: ${albumFinal}` : "Álbum: --";

  // La imagen de metadatos se usa únicamente como miniatura en el historial;
  // el recuadro principal del reproductor conserva siempre el logo radial.
  const portadaMetadata =
    estadoSenal === ESTADO.EN_VIVO &&
    tieneMetadatos &&
    track.cover &&
    track.cover.trim() !== ""
      ? track.cover.trim()
      : "";
  pintarPortada(artContainer, "", tituloFinal);

  // Sin señal activa no se registra nada en el historial
  if (estadoSenal !== ESTADO.EN_VIVO) {
    timeEl.textContent = "Inicio: --:--";
    return;
  }

  // Obtener Fecha y Hora actual
  const ahora = new Date();
  const fechaFormateada = ahora.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const horaFormateada = ahora.toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  timeEl.textContent = `Reproducido: ${fechaFormateada} - ${horaFormateada}`;

  // Guardar en el historial y actualizar la lista
  registrarEnHistorial({
    title: tituloFinal,
    artist: artistaFinal,
    cover: portadaMetadata,
    fecha: fechaFormateada,
    hora: horaFormateada,
  });
}

function registrarEnHistorial(item) {
  let historial = JSON.parse(localStorage.getItem("radioHistory")) || [];

  // Evitar duplicados consecutivos de la misma canción. Si la carátula
  // llega después del primer render, actualizar la miniatura registrada.
  if (
    historial.length > 0 &&
    historial[0].title === item.title &&
    historial[0].artist === item.artist
  ) {
    const portadaNueva = String(item.cover || "").trim();
    if (portadaNueva && historial[0].cover !== portadaNueva) {
      historial[0].cover = portadaNueva;
      localStorage.setItem("radioHistory", JSON.stringify(historial));
      renderizarHistorial();
    }
    return;
  }

  historial.unshift({
    ...item,
    cover: String(item.cover || "").trim(),
  });
  // Conservar las últimas 15 canciones
  if (historial.length > 15) historial.pop();

  localStorage.setItem("radioHistory", JSON.stringify(historial));
  renderizarHistorial();
}

function renderizarHistorial() {
  const historyList = document.getElementById("historyList");
  if (!historyList) return;

  const historial = JSON.parse(localStorage.getItem("radioHistory")) || [];

  if (historial.length === 0) {
    historyList.innerHTML = `<li class="history-item"><span>Aún no hay canciones registradas en esta sesión.</span></li>`;
    return;
  }

  historyList.innerHTML = historial
    .map(
      (song) => `
        <li class="history-item">
            <div class="history-song">
                <div class="history-thumb" data-cover="${escaparHtml(song.cover || "")}" data-title="${escaparHtml(song.title || "")}"></div>
                <div class="history-song-details">
                    <strong>${escaparHtml(song.title)}</strong>
                    <span>${escaparHtml(song.artist)}</span>
                </div>
            </div>
            <div class="history-timestamp">
                <div>📅 ${escaparHtml(song.fecha)}</div>
                <div>🕒 ${escaparHtml(song.hora)}</div>
            </div>
        </li>
    `,
    )
    .join("");

  historyList.querySelectorAll(".history-thumb").forEach((thumb) => {
    pintarPortada(thumb, thumb.dataset.cover || "", thumb.dataset.title || "");
  });
}
