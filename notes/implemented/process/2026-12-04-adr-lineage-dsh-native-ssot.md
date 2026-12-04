# Agent Note: ADR 脉络与渐进式披露回归 vendor/dsh 原生 SSOT（活跃 rejected 护栏、.rgignore 与 notes:for 升级）

Status: implemented

> Owns: `notes/rejected/AGENTS.md`
> Pin: `tests/checks/adr-lookup-consistency.test.mjs`
> Supersedes: 无

> （2026-12-04）；关联问题卡 = [`2026-12-04-adr-lineage-dsh-native-ssot.md`](../../../_backlog/_archive/settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)；研究依据 = [`adr-lineage-and-disclosure`](../../../_backlog/_archive/research/adr-lineage-and-disclosure/README.md)；现行载体 = [`docs/AGENTS.md`](../../../docs/AGENTS.md)、[`notes/AGENTS.md`](../../../notes/AGENTS.md)、[`notes/rejected/AGENTS.md`](../../rejected/AGENTS.md)。
> **部分已被取代（2026-12-04）**：本文中“保留单页 6 域决策台账与 `ledger-routing` 门禁”的折中部分已由 [2026-12-04-retire-decision-ledger-one-home.md](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役取代（原决策台账与门禁已整块删除，[decision-ledger-unification](../../archived/process/2026-11-14-decision-ledger-unification.md) 已归档封存）；其余四项核心机制（`.rgignore`、活跃 `notes/rejected/` 护栏与 `notes-supersession` 对称入链、`pnpm notes:for` 升级、`_backlog` 四出口负知识吐出闭环）仍完全现行。

## 问题

尽管本仓已完成双轴 `notes/` 对齐 DSH（[对齐 Note](2026-11-30-dsh-agent-note-alignment.md) + [三边机制](2026-11-30-notes-owner-anchored-edges.md) + [三问准入](2026-11-30-backlog-note-handoff-boundary.md)），从“冷启动维护者或 Coding Agent 如何快速查清某子系统选了什么、为何不选别的、什么条件能推翻”的视角看，仍存在多重结构断点：

1. `notes/rejected/` 长期为空，高复犯风险的历史真实否决（Redis 写作锁、分身运行时自改 skill、DSH 账号权限层、`worker-workflow` no-go、集中生成式 `INDEX.md`/平行 ADR 目录）全部沉死在冻结 `notes/archived/` 或合同散文中，且活面已滋生 4 处生命周期语义漂移；
2. 原决策台账全域平铺混排，且超过三分之一的现行条目仅指向冻结快照 `notes/archived/`（该台账后续已由 [retire-decision-ledger-one-home](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役）；
3. 近半数活跃 `implemented` Note 对 `docs/` 隐身（含多个核心架构集群与唯靠 `_backlog/issues/README.md` 归档简介存活的脆弱 Note）；
4. 仓根缺少 `.rgignore` 屏蔽 `notes/archived/`，常规全文检索被历史快照淹没；
5. 本仓独有的 `pnpm notes:for <path>` 在主入口零曝光，且实跑漏扫 `notes/rejected/` 与 `proposed/`、混出大量冻结归档噪音压过 `Owns` 主 owner；
6. `_backlog/` 推敲与 `issue-to-note.md` 缺少四出口负知识吐出检视，`backlog-liveness` 不校验 `去向=rejected` 的真实文件落点；
7. `notes/AGENTS.md` 与三份核心完成定义技能缺少 `rejected/` 复活核销检查。

## 决定

完整吸纳上游 `vendor/dsh` 原生 SSOT 哲学，融合本仓三边点查与既有门禁体系（严守 `gate-wiring` `MAX_GATES` 棘轮，零新增独立门禁文件）：

1. **两层唯一事实源（SSOT）与合同挂链**：
   - 现行 `docs/contracts/*.md` 与顶层 `docs/{architecture,policy,testing}.md` 承载现行语义，原地以极短相对链接挂靠本域核心 `notes/implemented/` 与**全部活跃 `notes/rejected/` 禁区**（绝不复述推理正文）；本轮将未挂链的 core Note 全部挂回活合同/文档，并清零 4 处文档与注释漂移。
   - `notes/` 为唯一 ADR 正本；仓根新增 `.rgignore` 默认屏蔽 `/notes/archived/`（并入 `gitignore-shape` 守卫），常规检索直达活跃树。
   - 原先暂留的 6 域决策台账已由 [retire-decision-ledger-one-home](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役，不再维护第三本集中路由表。
2. **激活 `notes/rejected/` 示范护栏与双向入链闭环**：
   - 从真实历史证据落盘首批历史否决示范件（Redis 写作锁、分身运行时自改 skill、DSH 账号权限层、`worker-workflow` no-go、集中索引/平行 ADR/集中台账），冻结 `notes/archived/` 原件零改动，全部挂回所属活合同；
   - 在 `tools/lib/session/notes-audit.mjs` 与 `checks/gates/notes-supersession.mjs` 同源新增 `rejectedOrphansDocs` 硬判据（`noteLinks` 改走 `mdast` 屏蔽行内反引号伪链接并兼容带 title/引用式链接；`statusMismatch` 复用 `agent-note-tree.mjs` 单一真源 `AGENT_NOTE_STATUS_GRAMMAR` 覆盖 `implemented`/`rejected`/`proposed`；`summary.receipts` 仅扫 `implemented`）：任一活跃 `notes/rejected/` 必须在活 `docs/**/*.md` 有 ≥1 条入链（仅自身/其它 Note/`_backlog/` 均不算）；删除旧 `rejected/` 而活合同未摘链由 `md-links` 咬红。
3. **升级 `pnpm notes:for <path>` 与全仓统一 ADR 找法**：
   - `probes/analyze/notes-audit-probe.mjs` 纳入 `notes/rejected/` 与 `notes/proposed/`；`pnpm notes:for <path>` 默认仅查活跃树（历史考古显式加 `--archived`），支持文件与目录双态合同出链反查、目录前缀引用匹配、`#anchor` 与 `:行号` 剥离及非法/根路径防护，按 `Owns` 精确 → `Owns` 前缀 → `rejected/` 护栏 → 合同出链反查 → 活跃引用五档分层排序（不做广域目录反推单文件误命中）；`pnpm notes:audit --strict` 同步拦截孤儿 `rejected` 与三态状态行错位。
   - 根 `AGENTS.md`、`docs/{README,AGENTS}.md`、`docs/guides/{dev-loop,repo-handoff}.md`、`docs/contracts/repo-hygiene.md`、`docs/reference/commands.md`、`_backlog/AGENTS.md`、`notes/{AGENTS,README,rejected/AGENTS}.md` 统一声明 ADR 找法（合同挂链 + `pnpm notes:for` → `notes/rejected/` 目录树 + `.rgignore` 默认活跃检索）。
4. **`_backlog/` 四出口负知识吐出与 `rejected/` 复活核销闭环**：
   - `checks/lib/backlog-liveness.mjs` 自 `opened ≥ 2026-12-04` 起前向校验任意归档问题卡（`不做`/`消化`/`以后做`/`做`）的非空去向必落封闭集，声明 `去向=rejected` 时必须以 Markdown 链接指向真实的 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md`（汇总卡头全部 `去向` 行防状态行镜像遮蔽）；
   - `_backlog/{README,issues/README}.md`、`_backlog/methods/{README,requirements-elicitation,requirements-synthesis,issue-to-note}.md`、`.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md` 及上游 owner Note（[handoff-boundary](2026-11-30-backlog-note-handoff-boundary.md)、[governance](2026-10-30-notes-consistency-governance.md)）同步补齐四出口吐出检视、三类不入 `rejected/` 边界反例、上游强留活红线与全量/局部复活核销协议。

## 备选方案

- **新建平行分域 ADR 目录 + Note 文件内 `Domain:` 头 + 生成式 `INDEX.md`**：正面违背 `vendor/dsh` 既定 no-index / 路径双轴裁决与本仓 SSOT，会在合同层与 `notes/` 间造出第三本高同步税账本、击穿 `doc-taxonomy` 顶层与深度约束。已单独落盘为否决护栏 [parallel-adr-dir-and-generated-note-index](../../rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)。
- **保留单页 6 域决策台账**：本轮初次落地时出于保守兼容考量暂留，但后续复审证实活区锚点仅 18 处且单调膨胀违背 one home per fact，已于同日由 [retire-decision-ledger-one-home](../simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役。
- **为 `.rgignore` / `rejected/` 入链新建独立门禁文件**：会逼近或突破 `gate-wiring` 的 `MAX_GATES` 棘轮且分散职责；将规则分别并入既有 owner 门禁（`gitignore-shape`、`notes-supersession`、`backlog-liveness`），找法防回归由 `tests/checks/adr-lookup-consistency.test.mjs` 承接。
- **把已交付移除型 Note（如 `session-search-unmounted`、`no-shell-product-surface`）搬进 `notes/rejected/`**：它们改变了生产代码/配置且拥有活 `Owns`/`Pin` 守卫，正宗归宿仍是 `notes/implemented/`（挂回对应合同页即可被发现）。

## 后果

- **买到**：冷启动维护者与 Coding Agent 从任意核心入口出发 ≤2 跳即可拿到任一子系统的现行合同、核心正反 ADR 理由与 `pnpm notes:for` 精准主 owner；默认 `rg` 与 `notes:for` 彻底摆脱冻结归档噪音；`notes/rejected/` 具备首批示范件与前/后双门禁闭环（`backlog-liveness` + `notes-supersession` + `md-links`）。
- **付出与边界**：新增活跃 `notes/rejected/` 必须同 diff 挂入至少一份活 `docs/` 文档，并在合同预算（`doc-budget` 5% headroom）与 `nav-count-claims` 禁计数约束下保持极短指针；旧归档卡（`opened < 2026-12-04`）按生效日豁免 `去向=rejected` 解析校验，不回写冻结历史；原有 `notes/archived/` 封存正文保持零改动。
- **已核未覆盖面**：本轮全为文档、门禁、只读审计探针与 keyless 回归改动，未触碰 `packages/company-pack/src/` 运行时与 `presets/` 模型可见面；keyless 入口车道已通过，未执行需真 LLM API Key 的真模型行为评估或人工浏览器观察窗目视核验。

## 验证

- **`.rgignore` 屏蔽与守卫**：`checks/gates/gitignore-shape.mjs` + `tests/checks/gates-negative.test.mjs`；红形态 = 删 `.rgignore`、删 `/notes/archived/` 行或加 `!/notes/archived/` 取消屏蔽时 `gitignore-shape` 报红。
- **活跃 `rejected/` 活 `docs/` 入链闭环**：`checks/gates/notes-supersession.mjs` + `tests/checks/notes-supersession.test.mjs` + `tests/checks/gate-mutation.test.mjs` + `tests/tools/notes-audit.spec.ts`；红形态 = 活跃 `rejected/` 仅自身/其它 Note/`_backlog/` 或行内反引号假链接入链时 `notes-supersession` 报 `孤儿 rejected Note`，删除 `rejected/` 而活合同未摘链时 `md-links` 报断链。
- **`pnpm notes:for` / `notes:audit` CLI 行为**：`tests/checks/notes-audit-cli.test.mjs`；红形态 = 默认混入 `archived/`、漏扫 `rejected/`、`Owns` 未置顶、合同出链未反查、目录查询漏 `rejected`、广域目录噪音误命中或 `--for "/"` 退化命中时 CLI 单测失败。
- **全仓 ADR 找法与脆弱 Note 脱敏守卫**：`tests/checks/adr-lookup-consistency.test.mjs`；红形态 = 删去任一核心入口 `pnpm notes:for` / `notes/rejected/` / `.rgignore` 指针或核心 Note 脱离活文档时测试失败。
- **归档卡 `去向=rejected` 前向校验**：`checks/lib/backlog-liveness.mjs` + `tests/tools/backlog-liveness.spec.ts` + `tests/checks/gate-mutation.test.mjs`；红形态 = `opened ≥ 2026-12-04` 的归档卡声明 `去向=rejected` 但无链/自链/错目录/目标不存在时 `backlog-liveness` 判红，生效日前历史卡豁免。
- **全仓综合门禁与测试**：`pnpm verify` + `pnpm test:checks` + `pnpm test` + `pnpm typecheck` + `pnpm lint` + `pnpm dup`（严守 `vendor/dsh/` 零改动与 `gate-wiring` 门禁总数封顶）。
