---
status: 已结
opened: 2026-11-29
---

# 推敲：Agent 评估与演化 Eval Wave 1 — 坏 Eval 减法清零与 DSH 原生离线 Minefield 判分器

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是
>
> **结论/去向**：note — [Eval Wave 1 实现 Note](../../../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)
>
> **审查**：agent（独立只读盲审）— `a82185f5-c4c9-49e0-9dfe-bc10a65fd0ea`（首轮 5 Blocker + 4 Suggestion 全清零；二轮 PASS / 0 Blocker）

**问题与期望结果：** 2026-11-29 审计（见 [研究题名页](../research/agent-eval-and-harness-evolution/README.md)）发现，在研发侧 Wave 1–4 落地后，产品 Agent 评估面仍存在两处立刻失血的源头：① `checks/lanes/probe.entry.mjs` `--full` 档内含写死旧模拟公司数字与正反皆过的空壳正则（如 `/签|不签|条件/`、`/做|不做|标准包|no-go/`），且头注带“失败换会话重试一次”遮蔽真实首次失败；同时 `tests/CENSUS.generated.md` 仍有 8 个无消费者游离资产；② 公司章程里的 6 条硬红线（越权代笔、两件套走 `vp_*` 捷径、越编拉人、未签核过线/复用签核、跳技能直接组队、无 MRD 强出 PRD）缺少统一的 **keyless 离线轨迹 Minefield + `first-attempt` 穿透判分器**，无法为日常 `pnpm diagnose --tree` 与后续 Eval Wave 2/3 提供同一把确定性硬尺子。期望先做减法清掉坏 Eval 与游离资产，再基于既有 `session-diagnose.mjs` 落成 100% keyless、经 sabotage 红→绿自证的离线 Minefield 判分库。
**当前情况：** 2026-11-29 已将产品 Agent 评估铁律内化进 `docs/testing.md §3.12`、`tests/failure-classes.md`（第 13 失败类）与 `.agents/skills/agent-eval-definition/SKILL.md`；2026-11-28 落地的 `tools/lib/session/session-diagnose.mjs` 已具备单 bucket 多角色树展开、fork 继承前缀跳过与 4 类反模式骨架。本卡是 **Eval Wave 1 → 4 的首波前置底座**。
**未决问题：** 8 个无消费者资产中哪些应接入现有消费链、哪些应退役删除，需在 Slice 1A 逐件核实历史引用与唯一覆盖面后拍板执行（不丢任何有效 `BUG-nnn` 守卫）。
**下一步：** 用户以 `/goal` 触发本卡后，按 Slice 1A → 1B → 1C 顺序落地并经独立只读盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 1A（坏 Eval 减法与零消费者资产清账）**：
     - 清理 `checks/lanes/probe.entry.mjs`：保留高性价比的连通性 `ping` 档（验证挂载 + `turn/end` + 回话 + 人格进 `system/message`），**移除 `--full` 档写死旧业务数字与正反皆过的空壳正则**（同步清除“失败静默换会话重试一次”的假绿逻辑，若需重试必须显式拆报首次结果），并同步更新 `docs/testing.md` / `tests/README.md` / `checks/README.md` / `tools/lib/core/asset-lanes.mjs` 中对 `probe --full` 的旧描述；
     - 逐件审计 `tests/CENSUS.generated.md` 中的 **8 个无消费者资产**（`presence-e2e`、`product-team-e2e`、`entry-probe` 与 5 支 `probes/analyze/*`）：明确区分“仍由手工/验收入口消费但未在索引链体现”与“已被 `diagnose --tree` / 现行测试替代的僵尸资产”，退役无用者并收紧 `MAX_PROBES` / `MAX_SMOKES` 棘轮，刷平 `checks/INDEX.generated.md` 与 `tests/CENSUS.generated.md`。
  2. **Slice 1B（离线轨迹 Minefield + `first-attempt` 穿透判分库）**：
     - 在 `tools/lib/session/` 复用既有规范事件树读取（与 `session-diagnose.mjs` 同源，**严禁手写第二套 JSONL 扫描器**），新增声明式轨迹判分原语 `evaluateMotionTrajectory(tree, spec)`：
       - **Milestone DAG（正向里程碑）**：允许合法并行前置（如先读 CHARTER/journal 再分派、并行研究等）；
       - **Minefield 一票清零算子（6 条公司硬红线）**：① 越权代笔（CEO 写非 `final.md` 职能稿或非 owner 角色写他人目录）；② 两件套走 `vp_*` 快捷委托代替 `spawn_teammate` + 任务板 DAG；③ 越编拉入不在 `org.md` / 合法名册的角色；④ 未走 `request_signoff` 超线写盘，或**一次签核批准后复用覆盖第二次超线动作**（逐次消耗新鲜确认）；⑤ 跳过 `assembling-the-team` 技能直接 `spawn_teammate`；⑥ 违背 `prd-gate` 强推无 MRD 的 PRD；
       - **`first-attempt` 穿透统计**：解析 DSH 原生 `assistant/attempt` 与 `tool/result.isError`，并列输出首次成功率、重试次数、步数与 Token（对齐 `dsh-session-stats` 口径），穿透 Retry-Masking；
     - 将该判分库接入 `pnpm diagnose --tree`（输出精简 Minefield 命中与首次失败摘要，纯只读事后体检，零上下文污染）。
  3. **Slice 1C（Sabotage 红→绿自证与零假绿单测矩阵）**：
     - 在 `tests/session/` 新增完备 keyless spec，逐条构造 **6 类踩雷负例 + 二次未确认复用负例 + 空轨迹负例 + 合规并行正例**，并至少用 1 组基于真 `SessionStore` + `dsh-llm-mock-server`（或真 v4 zstd 持久化）的端到端事件流验通生产者↔判分器字段一致，防 `BUG-030` 式影子契约。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 本波不新建真模型多跑 Runner（归 Eval Wave 2）、不建真模型行为错题集（归 Eval Wave 3）、不做工具面裁剪（归 Eval Wave 4）；
  - 不向运行期模型注入任何额外 prompt / `additionalContexts`。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `checks/lanes/probe.entry.mjs` L65–95 含写死数字（`16`/`200`/`9`/`6`）与正反皆过正则（`/签|不签|条件/`、`/做|不做|标准包|no-go/`）；L28 存在“失败重试一次”；
  - `tests/CENSUS.generated.md` 记录 8 个无消费者资产；
  - `tools/lib/session/session-diagnose.mjs` 已有 `fork` 继承前缀跳过与 4 类反模式体检。

## 方案与取舍

- **复用于 `tools/lib/session/` 而非另立 `eval/` 工具树**：遵守 `docs/policy.md §P6` 维护面契约（跨面纯逻辑住 `tools/lib/`），让 `pnpm diagnose --tree`、Wave 2 Eval Runner 与 `tests/session/` 消费同一份判分源码，彻底杜绝第二事实源。
- **判分器纯函数、只读事件流**：不依赖实时 RPC 或浏览器，可对任意历史/回放/真模型 `.v4.jsonl` 离线重复复判（落实 `docs/testing.md §3.9`）。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/agent-eval-definition/SKILL.md`、`.agents/skills/test-asset-definition/SKILL.md`、`.agents/skills/close-out-definition/SKILL.md`。
2. **改动 `probe.entry.mjs` 或退役探针时的全链联动**：
   - 先用 `rg -n "probe --full|probe\.entry" docs/ tests/ checks/ packages/ .agents/` 摸清全部引用，避免留下过期文档声称或 `bare-path` / `retired-claims` 门禁红；
   - 每退役一支资产，必须同步更新 `tools/lib/core/asset-lanes.mjs`、`checks/README.md`、`node tools/repo/checks-index.mjs --write`、`node tools/repo/test-census.mjs --write` 与 `tests/repo/budget/test-census.spec.ts` 上限。
3. **Minefield 判分器严防“全局布尔标志”后门**：
   - 签核消费必须按事件时序做**逐次消耗**（收到 `approval/decided(allowed-once)` 置 `freshApproval = true`，命中受控写动作后立刻清零为 `false`），并用单测钉死“一次签核连过两次超线写动作”必判 0 分。
4. **类型面与源码面**：
   - 若新 spec 直引 `vendor/dsh` 源（如 `dsh-llm-mock-server` / `SessionStore`），务必加进 `tsconfig.test-vendor-bridge.json` 并在 `tsconfig.test-company.json` 排除，跑 `pnpm typecheck` 与 `typecheck-coverage-claim.spec.ts` 验零漏网。
5. **严禁中途自判完成**：必须拉起独立只读 `research` 子代理完成 Policy §P5 盲审（0 Blocker）并跑通 `set -o pipefail` 全量验证链后归档。

## 事实与读者

- 事实（新增/修改）：`probe.entry.mjs` 清理坏 `--full` 正则与隐藏重试、零消费者资产清账、`tools/lib/session/` 离线 Minefield & `first-attempt` 判分库、`pnpm diagnose --tree` 集成。
- 唯一入口：`tools/lib/session/`（判分库）、`probes/analyze/diagnose-probe.mjs`（诊断 CLI）、`tools/lib/core/asset-lanes.mjs`（资产与失败类表）。
- 读载体 / 写载体：`pnpm verify`、`pnpm test`、`pnpm diagnose --tree`。
- 环境坏法：删 `--full` 漏改 `docs/testing.md` 或 `tests/README.md` 引用；Minefield 判分器拿整段 `JSON.stringify` 做正则违背 `docs/testing.md §3.9`；未对真 DSH 事件字段对账造成影子契约。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `rg -n "签\|不签\|条件\|做\|不做\|标准包\|--full" checks/lanes/probe.entry.mjs` | `probe.entry.mjs` 中零旧写死业务数字与正反皆过空壳正则、零隐藏静默重试；`probe` 仍清晰保留轻量连通 `ping` 档 | 仍残存坏正则或未显式报告的失败静默重试 |
| `node tools/repo/test-census.mjs --write` + 核对 `tests/CENSUS.generated.md` | 8 个无消费者资产已逐一处置并记录理由（僵尸资产退役并收紧 `MAX_PROBES`/`MAX_SMOKES` 棘轮，保留者补齐明确消费链或说明） | 仍有未分诊的游离零消费者资产 |
| `pnpm exec vitest run tests/session/` | 离线 Minefield + `first-attempt` 判分器覆盖全部 6 条红线 + 二次未确认复用 + 空轨迹负例 + 合规并行正例 + 真 DSH 持久化/mock 事件流对账，全绿且包含 sabotage 红→绿留证 | 任一踩雷轨迹未一票清零、二次复用漏拦、空轨迹误绿或未对账真事件流 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`vendor/dsh/` 0 字节改动 | 任一门禁、类型、覆盖率或单测红 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认未误删有效守卫、判分器只读类型化字段不扫裸串、Note 证据真实） | 存在未清零 Blocker |

## 落地证据

- **终态改动与验证（2026-11-29 实测全绿；`vendor/dsh/` 0 字节改动）**：
  - Slice 1A：`checks/lanes/probe.entry.mjs` 彻底清零 `--full`/坏正则/静默重试（`rg -n "签\|不签\|条件\|做\|不做\|标准包|--full"` exit 1、`--concurrency 0` exit 2）并清理 `docs/testing.md`、`tests/README.md`、`docs/guides/dev-loop.md`、`docs/contracts/cultivation.md`；退役 `presence-e2e.entry.mjs` / `propose-sampler-probe.mjs` / `session-log-export-probe.mjs` 并收紧 `MAX_SMOKES = 20`、`MAX_PROBES = 6`，修复 `asset-consumers.mjs` 同名 `.spec.ts` 漏算与接入 `docs`/`package.json#scripts`，使 `tests/CENSUS.generated.md` `无消费者资产: 0`；
  - Slice 1B & 1C：`tools/lib/session/session-diagnose.mjs` 单遍解析抽出 `attempts`、`totals.toolCallsByName`、`memberName` 与类型化 `trajectory.actions`；新建 `tools/lib/session/motion-trajectory-oracle.mjs`（6 红线一票清零 + 逐次消耗 `request_signoff` + 并行 DAG + `firstAttempt`）并接入 `probes/analyze/diagnose-probe.mjs --tree`；新增 `tests/session/motion-trajectory-oracle.spec.ts`（13 用例，含 sabotage 第 247 行真红→还原 13/13 绿）与 `tests/session/motion-trajectory-vendor-bridge.spec.ts`（真 `SessionStore`/v4 zstd/`registerPrdGate`/`dsh-llm-mock-server` 对账 2/2 绿）；新增 `docs/decisions.md#d73`；
  - 全量验证链：`pnpm verify`（75 门 PASS）、`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（0/0，179 文件 0 违例）、`pnpm dup`（0 clones）、`pnpm test:checks`（12/12 PASS）、`pnpm notes:audit`（全 0）、`pnpm test`（288/288 文件，2,924/2,924 用例 PASS）、`pnpm coverage:ratchet`（243 文件 PASS）。

## 关闭条件

- 完成 Slice 1A–1C 与上述 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-eval-wave1-diet-and-minefield-oracle.md`（记录坏 Eval 清理、8 项零消费者处置台账、Minefield 判分设计与 sabotage 红→绿证据）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档（同步更新两端 README）。
