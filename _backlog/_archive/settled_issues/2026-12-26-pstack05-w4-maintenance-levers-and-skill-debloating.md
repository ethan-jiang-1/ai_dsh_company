---
status: 已结
opened: 2026-12-26
---

# 推敲：维护面确定性脚本杠杆与开发 Skill 去官僚瘦身（P2 · `build-the-lever` / Skill 压薄 / 子代理 Kickoff 与自治前置）

> 立卡：2026-12-26 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读子代理（interrogate）三轮盲审至 BLOCKER=0 并收尾 3 WARNING
>
> **结论/去向**：note — 已落于 [2026-12-26-maintenance-levers-and-skill-anti-bureaucracy.md](../../../notes/implemented/process/2026-12-26-maintenance-levers-and-skill-anti-bureaucracy.md)
> **来源研究**：[围绕两头 Schema 与验收塑形研究题](../research/shape-data-and-evals-pstack-05/README.md) · [全仓四切面实证基线](../research/shape-data-and-evals-pstack-05/2026-12-26-repo-baseline-and-impact-audit.md) · [Owner 自我质询与验证计划](../research/shape-data-and-evals-pstack-05/2026-12-26-owner-interrogation-and-verification-plan.md)
> **兄弟卡**：[W1 传统软件左头止血（P0·已结）](./2026-12-26-pstack05-w1-left-end-schema-and-write-safety.md) · [W2 右头 Eval 假证止血与双编辑清理（P0/P1·已结）](./2026-12-26-pstack05-w2-right-end-eval-integrity-and-double-edit.md) · [W3 智能体内容哈希与零误杀守卫下沉（P1·已结）](./2026-12-26-pstack05-w3-agent-content-hash-guards-and-skill-diet.md)

**问题与期望结果：** 作为编码 Agent 高频维护的仓库，当前中间底座存在两类明显摩擦：① **确定性重复动作仍靠 LLM 徒手做**——每次归档 backlog 卡需徒手 6 步（改 frontmatter/状态行、`git mv`、重写相对链层级、删活表、插归档表、迁失活 research），归档 Note 仍靠手工插 `Archived:` 与全仓 grep 改入链，`pnpm notes:for` 仅支持单路径（缺按 `git diff` 批量查），既有 [build-client.ts](../../../tools/dev/build-client.ts) 未挂进 `package.json` 导致 [_backlog/methods/bug-fix.md](../../methods/bug-fix.md)（L30）仍在教手拼漏指纹长命令；② **开发侧流程膨胀与派活缺口**——[close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md) 已达 8,093B / 8,192B（占硬帽 98.8%），11 个开发 skill 叠加 40+ 打勾项与 8 处重复 P0 样板；缺少子代理精简 kickoff 合同（`kickoff bar` 即全部 bar、禁私加流程、可逆自决 vs 4 类不可逆暂停、写码前主控拍两套互斥 `named data shape`）、反口号审计条款（禁稻草人备选）、新自治循环人工陪跑与阶段 `stop-the-line`、以及陌生域一次性 `prototype` 与 Plan Mode 的衔接接口。期望结果：补齐 3+1 个确定性小脚本，压薄高密开发 skill，补齐精简派活与自治前置条款，且零新增门禁、零新增探针、零破文档预算。
**当前情况：** Slice W4-S1 至 W4-S3 及三轮独立只读盲审修复（`823aeff9`、`c0a7e375`、`605b1530`、`2d2b8098`、`813710cf`、`c553223a`、`2c6d5b94`）全部落地并通过终审（`BLOCKER=0`）；已通过新建 `pnpm backlog:close` 自举归档本卡与父研究题 `shape-data-and-evals-pstack-05`。
**未决问题：** 无。
**下一步：** 已关闭归档。

## 范围与排除项

- **范围内（3 个独立切片）**：
  1. **Slice W4-S1 · 3+1 个 `build-the-lever` 确定性小脚本**：
     - 在 `tools/lib/repo/` 抽纯逻辑 + 在 `tools/repo/` 下新增 `backlog-close.ts`（前 8 行写 `// 状态：常驻` + `// 何时跑：...`，支持 `--dry-run`）：一键完成 frontmatter/状态行翻出口值、`git mv` 进目标归档池、相对链接层级重写、双边 README 索引更新，以及检测失活 research 提示/同迁；
     - 在 `tools/lib/repo/` 抽纯逻辑 + 在 `tools/repo/` 下新增 `notes-archive.ts`（支持 `--dry-run`）：一键完成 `git mv` 进 `notes/archived/<class>/`、第 4 行精确插入 `Archived: YYYY-MM-DD`、全仓活文档入链重写（绝不改归档件出链）并调用 `notes-seal`；
     - 扩展既有 [notes-audit-probe.ts](../../../probes/analyze/notes-audit-probe.ts#L20-L39) 增加 `--for-diff`（加入 `KNOWN` 白名单与 `USAGE`，不增新探针文件，守 `MAX_PROBES = 6`），一键按 `git diff --name-only` 批量汇总受影响全部文件的活跃 `Owns` Note 与 `rejected/` 护栏；
     - 在 `package.json` 暴露既有 [build-client.ts](../../../tools/dev/build-client.ts)（以及新脚本入口），同步将 [_backlog/methods/bug-fix.md](../../methods/bug-fix.md)（L30）的漏指纹手拼长命令替换为标准命令；**同步压薄 [docs/reference/commands.md](../../../docs/reference/commands.md)（现 6,159/6,272B，仅余 113B）并双向登记全部新增脚本**，并运行 `pnpm exec tsx tools/repo/checks-index.ts --write` 刷新 `checks/INDEX.generated.md`。
  2. **Slice W4-S2 · `.agents/skills/` 去官僚瘦身 + 精简子代理 Kickoff 与反口号条款**：
     - 瘦身 [close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md)（从 8,093B 压至 `≤ 6,500B`，抽离特定组件实现细则与重复 P0 样板，**硬性保留 `vendor/dsh` 与匹配 `policy.md#p0-` 的链接**防触发 `vendor-pin`）、[test-asset-definition/SKILL.md](../../../.agents/skills/test-asset-definition/SKILL.md) 与 [company-ui-change-definition/SKILL.md](../../../.agents/skills/company-ui-change-definition/SKILL.md)；严守 `capability-addition-definition`（留 `content-charter.md` 链接）与 `web-window-ops`（不动 12 处锁死短语）；
     - 在 [dev-loop.md](../../../docs/guides/dev-loop.md) 与 [close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md) 补齐统一精简子代理 kickoff 条款（`kickoff bar` 即全部 bar、禁私加流程、可逆自决 vs 4 类不可逆暂停）与「写码前主控先拍两套互斥 `named data shape`」；
     - 在 [agent-note-definition/SKILL.md](../../../.agents/skills/agent-note-definition/SKILL.md) 与 [close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md) 补 1 条反口号审计条款（`## 备选方案` 禁稻草人表演，评审/Note 须写明命名原则改变了哪一具体决策）。
  3. **Slice W4-S3 · 自治前置、陌生域 Prototype 接口与 `runtime/reports/goals/` 说明**：
     - 在 [docs/policy.md](../../../docs/policy.md) §P1/§P3 轻补“新自治循环先人工陪跑 + transcript 固化校准（Earn Trust）”与“每阶段拉停产线回退权”，并将 §P3 三上限补登进 §P7 无强制器规则台账（严守 `16,384B` 预算、5% headroom 与 350 字单行墙）；
     - 在 [dev-loop.md](../../../docs/guides/dev-loop.md) §2 显式接通“陌生域允许在 `runtime/tmp/` 跑 ≤10min 一次性 scratch prototype（丢弃代码）→ 带真实 `named data shape` 进 Plan Mode”；
     - 在 [docs/contracts/runtime.md](../../../docs/contracts/runtime.md) 既有 `reports/` 槽下登记可选的临时战役 TSV 落点 `runtime/reports/goals/`（gitignored，**绝不新增顶层槽、不改 `RUNTIME_SLOTS` 封闭九槽、永不入 git**）。
- **排除项**：
  - 绝不建立入库 git 的仓库级决策 TSV（守 [2026-12-04 退役原决策台账 Note](../../../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md) 与 [2026-10-04 否决平行 ADR 目录 Note](../../../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)）；
  - 不新增 `runtime/goals/` 顶层槽（守 `runtime-layout.spec.ts`）；
  - 不建无人值守过夜循环或 `arena` 多模型自动脚本（守 `policy §P3`）；
  - 不新增第 59 道门禁或第 7 个探针（守 `§P2`），不改 `vendor/dsh/`（§P0）。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对 [docs/policy.md](../../../docs/policy.md)（§P2/§P3/§P5/§P6/§P7）、[docs/contracts/runtime.md](../../../docs/contracts/runtime.md)、[tools/AGENTS.md](../../../tools/AGENTS.md)、[2026-12-04 退役原决策台账 Note](../../../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)、[2026-12-25 backlog 收束 Note](../../../notes/implemented/process/2026-12-25-backlog-closeout-is-part-of-the-change.md) 与 [2026-12-26 P-E-V 轨道工具化 Note](../../../notes/implemented/process/2026-12-26-pev-paved-road-tools-and-isolated-sim.md)。
- **已查实的 4 处门禁硬限制**：① `docs/reference/commands.md` 仅余 113B，新增脚本必须先压旧表说明；② `close-out-definition` 必留 `vendor/dsh` + `policy.md#p0-`；③ `docs/policy.md`（15,438/16,384B，headroom 5.8%）与 `docs/guides/dev-loop.md`（11,102/11,776B，headroom 5.7%）均逼近 5% headroom，写进条款必须同步精简冗余旧句（禁直接提额）；④ `tools/repo/` 严禁 import `checks/`/`probes/`/`tests/`（`face-boundaries.spec.ts`）。

## 方案与取舍

- **为什么把 `backlog-close` 与 `notes-archive` 的核心逻辑放 `tools/lib/repo/`、薄 CLI 放 `tools/repo/`？** 遵循 `policy §P6` 管道件与操作面分层：纯逻辑可由 vitest 在临时沙盒目录里秒级做全路径+负例单测，CLI 只做参数解析与写盘且自带 `--dry-run`。
- **为什么只登记 `runtime/reports/goals/` 说明而不现在就写长程 TSV 驱动脚本？** 遵循 `build-the-lever` 反过度框架原则——等下一次真跑多批长程 `/goal` 或多轮 Eval 爬山时按真实需求写 30 行最小脚本，避免造出没人用的沉没基建。

## 事实与读者

- 事实（新增/修改）：`backlog-close` / `notes-archive` 确定性归档脚本、`notes-audit-probe --for-diff`、`build:client` 暴露、`commands.md` 与 `INDEX.generated.md` 同步、瘦身后的开发 skills、精简子代理 kickoff/反口号/自治前置条款、`reports/goals/` 运行态说明。
- 唯一入口：`tools/lib/repo/`、`tools/repo/`、`probes/analyze/notes-audit-probe.ts`、`.agents/skills/`、`docs/policy.md`、`docs/guides/dev-loop.md`、`docs/contracts/runtime.md`。
- 读载体 / 写载体：编码 Agent 日常维护环、`pnpm verify`（`script-triggers`/`script-index`/`command-refs`/`doc-budget`/`vendor-pin`/`md-links`）与 `tests/repo/`。
- 环境坏法：归档搬卡漏改相对链或双边索引、归档 Note 误改冻结件出链、`commands.md`/`policy.md`/`dev-loop.md` 爆字节或 headroom < 5%、新脚本未接 `exitOnUnknownFlags` 静默忽略拼错旗标。

## 动筋骨执行流程与分层测试计划

1. **开工前预算与基线体检**：
   - 先跑 `pnpm verify --only doc-budget` 记录 `commands.md`（6,159/6,272B）、`policy.md`（15,438/16,384B）、`dev-loop.md`（11,102/11,776B）、`close-out-definition`（8,093/8,192B）精确余量，规划等量精简后再动笔。
2. **逐切片红→绿施工律（每切片独立 commit）**：
   - **W4-S1（3+1 脚本杠杆）**：
     - 纯逻辑单测先行：在临时 `mkdtempSync` 沙盒树里构造 1 张待结 issue（含关联活跃 research）+ 1 张待归档 bug 卡，实跑 `backlog-close` 后直接喂给 `backlogLivenessProblems(tmpBacklog)` 断言零错（并测 `--dry-run` 零改盘 + 拼错旗标非零退出）；构造待归档 Note + 活文档入链 + 既有冻结归档件，实跑 `notes-archive` 断言第 4 行 `Archived:`、活文档入链更新、冻结件零改动；为 `notes-audit-probe --for-diff` 补 `tests/checks/notes-audit-cli.test.ts` 用例；
     - 同步压薄 `commands.md` 并双向登记、刷新 `checks/INDEX.generated.md`，跑 `pnpm verify` 确认 `script-triggers`/`script-index`/`command-refs`/`doc-budget`/`face-boundaries` 全绿。
   - **W4-S2（Skill 瘦身 + Kickoff/反口号）**：
     - 瘦身目标 skill（`close-out-definition ≤ 6,500B`）并补齐精简子代理 kickoff 与反口号条款；
     - 立刻跑 `pnpm verify && pnpm test -- tests/repo/docs/ tests/tools/window-contract.spec.ts` 验证全部 7 项通用守卫与 3 处特定正文硬断言零破损。
   - **W4-S3（自治前置 + prototype 接口 + `reports/goals/`）**：
     - 等量压缩并更新 `policy.md`、`dev-loop.md`、`runtime.md`；
     - 跑 `pnpm verify && pnpm test -- tests/repo/structure/runtime-layout.spec.ts` 确认 5% headroom、350 字单行墙与 `RUNTIME_SLOTS` 零报错。
3. **收口验证与独立盲审（§P5）**：
   - 全跑 `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet`；
   - 派无历史上下文只读独立子代理跑 `interrogate` 实跑破壁盲审（重点实测新 CLI `--help` / 未知 flag / `--dry-run`、沙盒真实归档闭环、以及文档瘦身是否误删强制红线），至 `BLOCKER = 0`。
4. **Stop-the-Line 拉停条件**：
   - 任一受预算管文档触及 `headroom < 5%` 或超限（严禁直接调高 cap 敷衍）、新脚本绕过 `exitOnUnknownFlags` 或违反 `face-boundaries`、或 `notes-archive` 误触 `notes/archived/` 冻结件正文 → 立刻停步修净或整片回滚。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 3+1 确定性脚本杠杆 | `pnpm test -- tests/tools/backlog-liveness.spec.ts tests/tools/notes-audit.spec.ts tests/checks/notes-audit-cli.test.ts tests/repo/structure/face-boundaries.spec.ts` | 沙盒执行 `backlog-close` 产出的归档卡/索引/research 过 `backlogLivenessProblems` 零错；`notes-archive` 改活入链不改冻结件；`--for-diff` 返回准确 Note 与 `rejected/`；全部新 CLI 未知旗标 fail-closed 且 `--dry-run` 零写盘 | 归档后门禁报红、误改冻结件、`--dry-run` 写盘或未知旗标 exit 0 → 红 |
| 维护面 5 门与 `commands.md` | `pnpm verify --only script-triggers && pnpm verify --only script-index && pnpm verify --only command-refs && pnpm verify --only doc-budget` | 新脚本符合前 8 行头注、`INDEX.generated.md` 新鲜、`package.json` 与 `commands.md` 双向对齐且 `commands.md ≤ 6,272B` | 头注缺漏、索引过期、命令漏登或 `commands.md` 超预算 → 红 |
| Skill 瘦身与文档硬断言 | `pnpm verify && pnpm test -- tests/repo/docs/ tests/tools/window-contract.spec.ts tests/repo/structure/runtime-layout.spec.ts` | `close-out-definition ≤ 6,500B`；`vendor-pin` / `nav-count-claims` / `window-contract` / `live-pointer-paths` / `runtime-layout` 全绿；`policy.md` 与 `dev-loop.md` 满足 5% headroom 与 350 字单行墙 | 误删硬断言、超预算/低 headroom 或出现未登记 `runtime/goals/` 字面量 → 红 |
| 全仓验证与覆盖率 | `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet` | 全量类型、lint、重复检测、单测与覆盖率棘轮全绿（且 `MAX_GATES = 58`、`MAX_PROBES = 6` 未破） | 任意回归或覆盖率低于基线 → 红 |

## 落地证据

- **交付提交链**：`823aeff9`（W4-S1 3+1 维护杠杆与 `commands.md`/`INDEX.generated.md` 对齐）→ `c0a7e375`（W4-S2 Skill 去官僚瘦身 + Kickoff Bar + 反口号审计）→ `605b1530`（W4-S3 Earn Trust / stop-the-line / §P7 登记 / `reports/goals/` 与 `prune-runtime.ts` C 档对齐）→ `2d2b8098` / `813710cf` / `c553223a` / `2c6d5b94`（三轮独立盲审 BLOCKER 与 WARNING 全部清零）。
- **独立盲审（§P5）**：三轮无历史只读子代理实跑破壁盲查（`c2692552` → `5052ac11` → `06a332f8`），终审 `BLOCKER=0` 且 3 条 WARNING 同步修净并补回归测试。
- **验证面**：`pnpm verify`（58/58 PASS，`MAX_GATES=58`、`MAX_PROBES=6`、`vendor/dsh` 零字节改动）、`pnpm notes:audit --strict`、`pnpm typecheck`、`pnpm lint`（0 violations）、`pnpm dup`（0 clones）、`pnpm test:checks`、`pnpm test`、`pnpm coverage:ratchet` 与 `pnpm smoke:surface` 全绿。
- **收尾 Note**：[2026-12-26-maintenance-levers-and-skill-anti-bureaucracy.md](../../../notes/implemented/process/2026-12-26-maintenance-levers-and-skill-anti-bureaucracy.md)（已挂回 [docs/policy.md](../../../docs/policy.md)）。

## 关闭条件

Slice W4-S1 至 W4-S3 全部独立提交、经无历史上下文只读独立子代理 `interrogate` 盲审至 `BLOCKER = 0`，上表命令实跑全绿并在 `notes/implemented/process/` 落成带 `Owns`/`Pin` 的决定 Note 后，翻 `可关闭：是` 同变更归档进 `_archive/settled_issues/`。
