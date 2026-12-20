# S4-local image: the same repo source + built company pack, run as either hub or one seat.
FROM node:24.23.0-bookworm

WORKDIR /app
RUN corepack enable

# Workspace inputs only. node_modules / runtime / .git / host build artifacts are excluded by .dockerignore.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig*.json ./
COPY packages ./packages
COPY vendor/dsh ./vendor/dsh
COPY tools ./tools

ARG DSH_CLIENT_COMMIT_HASH
RUN pnpm install --frozen-lockfile
RUN pnpm --dir vendor/dsh install --frozen-lockfile --ignore-scripts
RUN pnpm exec tsx tools/dev/setup.ts --step vendor-runtime
RUN pnpm exec tsx tools/dev/setup.ts --step pack && pnpm exec tsx tools/dev/setup.ts --check

ENV NODE_ENV=production
CMD ["node", "--import", "tsx/esm", "tools/deploy/node-entry.ts"]
