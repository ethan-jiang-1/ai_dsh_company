---
status: 已结
opened: 2026-12-26
---

# 推敲：多角色 Docker 本地运行体验、入口与交付形态收口

> 立卡：2026-12-26 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— 两轮无历史上下文只读子代理盲审；Round 1 发现 4 blockers + 3 建议全部修复并补齐回归单测与真容器复跑，Round 2 复核 blocker = 0 允许归档
>
> **结论/去向**：note — [2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md](../../../notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md)

**问题与期望结果：** [S4-cloud 远端上云认证卡](../suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 已于 2026-12-26 按用户决定挂起（明确暂不做本地 Caddy 自签 TLS 或局域网/Tailscale 过渡暴露壳），但**多角色 Docker 栈本身仍需作为本仓明确的容器运行与交付面持续落稳**。当前 S4-local（1 Hub + 6 角色独立容器）已可在本机构建、启动、备份与吊销，但在多席位日常使用便捷性、按需起子集、镜像体积（单阶段 6.13 GB）与文档入口上仍有明显粗糙点。本卡将三项切片显性落地并收口归档。

**当前情况：**
- **已落地基线**：一镜像、七容器（1 Hub + 6 角色独立 Node 容器）、13 独立命名卷、`company-s4-net` 私有网、`127.0.0.1:3180–3186`、备份/恢复与 token 轮换吊销工具及窄路径 Linux CI [.github/workflows/docker-smoke.yml](../../../.github/workflows/docker-smoke.yml)。
- **本轮落地三切片（A + B + C）** + 顺带修复真容器构建暴露的 `tools/lib/core/cpu-budget.ts` 前置 COPY 遗漏并补齐 `setup.ts` 传递本地 import 闭包守卫。

**下一步：** 已归档。

## 范围与排除项

- **纳入范围**：本地多角色 Docker 栈（`tools/deploy/` 及其单测与主文档入口）的多席位按需启停与 URL 汇总 CLI（切片 A）、两阶段瘦身 `Dockerfile`（切片 B）与主文档导航入口（切片 C）。
- **明确排除项**：
  - **不做**本地 Caddy `tls internal` 自签 CA / 假子域名过渡模拟壳（2026-12-26 已明确暂不做）；
  - **不做**本机局域网 / Tailscale 暴露过渡模拟壳（2026-12-26 已明确暂不做）；
  - **不做** S4-cloud 真实云主机、公网 DNS/ACME、跨设备 4 项硬认证与 `device-hub` 跨设备 spike（归已挂起卡 [2026-12-21-s4-cloud-remote-deployment-certification.md](../suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 与 [triggers.md](../../triggers.md)）；
  - 严禁修改 `vendor/dsh/` 一字节（[policy.md §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
  - 不把 Docker 塞进 `pnpm test` 或 `pre-push` 阻塞链；不引入 Redis / K8s / 外部 RDBMS；不突破 `MAX_GATES` / `MAX_SMOKES` 封顶。

## 已知与未决

- **历史 ADR 与否决边界核对**（`pnpm notes:for tools/deploy` + `notes/rejected/` 目录树）：
  - 核心已实现 Note：
    - [2026-12-19-s4-local-docker-stack.md](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)（钉死一角一容器、六席独立卷、`compose.yaml` 零 TLS 边界）；
    - [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)（钉死 `rotate-seat-tokens.ts`、备份 `0600` 与恢复原子切换）；
    - [2026-12-21-docker-verification-tiering-and-build-caching.md](../../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)（钉死分层缓存、`restart: "no"` 解耦、`verify-docker.ts` 分档与窄路径 `docker-smoke.yml`）。
  - 相关提案 RFC：[2026-12-18-remote-multi-role-collaboration.md](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)（一角一节点、薄前台 `node:sqlite`、不新增模型工具）。
  - `notes/rejected/` 护栏核对（6 篇全扫）：无冲突，守住 [不引 Redis 锁](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 与 [不在 pre-push 塞重型门禁](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。

## 方案与取舍

- **保持「一角一容器」不合并**：多角色若合并进同一容器会失去卷级隐私隔离，也偏离将来上云同构部署形态。
- **本地模拟与云端模板继续硬分层**：`tools/deploy/compose.yaml` 永不写死 TLS/域名；`tools/deploy/cloud/` 保持为未认证云端模板，等 S4-cloud 重启时再动。
- **三切片全落**：切片 A 新增 `tools/lib/dev/docker-stack.ts` + `tools/deploy/stack.ts`；切片 B 将 `Dockerfile` 升为 `bookworm` → `bookworm-slim` 两阶段镜像（6.13 GB → 4.86 GB，运行阶段零编译器、零项目 `.tsbuildinfo`、离线 corepack 可用）；切片 C 补齐 `README.md` 导航与 `tools/deploy/README.md` 快捷用法。

## 验收标准

| 切片 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| **切片 A（多席位 CLI 与纯逻辑）** | `pnpm exec vitest run tests/tools/docker-stack.spec.ts` + `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts` + `pnpm exec tsx tools/deploy/stack.ts urls` | `stack.ts` 支持 `up --seats all\|core\|ceo,cfo`（始终前置 `hub`）、安全 `down`（禁 `-v`）、`status` 与 `urls`（基于 `StartedAt - 1s` 查当次启动 stdout 行首锚定 `dsh web:`、默认脱敏 token、`--show-token` 原样输出），daemon 故障/非法参数/缺失 `.env` 均 fail-closed | 去掉默认脱敏、吞 daemon 错误、取旧重启 URL、`down` 拼 `-v` 或接受未知席位 → 红 |
| **切片 B（两阶段瘦身 `Dockerfile`）** | `pnpm exec vitest run tests/tools/deploy-assets.spec.ts` + `pnpm exec tsx tools/deploy/verify-docker.ts` | `Dockerfile` 使用 `node:24.23.0-bookworm AS builder` → `node:24.23.0-bookworm-slim AS runtime`，运行阶段剥离 `build-essential`/`musl-tools` 且保留 `bubblewrap`/`COREPACK_HOME` 与分层顺序，递归清理 `vendor/dsh` 与 `packages/company-pack` `.tsbuildinfo`，前置复制 `setup.ts` 全部传递本地 import；真 Docker 构建、`verify-sandbox.ts`、`setup.ts --check` 与临时 Hub/CEO Web UI `401→303→200` 全过 | 退回单阶段、把编译器带入运行阶段、漏前置 import 或容器内沙箱/Web UI 失败 → 红 |
| **切片 C（主文档导航与仓库门禁）** | `pnpm verify` + `pnpm typecheck` + `pnpm lint` + `pnpm notes:audit --strict` + `pnpm test` | 根 `README.md` 挂单行指向 `tools/deploy/README.md` 且在 `doc-budget` 内；`checks/INDEX.generated.md`、`asset-lanes.ts` 与 Note 双向链全部通过门禁 | 超 `doc-budget`、缺脚本索引或断链 → 红 |

## 落地证据

- 改动系统面：`tools/lib/dev/docker-stack.ts`、`tools/deploy/stack.ts`、`tools/deploy/Dockerfile`、`tools/deploy/README.md`、`README.md`、`tools/lib/core/asset-lanes.ts`、`tools/lib/dev/docker-verify.ts`、`.github/workflows/docker-smoke.yml`、`checks/INDEX.generated.md`、`tests/tools/docker-stack.spec.ts`、`tests/tools/deploy-assets.spec.ts`、`tests/checks/deploy-scripts.test.ts`、`notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md`、`notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md`。
- 实跑命令：`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm notes:audit --strict`、`pnpm test`、`pnpm test:checks`、`pnpm exec tsx tools/deploy/stack.ts urls`、`pnpm exec tsx tools/deploy/verify-docker.ts`（最终两阶段镜像 `6.13 GB → 4.86 GB`，`HOME=/tmp pnpm --version` 离线可用，运行阶段仅含 `bwrap` 无编译器）。

## 关闭条件

三切片全部实施并通过门禁、全量单测、真容器构建冒烟与独立只读盲审（`blocker = 0`），同变更归档至 `settled_issues/`。
