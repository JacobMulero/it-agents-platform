# IT Agents Platform - Multi-stage Dockerfile
# Usage: docker compose up --build
# Un solo Dockerfile para cloud-api y agent (command diferente en compose)

# --- Stage 1: deps ---
FROM node:22-alpine AS deps
RUN corepack enable && corepack prepare pnpm@10.29.3 --activate
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages/cloud-api/package.json packages/cloud-api/package.json
COPY packages/agent/package.json packages/agent/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/dashboard/package.json packages/dashboard/package.json
RUN pnpm install --frozen-lockfile

# --- Stage 2: app ---
FROM deps AS app

# Install pi-coding-agent CLI + its runtime deps (fd, ripgrep)
# koffi native module requires build tools on Alpine
RUN apk add --no-cache ripgrep fd && \
    apk add --no-cache --virtual .build-deps cmake make g++ python3 && \
    npm install -g @mariozechner/pi-coding-agent && \
    apk del .build-deps

COPY . .

EXPOSE 3001
