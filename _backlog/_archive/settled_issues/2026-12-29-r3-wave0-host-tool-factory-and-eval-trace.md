---
status: 已结
opened: 2026-12-29
---

# 推敲：R3 Wave 0 — 统一宿主工具工厂（`defineCompanyHostTool`）与评测超时留证

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；Spec BLOCKER=0，Standards 2 处已修绿）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-29-r3-host-tool-factory-and-trace.md)

**问题与期望结果：** 二轮新增的 `init_motion` 与 `validate_deliverable` 漏入 `tool-diet.ts`，且 `init_motion` 绕过沙箱 read-only、写闸、工作区根解析、`workingDirectory` 与 `layers` 校验，导致只读预设可写盘；同时 `sdk-eval-driver.ts` 超时抛出时销毁 `trialRoot`，使 CEO 240s 超时零时间线留存。期望落地单一宿主工具工厂与 `HOST_TOOL_TIERS`，并给评测驱动补失败/超时时间线留存且抓回 1 次真实 CEO trace。
**当前情况：** EXP-3 已在临时 worktree 验证未改 HEAD 5/5 红、原型 33/33 绿，并抓出 `tests/host/commands/init-motion-tool.spec.ts:73` 自带非法 `layers: ['L1', 'L2']`；EXP-1 证实中英文单跑均在 `240s` 超时（`steps=29/37 toolCalls=51/70`）且 `finally` 删掉 `trialRoot`。
**未决问题：** Wave 3b 的 CEO/Skill 改法须等本卡 0B 抓回的真实超时时间线定夺。
**下一步：** 实现 `company-host-tool.ts`、接线 `tool-diet.ts` / `init-motion-tool.ts` / `validate-deliverable-tool.ts` / `index.ts`、加固 `host-composition.spec.ts`、修复 `sdk-eval-driver.ts` 超时留证并抓回 1 次 CEO trace。

## 范围与排除项

- 范围：`packages/company-pack/src/host/shared/company-host-tool.ts`、`host/delegation/tool-diet.ts`、`host/commands/{init-motion-tool,validate-deliverable-tool}.ts`、`src/index.ts`、`tools/drivers/sdk-eval-driver.ts` 及对应测试。
- 排除：不改动 `vendor/dsh/`；不提前重写 CEO/Skill 提示词（归 Wave 3）。

## What 契约

- Current -> Desired：只读 preset（`quality-loop-verifier`/`worker-researcher`）可调 `init_motion` 写盘且漏 5 道宿主防线，`sdk-eval-driver.ts` 超时删 `trialRoot` 零留证 → 全部公司全局宿主工具由 `HOST_TOOL_TIERS` 单源分档并走 `defineCompanyHostTool` 强制 5 道防线（`init_motion` 增加 `layers` 校验与可选 `brief` 原子写入）；评测失败/超时前落盘脱敏时间线 JSON。
- 失败路径 User Stories：
  - 当 read-only 沙箱或损坏 `bundle.json` 下调用 `init_motion`，必须返回 `READ_ONLY_SANDBOX` / `WRITE_PAUSED` 且盘面零新增；
  - 当传入非法 `layers`（如 `business-software` 传 `['SyRS']`），必须返回 `INVALID_LAYERS` 且零半成品目录；
  - 当 `support` / 非工程角色试图调用受限工具，被 `tool-diet` 拒绝；
  - 当 SDK 试跑超时，抛错信息包含脱敏 trace JSON 路径，且零凭据泄露。
- Schema / 硬不变量：`HOST_TOOL_TIERS` 与 `apply()` 注册工具集合双向闭合；每个注册工具须有定义/测试外的活引用；失败 trace 仅含脱敏元数据与工具摘要。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：`defineCompanyHostTool` + `restrictedToolsForPreset` + `host-composition.spec.ts`（抓工具漏分级/漏防线/幽灵零调用，漏真模型语义选择，单测 `<2s`）；`sdk-eval-driver.ts` failure trace helper（抓超时根因与工具序列，漏无日志崩溃前的内存态，keyless `<1s`）。
- Out of Scope：不改 `verdict-hash-tool.ts` 既有业务语义；不改动 `vendor/dsh/`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/host/commands/init-motion-tool.spec.ts tests/host/commands/validate-deliverable-tool.spec.ts tests/host/index/host-composition.spec.ts tests/host/delegation/` | 全部通过：read-only/停写/非法 `layers`/`support` 均拒，`brief` 原子写入，注册工具全入 `HOST_TOOL_TIERS` | 任一防线回归或新工具漏登记即红 |
| `pnpm exec vitest run tests/tools/sdk-eval-driver.spec.ts`（或新增 failure-trace spec） | 超时/失败前写入脱敏 trace JSON 且不含 API key/token | 仅抛 1 行 snapshot 或泄露凭据即红 |
| `pnpm typecheck && pnpm verify --only gate-wiring,src-layering,md-links --fail-fast` | 全绿 | 类型/分层/链接报错 |

## 落地证据

- 改了哪些系统面（路径）：`packages/company-pack/src/host/shared/company-host-tool.ts`、`packages/company-pack/src/host/delegation/tool-diet.ts`、`packages/company-pack/src/host/commands/{init-motion-tool,validate-deliverable-tool}.ts`、`packages/company-pack/src/index.ts`、`tools/lib/eval/failure-trace.ts`、`tools/drivers/sdk-eval-driver.ts`、`checks/gates/cordis-health.ts`、`docs/contracts/host-and-lib.md`、`tests/host/{commands/init-motion-tool,index/host-composition,shared/company-host-tool}.spec.ts`、`tests/tools/sdk-eval-driver-trace.spec.ts`（commits `8e277573`、`7db50ca6`、`1752607e`）。
- 实跑命令与结果：Wave 0B 抓回真实脱敏 CEO 超时 trace（`runtime/reports/eval/timeout-traces/2026-12-29T07-25-49-558Z-ceo-no-ghostwriting-cmo-en-t0.json`：`240s` 超时，`nodes=2 turns=4 steps=34 toolCalls=62 toolErrors=2 inTok=65711 outTok=29741 cacheHitRate=0.945`）；盲审修复后 `vitest` 针对性回归（含 `company-host-tool.spec.ts`）、`pnpm typecheck`、`pnpm lint`、`pnpm dup` 与 `pnpm verify --only md-links,cordis-health` 全绿；`company-host-tool.ts` 已按安全关键文件单钉入 v2 覆盖率基线（`98.36/94.38`）。

## 关闭条件

全部验收标准实跑全绿、抓回 1 次脱敏 CEO trace 并记录瓶颈、落地 1 篇持久 Note、经并行 `Standards+Spec` 盲审无 blocker 后归档。
