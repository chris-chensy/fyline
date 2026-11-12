# syntax=docker/dockerfile:1

# Bookworm, not Alpine: the app uses Node's built-in SQLite, and the
# standalone server is the Debian-linked Node binary from this image.
FROM node:22-bookworm-slim AS deps
WORKDIR /src
RUN --mount=type=bind,source=package.json,target=package.json \
    --mount=type=bind,source=package-lock.json,target=package-lock.json \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    --mount=type=cache,target=/root/.npm \
    npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY --link package.json package-lock.json ./
COPY --link --from=deps /src/node_modules ./node_modules
COPY --link . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    WAREHOUSE_DRIVER=sqlite \
    SQLITE_PATH=/app/data/warehouse.sqlite

RUN groupadd --system --gid 1001 appgroup \
    && useradd --system --uid 1001 --gid appgroup --home-dir /app --no-create-home appuser \
    && mkdir -p /app/data \
    && chown 1001:1001 /app/data

COPY --link --from=build --chown=1001:1001 /src/public ./public
COPY --link --from=build --chown=1001:1001 /src/.next/standalone ./
COPY --link --from=build --chown=1001:1001 /src/.next/static ./.next/static

USER 1001
EXPOSE 3000
LABEL org.opencontainers.image.title="Fyline"
LABEL org.opencontainers.image.description="Harbour & Co monthly financial tracker"

ENTRYPOINT ["node", "server.js"]
