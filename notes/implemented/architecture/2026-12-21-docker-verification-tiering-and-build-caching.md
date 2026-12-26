# Agent Note: S4 Docker 验证分档、Dockerfile 分层缓存与窄路径 Linux 容器 CI

Status: implemented

> Owns: `tools/deploy/verify-docker.ts`
> Pin: `tests/tools/docker-verify.spec.ts`
> Supersedes: 无

> （2026-12-21）
> 后续演进：部分被 [S4-local 多席位栈 CLI、两阶段瘦身运行时与主文档入口](./2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md) 取代（单阶段 Dockerfile 升级为两阶段 `bookworm` → `bookworm-slim` 运行时镜像）。

## 问题

[S4 Docker 容器栈](2026-12-19-s4-local-docker-stack.md)落地后，缺少「哪些改动才必须起容器、平时如何压低重建成本、谁来兜底冷构建」的长期结构：

1. **重建成本倒挂**：旧版 `tools/deploy/Dockerfile` 在 `pnpm install` 与 `vendor/dsh` `build:artifacts` 之前就执行完整 `COPY packages ./packages` 与 `COPY tools ./tools`，且未挂 BuildKit pnpm cache mount；改动任意业务源码或部署脚本都会击穿全部上游层缓存，迫使全量重装依赖与重编 `vendor/dsh`。
2. **本地与云端 `restart` 策略耦合**：本地验证壳 `tools/deploy/compose.yaml` 写死 `restart: unless-stopped`，导致启动 Docker Desktop 时历史本地容器自动拉起并抢占内存与端口。
3. **验证无分档且易漂移**：没有统一的薄验收入口，既可能让人因嫌慢跳过真容器验证（如 BUG-815），也可能在不需要容器的场景盲目起栈浪费时间；同时不能打破 `policy §P2` 的 `MAX_GATES` / `MAX_SMOKES` / `MAX_PROBES` 硬顶，也不应把重型冷构建塞进 `pre-push` 或重启双 OS 宿主单测 CI。

## 决定

按本仓既有「证明边界 + 成本分层 + 唯一薄入口」原则一次立住四根支柱：

1. **容器不可替代边界与文档落位**：在 [docs/testing.md](../../../docs/testing.md) 与 [tests/README.md](../../../tests/README.md) 登记容器交付层，并在 [tools/deploy/README.md](../../../tools/deploy/README.md) 给出分流说明——Hub 协议/SQLite 走进程内 `pnpm test`，多席位协作走 `pnpm dev:team --with-hub`，脚本错误分支走 `tests/checks/deploy-scripts.test.ts`；仅干净构建隔离、Linux native addon、编排/卷切换与真实 Caddy 反代校验进入 Docker。
2. **Dockerfile 按变更频率分层 + BuildKit pnpm cache mount + `restart` 策略解耦**：
   - `tools/deploy/Dockerfile` 先复制锁文件、`packages/company-pack/package.json`、`setup.ts` 最小零依赖支撑文件与 `vendor/dsh`，两步 `pnpm install` 均挂载 `--mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store`，并完成 `tools/dev/setup.ts --step vendor-runtime`；最后再复制完整 `packages/` 与 `tools/` 执行 `setup.ts --step pack && --check`，让高频业务改动直接命中上游层缓存。
   - `tools/deploy/compose.yaml`（本地验证壳）改为 `restart: "no"`；`tools/deploy/cloud/compose.tls.yaml`（云端覆盖层）为 Hub 与六席显式设置 `restart: unless-stopped`。
3. **唯一分档薄入口与非阻塞 `pre-push` 提醒（不增 gate / smoke）**：
   - 新增无副作用分类与参数库 `tools/lib/dev/docker-verify.ts` 与操作入口 `tools/deploy/verify-docker.ts`（不占用 `checks/lanes/` 与 `checks/gates/` 封顶名额）：`--quick`（Tier 1）跑 base/cloud `docker compose config --quiet` 与 `caddy validate` + `caddy adapt`；默认（Tier 2 增量）追加缓存镜像构建、容器内 `setup.ts --check` 与隔离网络临时 Hub/CEO Web UI 冒烟（`401 -> 303 -> 200`）；`--no-cache` 强制冷构建；内置绝对墙钟预算与 `finally` 全量清理（仅清理本次随机前缀资源）。
   - `tools/lib/core/asset-lanes.ts` 新增 `.dockerignore` 显式路由并给 `tools/deploy/` 追加 `tests/tools/docker-verify.spec.ts`；`checks/pre-push-surfaces.ts` 仅打印非阻塞 `pre-push docker:` 提示，绝不在 `pre-push` 起 Docker 或改退出码。
4. **窄路径 Linux 容器 CI（不重启双 OS 宿主单测）**：新增 `.github/workflows/docker-smoke.yml`（`runs-on: ubuntu-latest`、`permissions: contents: read`），严格限定仅在容器相关路径（`tools/deploy/**`、`.dockerignore`、根 `package.json`/`tsconfig*.json`/锁文件、`packages/company-pack/package.json`、`setup.ts`/`hooks-install.mjs` 及其 3 个前置支撑文件、`docker-verify.ts`、`vendor-artifacts.ts`、`vendor/dsh`）与每周定时（`--no-cache`）触发 `tools/deploy/verify-docker.ts`，不重复运行宿主 `pnpm test`；高频业务源码 `packages/company-pack/src/**` 不进每次 PR 的容器 CI（由周频 `--no-cache` 兜底）。这与 [2026-12-13 macOS-only CI 决策](../process/2026-12-13-repo-closed-gates-and-ci-hygiene.md) 明确分工：`ci.yml` 继续单作业 `macos-latest` 认证宿主面，Linux CI 仅承接 macOS runner 无法原生执行的 Linux 容器交付物。

## 备选方案

- **把 Docker 检查塞进 `pre-push` 或 `pnpm test`**：严重拖慢日常开发且强制所有开发机常开 Docker Desktop，违背 `docs/policy.md §P3`，否。
- **在 `checks/lanes/` 新建 `deploy-docker.entry.ts` 并调高 `MAX_SMOKES`**：本仓实行冒烟车道总数只降不升棘轮，且 `tools/deploy/` 已有清晰归属，否。
- **在 `ci.yml` 恢复 `ubuntu-latest` 全量单测作业**：重复浪费前导成本且偏离 macOS-only 宿主认证基线，否。
- **在 `Dockerfile` 顶部写 `# syntax=docker/dockerfile:1`**：在离线或受限网络环境会额外拉取前端解析器镜像，当前 Docker BuildKit 已原生支持 `RUN --mount=type=cache`，否。

## 后果

- **买到**：高频改动 `packages/company-pack` 或 `tools/deploy/` 时不再重编 `vendor/dsh`；本地开 Docker Desktop 不再被历史测试容器自动抢占端口和内存；容器验证收敛为唯一可控薄入口，由非阻塞提醒与窄路径 Linux CI 双重防止漏验。
- **付出**：`tools/deploy/Dockerfile` 依赖 `tools/dev/setup.ts` 及其三个只用 `node:*` 的支撑文件，若未来 `setup.ts` 新增本地 import 需同步前置 `COPY`（真容器构建会在第一时间暴露）；`docker-smoke.yml` 仍需真实 GitHub Actions 首次运行观察 `ubuntu-latest` 上的冷构建耗时与配额。

## 验证

- [docker-verify.spec.ts](../../../tests/tools/docker-verify.spec.ts)：覆盖 `classifyDockerImpact` 三档分流（漏任一前置 `Dockerfile` 输入即红）、`parseDockerVerifyArgs` 参数校验、`dummyComposeEnvText` / `parseWebTokenPath` / `buildDockerSubprocessEnv`，以及 `docker-smoke.yml` 路径过滤与禁跑宿主 `pnpm test` 契约（误接宿主单测或漏触发路径即红）。
- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts)：覆盖本地 `restart: "no"` / 云端 `restart: unless-stopped` 解耦，以及 `Dockerfile` 的 BuildKit cache mount 与 `vendor-runtime` 后置完整 `COPY` 层顺序（改回 `unless-stopped`、删 cache mount 或把 `COPY packages`/`tools` 提前即红）。
- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：用 PATH 假 `docker` 桩覆盖 `verify-docker.ts --help` 与 `--quick` 顺序及失败退出非零。
- [pre-push-surfaces.test.ts](../../../tests/checks/pre-push-surfaces.test.ts) 与 [asset-lanes.spec.ts](../../../tests/repo/budget/asset-lanes.spec.ts)：验证命中容器面打印非阻塞 `pre-push docker:` 提示与 `.dockerignore` 路由。
- 真容器实证：本机 Docker Desktop 实跑 `tools/deploy/verify-docker.ts --quick`、分层首次构建与临时改动 `tools/deploy/hub-entry.ts` 后的增量重建（确认 `vendor-runtime` 命中 `CACHED` 且临时 Hub/CEO 首屏与清理全部通过；具体耗时见 commit 与收尾回执）。
