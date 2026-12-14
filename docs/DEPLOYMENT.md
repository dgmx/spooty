# Despliegue de Spooty (imagen `diegogmx/spooty`)

Guía para poner en marcha Spooty con **Podman o Docker** usando la imagen publicada
en Docker Hub: **`docker.io/diegogmx/spooty:latest`**.

La imagen y el `compose.yaml` son compatibles con ambos motores. Todos los comandos de esta
guía que usan `podman` funcionan igual sustituyéndolo por `docker` (y `podman compose` por
`docker compose`).

Antes de nada: los cambios técnicos respecto al proyecto original están documentados en
[`CHANGES.md`](./CHANGES.md).

---

## Qué es

Spooty es una aplicación web que:

1. Lee una **playlist pública de Spotify** (solo metadatos: nombre, artistas y títulos).
2. Busca cada canción en **YouTube**.
3. Descarga el audio, lo convierte con `ffmpeg` (mp3 por defecto) y le añade metadatos
   (`title`, `artist`).
4. Guarda los archivos en una carpeta del host.

> No descarga audio de Spotify: su streaming está protegido con DRM. Spotify solo aporta
> la lista de canciones; el audio procede de YouTube a través de `yt-dlp`.

---

## Requisitos

- **Podman o Docker** (ambos soportados, con Compose en cualquiera de los dos).
- Arquitectura **amd64/x86_64** (la imagen publicada es `linux/amd64`).
- Conectividad a YouTube.
- Para construir la imagen: ~8 GB de RAM recomendables (en Podman Machine de macOS,
  2 GB se queda corto y `npm ci` puede morir por OOM).

---

## Puesta en marcha rápida

```shell
mkdir -p spooty
cd spooty
curl -O https://raw.githubusercontent.com/dgmx/spooty/main/compose.yaml

# Podman
podman compose up -d

# Docker
docker compose up -d
```

Abre <http://localhost:3000>, pega la URL de una playlist de Spotify y espera a que
se descarguen las pistas.

Por defecto, el `compose.yaml` monta dos carpetas relativas al directorio del proyecto:

| Volumen local | Ruta en el contenedor | Contenido |
|---|---|---|
| `./downloads` | `/spooty/backend/downloads` | MP3 descargados, una subcarpeta por playlist |
| `./config` | `/spooty/backend/config` | `db.sqlite` con playlists y estado de las pistas |

Puedes cambiarlas con variables de entorno:

```shell
SPOOTY_DOWNLOADS=/ruta/a/musica SPOOTY_CONFIG=/ruta/a/config podman compose up -d
```

### Sin Compose

Con Podman:

```shell
podman run -d --name spooty \
  --restart unless-stopped \
  -p 3000:3000 \
  -v /ruta/a/descargas:/spooty/backend/downloads \
  -v /ruta/a/config:/spooty/backend/config \
  docker.io/diegogmx/spooty:latest
```

Con Docker:

```shell
docker run -d --name spooty \
  --restart unless-stopped \
  -p 3000:3000 \
  -v /ruta/a/descargas:/spooty/backend/downloads \
  -v /ruta/a/config:/spooty/backend/config \
  diegogmx/spooty:latest
```

---

## Variables de entorno

Se pueden definir en el servicio del compose (`environment:`) o en un fichero `.env`.
Los valores por defecto de la imagen están en `src/backend/.env.docker`.

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `FORMAT` | `mp3` | Formato de salida (`ffmpeg`) |
| `DOWNLOADS_PATH` | `./downloads` (relativo a `backend/`) | Carpeta de descargas |
| `DB_PATH` | `./config/db.sqlite` (relativo a `backend/`) | Base de datos SQLite |
| `FE_PATH` | `../frontend/browser` | Frontend compilado |
| `REDIS_HOST` | `localhost` | Host de Redis |
| `REDIS_PORT` | `6379` | Puerto de Redis |
| `RUN_REDIS` | `true` en Docker | Arranca Redis dentro del contenedor (recomendado) |

> Importante: `DOWNLOADS_PATH` y `DB_PATH` son relativos al directorio de trabajo
> (`/spooty/backend`). Los volúmenes de arriba ya apuntan a esas rutas.

---

## Construir la imagen desde el código

Funciona igual con Podman y con Docker:

```shell
git clone https://github.com/dgmx/spooty.git
cd spooty

podman build -t diegogmx/spooty:latest .   # o: docker build -t diegogmx/spooty:latest .
```

Y arrancar:

```shell
podman compose up -d   # o: docker compose up -d
```

### Mantener `yt-dlp` actualizado

La imagen descarga `yt-dlp` desde `releases/latest` **en el momento del build**. Por eso,
si YouTube vuelve a cambiar y aparecen errores 403 u "requested format not available",
basta con reconstruir y desplegar:

```shell
podman build -t diegogmx/spooty:latest .   # o: docker build -t diegogmx/spooty:latest .
podman compose up -d                       # o: docker compose up -d
```

---

## Operación

```shell
# Podman
podman compose logs -f spooty   # logs en vivo
podman compose restart          # reiniciar
podman compose down             # parar y borrar contenedor
podman compose up -d            # arrancar de nuevo

# Docker
docker compose logs -f spooty
docker compose restart
docker compose down
docker compose up -d
```

### Reintentar pistas fallidas

La UI permite reintentar, pero también por API:

```shell
# Reintentar una pista concreta
curl http://localhost:3000/api/track/retry/<trackId>

# Reintentar todas las pistas de una playlist
curl http://localhost:3000/api/playlist/retry/<playlistId>

# Ver playlists y estado (0 New, 1 Searching, 2 Queued, 3 Downloading, 4 Completed, 5 Error)
curl http://localhost:3000/api/playlist
```

---

## Resolución de problemas

**`No such format found: highestaudio` / MP3 de 0 bytes**

Era el fallo de la librería antigua. Asegúrate de usar esta imagen
(`diegogmx/spooty:latest`) y no una anterior.

**`HTTP Error 403: Forbidden` al descargar**

YouTube ha cambiado sus protecciones o el `yt-dlp` de la imagen está desfasado.
Reconstruye la imagen (ver arriba) para obtener el `yt-dlp` más reciente.

**`No YouTube result for: artista - título`**

La búsqueda no encontró coincidencias en ese intento. Reintenta la pista más tarde;
no suele ser un problema de la app.

**La descarga va lenta**

Cada pista implica buscar, descargar y recodificar con `ffmpeg`. Es normal que tarde
10–30 s por canción; con listas grandes se procesan en cola.

**El contenedor no arranca tras recrear (macOS / Podman)**

Comprueba que la VM tiene memoria suficiente:

```shell
podman machine set --memory 8192
podman machine start
```

**El puerto 3000 está ocupado**

Cambia el mapeo en `compose.yaml` (`"3001:3000"`) y accede por `http://localhost:3001`.

---

## Seguridad

Spooty **no tiene autenticación**. No lo expongas directamente a Internet: úsalo en tu
red local o detrás de un proxy inverso con autenticación (Caddy, Traefik, nginx + basic auth)
y HTTPS.

Ejemplo mínimo con Caddy:

```
spooty.example.com {
    basicauth {
        usuario <hash-bcrypt>
    }
    reverse_proxy 127.0.0.1:3000
}
```

---

## Licencia y atribución

Spooty es un proyecto de **Filip Gulan** publicado bajo licencia **MIT**
(ver `LICENSE.md`, copyright original intacto). Este repositorio mantiene esa licencia y
solo añade las correcciones y la documentación descritas en `CHANGES.md`.
