---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-420：`/req check` 与 `/prd check` 对 `no-go` 机会互锁死局，且 `prd-check` 不认中文分隔符并漏检 `defer` 的 `status`/`P1` 口径

> 严重级别：P1（需求机械校验核心链路缺陷：真实多角色立项跑测中，`no-go` MR 被两套校验器反向夹死迫使角色把结构化 `no-go` 决策踢出 MRD JSON 账本降级为散文；中文顿号/全角逗号触发 30+ 级联误报；`defer` 规则文字要求 `P2/deferred`，代码却只拦 `P0` 既误拦 `P0+deferred` 又放行 `P1+draft`）｜发现：2026-11-28｜状态：已修（`96ff6f45`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`/req check` 与 `/prd check` 对 `recommendation: "no-go"` 构成规则死锁**：
   - `prd-check.ts` 明确禁止 `no-go` 机会进入 PRD（`no-go 不得进 PRD`）；
   - 但 `requirements-check.ts` 对 `mrd.md` JSON 账本里列出的每一条 `MR-###` 强制要求「被下游（StRS/PRD）引用」，**没有任何对 `recommendation === 'no-go'` 的豁免**；
   - 同时 `content/templates/strs.md` 明写「Every MR is fulfilled by at least one REQ; state the reason for any deliberate non-coverage」，与校验器的无条件报错直接矛盾。
   - **真实跑测后果**（2026-11-28 `smart-power-monitoring` 动议）：CMO 在 MRD v1 中如实记录了 `MR-003`（`recommendation: "no-go"`，国网直接投标形态不成立），`/req check` 报硬红 `未覆盖 MR-003：没有下游条目引用它（覆盖缺口）`；若进 PRD 又会被 `/prd check` 报 `no-go 不得进 PRD`。CEO/CMO/VP-Eng 被迫多走一整轮返工，将 `MR-003` 从结构化 MRD JSON 账本中删除、改写为无编号散文才过检。
2. **`prd-check.ts` 列表拆分仅认 ASCII 逗号 `,`，中文顿号 `、` 与全角逗号 `，` 触发大面积误报**：
   - `parsePrdSlices`（`requirementCell.split(',')`）与 `parseBracketList`（`inner.split(',')`）均只按英文半角 `,` 拆项（对照 `req-command.ts` 已兼容 `/[,，、;；\s]+/`）；
   - 本仓默认语言为中文（`zh`），VP-Eng 在 `## Slices` 表写 `REQ-001、REQ-002、…` 时，`parsePrdSlices` 把整格拼成一个非法 ID，进而级联触发所有 REQ 的 `slice S1 的 requirements 未列出 REQ-###`，一次产生 30+ 条假红报错。
3. **`prd-check.ts` 的 `defer` 规则校验逻辑与报错文案脱节**：
   - `validateProductDocs` 仅判断 `if (recommendation === 'defer' && requirement.priority === 'P0')`，报错文案宣称 `defer 不得进 P0，应落 P2/deferred`；
   - 结果：① 若写成 `priority: P0` + `status: deferred`（已显式标 deferred）仍被误拦；② 若写成 `priority: P1` + `status: draft` 则静默放行，与文案要求的 `P2/deferred` 语义背离（实跑中 CEO 通过把全部 P0 改为 P1 绕过闸门）。

## 运行面

- **面 = lib + content**：
  - [requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L645-L656)
  - [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L326-L331)
  - [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L366-L378)
  - [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L616-L621)
  - [strs.md](../../../packages/company-pack/content/templates/strs.md)（L27–L30）

## 复现

```sh
pnpm test tests/lib/docs/prd-check.spec.ts tests/lib/docs/requirements-check.spec.ts
```

1. 构造含一条 `MR-001 (go)` + 一条 `MR-002 (no-go)` 的 MRD，下游 StRS/PRD 只引用 `MR-001`：`validateProductDocs` 绿，但 `checkRequirements` 对 `MR-002` 报 `未覆盖 MR-002：没有下游条目引用它（覆盖缺口）`；若让下游引用 `MR-002`，`validateProductDocs` 报 `no-go 不得进 PRD`——两检永不同绿。
2. 构造 PRD `## Slices` 表写 `| S1 | 最小闭环 | REQ-001、REQ-002 |`：`parsePrdSlices` 报 `slice S1 含非法 REQ id：REQ-001、REQ-002` 并级联报未列出。
3. 构造 `MR-001 (defer)` 下 PRD 写 `priority: P1, status: draft`：`validateProductDocs` 绿；写 `priority: P0, status: deferred`：`validateProductDocs` 红。

## 根因与证据

1. [requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L645-L656)：覆盖率循环直接遍历 MRD 抽出的全部 `MR` ID，未读取 MRD JSON 块中各条目的 `recommendation`，导致 `no-go` 机会被当成必覆盖项。
2. [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L330) 与 [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L368)：两处均硬编码 `.split(',')`，未兼容中文顿号 `、` 与全角逗号 `，`（而 [req-command.ts](../../../packages/company-pack/src/host/commands/req-command.ts#L99) 已用 `/[,，、;；\s]+/`）。
3. [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L618-L620)：`defer` 分支未检查 `requirement.status` 且仅排除了 `P0` 未界定 `P1` 语义，规则实现与文案承诺不一致。

## 失败类与同类排查

- **失败类**：跨校验器合同死锁（两道闸门对同一业务态反向断言）；中英文标点解析口径不一致；规则实现与提示文案语义漂移。
- **同类排查**：同轮核对 `prd-check.ts` 其余列表拆分点（`parseBracketList` 用于 `source` / `dependsOn`、`parsePrdSlices` 用于 `requirements`）均存在同一 `.split(',')` 问题；`requirements-check.ts` 侧 `parseList` 需同步确认对中文逗号/顿号的兼容性。

## 已修判定

- `requirements-check.ts` 对 MRD 中 `recommendation === 'no-go'` 的条目豁免「必须被下游覆盖」报错（并在返回计数/报告中可区分 `no-go` 豁免项），使 `no-go` 机会可留在结构化 MRD JSON 账本内且 `/prd check` 与 `/req check` 同时绿；
- `prd-check.ts` 的 `parsePrdSlices` 与 `parseBracketList`（及 `requirements-check.ts` 同类列表解析）统一支持 `,` / `，` / `、` 分隔符，且保持 R8 区间禁令（`…`/`...`/`~`）继续红；
- 明确并统一 `defer` 机会在 PRD 中的合法组合（实现与中英双语报错文案逐字对齐）；
- `tests/lib/docs/prd-check.spec.ts` 与 `tests/lib/docs/requirements-check.spec.ts` 补齐三组先红后绿回归用例。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts` · `packages/company-pack/src/lib/docs/prd-check.ts` · `packages/company-pack/src/host/commands/req-command.ts` · `packages/company-pack/content/templates/strs.md` · `tests/lib/docs/requirements-check.spec.ts` · `tests/lib/docs/prd-check.spec.ts`
- 红：`pnpm -s exec vitest run tests/lib/docs/ tests/host/commands/ tests/presets/` 失败（`no-go` MR 被 `/req check` 报 `未覆盖` 与 `/prd check` 互锁、`Slices`/`source` 中文顿号/全角逗号触发非法 ID、`defer` 下 `P1+draft` 漏放且 `P0+deferred` 误拦）。
- 绿：`pnpm -s exec vitest run tests/lib/docs/ tests/host/commands/ tests/presets/` 29 份 spec 共 362/362 通过，`pnpm typecheck` / `pnpm lint`（`company-static-audit: violations=0`）/ `pnpm dup` 均通过。
- 提交：commit 96ff6f45
