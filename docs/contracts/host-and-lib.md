# Host 与共享纯逻辑架构（`src/host/` + `src/lib/`）

> 改 host/lib 时读。上游 = [architecture](../architecture.md) · [src](../../packages/company-pack/src/README.md) · [host](../../packages/company-pack/src/host/README.md)。
> [v65](../../notes/implemented/feature/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md) ·
> [slug](../../notes/implemented/architecture/2026-11-10-command-slug-boundary.md) ·
> [delivery](../../notes/implemented/feature/2026-11-11-delivery-check-v2.md) ·
> [shape](../../notes/implemented/architecture/2026-11-14-shape-layer-and-structure-semantics.md) ·
> [dir](../../notes/implemented/architecture/2026-11-15-src-tests-dir-alignment.md) ·
> [fuzz](../../notes/implemented/architecture/2026-11-23-fuzz-bounded-differential-guards.md) ·
> [l1](../../notes/implemented/architecture/2026-12-23-l1-structural-subtraction-and-legacy-deletion.md) ·
> [schema](../../notes/implemented/architecture/2026-12-26-left-end-schema-single-source-and-write-safety.md) ·
> [w1](../../notes/implemented/architecture/2026-12-28-wave1-client-host-seam-deepening.md) · [r3-w0](../../notes/implemented/architecture/2026-12-29-r3-host-tool-factory-and-trace.md) · [r4-w2](../../notes/implemented/architecture/2026-12-29-r4-deep-module-boundaries-cultivation-codec-and-seams.md)。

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

- **单向分层**：`host` → `lib` 单向；`client` 禁引 `host`（`src-layering` 守）。`src/lib/` 同时过 `tsconfig.client.json`，禁引 `node:*`。
- **单一派生**：`src/lib/` 9 个域各持纯解析与读模型，`tests/lib/` 同名镜像（`mirror.spec.ts` 守）。

## 2. Host 能力骨架（`src/host/`）

`apply(ctx, config)` 按启动序编排（映射见 [host/README](../../packages/company-pack/src/host/README.md)）：

| 关切域 | 核心目录 | 职责与架构边界 |
|---|---|---|
| **启动与盘** | `run-bundle/` · `workspace/` | `session-company-root.ts` 盘根解析（盘外 fail-closed）；首启补缺（`planBootstrap`）、编制回填、v3 `bundle-manifest`、单 writer `lease` 与登记 |
| **提示词、策略与语言** | `prompt/` · `startup/` · `language/` | T0 手册与抗压缩不变量、`startup.json` watch、`createPresetHealth`、`createClientReadiness` 与语言桥 |
| **委派与座位** | `delegation/` · `workspace/company-seats` | team、workflow/重试、no-progress、turn 终态、seat、companySeats 席位路由 |
| **账本、目录与培养** | `ledger/` · `cultivation/` | home 级 `presented` 账本、目录重建、`cultivation_propose`、`/cultivation` 与撤销日志 |
| **命令、签字与件** | `commands/` · `fs/` · `logging/` | `/req` `/prd`（`prd-gate`）`/delivery` `/deliverables`、签字、`workspace-fence` 与轮转日志 |

## 3. Lib 共享纯逻辑域（`src/lib/`）

| 域 | 管什么 |
|---|---|
| `presence/` | 在场状态、看板、依赖图、工卡状态推导、缺料（`pending-sources`）与工作区门投影 |
| `cultivation/` | 培养记录解析、方法 slug 校验、上下文引用 `cultivation-context`、错误原语 `cultivation-errors` |
| `docs/` | MRD/PRD/StRS 标题与 JSON 台账解析、需求追溯与形状判据 |
| `deliverables/` | 成品目录索引解析、地址编码（`sessionFileAddress`）与交付物路径规范 |
| `delegation/` | 委派能力面（`SUBAGENT_RETRY_SURFACE`）、工具键映射与重试策略 |
| `startup/` | 启动策略字段校验（`productType` / `deliveryMode` / `wiki`）与选项模型 |
| `accounting/` | 账本、预算、`request_signoff` 立场（`signoff.ts`）与董事会分歧（`board-decision.ts`） |
| `company/` | `company.md`、`policy-lines.md` 与跨盘未决计数（`charter-docs.ts`） |
| `shared/` | 跨域叶子（`run-bundle-paths.ts`/`role-copy.ts`/`text.ts`；准入 = 删后散回 ≥2 域） |

## 4. 关键不变量

- **不写死用户盘事实**：`content/` 为只读源，`.dsh-company/` 只补缺不覆盖（[bootstrap-payload](../../notes/implemented/architecture/2026-11-20-bootstrap-plan-payload-contract.md)）；方法层与 `presented` 账本留 `$DSH_HOME/company/`（[data-model.md](./data-model.md)）。
- **无证/坏盘零写入**：无盘时 `dataBlocked` 全阻断；次盘 `bundle.json` 损坏/高版本按[闸门](../../notes/implemented/architecture/2026-12-13-session-root-anchor-and-secondary-write-gate.md)拒写。
- **公司会话不出区**：读限锚点/白名单（`content/`+`presets/` / 方法 / 附件 / wiki），duty 限锚点+公开面；外置 wiki 逐文件 read，禁目录级 `glob`/`grep`；写/`cd` 限锚点内（[duty](../../notes/implemented/architecture/2026-12-18-duty-session-boundary.md) · [disk](../../notes/implemented/architecture/2026-12-18-company-disk-independence-gate.md)）。
- **可选文件工具按命令分读写**：`str_replace_editor` 的 `view` 只读，写入走同一围栏与 host-owned 检查（[optional](../../notes/implemented/bug-fix/2026-12-30-optional-file-tool-fence-capability.md)）。
- **实时重挂**：`injectEachAgent` 随工具面变更事件重挂（[recompose](../../notes/implemented/architecture/2026-12-05-inject-each-agent-live-recompose.md)）；双编译面 → `lib/index.js`（[bootstrap](../guides/bootstrap.md)）。
