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

## 与仓库其他目录的边界

- **`tools/deploy/`**：真实的部署配方与日常持久化栈（`company-s4-*`，`Dockerfile`、`compose.yaml`、`stack.ts`、`hub-entry.ts`、`node-entry.ts`、备份/恢复/轮换、`verify-docker.ts`、`cloud/`）。`tools/sim/deploy/` 通过最小 `compose.isolated.yaml` 覆盖层复用 `tools/deploy/compose.yaml`，绝不维护第二份编排。
- **`tests/` & `checks/`**：日常 keyless 回归与结构门禁，永远不启动重型容器或消费真实模型额度。
- **新增其他重型模拟**：在 `tools/sim/<topic>/` 平铺建子目录（自带 `README.md`、基线合同、`run.ts` 与按需 `inspect.ts`），纯逻辑放 `tools/lib/`（受分层守卫覆盖），并在 `package.json`、`docs/reference/commands.md`、`tools/lib/core/asset-lanes.ts` 登记。
