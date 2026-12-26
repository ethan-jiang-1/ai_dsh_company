# tools/sim/ · 重型按需模拟专区

> **定位**：全仓所有**重型、高保真、按需手动触发**的模拟验证统一归口在这里，与日常 `ci.yml` / `pre-push` / `pnpm test` 彻底解耦。
> **面向 fresh agent 的承诺**：每个模拟主题独占一个子目录，目录内自带完整 `README.md`（机制、拓扑、文件地图、命令、边界一次说清），无需满仓拼凑碎片。

## 现有模拟主题

| 子目录 | 命令 | 模拟什么 | 何时跑 |
|---|---|---|---|
| [`deploy/`](./deploy/) | `pnpm deploy:sim` | 本机 Docker 多容器高保真隔离与跨节点协作（1 Hub + 3/6 独立席位容器 + 可选 `--live-llm` 真模型协作） | 改 `Dockerfile`/容器入口、改跨节点协作或 Hub 协议、升 `vendor/dsh` pin、重大发版/上线前 |

## 验收纪律（P-E-V 盲验：只靠事实和日志）

所有重型模拟的验收结论**不得凭执行者自报放行**，必须按 [**P-E-V 盲验纪律**](../../.agents/skills/pev-verification/SKILL.md)（[决策 Note](../../notes/implemented/process/2026-12-26-pev-blind-trace-verification.md)）执行：
- **Planner（Main Agent）** 定验收合同与一次性 `--nonce` → **Executor（Subagent 1）** 实跑并保留现场、仅交纯坐标 `--manifest` 后退出 → **Validator（独立 Subagent 2，零 Executor 上下文）** 仅凭原始容器/卷/SQLite/日志核验本次 `Nonce` 并独立反推结论。

## 与仓库其他目录的边界

- **`tools/deploy/`**：真实的部署配方与运维工具（`Dockerfile`、`compose.yaml`、`stack.ts`、`hub-entry.ts`、`node-entry.ts`、备份/恢复/轮换、`verify-docker.ts`、`cloud/`）。`tools/sim/deploy/` 消费这些配方并在其上做全链路隔离与协作模拟验收。
- **`tests/` & `checks/`**：日常 keyless 回归与结构门禁，永远不启动重型容器或消费真实模型额度。
- **新增其他重型模拟**：在 `tools/sim/<topic>/` 平铺建子目录（自带 `README.md` 与执行入口 `run.ts`），需要被 `tests/tools/` 直接单测的纯逻辑按仓库分层守卫放 `tools/lib/`（与 `tools/lib/dev/deploy-sim.ts` 同规范），并在 `package.json`、`docs/reference/commands.md`、`tools/lib/core/asset-lanes.ts` 登记。
