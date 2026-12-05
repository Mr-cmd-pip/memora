# syntax=docker/dockerfile:1
# Production image for Cardio: Next.js standalone server + SQLite on a mounted volume.
# Build:  docker build -t cardio .
# Run:    see docker-compose.yml and DEPLOYMENT.md

ARG NODE_VERSION=22

# ---- 1. Install dependencies -------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
# --ignore-scripts: install scripts are not run in the image; Prisma Client is generated explicitly below.
RUN npm ci --ignore-scripts

# ---- 2. Build ----------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# A placeholder so the build can load Prisma; the real database is only used at runtime.
ENV DATABASE_URL="file:/tmp/build.db"
RUN npx prisma generate && npm run build

# ---- 3. Prisma CLI for migrations at startup ---------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS migrator
WORKDIR /migrator
RUN npm init -y >/dev/null && npm install --omit=dev --no-audit --no-fund prisma@7.10.1

# ---- 4. Runtime --------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runner
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 1001 cardio && useradd --system --uid 1001 --gid cardio cardio \
  && mkdir -p /data /backups && chown cardio:cardio /data /backups

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL="file:/data/cardio.db"

COPY --from=builder --chown=cardio:cardio /app/.next/standalone ./
COPY --from=builder --chown=cardio:cardio /app/.next/static ./.next/static
COPY --from=builder --chown=cardio:cardio /app/public ./public
COPY --from=builder --chown=cardio:cardio /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder --chown=cardio:cardio /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=cardio:cardio /app/prisma/migrations ./prisma/migrations
COPY --from=migrator --chown=cardio:cardio /migrator/node_modules /opt/prisma-cli/node_modules
COPY --chown=cardio:cardio scripts/docker-entrypoint.sh scripts/backup.mjs scripts/admin-id.mjs scripts/db-client.mjs ./scripts/

USER cardio
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "sh", "scripts/docker-entrypoint.sh"]
