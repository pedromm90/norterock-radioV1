
# Norte Rock Radio

Proyecto radial, musical y de actualidad.



## Logo
[![Logo de Norte Rock Radio](img/logo_norte_rock.png)](index.html)

## Estructura del sitio

| Archivo | Página |
| --- | --- |
| `index.html` | Inicio (reproductor en vivo) |
| `noticias.html` | Noticias musicales y actualidad |
| `novedades.html` | Novedades y estrenos |
| `acerca.html` | Acerca de la emisora |
| `privacidad.html` | Políticas de privacidad |
| `terminos.html` | Términos del servicio |
| `admin.html` | Panel privado (`noindex`) |
| `404.html` | Página de error (`noindex`) |
| `sitemap.xml` / `robots.txt` | Archivos para los buscadores |

### Transmisión y metadatos (Caster.fm)

La configuración de la señal vive en un solo archivo: **`js/stream.js`** (se carga antes que `js/app.js`).

- `STREAM_URL`: URL HTTPS del stream de Caster.fm con el token público de escucha del reproductor (no es la contraseña de fuente). Si Caster.fm renueva ese token, actualiza la URL aquí.
- `STREAM_METADATA_URL`: endpoint Icecast `status-json.xsl` del que se leen el artista y el título en vivo.
- `STREAM_STATION_NAME`: nombre de la emisora para quitar prefijos como `Norte Rock Radio - ` o `Música - ` de los títulos.

```js
// js/stream.js
const STREAM_URL =
  "https://morcast.caster.fm:16023/lg0B0?token=TOKEN_PUBLICO";
const STREAM_METADATA_URL =
  "https://morcast.caster.fm:16023/status-json.xsl";
const STREAM_STATION_NAME = "Norte Rock Radio";
```

El reproductor consulta los metadatos aproximadamente cada 25 segundos. El álbum y la carátula se buscan en la API pública de iTunes usando artista + título; la carátula se muestra en el reproductor y como miniatura en el historial. Si no hay coincidencia o la imagen falla, se muestra el logo radial genérico. Los resultados quedan en caché en `localStorage` para no repetir consultas.

## SEO aplicado

- **Metadatos por página**: `<title>` único y descriptivo, `meta description`, `meta robots`, `theme-color` y `rel="canonical"`.
- **Compartición social**: etiquetas **Open Graph** y **Twitter/X Card** en todas las páginas públicas.
- **Datos estructurados (JSON-LD)**: `WebSite` + `Organization` + `RadioStation` en el inicio; `CollectionPage`, `AboutPage` y `WebPage` con `BreadcrumbList` en el resto.
- **Indexación**: `sitemap.xml` y `robots.txt`; `admin.html` y `404.html` marcados con `noindex, nofollow`.
- **SEO on-page**: un solo `<h1>` por página, jerarquía de encabezados sin saltos, enlaces internos, migas de pan visibles (`breadcrumbs`) y enlace "Saltar al contenido principal".
- **Rendimiento (Core Web Vitals)**: fuentes con `preconnect` (sin `@import`), logo comprimido de **2,26 MB → 272 KB**, `width`/`height` en todas las imágenes, `loading="lazy"` en logos del pie y `fetchpriority="high"` en el logo principal.
- **Accesibilidad**: `alt` descriptivos, `aria-label`, `aria-current="page"` y `lang="es"`.

### Cambiar la URL de producción

Todos los enlaces canónicos, Open Graph, JSON-LD, `sitemap.xml` y `robots.txt` apuntan a
`https://norterockradiov1.vercel.app/`. Si despliegas en otro dominio, reemplaza esa
cadena en todos los archivos:

```bash
grep -rl "norterockradiov1.vercel.app" . --include="*.html" --include="*.xml" --include="*.txt" \
  | xargs sed -i "s|https://norterockradiov1.vercel.app|https://TU-DOMINIO.com|g"
```

### Después de desplegar (Vercel)

1. Despliega el repositorio en [Vercel](https://vercel.com) como proyecto **estático**
   (*Framework Preset*: *Other*, *Output Directory*: `.`) y verifica que
   `https://norterockradiov1.vercel.app/sitemap.xml` responde **200**.
2. Registra el sitio en [Google Search Console](https://search.google.com/search-console) y envía `sitemap.xml`.
3. Registra también en [Bing Webmaster Tools](https://www.bing.com/webmasters) (incluye la verificación automática con Search Console).
4. Comparte alguna página en [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) y en [Twitter/X Card Validator](https://cards-dev.twitter.com/validator) para validar las tarjetas.
5. Ejecuta [PageSpeed Insights](https://pagespeed.web.dev/) para comprobar el rendimiento en móvil y escritorio.
