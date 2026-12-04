# Host 与共享纯逻辑架构（`src/host/` + `src/lib/`）

> **读法**：理解或修改 `company-pack` 的 Node 宿主半（host）与共享纯逻辑层（lib）架构时读。
> 上游 = [architecture.md](../architecture.md)；模块地图 = [src/README](../../packages/company-pack/src/README.md) · [src/host/README](../../packages/company-pack/src/host/README.md)。
> 核心决策 = [command-slug](../../notes/implemented/architecture/2026-11-10-command-slug-boundary.md) · [delivery-check-v2](../../notes/implemented/feature/2026-11-11-delivery-check-v2.md) ·
> [shape-layer](../../notes/implemented/architecture/2026-11-14-shape-layer-and-structure-semantics.md) · [src-tests-dir](../../notes/implemented/architecture/2026-11-15-src-tests-dir-alignment.md) · [fuzz-bounded](../../notes/implemented/architecture/2026-11-23-fuzz-bounded-differential-guards.md)。

## 1. 分层与依赖方向

```text
vendor/dsh 运行时（Cordis loader）
        │  inject: ['tools', 'approval', 'commands', 'workspaceRegistry']
        ▼
packages/company-pack/src/index.ts      ← 唯一 host 入口（只导出 apply / inject）
        │
        ├──► src/host/                  ← Node-only 能力组（按关切分目录，组清单 = 目录本身）
        │         │
        ▼         ▼
        src/lib/                        ← host / client 共享纯逻辑域（零 Node 内建）
```

- **单向分层**：`host` → `lib` 单向；`client` 禁止 import `host`（`src-layering` 门禁强守）。`src/lib/` 同时被 `tsconfig.client.json` 编译，严禁引入 `node:*` 内建模块。
- **单一事实派生**：`src/lib/` 的 8 个域各自拥有纯解析与读模型逻辑，`tests/lib/` 与之同名镜像（`mirror.spec.ts` 守卫）。

## 2. Host 能力骨架（`src/host/`）

`apply(ctx, config)` 在 `src/index.ts` 中按启动时序编排以下能力组（完整组/文件映射见 [src/host/README](../../packages/company-pack/src/host/README.md)）：

| 关切域 | 核心目录 | 职责与架构边界 |
|---|---|---|
| **启动与公司盘** | `run-bundle/` · `workspace/` | workspace 解析（`DSH_COMPANY_HOME` → cwd → 最近选择 → picker）；首启只补缺（`planBootstrap`/`applyBootstrap`）、编制回填、v3 `bundle-manifest`、单 writer `lease`、DSH `workspaceRegistry` 登记与搬家体检 |
| **提示词、策略与语言** | `prompt/` · `startup/` · `language/` | T0 手册注入（`handbook.ts`，排非角色 preset）、workflow/delegation 合同、语言策略；`startup.json` → `startup-options.json` 派生与 watch、`createPresetHealth` 点名 broken；`settings.describe()` 桥接 `zh`/`en` |
| **委派与座位** | `delegation/` | 根会话被团队 shadow 时补 `list_subagents`/`send_to_subagent`（`delegation-control`）、workflow 后台 durable 视图、`subagent_retry` 同步重试、turn 终态投影，及拦 support 调团队工具的 `team-seat-guard` |
| **账本、目录与培养** | `ledger/` · `cultivation/` | home 级 `presented` 账本（`presented-domain`/`presented-ledger`），监听 `deliverables/presented` 重建 `deliverables-index.json` 与 `exports/`；`cultivation_propose`、`/cultivation`、方法层迁移与撤销日志 |
| **命令、签字与基础件** | `commands/` · `fs/` · `logging/` | `/req` `/prd`（含 `present` 前 `prd-gate`）`/delivery` `/deliverables` `/company-settings` `/company-diagnostics`；双语 `request_signoff`；安全文件判据、`workspace-fence` 读围栏与有界轮转日志 |

## 3. Lib 共享纯逻辑域（`src/lib/`）

| 域 | 管什么 |
|---|---|
| `presence/` | 在场状态、看板（board）、依赖图（dag）、工卡状态推导与工作区门投影 |
| `cultivation/` | 培养记录解析、方法 slug 校验、上下文引用（`cultivation-context`）与状态汇总 |
| `docs/` | MRD/PRD/StRS 标题与 JSON 台账解析、需求编号追溯与文档形状判据 |
| `deliverables/` | 成品目录索引解析、地址编码（`sessionFileAddress`）与交付物路径规范 |
| `delegation/` | 委派能力面（`SUBAGENT_RETRY_SURFACE`）、工具键映射与重试策略 |
| `startup/` | 启动策略字段校验（`productType` / `deliveryMode` / `wiki`）与选项模型 |
| `accounting/` | 账本模型、预算口径与双语 `request_signoff` 理由结构化解析（`signoff.ts`） |
| `shared/` | 跨域叶子（如 `run-bundle-paths.ts`、`role-copy.ts`、`text.ts`）；准入标准 = 删除后复杂度散回至少两个域 |

## 4. 关键不变量

- **不写死用户盘事实**：`content/` 为只读源，`.dsh-company/` 只补缺不覆盖（[bootstrap-payload](../../notes/implemented/architecture/2026-11-20-bootstrap-plan-payload-contract.md)）；方法层与 `presented` 账本留 `$DSH_HOME/company/`（[data-model.md](./data-model.md)）。
- **无 workspace 零写入**：boot 未解析到合法 workspace 时 `dataBlocked` 成立，公司数据写面全阻断。
- **公司会话读不出工作区**：公司角色与 support 的 fs 读写限工作区或白名单根（pack/方法层/附件/有效 wiki），越界 `deny`（[workspace-fence](../../notes/implemented/architecture/2026-12-01-workspace-read-fence.md)）。
- **双编译面产物**：`src/index.ts`、`src/host/`、`src/lib/` 经 `tsc -b` + `tsdown` 出 `lib/index.js`（[bootstrap.md](../guides/bootstrap.md)）。
