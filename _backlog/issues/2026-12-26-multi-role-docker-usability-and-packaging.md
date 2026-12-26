---
status: 推敲中
opened: 2026-12-26
---

# 推敲：多角色 Docker 本地运行体验、入口与交付形态收口

> 立卡：2026-12-26 ｜ 状态：推敲中 ｜ 类型：Feature ｜ 毕业：未定 ｜ 可关闭：否
>
> **结论/去向**：未定（推敲中，待用户拍板本轮纳入哪几项后再补 `## 验收标准` 并定性）

**问题与期望结果：** [S4-cloud 远端上云认证卡](../_archive/suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 已于 2026-12-26 按用户决定挂起（明确暂不做本地 Caddy 自签 TLS 或局域网/Tailscale 过渡暴露壳），但**多角色 Docker 栈本身仍需作为本仓明确的容器运行与交付面持续落稳**。当前 S4-local（1 Hub + 6 角色独立容器）已可在本机构建、启动、备份与吊销，但在多席位日常使用便捷性、按需起子集、镜像体积（单阶段 6.13 GB）与文档入口上仍有明显粗糙点。本卡用于将「接下来 Docker 这边要做的事」显性化并界定本轮范围，避免讨论结论散落或与已挂起的 S4-cloud 混为一谈。

**当前情况：**
- **已落地的多角色容器架构基线（一镜像、七容器、13 独立命名卷）**：
  - [Dockerfile](../../tools/deploy/Dockerfile)：基于 `node:24.23.0-bookworm` + `bubblewrap`/`musl-tools`（Linux 沙箱），按变更频率分层缓存；
  - [compose.yaml](../../tools/deploy/compose.yaml)：1 个 Hub（[hub-entry.ts](../../tools/deploy/hub-entry.ts)，`node:sqlite`）+ 6 个独立角色 Node 容器（`ceo` / `cfo` / `cmo` / `vp-eng` / `vp-sales` / `coo`，统一走 [node-entry.ts](../../tools/deploy/node-entry.ts)，每席独占 `/data/home` 与 `/data/workspace` 双卷，通过私有桥接网 `company-s4-net` 通信，宿主机仅映射 `127.0.0.1:3180–3186`，默认 `restart: "no"`）；
  - 运维与验证资产：[prepare-env.ts](../../tools/deploy/prepare-env.ts)、[backup-local.sh](../../tools/deploy/backup-local.sh) / [restore-local.sh](../../tools/deploy/restore-local.sh)、[rotate-seat-tokens.ts](../../tools/deploy/rotate-seat-tokens.ts)、[verify-docker.ts](../../tools/deploy/verify-docker.ts)（含 [verify-sandbox.ts](../../tools/deploy/verify-sandbox.ts) 沙箱探活）及窄路径 Linux CI [.github/workflows/docker-smoke.yml](../../.github/workflows/docker-smoke.yml)；
  - 本机实测基线（2026-12-26）：7 容器稳定运行 3 天，总内存约 1.6 GiB（Hub ~52 MiB，各席位 ~240–303 MiB），镜像体积 6.13 GB。
- **仍粗糙的三处现状**：
  1. **多席位启停与打开繁琐**：需逐个执行 `docker compose logs <role> | grep 'dsh web:'` 复制 6 条带 token URL；只想跑 2–3 席（如 `hub + ceo + cfo`）缺少直观的 compose profile / 快捷入口；
  2. **镜像偏胖（6.13 GB）**：单阶段从源码仓 `COPY vendor/dsh` 构建，把源码、dev 依赖与编译工具链全部留在运行层；
  3. **缺少主文档入口**：目前仅记录在 [tools/deploy/README.md](../../tools/deploy/README.md)，根 [README.md](../../README.md) 尚未给出指向入口。

**未决问题（待用户拍板本轮纳入哪些切片）：**
1. **切片 A（多席位使用体验）**：是否新增极薄 CLI / compose profile，支持按需起核心席位子集（如 2–3 席）与一键汇总打印各运行中席位的本地访问 URL（注意不把明文 token 写入持久化日志）？
2. **切片 B（镜像多阶段瘦身）**：本轮是否把 `Dockerfile` 改造成多阶段构建以削减 6.13 GB 体积，还是等到准备推镜像仓库 / 重启 S4-cloud 上线前再做？
3. **切片 C（主文档导航）**：是否在根 `README.md` 增加极简「多角色 Docker 本地运行」入口行指向 `tools/deploy/README.md`（遵守 one home per fact，不复制操作步骤）？

**下一步：** 待用户明确本轮选择 A / B / C 中的哪些切片（或决定现状已够用直接结卡）；选定后补齐可执行 `## 验收标准`、翻转 `待落地` 并按最小垂直切片实施。

## 范围与排除项

- **候选纳入范围**：仅限本地多角色 Docker 栈（`tools/deploy/` 及其单测与主文档入口）的运行体验、按需起子集、镜像体积优化与文档可读性。
- **明确排除项**：
  - **不做**本地 Caddy `tls internal` 自签 CA / 假子域名过渡模拟壳（2026-12-26 已明确暂不做）；
  - **不做**本机局域网 / Tailscale 暴露过渡模拟壳（2026-12-26 已明确暂不做）；
  - **不做** S4-cloud 真实云主机、公网 DNS/ACME、跨设备 4 项硬认证与 `device-hub` 跨设备 spike（归已挂起卡 [2026-12-21-s4-cloud-remote-deployment-certification.md](../_archive/suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 与 [triggers.md](../triggers.md)）；
  - 严禁修改 `vendor/dsh/` 一字节（[policy.md §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
  - 不把 Docker 塞进 `pnpm test` 或 `pre-push` 阻塞链；不引入 Redis / K8s / 外部 RDBMS；不突破 `MAX_GATES` / `MAX_SMOKES` 封顶。

## 已知与未决

- **历史 ADR 与否决边界核对**（`pnpm notes:for tools/deploy` + `notes/rejected/` 目录树）：
  - 核心已实现 Note：
    - [2026-12-19-s4-local-docker-stack.md](../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)（钉死一角一容器、六席独立卷、`compose.yaml` 零 TLS 边界）；
    - [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)（钉死 `rotate-seat-tokens.ts`、备份 `0600` 与恢复原子切换）；
    - [2026-12-21-docker-verification-tiering-and-build-caching.md](../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)（钉死分层缓存、`restart: "no"` 解耦、`verify-docker.ts` 分档与窄路径 `docker-smoke.yml`）。
  - 相关提案 RFC：[2026-12-18-remote-multi-role-collaboration.md](../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)（一角一节点、薄前台 `node:sqlite`、不新增模型工具）。
  - `notes/rejected/` 护栏核对（6 篇全扫）：无冲突，守住 [不引 Redis 锁](../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 与 [不在 pre-push 塞重型门禁](../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。

## 方案与取舍

- **保持「一角一容器」不合并**：多角色若合并进同一容器会失去卷级隐私隔离，也偏离将来上云同构部署形态；后续所有体验优化都在 1 Hub + N 独立角色容器前提下进行。
- **本地模拟与云端模板继续硬分层**：`tools/deploy/compose.yaml` 永不写死 TLS/域名；`tools/deploy/cloud/` 保持为未认证云端模板，等 S4-cloud 重启时再动。
- **优先低摩擦高收益切片**：若只挑最先见效的一步，建议先做 **切片 A（多席位入口/子集启动）+ 切片 C（文档入口）**；**切片 B（多阶段镜像瘦身）**改动 `Dockerfile` 构建层，可在确认高频构建或临近上线时再做。

## 关闭条件

- 若用户确认纳入部分或全部切片：补全可执行 `## 验收标准` 与去向、实施并通过 `pnpm verify` + `tests/tools/deploy-assets.spec.ts` + `tests/tools/docker-verify.spec.ts` + 真容器 `verify-docker.ts` 验证后，按流程审查归档；
- 若用户确认当前 S4-local 现状已足够、A/B/C 均暂不做：写明结论（`以后做` / `消化`）并归档至 `settled_issues/`。
