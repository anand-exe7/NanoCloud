FROM docker:27-cli AS docker-cli
FROM cloudflare/cloudflared:latest AS cloudflared

FROM node:20-bookworm-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends -o Acquire::Retries=3 \
    bash git curl ca-certificates python3 jq \
  && rm -rf /var/lib/apt/lists/*

COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker

# Install backend dependencies (better-sqlite3 may compile native addon)
COPY package.json package-lock.json ./
RUN apt-get update && apt-get install -y --no-install-recommends -o Acquire::Retries=3 make g++ \
  && npm ci --omit=dev \
  && apt-get purge -y --auto-remove make g++ && rm -rf /var/lib/apt/lists/*

# Copy prebuilt Next.js static frontend (served by Express under /sentinel)
COPY --from=cloudflared /usr/local/bin/cloudflared /usr/local/bin/cloudflared
COPY frontend/out ./frontend/out

# Copy backend source and scripts
COPY server.js ./
COPY src ./src
COPY scripts ./scripts
RUN sed -i 's/\r$//' scripts/*.sh && chmod +x scripts/*.sh \
  && mkdir -p /app/repos /app/data /app/logs

EXPOSE 3000
CMD ["sh", "-c", "/app/scripts/start-monitors.sh & exec node server.js"]
