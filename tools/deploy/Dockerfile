# S4-local image: lean multi-stage runtime built strictly from pinned vendor/dsh + current repo HEAD.
# Stage 1 (`builder`) installs workspace deps, builds vendor-runtime/native/pack, runs `setup.ts --check`,
# and exports a minimal production `@deepseek-ai/dsh` runtime closure + tiny ops deps (`tsx`, `yaml`).
# Stage 2 (`runtime`) runs on bookworm-slim with bubblewrap only (~1.1 GB vs 6.13 GB full workspace).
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

# Export self-contained production dsh runtime closure (~1.1 GB vs ~4.2 GB dual dev node_modules)
# via upstream's dependency-only `dsh-python-runtime-closure` (includes @deepseek-ai/dsh + all workspace peers),
# then materialize any workspace symlinks pointing back to vendor/dsh in a separate fast layer.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm --dir vendor/dsh --filter dsh-python-runtime-closure --prod --config.auto-install-peers=true --config.shamefully-hoist=true deploy --legacy /opt/dsh-stage/dsh
COPY tools/lib/dev/materialize-deploy-runtime.ts ./tools/lib/dev/materialize-deploy-runtime.ts
RUN pnpm exec tsx -e "import { materializeExternalWorkspaceSymlinks } from './tools/lib/dev/materialize-deploy-runtime.ts'; console.log('materialized workspace pkgs:', materializeExternalWorkspaceSymlinks('/opt/dsh-stage/dsh', '/app/vendor/dsh'))" \
    && find /opt/dsh-stage/dsh -name '*.tsbuildinfo' -delete

# Minimal ops deps (tsx + yaml) for container entry scripts (hub-entry/node-entry/rotate-seat-tokens/verify-sandbox).
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    mkdir -p /opt/dsh-stage/ops \
    && node -e 'const pkg=JSON.parse(require("node:fs").readFileSync("package.json","utf8")); require("node:fs").writeFileSync("/opt/dsh-stage/ops/package.json", JSON.stringify({name:"dsh-company-container-ops",private:true,type:"module",dependencies:{tsx:pkg.devDependencies.tsx,yaml:pkg.devDependencies.yaml}},null,2))' \
    && pnpm --dir /opt/dsh-stage/ops install --offline --prefer-offline --ignore-scripts

# Frequently changing company-pack source & repo tools — rebuilds in seconds on cache hit.
COPY packages ./packages
COPY tools ./tools
RUN pnpm exec tsx tools/dev/setup.ts --step pack \
    && pnpm exec tsx tools/dev/setup.ts --check \
    && find packages/company-pack -name '*.tsbuildinfo' -delete

# Lean runtime stage: drops full Debian dev base, compilers, dual workspace node_modules, and vendor sources.
FROM node:24.23.0-bookworm-slim AS runtime

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends bubblewrap ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /opt/dsh-stage/ops/node_modules ./node_modules
COPY --from=builder /opt/dsh-stage/dsh ./dsh
COPY --from=builder /app/packages/company-pack ./packages/company-pack
RUN rm -rf /app/packages/company-pack/node_modules \
    && ln -s ../../dsh/node_modules /app/packages/company-pack/node_modules
COPY --from=builder /app/tools ./tools

ENV NODE_ENV=production
CMD ["node", "--import", "tsx/esm", "tools/deploy/node-entry.ts"]
