# S4-local image: the same repo source + built company pack, run as either hub or one seat.
FROM node:24.23.0-bookworm

WORKDIR /app
RUN corepack enable

# Workspace inputs only. node_modules / runtime / .git are excluded by .dockerignore.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig*.json ./
COPY packages ./packages
COPY vendor/dsh ./vendor/dsh
COPY tools ./tools

RUN pnpm install --frozen-lockfile
RUN pnpm --dir vendor/dsh install --frozen-lockfile --ignore-scripts
RUN node --import tsx/esm vendor/dsh/native/system/scripts/build.ts --host-addon-only
RUN pnpm exec tsc -b packages/company-pack && pnpm --dir packages/company-pack exec tsdown

ENV NODE_ENV=production
CMD ["node", "--import", "tsx/esm", "tools/deploy/node-entry.ts"]
