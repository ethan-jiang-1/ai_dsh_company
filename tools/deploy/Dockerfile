# S4-local image: the same repo source + built company pack, run as either hub or one seat.
# Multi-stage build: heavy build toolchain stays in `builder`; `runtime` runs on bookworm-slim.
FROM node:24.23.0-bookworm AS builder

WORKDIR /app
RUN corepack enable
# BUG-832: sandbox backend + musl toolchain for the bundled landlock-run launcher.
RUN apt-get update \
    && apt-get install -y --no-install-recommends bubblewrap musl-tools build-essential \
    && rm -rf /var/lib/apt/lists/*

# Workspace inputs ordered by change frequency so edits to company-pack/tools keep vendor layers cached.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig*.json ./
COPY packages/company-pack/package.json ./packages/company-pack/package.json
COPY tools/dev/hooks-install.mjs ./tools/dev/hooks-install.mjs
COPY tools/dev/setup.ts ./tools/dev/setup.ts
COPY tools/lib/core/client-bundle.ts tools/lib/core/cpu-budget.ts tools/lib/core/pin.ts ./tools/lib/core/
COPY tools/lib/release/vendor-artifacts.ts ./tools/lib/release/vendor-artifacts.ts
COPY vendor/dsh ./vendor/dsh

ARG DSH_CLIENT_COMMIT_HASH
RUN pnpm --version
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm --dir vendor/dsh install --frozen-lockfile --ignore-scripts
RUN pnpm exec tsx tools/dev/setup.ts --step vendor-runtime
RUN pnpm --dir vendor/dsh exec tsx native/system/scripts/build.ts \
    && find vendor/dsh -name '*.tsbuildinfo' -delete

# Frequently changing company-pack source & repo tools — rebuilds in seconds on cache hit.
COPY packages ./packages
COPY tools ./tools
RUN pnpm exec tsx tools/dev/setup.ts --step pack \
    && pnpm exec tsx tools/dev/setup.ts --check \
    && find packages/company-pack -name '*.tsbuildinfo' -delete

# Lean runtime stage: drops full Debian dev base, build-essential, musl-tools, and build caches.
FROM node:24.23.0-bookworm-slim AS runtime

WORKDIR /app
RUN corepack enable \
    && apt-get update \
    && apt-get install -y --no-install-recommends bubblewrap ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV COREPACK_HOME=/root/.cache/node/corepack
COPY --from=builder /root/.cache/node/corepack /root/.cache/node/corepack
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=builder /app/tsconfig*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/vendor/dsh ./vendor/dsh
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/tools ./tools

ENV NODE_ENV=production
CMD ["node", "--import", "tsx/esm", "tools/deploy/node-entry.ts"]
