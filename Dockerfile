FROM node:18.20.4-alpine AS builder
WORKDIR /spooty
COPY package.json package-lock.json ./
COPY src/backend/package.json ./src/backend/package.json
COPY src/frontend/package.json ./src/frontend/package.json
RUN npm ci
COPY . .
RUN npm run build

FROM node:18.20.4-alpine
WORKDIR /spooty
COPY --from=builder /spooty/dist .
COPY --from=builder /spooty/src ./src
COPY --from=builder /spooty/package.json ./package.json
COPY --from=builder /spooty/package-lock.json ./package-lock.json
COPY --from=builder /spooty/src/backend/.env.docker ./.env
RUN apk add --no-cache --virtual .build-deps wget \
  && wget -q -O /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_musllinux \
  && chmod +x /usr/local/bin/yt-dlp \
  && apk del .build-deps \
  && apk add --no-cache ffmpeg redis
RUN npm ci --omit=dev && rm -rf src package.json package-lock.json
EXPOSE 3000
CMD ["node", "backend/main.js"]
