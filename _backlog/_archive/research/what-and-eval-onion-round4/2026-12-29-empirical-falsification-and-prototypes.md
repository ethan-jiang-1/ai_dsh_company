---
topic: EXP-R4-1 至 EXP-R4-6 实证证伪实验与临时 worktree 原型结果
intent: 完整记录 HEAD 0de452e0 上的可复现命令、实测耗时对比、红→绿证明、4 项被修正初始假设与 R4-W0..W3 置信度定级
---

# `EXP-R4-1..6` 实证证伪与原型结果（HEAD `0de452e0`）

> 所有原型修改均在独立临时 worktree 内执行，并在验证后经 `git worktree remove --force` 彻底清理；`vendor/dsh/` 全程只读零字节改动。

## `EXP-R4-1`：紧反馈环（`run-gates.ts` 惰性加载 + `md-links` 单遍 + `notes:drift` 单次 `git log`）

- **单门惰性加载（`run-gates.ts` `GATE_LOADERS` 原型）**：
  - HEAD `--only doc-budget`：**1,467ms**（首跑 2,030ms / 2,666ms，早期冷态 9.39s）→ 原型惰性 thunk：**106ms**（**13.8× 提速**，PASS）。
  - HEAD `--only md-links`：**2,115ms** → 原型惰性 thunk：**1,734ms**（PASS）。
  - **实现细节记录**：原型中 `gate-wiring.ts` 正则替换未匹配到 `GATE_LOADERS`（报 `缺 GATE_LOADERS`），证实落地 R4-W1 时必须同步更新 `gate-wiring.ts` 与 `tests/checks/gates-negative.test.ts`、`tests/checks/verify-cli.test.ts` 的装配表正则并补红→绿负例（去掉单行 `['md-utf8', () => import(...)]` 必红）。
- **`notes:drift` 单次 `git log`**：
  - HEAD（逐文件 `git log -1`）：**35,194ms**（早期冷跑 2m39s），检出 `196 / 272` 漂移。
  - 原型（单次 `git log --format=__COMMIT__%ct --name-only` 建时间戳 Map）：**890ms**（**39.5× 提速**），与 HEAD 对比 **`exactMatches: 196`、`dirMisses: 0`（100% 一致）**。
- **`md-links` 双扫描核验（假设修正 #1）**：
  - 原假设“合并 `checkLinkDebt` 能砍半 `md-links` 耗时”被证伪：`validateMarkdownLinks`（403 文件）耗时 **2,453ms**，`checkLinkDebt`（507 文件）因共享 `astCache` 仅耗时 **323ms（11.6%）**，且多扫了 104 份 `sourceMarkdownFiles` 以外的 tracked `.md`。

## `EXP-R4-2`：真正强执 `execute()` 的 `defineCompanyHostTool`

- 现状核验：`signoff-tool.ts`（`274,291,332,339`）有 4 处写闸但 **0 处 `sandboxPolicy`**；`verdict-hash-tool.ts` 手抄 35 行沙箱+写闸；`cultivation.ts:1568-1570` 仅在 `fs !== undefined` 分支传 `sandboxPolicy`；`workspace-doors.ts:211` 裸 `defineTool`。
- 原型验证（无 `as unknown as` 强转）：在 `defineCompanyHostTool(ctx, { tier, mutating: true, resolveWorkspace, writeGate }, def)` 包裹 `execute()`，注入 `sandboxPolicy: read-only` 后实跑返回 `{ ok: false, errorCode: 'READ_ONLY_SANDBOX', ... }` 且 **`innerCalled === 0`**。
- **设计细化**：因 `request_signoff` 返回 `{ decision, note }`、`cultivation_propose` 返回 `{ id, recorded, errorCode, note }`，生产接口须附可选 `onBlocked` 响应映射回调，保持各工具输出 schema 零漂移。

## `EXP-R4-3`：零 `vendor/dsh/` 改动的 Eval 隔离与单角色 Tier-A Seam

- 直接读源 `vendor/dsh/packages/sdk/server/src/server.ts:683` 证实：`session/wait` 内部死等 `agent.whenIdle()` + `subagents?.waitForTreeWork(agent)`，这是 Tier-A 被子代理与外网 `web_search` 拖爆的精确根因。
- `server.ts:230,260` 与 `vendor/dsh/packages/sdk/client/src/api.ts:177-296` 原生推送带 `sessionId` 的实时 `session.event`（含 `turn/end`）与 `subagent.started` —— **Tier-A 可在 Lead 自身 `turn/end` 处直接收口，零改 `vendor/dsh/`**。
- `rg DSH_COMPANY_BROWSER` 证实 `ceo`/`cmo`/`vp-eng`/`vp-sales` 四份 preset 均支持 `DSH_COMPANY_BROWSER=off` 关掉 Chromium；且 `vendor/dsh/packages/bundle/sdk-preset/README.md:54` 证实 `session.patch.yml` 可通过覆写 `preset-<id>` 完整 `plugins` 列表剥除 `tool-web`（零改 `vendor/dsh/`、零改生产 `company-pack`）。
- `tools/drivers/sdk-eval-driver.ts:718-747` 证实失败留证只在 `if (runError !== undefined)` 内执行，须扩至全部 `outcome === 0`（含静默 0-token 退出与 `Rc < 1`）。

## `EXP-R4-4`：`quality_loop_verify` fail-open、`validate_deliverable` 与 `init_motion` 红证

| 场景 | HEAD 实跑输出 | 判定 |
|---|---|---|
| `quality-loop/SKILL.md` 格式 `Artifact path: drafts/arch.md` | `{ baselinePaths: ['drafts/prd.md'] }`（无 `artifactPath`） | **红（生产必 fail-open）** |
| 中文/加粗硬件行 `\| 固件 \| 纳入 \|`、`\| **Electrical** \| In \|` | `SA-P02` 返回 `[]` | **红（假阴性漏拦）** |
| 5 列表格含 `p99 <= 50ms` / 6 列表格含 `works well \| L1` | 5 列误报 `VV-P03`；6 列返回 `[]` | **红（错列误报+绕过）** |
| `init_motion` 既有 `2026-12-29-foo-bar` 撞新 `slug: 'bar'` | `endsWith('-bar') → true` vs 去日期前缀精确比对 `→ false` | **红（假重名拒绝）** |
| `validate_deliverable` 改 `all-company-roles` | 仅 1 处测试（`init-motion-tool.spec.ts:102`）断言 `cfo` 被拒；support preset 仍全禁 | **可安全放开** |

## `EXP-R4-5`：`src-layering` 跨层环与子域耦对实测

- `src/host/`：103 文件 / 362 内部边 / **0 环**；跨子域边 **247**，双向耦对 **10 对**。
- `src/lib/`：62 文件 / 92 内部边 / **0 环**；跨子域边 **64**，双向耦对 **1 对**（`accounting <-> presence`）。
- `src/client/`：130 文件 / 587 内部边 / **0 环**。
- **假设修正 #2**：`client/contract/` 初报 10 个单消费者文件，复查发现 `scoped-store.ts` 有 3 个 `contract/` 内消费者、`company-stream.ts` 被 `contract/use-company-data.ts` 引用，真实仅 `≤1` 消费者的冗余下沉文件为 **8 个**。

## `EXP-R4-6`：`escape-ledger`、`doc-budget` 与活跃 `r2-w*` Note

- **假设修正 #3（重大）**：原以为剥除摘要行 `_backlog/bugs` 即可恢复 50+/58 热 UI 缺陷至 Class 9；实跑仅 **`origC12: 58 → noBacklogC12: 36`（`restoredToC9: 12`）**，因这 36 张 UI 缺陷正文前 1,200 字含 `README`，而 Rule #1（Class 12）先于 Class 9 匹配正文！须同步收紧 Class-12 关键词范围并降其匹配优先级。
- `ledger.json` 7 个 epoch 精确覆盖 `1,157` 个冷 ID（11 非缺陷 + 1,146 已修），均带 `parentSha`，可精确回填 `priorBugRefsByBug`。
- 强制 Note 链接在 `docs/testing.md` 占 **2,437B（23.0%，余 0B）**，在 `docs/contracts/host-and-lib.md` 占 **1,393B（25.5%，余 12B）**。
- 活跃 `notes/implemented/` 中仍有 **18 篇 `r2-w*` Note 零 `docs/` 引用**（`docsRefs=0`），经核查 `note→note` 链后可批量封存。

## 各波次置信度定级

| 波次 | 证据等级 | 说明 |
|---|---|---|
| **R4-W0**（工具强执 / `validate_deliverable` / Layer-1 闭洞 / Eval 隔离） | **A 级** | `EXP-R4-2/3/4` 全量源码核真 + 原型/红证通过 |
| **R4-W1**（紧反馈环 / 遥测修复 / `doc-budget` 解窒 / `What 契约` 接线） | **A 级** | `EXP-R4-1/6` 实测 13.8×/39.5× 提速与假设修正 |
| **R4-W2**（三层环闸 / `/cultivation` codec / Zod / HQ 活缺陷 / 替换测试） | **A 级（边界）/ B 级（工作量）** | `EXP-R4-5` 证 0 环可立刻开闸；HQ 替换需分切片保绿 |
| **R4-W3**（`close_motion` / 提示词去内战 / 校准集与 `cases.json` 升级） | **A 级（设计）/ 待真模型复跑** | 需人工在场预算内实跑 Tier-A/B（无 key 时显式阻塞） |
