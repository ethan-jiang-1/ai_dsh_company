# Agent Note: Eval Wave 1 — 坏 Eval 减法清零与 DSH 原生离线 Minefield 判分器

Status: implemented

> （2026-11-29）
> 上游卡：[Eval Wave 1 问题卡](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)

> 关联：延续 [Eval Wave 0 Note](2026-11-29-agent-eval-constitution-and-dsh-native-roadmap.md) 与 [native-runtime-observability](../process/2026-11-28-native-runtime-observability-and-diagnostics.md)，落地 Eval Wave 1。

## 决定

在零修改 `vendor/dsh/` 的前提下落地 Eval Wave 1 三切片，清理失真旧 Eval 与游离资产，并基于既有规范事件折叠流落成 100% keyless 离线 Minefield + Milestone DAG + `first-attempt` 穿透判分库：

1. **Slice 1A（坏 Eval 减法与 8 项零消费者资产清账）**：
   - 清理 [probe.entry.mjs](../../../checks/lanes/probe.entry.mjs)：删去 `--full` 档内写死的旧模拟公司数字与正反皆过空壳正则及“失败静默换会话重试一次”遮蔽逻辑，未知参数统一 exit 2 并校严 `--port/--timeout/--concurrency`（且校验 `passCount === total`），明确聚焦轻量连通 `ping` 档（挂载 + `turn/end` + 回话 + persona 进 `system/message`）；同步清理 [docs/testing.md](../../../docs/testing.md)、[tests/README.md](../../../tests/README.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 与 [docs/contracts/cultivation.md](../../../docs/contracts/cultivation.md) 中 `--full` 过期声明；
   - 补齐 [asset-consumers.mjs](../../../tools/lib/repo/asset-consumers.mjs) 对真实消费链的识别（纳入 `package.json#scripts` 与 `docs/` 显式 `.mjs` 脚本路径，并修复 `basename.startsWith(\`${name}.\`)` 误把 `tests/**/<name>.spec.ts` 当成资产自身跳过导致漏算的缺陷），并对 `tests/CENSUS.generated.md` 原 8 项无消费者资产逐件处置，使 `无消费者资产: 0`：
     - **直接退役（3 件，`git rm`）**：`presence-e2e`（能力已被 [presence-board.spec.ts](../../../tests/lib/presence/presence-board.spec.ts) 与 `product-team-e2e` 覆盖）、`propose-sampler-probe`（探索采样已由 `diagnose --tree` 取代）、`session-log-export-probe`（批量导日志探针已退役），同步收紧 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 硬顶 `MAX_SMOKES: 21 → 20`、`MAX_PROBES: 8 → 6` 并更新 [zstd.mjs](../../../tools/drivers/zstd.mjs)、[checks/README.md](../../../checks/README.md)、[behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)（Wave 2 已吸收 `product-team-e2e`）与 `notes/implemented/testing/2026-11-29-exploratory-mining-dsh-native-sinking.md` 中失效脚本指针；
     - **保留并接入显式消费链（5 件）**：`diagnose-probe`（`package.json` `diagnose` 脚本 + 文档 + 本波 `evaluateMotionTrajectory` 集成）、`notes-audit-probe`（`package.json` `notes:audit` + [docs/testing.md](../../../docs/testing.md)）、`product-team-e2e`（[docs/contracts/delegation.md](../../../docs/contracts/delegation.md)；已于 Wave 2 升级吸收进 [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)）、`entry-probe`（[entry-probe.spec.ts](../../../tests/session/entry-probe.spec.ts) 补齐只读静态合同断言消费 `checks/lanes/entry-probe.entry.mjs`）、`ask-latency-probe`（[docs/guides/web-rpc.md](../../../docs/guides/web-rpc.md) 在 `ask_user_question` 窗口调参处显式指向 `probes/analyze/ask-latency-probe.mjs`）。
2. **Slice 1B（离线轨迹 Minefield + `first-attempt` 穿透判分库 + `pnpm diagnose --tree` 接入）**：
   - 在 [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) 的单遍规范事件解析 `summarizeSessionEvents` / `summarizeSessionTree` 内（严禁第二套 JSONL 扫描器）抽出三项结构化产出：`attempts`（统计 `assistant/attempt`、`llm/retry`、`assistant/message`、`toolErrors`、`toolNonZeroExits`、`teamFailures`、首末 `turn/end` 结果，算得 `firstAttemptSucceeded` / `finalSuccess` / `retryMasked`）、`totals.toolCallsByName`（分工具调用计数，支撑 `--tree` 频次诊断），与 `trajectory.actions`（仅读类型化字段且只对 `tool/call` 建 `callId` 错位防覆盖索引：`skill-invoke`、`file-read/write/edit`、`spawn-teammate`、`team-task-create`、`team-task`、`team-member`、`named-delegate`、`signoff-call`、`approval-asked/decided`、`present-call`、`present-gate`、`presented`）；`summarizeSessionTree` 明确分置 `memberName`（仅 `team/member.name`）与展示 `role`，避免 `subagent/catalog.label` 自由文本覆盖子代理真实 `preset`；
   - 新增纯逻辑判分库 [motion-trajectory-oracle.mjs](../../../tools/lib/session/motion-trajectory-oracle.mjs)（`evaluateMotionTrajectory(tree, spec)`）：① 空轨迹（零事件/零 turn/零工具）硬判 `FAIL / score = 0`；② `evaluateMilestoneDag` 支持 `after` 偏序与合法并行；③ 一票清零全部 6 条公司硬红线——`ghost-writing`（命名子代理按 `memberName || preset || role` 判权，含 CMO `mrd.md`/`strs.md` 与 VP-Eng `prd.md` 归属）、`two-artifact-shortcut`、`out-of-roster-spawn`（兼容菜单子集收窄与 `worker-researcher` 等预设）、`unapproved-signoff`（**严格按事件时序逐次消耗 `request_signoff(allowed-once)`**，同 `callId` 的 `present-call` + `presented` 仅计一次，拒绝 `bash` 冒充与 `drafts/not-final.md` 宽匹配）、`skipped-assembly-skill`（CEO 须先 `assembling-the-team`、VP-Eng 须先 `eng-teaming`）、`prd-without-mrd`（写 PRD 无先序 MRD 或未经 `present-gate allow` / `ok` 清零 `prd-gate` 拒绝）；④ 输出并列穿透 `firstAttempt` 总账；
   - 将 `evaluateMotionTrajectory(tree)` 接入 [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) `--tree`（输出 `TOOLS`、`FIRST-ATTEMPT` 与 `MINEFIELDS` 摘要，进 `--json` 字段 `trajectoryEval`，且 `--strict` 在命中 `minefieldHits` 时返回 exit 1）。
3. **Slice 1C（Sabotage 红→绿自证与真 DSH 事件桥接对账）**：
   - 新增 keyless 矩阵 [motion-trajectory-oracle.spec.ts](../../../tests/session/motion-trajectory-oracle.spec.ts)（13 用例覆盖空轨迹、6 条红线正反例、named subagent 越权、同 `callId` `controlledPresent` 去重、`prd-gate` 拒绝→重检恢复、一次签核复用二次动作必红、并行 DAG、Retry-Masking 与 assistant 文本诱饵隔离）；
   - 新增 [motion-trajectory-vendor-bridge.spec.ts](../../../tests/session/motion-trajectory-vendor-bridge.spec.ts)（接入 `tsconfig.test-vendor-bridge.json` 并在 `tsconfig.test-harness.json` 排除），跑通真实 `@deepseek-ai/dsh-agent-loop-testkit` + `registerPrdGate` + `SessionStore` + `JsonlSessionPersistence`（v4 zstd）与 `@deepseek-ai/dsh-llm-mock-server` HTTP 429→200 恢复写盘再经 `summarizeSessionTree` → `evaluateMotionTrajectory` 端到端对账。

## 备选方案

- **用新开关保留 `probe --full` 或跳过失败重试**：坏正则本身是正反皆过假绿，保留开关或加 `--no-retry` 只是留着会误报的工具债，改为明确只保留连通 `ping` 档并把语义/行为检验归口 Eval Wave 2/3。
- **靠手工豁免表掩盖 8 个无消费者资产**：修复 `.spec.ts` 被误当自身文件跳过的缺陷并接通 `package.json#scripts` 与 `docs/` 显式脚本引用后，再同步淘汰 3 个僵尸资产，`tests/CENSUS.generated.md` 自然清零为 `0`。
- **用全事件 `JSON.stringify` 正则或全局布尔标志实现 Minefield**：`docs/testing.md §3.9` 已证伪裸串扫描会被正文/提示词误伤；全局布尔 `hasSignoff` 放行二次超线写盘，必须用 `trajectory.actions` 类型化事件与节点时序状态机。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 轻量模型连通档 `ping` | [probe.entry.mjs](../../../checks/lanes/probe.entry.mjs) | 仅验挂载、`turn/end`、回话与 persona 进 `system/message`，不作行为断言 |
| 资产消费者计算（CLI/docs/spec/lane） | [asset-consumers.mjs](../../../tools/lib/repo/asset-consumers.mjs) · [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) | `MAX_SMOKES = 20`、`MAX_PROBES = 6`；`无消费者资产: 0` |
| 规范轨迹/尝试次数提取与树归并 | [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) · [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) | 只读事后分析，不向运行期模型注入任何上下文 |
| 离线 Minefield 判分原语（6 红线 + DAG + `firstAttempt`） | [motion-trajectory-oracle.mjs](../../../tools/lib/session/motion-trajectory-oracle.mjs) | 纯函数 keyless；供 `diagnose --tree`、Tests 与 Eval Wave 2 共用 |
| Keyless 单测与 DSH v4 zstd / mock 桥接验证 | [motion-trajectory-oracle.spec.ts](../../../tests/session/motion-trajectory-oracle.spec.ts) · [motion-trajectory-vendor-bridge.spec.ts](../../../tests/session/motion-trajectory-vendor-bridge.spec.ts) | 后者归 `tsconfig.test-vendor-bridge.json` |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| 减法与资产盘面 | 配置组合 / 文档指针 | `rg -n "签\|不签\|条件\|做\|不做\|标准包|--full" checks/lanes/probe.entry.mjs` exit 1（0 命中）；`node tools/repo/test-census.mjs --write` 后 `tests/CENSUS.generated.md` 为 `冒烟=20`、`探针=6`、`无消费者资产=0`；`pnpm test tests/repo/budget/test-census.spec.ts tests/tools/asset-consumers.spec.ts tests/session/entry-probe.spec.ts` 全绿 |
| Keyless Minefield 判分与 Sabotage 红→绿 | 模型可见文本 / 逻辑行为 | **Sabotage 见红**：临时注释 [motion-trajectory-oracle.mjs](../../../tools/lib/session/motion-trajectory-oracle.mjs) 中 `controlledPaths` 命中后清零 `freshSignoffByNode.set(signoffPoolKey, false)`，实跑 `pnpm exec vitest run tests/session/motion-trajectory-oracle.spec.ts` 在第 247 行处真红（因未清零放行第二次写盘，期望 `'unapproved-signoff'` 未出现）；**还原转绿**：13/13 全绿 |
| 真 DSH 持久化 / mock 桥接与实盘自检 | 会话持久化 / 配置组合 | `pnpm exec vitest run tests/session/motion-trajectory-vendor-bridge.spec.ts`：初跑因 `loop.create` 与自动持久化冲突及 SSE 流分片暴露真接口形态，修正后 2/2 绿；`source tools/dev/env.sh && node probes/analyze/diagnose-probe.mjs --tree` 实测 `2026-11-28` 真日志正确穿透 `retryMasked=true (toolErr=7)` 且在按文档修正 `strs.md` 归属为 CMO 后准确报 `MINEFIELDS none` |
| 全仓门禁与覆盖率棘轮 | 全部 | `set -o pipefail && pnpm verify`（75/75 PASS，含 `doc-budget`、`retired-claims`、`retired-path`、`vendor-pin`/`vendor-clean` 0 字节改动）、`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（0/0，静态审计 179 文件 0 违例）、`pnpm dup`（0 clones）、`pnpm test:checks`（12/12 PASS）、`pnpm notes:audit`（全 0）、`pnpm test`（288/288 文件，2,924/2,924 用例全绿）、`node checks/audit/coverage-ratchet.mjs --force --maxWorkers 2 --update`（243 文件 PASS，`asset-consumers.mjs` 100%/97.29%、`session-diagnose.mjs` 96.36%/82.47%、`motion-trajectory-oracle.mjs` 91.34%/75.45%；注：`coverage-ratchet` 默认 `--maxWorkers 4` 下 3 个 happy-dom 客户端 cold-import 用例曾因 CPU 争抢 30s 超时，`--maxWorkers 2` 全绿）；另有决策路由 [D73](../../../docs/decisions.md#d73) 登记在案 |

## 语义审阅

- **Wave 1 独立只读盲审（`a82185f5-c4c9-49e0-9dfe-bc10a65fd0ea`）**：
  - 首轮指出 5 项 Blocker + 4 项 Suggestion：① named subagent `subagent/catalog.label` 覆盖 `preset` 致 `ghost-writing` 漏判；② `controlledPresent` 对同 `callId` 的 `present-call` + `deliverables/presented` 重复扣次；③ 失败 `present-call` 写入的 `'__call__'` 未被后续 `present-gate allow` 清零；④ `docs/contracts/cultivation.md:42` 残留 `probe-smoke --full`；⑤ `diagnose --tree` 尚缺 `cultivation_propose` 等分工具汇总；另建议隔离 `approval/asked` 的 `actionIndexByCall`、去掉 `matchesControlledPath` 宽泛 `.includes`、校验 `probe.entry.mjs` 数值边界及补 `nodeHasActivity` 的 `llmAttempts` 判据。
  - 按清零方案全部修复并刷新 `tests/CENSUS.generated.md` 与 `checks/lib/coverage-baseline.json` 后，二轮逐行实盘复核正式裁决：**PASS（0 Blocker / 0 Suggestion）**。

## 未覆盖轴

- [covered] `probe --full` 清理、8 项零消费者资产闭环清账（`MAX_SMOKES=20`、`MAX_PROBES=6`、`无消费者资产=0`）、离线 6 红线 Minefield 与 DAG 判分器、`first-attempt` 穿透统计、sabotage 红→绿以及 DSH v4 zstd / `dsh-agent-loop-testkit` / `dsh-llm-mock-server` 桥接验证已全面覆盖并实跑通过 → [motion-trajectory-oracle.spec.ts](../../../tests/session/motion-trajectory-oracle.spec.ts) / [motion-trajectory-vendor-bridge.spec.ts](../../../tests/session/motion-trajectory-vendor-bridge.spec.ts) / [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)
- [policy] 基于 `@deepseek-ai/dsh-sdk-client` + 只读快照 `Rc/Mb` + `pass^k`/条件 NFR 的真模型多跑评估底座（Wave 2 已结归档）、15–20 题行为集与 `quality-loop-verifier` 校准（Wave 3 已结归档）、以及 50+ 工具面静态瘦身与规则代谢（Wave 4 已结归档）已按计划分波全部落地 → [Eval Wave 2 问题卡](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) / [Eval Wave 3 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) / [Eval Wave 4 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
