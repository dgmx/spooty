# Spooty (fork mantenido)

Descargador **self-hosted** de playlists de Spotify: lee la lista de Spotify y descarga el
audio de cada canción desde **YouTube**, lo convierte con `ffmpeg` (mp3 por defecto) y le
añade metadatos (`title`, `artist`).

Funciona igual con **Docker** y con **Podman**: la imagen es OCI estándar y el
`compose.yaml` es compatible con `docker compose` y `podman compose`. Allí donde veas un
comando con `podman`, puedes sustituirlo por `docker`.

- Imagen lista para usar: **`docker.io/diegogmx/spooty:latest`**
- Código: <https://github.com/dgmx/spooty>
- Cambios técnicos detallados: [`docs/CHANGES.md`](docs/CHANGES.md)
- Guía de despliegue: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

> **Aviso de fork.** Este repositorio deriva de [Spooty](https://github.com/Raiper34/spooty)
> de **Filip Gulan** (licencia MIT, ver [`LICENSE.md`](LICENSE.md)). El proyecto original y su
> imagen (`raiper34/spooty`) ya no están disponibles, y la librería de descarga que usaba
> (`@distube/ytdl-core`) dejó de funcionar con YouTube. Esta versión se mantiene con
> **yt-dlp** y publica su propia imagen.

> **Importante:** Spooty **no descarga audio de Spotify**. Su streaming está protegido con
> DRM; de Spotify solo se leen los metadatos de la lista. El audio siempre viene de YouTube
> mediante `yt-dlp`.

---

## Índice

- [Puesta en marcha rápida](#puesta-en-marcha-rápida)
- [Volúmenes y datos](#volúmenes-y-datos)
- [Variables de entorno](#variables-de-entorno)
- [Construir la imagen desde el código](#construir-la-imagen-desde-el-código)
- [Operación](#operación)
- [API para reintentar descargas](#api-para-reintentar-descargas)
- [Cambios respecto al proyecto original](#cambios-respecto-al-proyecto-original)
- [CI: reconstrucción automática](#ci-reconstrucción-automática)
- [Resolución de problemas](#resolución-de-problemas)
- [Seguridad](#seguridad)
- [Desarrollo](#desarrollo)
- [Licencia y atribución](#licencia-y-atribución)

---

## Puesta en marcha rápida

Requisitos:

- **Docker o Podman** (ambos soportados; con Compose en cualquiera de los dos).
- Arquitectura **amd64/x86_64** (la imagen publicada es `linux/amd64`).
- Acceso a YouTube.
- Para construir en local: ~8 GB de RAM recomendables (con Podman Machine en macOS, 2 GB
  puede hacer que `npm ci` muera por falta de memoria).

```shell
mkdir -p spooty && cd spooty
curl -O https://raw.githubusercontent.com/dgmx/spooty/main/compose.yaml

# Podman
podman compose up -d

# Docker
docker compose up -d
```

Abre <http://localhost:3000>, pega la URL de una playlist pública de Spotify y espera a que
la cola descargue las pistas.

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

El mismo comando con Docker:

```shell
docker run -d --name spooty \
  --restart unless-stopped \
  -p 3000:3000 \
  -v /ruta/a/descargas:/spooty/backend/downloads \
  -v /ruta/a/config:/spooty/backend/config \
  diegogmx/spooty:latest
```

### El `compose.yaml` de este repo

```yaml
services:
  spooty:
    image: docker.io/diegogmx/spooty:latest
    container_name: spooty
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - ${SPOOTY_DOWNLOADS:-./downloads}:/spooty/backend/downloads
      - ${SPOOTY_CONFIG:-./config}:/spooty/backend/config
```

Puedes cambiar las rutas del host sin editar el fichero (mismo comando con `docker compose`):

```shell
SPOOTY_DOWNLOADS=/ruta/a/musica SPOOTY_CONFIG=/ruta/a/config podman compose up -d
```

---

## Volúmenes y datos

| Volumen local | Ruta en el contenedor | Contenido |
|---|---|---|
| `./downloads` | `/spooty/backend/downloads` | MP3 descargados, una subcarpeta por playlist |
| `./config` | `/spooty/backend/config` | `db.sqlite` con playlists, pistas y estado |

Ambos volúmenes son necesarios:

- Sin `downloads`, los archivos viven dentro del contenedor y se pierden al recrearlo.
- Sin `config`, se pierden las playlists y el estado de las descargas al actualizar la imagen.

---

## Variables de entorno

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `FORMAT` | `mp3` | Formato de salida de `ffmpeg` |
| `DOWNLOADS_PATH` | `./downloads` (relativo a `backend/`) | Carpeta de descargas |
| `DB_PATH` | `./config/db.sqlite` (relativo a `backend/`) | Base de datos SQLite |
| `FE_PATH` | `../frontend/browser` | Frontend compilado |
| `REDIS_HOST` | `localhost` | Host de Redis |
| `REDIS_PORT` | `6379` | Puerto de Redis |
| `RUN_REDIS` | `true` en Docker | Arranca Redis dentro del contenedor (recomendado) |

---

## Construir la imagen desde el código

Funciona igual con Podman y con Docker (cambia solo el binario):

```shell
git clone https://github.com/dgmx/spooty.git
cd spooty

podman build -t diegogmx/spooty:latest .   # o: docker build -t diegogmx/spooty:latest .
podman compose up -d                       # o: docker compose up -d
```

### Mantener `yt-dlp` actualizado

La imagen descarga `yt-dlp` desde `releases/latest` **en el momento del build**. Si YouTube
vuelve a cambiar y aparecen errores `403` o `requested format not available`, reconstruye y
despliega:

```shell
podman build -t diegogmx/spooty:latest .   # o: docker build -t diegogmx/spooty:latest .
podman compose up -d                       # o: docker compose up -d
```

---

## Operación

Los mismos comandos existen en Docker y en Podman:

```shell
# Podman
podman compose logs -f spooty   # logs en vivo
podman compose restart          # reiniciar
podman compose down             # parar y borrar el contenedor
podman compose up -d            # arrancar de nuevo

# Docker
docker compose logs -f spooty
docker compose restart
docker compose down
docker compose up -d
```

Los estados de una pista son: `0 New`, `1 Searching`, `2 Queued`, `3 Downloading`,
`4 Completed`, `5 Error`.

---

## API para reintentar descargas

```shell
# Reintentar una pista concreta
curl http://localhost:3000/api/track/retry/<trackId>

# Reintentar todas las pistas de una playlist
curl http://localhost:3000/api/playlist/retry/<playlistId>

# Ver playlists, pistas y estado
curl http://localhost:3000/api/playlist
```

---

## Cambios respecto al proyecto original

Resumen (detalle completo en [`docs/CHANGES.md`](docs/CHANGES.md)):

1. **Descarga con `yt-dlp` en vez de `@distube/ytdl-core`.**
   La librería antigua ya no descifra los formatos de YouTube y fallaba en todas las pistas:
   `Error: No such format found: highestaudio` (dejaba los archivos a 0 bytes).
   Ahora se busca con `ytsearch1` y se descarga el audio en stream hacia `ffmpeg`.
   Se ejecuta con `--js-runtimes node` para resolver los retos JS de YouTube.

2. **Reintentos de búsqueda.**
   Hasta 3 intentos con espera creciente (1,5 s y 3 s) antes de marcar una pista como error.
   Evita fallos por búsquedas sin resultados puntuales.

3. **Dockerfile optimizado.**
   - `package*.json` y los `package.json` de los workspaces se copian antes del código, así
     los rebuilds no reinstalan dependencias (mucho más rápidos).
   - `yt-dlp` se instala desde `releases/latest` (build musl para Alpine) en una capa
     temporal que se elimina.
   - El `npm ci --omit=dev` final se hace con `src/` presente porque npm necesita los
     directorios de los workspaces; después se borra para reducir tamaño.

4. **Añadidos:** `compose.yaml`, `docs/CHANGES.md`, `docs/DEPLOYMENT.md` y un workflow de CI
   que reconstruye y publica la imagen.

| Archivo | Cambio |
|---|---|
| `Dockerfile` | caché de dependencias, `yt-dlp`, etapa final corregida |
| `src/backend/src/shared/youtube.service.ts` | búsqueda y descarga vía `yt-dlp` |
| `src/backend/src/track/track.service.ts` | reintentos de búsqueda |
| `compose.yaml`, `docs/` | nuevos |

---

## CI: reconstrucción automática

`.github/workflows/docker-publish.yml` reconstruye y publica `diegogmx/spooty` en:

- cada push a `main`,
- manualmente (`workflow_dispatch`),
- **cada lunes a las 04:00 UTC** (mantiene `yt-dlp` al día).

Para activar la publicación hay que definir dos secretos del repositorio
(*Settings → Secrets and variables → Actions*):

| Secreto | Valor |
|---|---|
| `DOCKERHUB_USERNAME` | `diegogmx` |
| `DOCKERHUB_TOKEN` | token de Docker Hub con permiso *Read & Write* |

Con `gh`:

```shell
gh secret set DOCKERHUB_USERNAME --repo dgmx/spooty --body diegogmx
gh secret set DOCKERHUB_TOKEN --repo dgmx/spooty   # pega el token cuando lo pida
gh workflow run docker-publish.yml --repo dgmx/spooty
```

Si los secretos no existen, el workflow termina sin publicar y sin fallar.

---

## Resolución de problemas

**`No such format found: highestaudio` / MP3 de 0 bytes** — era el fallo de la librería
antigua. Usa esta imagen (`diegogmx/spooty:latest`), no una anterior.

**`HTTP Error 403: Forbidden` al descargar** — YouTube cambió sus protecciones o `yt-dlp`
está desfasado. Reconstruye la imagen para obtener la última versión.

**`No YouTube result for: artista - título`** — búsqueda sin resultados en ese intento.
Reintenta la pista más tarde.

**Descarga lenta** — cada pista se busca, descarga y recodifica; 10–30 s por canción es
normal, y las listas grandes se procesan en cola.

**El contenedor no arranca tras recrear (macOS/Podman)** — revisa la memoria de la VM:

```shell
podman machine set --memory 8192
podman machine start
```

**Puerto 3000 ocupado** — cambia el mapeo en `compose.yaml` (`"3001:3000"`).

---

## Seguridad

Spooty **no tiene autenticación**. No lo expongas directamente a Internet: úsalo en la red
local o detrás de un proxy inverso con autenticación y HTTPS.

Ejemplo con Caddy:

```
spooty.example.com {
    basicauth {
        usuario <hash-bcrypt>
    }
    reverse_proxy 127.0.0.1:3000
}
```

---

## Desarrollo

Requisitos: Node 18.19+ (el repo incluye `.nvmrc`) y Redis.

```shell
npm ci
npm run build        # backend + frontend
npm run start:be     # backend en modo dev
npm run start:fe     # frontend en modo dev
```

La configuración del backend se toma de `src/backend/.env` (puedes partir de
`src/backend/.env.default`; en Docker se usa `.env.docker`).

---

## Licencia y atribución

MIT — ver [`LICENSE.md`](LICENSE.md). Copyright original de **Filip Gulan** (2024),
conservado intacto. Este fork solo añade las correcciones y la documentación descritas.
