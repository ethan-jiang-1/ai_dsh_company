# tools/sim/ · 重型按需模拟专区

> **定位**：全仓所有**重型、高保真、按需手动触发**的模拟验证统一归口在这里，与日常 `ci.yml` / `pre-push` / `pnpm test` 彻底解耦。
> **默认隔离原则**：模拟验收与人类日常持久化栈彻底分离——默认起独立临时命名空间与 0 卷冷启，验毕一键 `--cleanup <manifest>` 拆除，零污染日常栈。

## 现有工具（轨道三件套）

| 路径 | 命令 | 职责 |
|---|---|---|
| [`deploy/run.ts`](./deploy/run.ts) | `pnpm deploy:sim` | 默认隔离 0 卷冷启多容器模拟（`company-s4-sim-<slug>`，端口 `3280..3286`）；`--shared-stack` 复用日常栈；`--cleanup <manifest>` 安全拆除隔离栈 |
| [`deploy/inspect.ts`](./deploy/inspect.ts) | `pnpm exec tsx tools/sim/deploy/inspect.ts --manifest <file>` | 只读取证快照器：从活体容器、卷、HTTP、只读 SQLite、inbox 与 `.jsonl.zstd` 抽原始证据与语义摘录 |
| [`pev-audit.ts`](./pev-audit.ts) | `pnpm exec tsx tools/sim/pev-audit.ts --planner <P> --executor <E> --validator <V> --manifest <file>` | P-E-V 三方防串通与 Manifest 洁净锚点机械审计器（SHA-256、时间线、零互认、零改仓、`gitDirty`） |

主题一站式指南（含基线验收合同 `B1`–`B7`）见 [`deploy/README.md`](./deploy/README.md)。

## 验收纪律（P-E-V 盲验：机械取证 + 语义盲审）

所有重型模拟的验收结论**不得凭执行者自报放行**，必须按 [**P-E-V 盲验纪律**](../../.agents/skills/pev-verification/SKILL.md)（[初始决策 Note](../../notes/implemented/process/2026-12-26-pev-blind-trace-verification.md) · [轨道工具与隔离模拟 Note](../../notes/implemented/process/2026-12-26-pev-paved-road-tools-and-isolated-sim.md)）执行：
- **Planner（Main Agent）** 套用基线合同 + 一次性 `--nonce` → **Executor（Subagent 1）** 跑隔离冷启栈、交纯坐标 Manifest v2 并立即 `kill` → **Validator（独立 Subagent 2）** 跑 `inspect.ts` + ≥2 条独立直查 + 语义审查 → **Planner** 跑 `pev-audit.ts` 机械核验三份 `transcript.jsonl` 后收口并 `--cleanup`。

## 四层验证阶梯（`L0 → L3`，按需选最窄够硬层）

| 层 | 典型入口 | 证明什么 |
|---|---|---|
| **L0 · keyless** | `pnpm verify` · `pnpm test` · `pnpm test:checks` · `pnpm dup` · `pnpm lint` · `pnpm typecheck` | 结构/分层/合同/纯逻辑/门禁负例/零克隆（秒级） |
| **L1 · 单构建容器冒烟** | `tools/deploy/verify-docker.ts [--quick\|--no-cache]` | 镜像构建、`bwrap` 沙箱、零 `tsx`/`esbuild`、临时 Hub/CEO Web UI |
| **L2 · 隔离多容器模拟** | `pnpm deploy:sim [--ops-drill] [--fault-drill] [--live-llm]` + P-E-V | 0 卷冷启隔离、运维演练、离线排队自愈、多席位真模型委派 |
| **L3 · 人工 / 云端** | 日常栈 Web UI 走查 / S4-cloud（挂起见 [triggers.md](../../_backlog/triggers.md)） | 人侧交互品味与真实云主机 TLS/公网验收 |

## 模拟域与运行载体支持矩阵（占位即边界，提醒人与 Agent）

单源实现住 [`tools/lib/sim/registry.ts`](../lib/sim/registry.ts)（由 `tests/tools/sim-registry.spec.ts` 做 doc-as-test 双向互锁；CLI 可随时运行 `pnpm deploy:sim --list-targets` 查阅；决策依据见 [模拟专区注册表与 L2 云端工作流 Note](../../notes/implemented/architecture/2026-12-26-sim-registry-and-cloud-l2-workflow.md)）。

### 模拟主题（测什么）

| 主题 ID | 状态 | 入口 | 范围与解封条件 |
|---|---|---|---|
| `deploy` | `supported`（已支持） | [`deploy/`](./deploy/README.md) | 多容器 0 卷冷启隔离、隐私金丝雀、Hub 同步/CAS/403、运维与故障演练、多席 `--live-llm`（L2 主力） |
| `multi-browser` | `planned`（规划中） | —（阶段 2） | Host 原生 Playwright 多 `BrowserContext` + 隔离多容器栈，填补 [docs/testing.md](../../docs/testing.md)「多人 UX」未覆盖轴；待抽离隔离栈 driver 至 `tools/drivers/` 后立项 |
| `platform` | `planned`（规划中） | —（阶段 3） | 跨 OS / 跨架构原生验证（`windows-latest` 轻量路径单测 [BUG-180 触发器](../../_backlog/triggers.md) + `ubuntu-24.04-arm` 原生 ARM64 容器验证） |
| `network-chaos` | `unsupported`（暂不支持） | —（暂不支持） | Linux `tc netem` / `iptables` 弱网高延迟、丢包、分区与长程 Soak 压测；出现真实回归压力后再立项 |
| `cloud-tls` | `suspended`（已挂起） | —（S4-cloud 挂起） | 真实公网 HTTPS（Caddy ACME、`Set-Cookie; Secure`）、异地设备、合盖过夜与 `device-hub` spike；等 [triggers.md](../../_backlog/triggers.md) 5 项外部输入就绪 |
| `scale-ha` | `unsupported`（架构非目标） | —（架构非目标） | 多副本 Hub HA、分布式写作锁、独立账号权限层与外部企业 IM webhook；与单实例 `node:sqlite` 及 [Redis 锁否决 Note](../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 冲突 |

### 运行载体（跑在哪）

| 载体 ID | 状态 | 入口 / 配方 | 说明与解封条件 |
|---|---|---|---|
| `local-docker` | `supported`（默认） | `pnpm deploy:sim` | 本机 Docker Desktop / Linux Docker Engine，默认隔离冷启 7 容器栈（端口 `3280..3286`） |
| `github-actions` | `supported`（云端 L2） | [sim-deploy.yml](../../.github/workflows/sim-deploy.yml) | GitHub 免费干净 Linux VM（100% 显式触发：`workflow_dispatch` 或提交消息含 `[sim-deploy]`/`[sim-arm64]`；常规 push/PR/定时零触发），跑 `ubuntu-latest` x64 + 按需原生 `ubuntu-24.04-arm` + GHCR 滚动缓存的全套 keyless 7 容器模拟 |
| `local-vm` | `unsupported`（暂不支持） | —（暂不支持） | 本地轻量多 VM（Lima / Colima / OrbStack / Tart / QEMU-KVM），用于独立内核、systemd 或非容器真多机拓扑 |
| `cloud-ssh` | `suspended`（已挂起） | —（S4-cloud 挂起） | 远端真实云主机 SSH 部署与公网 ACME TLS；等 [triggers.md](../../_backlog/triggers.md) 5 项外部输入就绪 |
| `codespace` | `unsupported`（暂不支持） | —（暂不支持） | GitHub Codespaces（DooD + 私有端口转发）交互式云端试跑壳，非自动化验证面 |
| `k8s` | `unsupported`（架构非目标） | —（架构非目标） | Kubernetes 多副本编排；单机 `node:sqlite` Hub 不支持多副本共享状态 |

## 与仓库其他目录的边界

- **`tools/deploy/`**：真实的部署配方与日常持久化栈（`company-s4-*`，`Dockerfile`、`compose.yaml`、`stack.ts`、`hub-entry.ts`、`node-entry.ts`、备份/恢复/轮换、`verify-docker.ts`、`cloud/`）。`tools/sim/deploy/` 通过最小 `compose.isolated.yaml` 覆盖层复用 `tools/deploy/compose.yaml`，绝不维护第二份编排。
- **`tests/` & `checks/`**：日常 keyless 回归与结构门禁，永远不启动重型容器或消费真实模型额度。
- **纯逻辑与共享驱动归位**：专区级 keyless 注册表与纯逻辑放 `tools/lib/sim/`（现有 `deploy-sim.ts` 与 `pev-audit.ts` 暂留 `tools/lib/dev/`，待模拟纯逻辑模块 ≥3 个时整体归拢），跨主题共享的有副作用驱动（Docker 隔离栈启停 / Playwright）放 `tools/drivers/`；`tools/sim/` 内只放公开可执行入口与主题文档，绝不预建空壳脚本。
- **云端执行分层**：`.github/workflows/sim-deploy.yml` 承接 L2 多容器 keyless 模拟，与 L1 `.github/workflows/docker-smoke.yml` 及宿主 `.github/workflows/ci.yml` 解耦。
- **新增其他重型模拟**：在 `tools/sim/<topic>/` 平铺建子目录（自带 `README.md`、基线合同、`run.ts` 与按需 `inspect.ts`），纯逻辑放 `tools/lib/`（受分层守卫覆盖），并在 `package.json`、`docs/reference/commands.md`、`tools/lib/core/asset-lanes.ts` 登记。
