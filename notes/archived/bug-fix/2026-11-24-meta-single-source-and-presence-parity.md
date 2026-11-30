# Agent Note: BUG-370..376 批次收口：meta 单一来源与在场 live/replay 一致

Status: implemented
Archived: 2026-11-30

> （2026-11-24）；批准：用户 2026-11-24 指令「重新规划并修最新一批缺陷」并建批次 goal 推进
> 上游 = [BUG-370](../../../_backlog/_archive/fixed_bugs/BUG-370-numbering-parser-differs-from-yaml-scalar.md)、[BUG-374](../../../_backlog/_archive/fixed_bugs/BUG-374-req-declared-layers-splitter-diverges.md)、[BUG-375](../../../_backlog/_archive/fixed_bugs/BUG-375-meta-field-parsers-fence-blind.md)

## 决定

1. **`meta.md` 字段解析单一来源（[BUG-370](../../../_backlog/_archive/fixed_bugs/BUG-370-numbering-parser-differs-from-yaml-scalar.md) / [BUG-374](../../../_backlog/_archive/fixed_bugs/BUG-374-req-declared-layers-splitter-diverges.md) / [BUG-375](../../../_backlog/_archive/fixed_bugs/BUG-375-meta-field-parsers-fence-blind.md)）**：
   `lib/docs/requirements-check.ts` 导出 `metaScalarField(meta, name)`（结构行过滤围栏/注释 + `yamlScalarOrProblem`）与
   `metaListField(meta, name)`（标量解后走 `parseList`）。`numberingMarker`、host 的 `parseProductType`、
   两处 `parseDeliveryMode`、`hasDeclaredDeliveryMode`、`parseDeclaredLayers` 全部改用它：
   - 模板占位 `<…>` = 未声明（不报错、不放行闸门）；
   - 坏引号 = 已声明但非法（保留原文报错，不折成未声明）；
   - `numbering :`（冒号前空格）、引号、行尾注释、`[MRD, SyRS]` 与引号列表都按同一口径解析。
2. **`meta.md` 形状单一判据（[BUG-371](../../../_backlog/_archive/fixed_bugs/BUG-371-meta-shape-validators-three-way-split.md)）**：
   面板 `metaProblemsOf`（TS）、catalog 孪生（JS）、仓库审计 `validateMeta` 三处逐字同判据：
   `kickoff`/`type` 缺失或空 = 缺行；`result` 可留空（未收口），只在非空时校验词表；`slug` 可省略（回退目录名），
   但写成日期前缀形式判红。`tests/tools/meta-shape-parity.spec.ts` 对拍三处，fuzz 同步更新。
3. **在场 live/replay 同口径（[BUG-372](../../../_backlog/_archive/fixed_bugs/BUG-372-diff-activity-shows-raw-lead-owner.md) / [BUG-376](../../../_backlog/_archive/fixed_bugs/BUG-376-replay-lead-row-loses-current-tasks.md)）**：
   新增 `taskOwnerDisplayName`（`lead → CEO`）供看板与 `diffActivity` 共用；回放 lead 行不再手拼
   `inactive/currentTasks:null`，改用与 live 相同的 `idle` 和「按 ownerId 现算进行中任务」。
4. **交付小节结构敏感（[BUG-373](../../../_backlog/_archive/fixed_bugs/BUG-373-delivery-check-required-sections-substring-only.md)）**：
   `hasStructuralSection`：`## x` 走 `sectionStructuralText`，`| a | b |` 走结构表行前缀匹配，其它走结构行包含；
   围栏/HTML 注释里的模板样例不再满足闸门。

## 备选方案

- **只修 `numberingMarker` 的正则**：370 会绿，但 374/375 仍是另外两套解析器，下一轮还会分叉；抽 helper 一次收口。
- **让 host 直接从 client 目录字典取字段**：host 不依赖 client 面（分层守卫），helper 必须住 `lib`。
- **宽容解析坏标量为空串/未声明**：370 的 `numbering :` 事故正是「合法声明被折成未声明」导致整道闸门豁免；坏形状必须有信号。

## 状态事实与载体

| 事实 | 唯一入口 | 读载体 / 写载体 |
|---|---|---|
| meta 标量字段 | [`metaScalarField`](../../../packages/company-pack/src/lib/docs/requirements-check.ts) | `numberingMarker` / req / delivery 命令消费 |
| CEO 任务 owner 显示名 | [`taskOwnerDisplayName`](../../../packages/company-pack/src/lib/presence/presence-status.ts) | 看板 / 动态 / 回放三面共用 |
| meta 列表字段 | [`metaListField`](../../../packages/company-pack/src/lib/docs/requirements-check.ts) | `metaLayers` 与 `/req check` 的层提醒同用 |

## 验证

- **U1**：`pnpm test tests/lib/docs/requirements-check.spec.ts tests/host/commands/req-command.spec.ts tests/host/commands/delivery-command.spec.ts` —— 还原三处解析前 6 failed（引号/注释/冒号空格/占位符/围栏/方括号）；修复后 90/90 passed。
- **U2**：`pnpm test tests/tools/meta-shape-parity.spec.ts tests/lib/shared/parsers-fuzz.property.spec.ts` —— 还原三处判据前 5 failed；修复后 parity 10/10、`tests/content tests/tools tests/client/data` 490/490。
- **U3**：`pnpm test tests/lib/presence/presence-board.spec.ts` —— 还原前 2 failed（裸 `lead`；回放 `inactive/null`）；修复后 34/34、联动 presence 面 141/141。
- **U4**：`pnpm test tests/host/commands/delivery-command.spec.ts` —— 还原裸 `includes` 前 2 failed；修复后 29/29 passed。
- **盲审复审**：`pnpm test` 定向用例全绿（placeholder 不豁免 / 缺 result 有 pending / 裸 layers 拆分）；`pnpm test` 2775/2775、`coverage-ratchet` PASS。
- `pnpm verify` ALL PASS。

## 独立只读盲审（370/371/376）

2026-11-24 由无本次历史上下文的只读子代理审 `d700c76a` / `7d81872c` / `7e35a053`：**BLOCKING**（3 条，前两次子代理运行挂起、第三次窄面审返回），全部处置：
1. **阻断 · 370** `numberingMarker` 把 `<…>` 占位符折成 `declared:false`，未编辑的交付物走「旧动议豁免」，编号/PRD 闸门整道跳过 → 占位符保持 `declared:true, valid:false`（报词表错误），补 `checkRequirements` 不 skipped 用例。
2. **阻断 · 371/审计** `result` 变可选后，缺 `result:` 行的 meta 既无形状红也无 pending 观察 → `deliverables-audit` 的 pending 判据改 `(result ?? '') === ''`，补审计用例。
3. **阻断 · 374** `parseDeclaredLayers` 退化为 parseList 后，裸值 `MRD SyRS` / `MRD;SyRS` 不再拆分（历史上合法）→ 方括号/引号走 parseList，裸值仍按 `[,，、;；\s]+` 拆分；补表驱动用例。
4. 376 未发现阻断问题（`taskOwnerDisplayName` 与 replay lead 行口径正确）。

## 未覆盖轴

- [covered] numbering 六种写法、围栏里的 productType、layers 的 `[…]`/引号 → 去向：[requirements-check.spec.ts](../../../tests/lib/docs/requirements-check.spec.ts) / [req-command.spec.ts](../../../tests/host/commands/req-command.spec.ts)
- [policy] `delivery-command` 只消费 `deliveryMode`；其它 delivery-rules 字段没有结构判据（content 未声明要校验）→ 去向：[delivery-command.ts](../../../packages/company-pack/src/host/commands/delivery-command.ts)
