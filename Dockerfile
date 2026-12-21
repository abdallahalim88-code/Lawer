# Stage 1: Build frontend and bundle standalone server
FROM node:24-slim AS builder
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts ./
COPY shared ./shared
COPY client ./client
COPY server ./server

RUN npm run build
RUN ./node_modules/.bin/esbuild server/src/index.ts \
  --bundle \
  --platform=node \
  --format=esm \
  --target=node24 \
  --minify \
  --external:node:* \
  --outfile=/build/server.mjs

# Stage 2: Minimal production runtime (Zero source, zero keygen, zero demo data)
FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    LAW_OFFICE_DB_PATH=/data/sanad.sqlite \
    SANAD_STATIC_DIR=/app/client/dist \
    LAW_OFFICE_SEED_DEMO=0

RUN mkdir -p /data /app/client/dist

COPY --from=builder /build/server.mjs /app/server.mjs
COPY --from=builder /build/client/dist /app/client/dist

VOLUME ["/data"]
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "/app/server.mjs"]
