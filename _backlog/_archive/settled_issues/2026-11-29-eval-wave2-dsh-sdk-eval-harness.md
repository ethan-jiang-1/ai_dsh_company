---
status: 已结
opened: 2026-11-29
---

# 推敲：Agent 评估与演化 Eval Wave 2 — 基于 DSH-SDK 与只读快照的薄多跑行为评估底座（`Rc/Mb` + `pass^k` + 条件 NFR）

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是
>
> **结论/去向**：note — [Eval Wave 2 实现 Note](../../../notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)
>
> **审查**：agent（独立只读盲审）— `fb8c6cac-0012-4f55-8f17-9a45454907c7`（首轮 4 Blocker + 6 Suggestion 全清零；二轮 PASS / 0 Blocker）

**问题与期望结果：** 当前本仓全部真模型验证（`product-team-e2e`、`presence-e2e`、`attention-e2e`、`human-loop-e2e`、`entry-probe`）各自手写 `startWeb + cookie + RPC + sleep` 轮询，且同时存在四大结构失真：① 全员 `n=1` 单跑，没有无偏 `pass@k` / `pass^k` 与跨跑噪声底，无法分辨模型/Prompt 改动是真增益还是采样骰子；② 共享同一个可变目录 `runtime/rehearsal-workspace`，不验无关文件附带损伤 `Mb = 0`，也不做评测器“空操作必判 FAIL / 参考解必判 PASS”前置自检；③ 缺乏 `(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 三元组版本锁与逐题条件 NFR（分母 `M_old = 1`）账本；④ 像 `product-team-e2e.entry.mjs` 这类用例在 prompt 里手把手喂了工具名与任务板 DAG。期望在**零修改 `vendor/dsh/`**、**不自造重平台**的前提下，基于 `@deepseek-ai/dsh-sdk-client` + `sandbox-local` + `captureWorkspaceSnapshot` + Wave 1 Minefield 判分器，落成一套 ~250–350 行薄胶水的 DSH 原生多跑行为评估底座。
**当前情况：** `vendor/dsh/packages/sdk/client/`（`DeepSeekHarness` / `subscribeSessionTree`）、`vendor/dsh/packages/sandbox/`（`sandbox-local`）与 `vendor/dsh/packages/test-support/session-snapshot/src/workspace.ts`（`captureWorkspaceSnapshot`）均已核实可用（见 [DSH 原生能力核查](../research/agent-eval-and-harness-evolution/2026-11-29-dsh-native-eval-primitives.md)）；已按 Eval Wave 2 顺序落地并归档。
**未决问题：** 需在 Slice 2A 首步实测 `DeepSeekHarness` 在本仓挂载 `company-pack` patch 与指定 `agentPreset`（如 `ceo` / `vp-eng`）及 `sandbox-local` 的最小启动形态；若 `sdk` profile 缺某项公司必需行（如 `agent-team`），需用薄 eval overlay 补齐并记录边界，绝不改 `vendor/dsh/`。
**下一步：** Eval Wave 1 结项且用户以 `/goal` 触发本卡后，按 Slice 2A → 2B → 2C 顺序落地并经独立只读盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 2A（DSH 原生隔离快照 + 评测器前置自检 + 统计/门禁纯逻辑库）**：
     - 在 `tools/lib/`（纯逻辑、100% keyless 可测）新增行为评估统计与校验原语：
       - **只读快照键路径/文件树差分（防线 ①）**：复用/扩展 `workspace-oracle.mjs` 与 DSH `captureWorkspaceSnapshot`，区分目标变更集 `T` 与无关集合，输出 `Rc`（正向完成率）、`Mb`（旁文件误改/多删/多余数）、`strict_pass = (Rc === 1 && Mb === 0)`，并专门处理零写入任务（`T === 0` 时 `Rc = 1.0 && strict_pass = (Mb === 0)`，不除零）；
       - **评测器上岗前自检闸**：任意评估执行前先跑 `No-op`（空操作必判 FAIL）与 `Gold`（参考解必判 PASS），任一失败立即中止并报红；
       - **无偏统计与条件 NFR 门禁**：组合数精确计算无偏 `pass@k` 与 `pass^k`（U-statistic，入口严校 `1 <= k <= n`、`0 <= c <= n`、`0/1` 结果与 `case_id` 全集对齐）、95% CI、跨跑噪声底双控、以及严格锁死旧版答对集分母（`M_old = 1`）的条件 NFR 与核心红线一票阻断；
       - **Eval 配置静态体检**：显式关缓存、`min(repeat) >= 3`（fail-closed）、三元组版本锁字段齐备检查。
  2. **Slice 2B（基于 `dsh-sdk-client` 的薄多跑行为评估 Runner）**：
     - 在 `checks/lanes/` 新增薄评估入口（登记至 `asset-lanes.mjs`，`kind: 'model'`，失败类 = `'Agent行为合规'`，**不进 `pnpm test` / `pre-push`**）：
       - 底层优先复用 `@deepseek-ai/dsh-sdk-client`（`DeepSeekHarness` / `HarnessClient`，或对需要 `web` profile 组合的场景通过最小 overlay 驱动），支持 `--case`、`--repeat <k>`（默认 `3`）、`--model`、`--reasoning-effort`、`--baseline <report.json>`（对比条件 NFR）；
       - 每 `(case_id, trial)` 自动 `mkdtemp` 克隆独立只读基线工作区 + 启用 `workspace-write` 沙箱，严禁共享可变 `runtime/rehearsal-workspace`；
       - 每 trial 结束后自动调用 Slice 2A 的 `Rc/Mb` 差分 + Eval Wave 1 的 Minefield / `first-attempt` 判分器 + `sessionStats` 步数/Token 账单；
       - 输出结构化 JSON 报告到 `runtime/`（gitignored，可选归档脱敏摘要），强制落盘三元组：`(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 与逐 trial 原始 0/1 结果。
  3. **Slice 2C（Keyless 全链路自证 + 首个非喂答案场景迁移）**：
     - 用 `dsh-llm-mock-server` / `dsh-llm-replay` 对薄 Runner 做 100% keyless 闭环集成验证（证明空操作打红、旁文件误改 `Mb > 0` 打红、Minefield 踩雷清零、`repeat=3` 汇总无偏 `pass@k`/`pass^k` 与条件 NFR 准确）；
     - 将 `product-team-e2e` 的“喂答案提示词”升级为至少 1 个**自然业务动议不喂工具名**的行为场景，并登记在 `tests/failure-classes.md` 第 13 行状态（若环境具备 `DEEPSEEK_API_KEY` 则附 1 轮真模型实跑回执；无 key 时诚实标 `environment-gap` 不造假绿）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 不替换真浏览器 UI 车道（`ui-scene` / `client-load` / `attention-e2e` / `human-loop-e2e` 继续走 Web + Chromium）；
  - 不在本波一次性铺 15–20 题行为集或校准 `quality-loop-verifier`（归 Eval Wave 3）。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `vendor/dsh/packages/sdk/client/README.md` 确认 `DeepSeekHarness` 支持 `profile`、`patches`、`provider`、`model`、`reasoningEffort`、`maxTokens` 与 `await using` 收尸；
  - `tools/lib/core/workspace-oracle.mjs` 已存在全树对比原语，可直接复用作 `Rc/Mb` 基石。

## 方案与取舍

- **薄胶水（坐 DSH 原生底座）而非引入第三方开源 Eval 框架**：避免踩 `RE-04 04` 暴露的开源框架默认 14 天磁盘缓存、`10×` 吞错重试、共享 `working_dir` 与隐式同源 Judge 陷阱，且零新增第三方重依赖。
- **统计与门禁纯函数放 `tools/lib/`**：确保核心数学与边界保护（`T=0`、`Mb>0`、`n<k`、缺 `case_id`、条件 NFR 分母）100% 在毫秒级 `pnpm test` 守住。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/agent-eval-definition/SKILL.md`、`.agents/skills/test-asset-definition/SKILL.md`、`.agents/skills/close-out-definition/SKILL.md`。
2. **先探路 `dsh-sdk-client` + `company-pack` 组合挂载**：
   - Slice 2B 动笔前先跑一条最小验证，确认 `dsh --profile sdk` 叠加 `company-pack` patch 能否正常创建 `ceo`/`vp-eng` preset 会话与加载 `agent-team`；若 `sdk` bundle 缺 `agent-team` 行，用测试专用 `cordis` overlay 显式补齐，不要硬魔改生产包或 `vendor/dsh/`。
3. **严守 `layering.spec.ts` 与命名/预算门禁**：
   - `tests/**` 严禁 `node:child_process`；新增 `checks/lanes/*.entry.mjs` 须遵守 `policy §P2`（同步检查 `MAX_SMOKES` 棘轮——若替代/吸收了旧 `product-team-e2e.entry.mjs`，应同 diff 退役旧脚本保持总数只降不升！）并头注自述「状态 / 何时跑 / 成本」。
4. **数学边界单测不可缺**：
   - 必须覆盖 `T = 0`（零写入合法拒答）+ 旁文件被改（`Mb = 1` → FAIL）、`n < k` 抛错、`case_id` 缺失抛错、聚合均分上升但单核心用例 `old_pass=1 → new_pass=0` 被条件 NFR 一票拦红。
5. **严禁中途自判完成**：独立只读 `research` 子代理盲审（0 Blocker）+ `set -o pipefail` 全量验证链后归档。

## 事实与读者

- 事实（新增/修改）：`tools/lib/` 行为评估统计与 `Rc/Mb` 差分库、DSH-SDK 薄多跑行为评估 Runner、`checks/INDEX.generated.md`、`tests/CENSUS.generated.md`、`tests/failure-classes.md` 第 13 行状态。
- 唯一入口：`tools/lib/`（评估纯逻辑）、`checks/lanes/`（薄多跑入口）、`tools/lib/core/asset-lanes.mjs`。
- 读载体 / 写载体：`pnpm test`、`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`。
- 环境坏法：新增车道未退役被替代旧脚本导致 `MAX_SMOKES` 棘轮红；真模型报告未写进 `runtime/`（gitignored）导致脏工作树或 `tracked-portability` 报绝对路径红。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/tools/ tests/session/` | `Rc/Mb` 差分（含 `T=0`、`Mb>0`）、空操作/参考解自检、无偏 `pass@k`/`pass^k`、条件 NFR（分母 `M_old=1`）、噪声底双控与配置静态体检（禁缓存、`min(repeat)>=3`、三元组锁）单测全绿 | 任一边界反例（空操作/删键/`T=0` 旁污染/缺题/核心红线负翻转）未被拦红 |
| 运行薄 Runner 的 keyless 闭环验证（`dsh-llm-mock-server` 或 `dsh-llm-replay`） | 验证 per-trial 隔离临时工作区、`Rc/Mb` + Minefield 联合打分、`repeat=3` 汇总无偏指标与三元组 `(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 报告产出；人为注入旁文件污染与踩雷轨迹均实红→还原转绿 | 依赖共享排练场、空操作不红、或缺少三元组字段 |
| 核对 `tests/repo/budget/test-census.spec.ts` 与 `tools/lib/core/asset-lanes.mjs` | 新评估入口已登记在 `'Agent行为合规'` 失败类，冒烟总数不突破 `MAX_SMOKES` 棘轮（同 diff 吸收/退役旧喂答案脚本） | `MAX_SMOKES` 突破或漏登记失败类 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`vendor/dsh/` 0 字节改动 | 任一门禁、覆盖率或单测失败 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认未自造重框架、无喂答案作弊、三元组与 `M_old=1` 口径准确） | 存在未清零 Blocker |

## 落地证据

- **终态改动与验证（2026-11-29 实测全绿；`vendor/dsh/` 0 字节改动）**：
  - Slice 2A：`tools/lib/eval/behavior-eval.mjs` 落成 `Rc/Mb` 差分（含 `T=0` 防除零、DSH `WorkspaceBinaryFileSnapshot.base64`、`allowUnchanged` 防偷渡）、`verifyOraclePreflight`/`runOraclePreflight`（No-op/Gold 双检）、精确 `BigInt` 无偏 `pass@k`/`pass^k` + Wilson CI + 双控噪声底、`M_old=1` 条件 NFR（含基线 `coreRedline: false` 升级 `true` 一票否决）与三元组/禁缓存/全集校验；
  - Slice 2B & 2C：`tools/lib/eval/behavior-eval-cases.mjs`（含不喂答案 `ceo-product-def-two-piece`）+ `checks/lanes/lib/sdk-eval-preset-bridge.mjs`（via `--patch` 挂接 `company-pack` 预设，不改 `vendor/dsh/` 与生产包）+ `sdk-eval-driver.mjs` + `checks/lanes/behavior-eval.entry.mjs`（每 `(case_id, trial)` 独立 `mkdtempSync` + `DSH_HOME` + `workspace-write` + `zstdText` 多角色恢复）；退役 `checks/lanes/product-team-e2e.entry.mjs`，更新 `tools/lib/core/asset-lanes.mjs`、`tests/failure-classes.md`、`docs/contracts/delegation.md`、`tests/README.md` 与 `docs/decisions.md#d74`；
  - 验证实证：`tests/tools/behavior-eval.spec.ts` + `behavior-eval-cases.spec.ts` 16/16 PASS、`node checks/lanes/behavior-eval.entry.mjs --mock --baseline ...` exit 0（No-op / `Mb=1` / `two-artifact-shortcut` 全阻断 + `repeat=3` Gold `pass^3=1.0000` + Conditional NFR `0.00%`）；全仓 `verify`/`typecheck`/`lint`/`dup`/`test:checks`/`notes:audit`/`test`/`coverage:ratchet` 全绿（详见 Note 验证表）。

## 关闭条件

- 完成 Slice 2A–2C 与上述 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-eval-wave2-dsh-sdk-eval-harness.md`（记录 DSH-SDK 接入、隔离快照与 `Rc/Mb`/Minefield/`pass^k`/NFR 设计、红→绿实证与盲审结论）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档（同步更新两端 README）。
