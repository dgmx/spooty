# Cambios respecto al proyecto original

Este repositorio es un derivado de [Spooty](https://github.com/Raiper34/spooty) de Filip Gulan
(licencia MIT, ver `LICENSE.md`). El repositorio original y su imagen en Docker Hub
(`raiper34/spooty`) ya no están disponibles públicamente, y la librería que usaba para
descargar de YouTube había dejado de funcionar con los cambios de YouTube de 2025/2026.

Estos son los cambios aplicados y el porqué de cada uno.

---

## 1. Descarga de audio: `@distube/ytdl-core` → `yt-dlp`

**Problema**

`@distube/ytdl-core@4.16.12` (que además pedía Node ≥ 20.18.1) fallaba en todas las pistas:

```
Error: No such format found: highestaudio
```

Al pedir información a YouTube, la librería no podía descifrar los formatos
(`Could not parse decipher function`), así que no encontraba ningún formato de audio
y dejaba los `.mp3` a 0 bytes.

**Solución**

`src/backend/src/shared/youtube.service.ts` ahora usa el binario `yt-dlp`
(versión musl-linux, la adecuada para Alpine) para:

- **Buscar** el vídeo: `yt-dlp --flat-playlist --print %(webpage_url)s "ytsearch1:<artista> - <título>"`.
- **Descargar** el audio como stream a stdout (`-f 140/bestaudio/best -o -`) y pasarlo a
  `ffmpeg`, igual que antes, para aplicar el formato (`mp3`) y los metadatos (`title`, `artist`).

Ventajas: `yt-dlp` se mantiene activamente contra los cambios de YouTube y ya no hay
dependencia de una librería rota.

Puntos clave de implementación:

- Se ejecuta con `--js-runtimes node` para permitir a `yt-dlp` resolver los retos de
  JavaScript de YouTube usando el propio Node de la imagen.
- Errores controlados: si `yt-dlp` sale con código distinto de 0, se propaga el `stderr`
  para que la pista quede en estado de error con un mensaje útil.

## 2. Reintentos en la búsqueda

**Problema**

El buscador anterior (`yt-search`) devolvía a veces cero resultados
(`TypeError: Cannot read properties of undefined (reading 'url')`), y la pista se marcaba
como error sin más.

**Solución**

`src/backend/src/track/track.service.ts` incorpora `retryFindYoutube()`: hasta **3 intentos**
con espera creciente (1,5 s y 3 s) antes de dar la búsqueda por fallida. Los intentos se
registran como `WARN` en el log y el error final queda guardado en la pista.

## 3. Dockerfile optimizado

**Problema**

El Dockerfile original copiaba todo el contexto (`COPY . .`) antes de `npm ci`.
Cualquier cambio en el código invalidaba la caché de dependencias, así que cada rebuild
reinstalaba ~500 paquetes (entre 5 y 15 minutos en una VM modesta).

**Solución**

- Se copian primero `package.json`, `package-lock.json` y los `package.json` de los
  workspaces (`src/backend`, `src/frontend`) y se ejecuta `npm ci`. Así el rebuild solo
  repite `npm run build` cuando cambia el código.
- `yt-dlp` se descarga de `releases/latest` dentro de una capa temporal
  (`apk add --virtual .build-deps wget` … `apk del .build-deps`), de modo que cada
  build trae la última versión sin dejar `wget` en la imagen final.
- Se mantiene el `npm ci --omit=dev` de la etapa final **con `src/` presente**, porque
  npm necesita los directorios de los workspaces para instalar las dependencias del
  backend; después se elimina `src` y los `package*.json` para reducir tamaño.

Resultado: imagen final de ~300–650 MB (según descompresión), mucho más rápida de
reconstruir y con `yt-dlp` siempre al día en cada despliegue.

## 4. Archivos añadidos

- `compose.yaml`: despliegue con Podman/Docker Compose, con volúmenes para descargas y
  para la base de datos (para que las playlists sobrevivan a recrear el contenedor).
- `docs/DEPLOYMENT.md`: guía de despliegue, variables de entorno y resolución de problemas.

---

## Resumen de archivos modificados

| Archivo | Cambio |
|---|---|
| `Dockerfile` | caché de dependencias, instalación de `yt-dlp`, etapa final corregida |
| `src/backend/src/shared/youtube.service.ts` | búsqueda y descarga vía `yt-dlp` |
| `src/backend/src/track/track.service.ts` | reintentos de búsqueda |
| `compose.yaml` | nuevo |
| `docs/DEPLOYMENT.md` | nuevo |
