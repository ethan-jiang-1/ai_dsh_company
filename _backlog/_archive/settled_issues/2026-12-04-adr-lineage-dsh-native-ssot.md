---
status: 已结
opened: 2026-12-04
---

# 推敲：ADR 脉络、全仓统一找法与防漂移闭环（兼容 `vendor/dsh` 原生 SSOT 与本仓三边体系）

> 立卡：2026-12-04 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 两轮无历史上下文独立只读盲审 APPROVE（首轮 6 条 Blocker + 3 条 Suggestion 全部清零，二轮 0 Blocker）
>
> **结论/去向**：note — [ADR 原生 SSOT Note](../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)

**问题与期望结果：** 尽管本仓已完成 [D36](../../../docs/decisions.md#d36)（纯路由台账）与 [D79](../../../docs/decisions.md#d79)（双轴 Note + 三边机制），当前 ADR「选了什么 + 为何不选别的 + 什么条件能推翻」的长期脉络仍存在七重结构断点：① `notes/rejected/` 全仓 git 史上长期为 **0 篇**（166 张已结卡中 `去向=rejected` 为 0），5 篇极具复犯诱惑力的历史真实否决全部沉死在 `notes/archived/` 或合同散文中，且活面已出现 4 处语义漂移（[docs/README.md:53](../../../docs/README.md)、[docs/policy.md:17](../../../docs/policy.md)、[docs/guides/release-runbook.md:9](../../../docs/guides/release-runbook.md)、[tools/lib/core/markdown-links.mjs:32](../../../tools/lib/core/markdown-links.mjs#L32)）；② [docs/decisions.md](../../../docs/decisions.md)（18,993 B，72 现行 + 6 退役）按时间平铺混排，且 **25/72（34.7%）现行 D 号在 `决定的家` 列里零活载体链接**（仅指冻结层 `notes/archived/`），[ledger-routing.mjs](../../../checks/gates/ledger-routing.mjs) 既硬禁 `###` 分域又不拦纯冻结链接；③ **59/122（48.4%）`implemented` Note 在全部 `docs/` 零入链**（含 29/48 篇 `architecture`/`feature` 核心 Note 未挂回合同页、5 篇唯靠 `_backlog/issues/README.md` 37.8 KB 归档摘要墙虚绿吊命）；④ 仓根缺 `.rgignore` 屏蔽 248 篇（67.0%）`notes/archived/`，全仓入口缺统一的 **ADR 标准找法协议**；⑤ 本仓独有的强武器 `pnpm notes:for <path>` 既藏在地下（主入口零提及），实跑还漏扫 `notes/rejected/` 且返回 70% 归档噪音压过 `Owns` 主 owner；⑥ [_backlog/methods/issue-to-note.md](../../methods/issue-to-note.md) 缺四出口负知识吐出闭环，[checks/lib/backlog-liveness.mjs](../../../checks/lib/backlog-liveness.mjs) 对 `不做`/`消化`/`以后做` 与 `去向=rejected` 零校验；⑦ `notes/AGENTS.md` 与三份核心技能缺 `rejected/` 复活核销检查。期望在不破坏 SSOT、完全兼容 `vendor/dsh` 原生哲学、严守 `73/74` 门禁封顶、`doc-budget` 5% headroom、`doc-taxonomy` 禁链 `_backlog/` 与 `nav-count-claims` 禁计数的前提下，完整吸纳兄弟仓 `ai_dsh_deep_research` 的 DSH 原生 SSOT 架构并全面融合本仓特殊机制，分四切片一次治本。

**当前情况：** 本仓一手全盘源码/73 门禁/370 篇 Note 盘点、上游 `vendor/dsh`（`b830ec950f`）核验、5 篇历史 `notes/rejected/` 示范件深度考古（已获用户确认方向）、全部 25 条纯归档 D 号合规活载体映射、34 篇待挂合同核心 Note 归属全表，以及四切片防雷实施蓝图均已定稿——完整材料见调研题 [adr-lineage-and-disclosure](../research/adr-lineage-and-disclosure/README.md)：[一手诊断与历史否决考古报告](../research/adr-lineage-and-disclosure/2026-12-04-adr-lineage-and-progressive-disclosure.md) 与 [全面落地蓝图](../research/adr-lineage-and-disclosure/2026-12-04-dsh-native-ssot-decision-architecture.md)。

**未决问题：** 无未决项（用户已批准按 Slice 1 → Slice 4 落地并全部结项）。

**下一步：** 已结项归档（Slice 1–4 落地、实现 Note 交付、两轮独立只读子代理盲审 APPROVE 0 blocker，本卡与调研题 `adr-lineage-and-disclosure/` 同变更归档）。

---

## 范围与排除项

### 在本卡范围内

- **Slice 1（地基与首批 `rejected/` 闭环）**：仓根 `.rgignore`（屏蔽 `/notes/archived/`）+ [gitignore-shape.mjs](../../../checks/gates/gitignore-shape.mjs) 守卫；[notes-audit.mjs](../../../tools/lib/session/notes-audit.mjs) + [notes-supersession.mjs](../../../checks/gates/notes-supersession.mjs) 同源实现活跃 `notes/rejected/` 强制活 `docs/` 入链；清理 `tools/lib/core/markdown-links.mjs:32` 过时注释；落地 **5 篇历史真实 `notes/rejected/` 示范护栏**并挂回对应活合同；升级 [probes/analyze/notes-audit-probe.mjs](../../../probes/analyze/notes-audit-probe.mjs)（`rejected/`/`proposed/` 覆盖、`notes:for` 默认仅活跃 + 合同出链反查 + `Owns` 置顶 + `--archived` 开关）。
- **Slice 2（`decisions.md` 6 域宪法化与纯归档 D 号清偿）**：重构 [ledger-routing.mjs](../../../checks/gates/ledger-routing.mjs) 支持 `## 现行决定` 下 `### <领域>` 多表汇总 + 强制每行现行 D 号 ≥1 条非冻结活载体链接（更新 `ledger-routing.test.mjs` 与 `gate-mutation.test.mjs`）；原位 6 域重排 `docs/decisions.md`、页首载明 ADR 找法与新 D 号严准入、为 25 条纯归档 D 号补附 `doc-taxonomy` 合规活载体；[_backlog/triggers.md](../../triggers.md) 登记 `>32 KB`（~100 条宪法 D 号）分域拆分触发。
- **Slice 3（全仓入口统一找法、活面纠偏、34 篇核心 Note 挂链与防回归守卫）**：修正 `docs/README.md:53`、`docs/policy.md:17`、`docs/guides/release-runbook.md:9` 漂移；将 34 篇核心活跃 `implemented` Note（29 篇 `architecture`/`feature` + 3 篇负向护栏 + 2 篇唯靠 `issues/README` 吊命 Note）挂回所属活合同/文档（严守 `doc-budget` 5% headroom 与 `nav-count-claims`，紧约束文件先压冗余零提额）；核验 11 条核心归档 D 号边界在活合同表达清晰；同步更新根 `AGENTS.md`、`docs/README.md`、`docs/AGENTS.md`、`docs/guides/{dev-loop,repo-handoff}.md`、`docs/contracts/repo-hygiene.md`、`docs/reference/commands.md`、`_backlog/AGENTS.md`、`notes/{AGENTS,README,rejected/AGENTS}.md`；在 `tests/checks/` 落地全仓 ADR 找法与 `.rgignore` 防回归守卫。
- **Slice 4（`_backlog/` 负知识吐出闭环、`backlog-liveness` 升级、技能校准与毕业）**：扩展 [checks/lib/backlog-liveness.mjs](../../../checks/lib/backlog-liveness.mjs) 前向校验 `opened ≥ 2026-12-04` 归档卡 `去向=rejected` 必须解析到 `notes/rejected/` 真实文件（补 `tests/tools/backlog-liveness.spec.ts`）；升级 `_backlog/issues/README.md` 与 `_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md`；校准 `.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md`；冷启动 ≤2 跳走查 + P5 独立盲审 + 毕业 Note 与归档。

### 排除项（本卡不做）

- 不改 `vendor/dsh/` 任何字节（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不修改任何 `notes/archived/` 封印件（`notes-archive-seal` append-only 铁律；5 篇首批 `rejected/` 仅引用冻结件作历史出处，不改动冻结件本身）；
- **不新建**平行 `docs/decisions/<domain>.md` 目录、**不引入** Note 文件内 `Domain:` 自定义头、**不新建**生成式 `INDEX.md`；
- **不新增**第 74/75 道门禁（严守 `gate-wiring` `MAX_GATES = 74` 与 `policy §P2` 并门原则，保持 `73/74`）；
- 本轮不批量重写已归档卡（`backlog-liveness` `去向=rejected` 校验按 `opened ≥ 2026-12-04` 前向生效），也不批量删剪 `_backlog/issues/README.md` 历史归档摘要墙（Slice 3 挂链完成后 5 篇脆弱 Note 已脱离对该摘要墙的依赖）。

---

## 已知与未决

### 已核验的真实机制事实、上游基线与全量防雷约束

1. **上游 `vendor/dsh` 原生基线**（`dsh-v0.2.1-rc.5` @ `b830ec950f`，只读权威）：
   - `vendor/dsh/.agents/notes/` 是唯一 ADR 正本，现行文档原地直链 owning Note；删除生成式 Note 索引（`2026-07-19`）、否决文件内分类标签（`2026-06-20`）、预算只锁常驻入口（`2026-07-04`）；核心负知识/基础边界不论年龄永留活跃树 + [vendor/dsh/.rgignore](../../../vendor/dsh/.rgignore) 屏蔽归档（`2026-07-26`）。
2. **本仓全部关联门禁耦合已提前排雷**：
   - `SURFACE_RULES`（[tools/lib/core/asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs)）：仓根 `.*` 已归 `verify`（`.rgignore` 零未分类风险），`notes/**` 已归 `verify`（`notes/rejected/**` 零未分类风险）；
   - `doc-taxonomy`（[checks/gates/doc-taxonomy.mjs](../../../checks/gates/doc-taxonomy.mjs)）：严禁 `docs/` 链向 `_backlog/`——25 条纯归档 D 号的活载体映射已逐条核验全部落入 `docs/` / `notes/` / `checks/` / `.agents/`；
   - `doc-budget`（[checks/gates/doc-budget.mjs](../../../checks/gates/doc-budget.mjs)）：`docs/`（除 `reference/`）强制 5% headroom + >20% 反向棘轮，紧约束文件（`policy.md` 余 42 B、`host-and-lib.md` 余 33 B、`release.md` 余 110 B、`dev-loop.md` 余 148 B）须先压冗余再挂短指针，不盲提额；
   - `nav-count-claims`（[checks/gates/nav-count-claims.mjs](../../../checks/gates/nav-count-claims.mjs)）：严禁在 `AGENTS.md` 与 `docs/**` 出现「`（N 篇）`」「`notes/... N 篇`」等库存篇数，改写找法文案一律用“目录树 / 清单 = 目录本身”；
   - `md-links`（[checks/gates/md-links.mjs](../../../checks/gates/md-links.mjs)）：扫描 `notes/rejected/` 相对链接，且 `.md` 文件仅认标题锚点、不认 `#L<num>`；`bare-path` 刻意不扫 `notes/rejected/`（兼容否决提案里提及未构建的假设路径）；
   - `command-refs`（[checks/gates/command-refs.mjs](../../../checks/gates/command-refs.mjs)）：`pnpm notes:for` 与 `pnpm notes:audit` 已在 `package.json` 与 `docs/reference/commands.md` 双向登记，在入口文档与技能中引用天然合规。

### 首批 5 篇历史 `notes/rejected/` 示范清单（已在蓝图 §2.3 逐篇定规格）

1. `notes/rejected/architecture/<2026-09-29-redis-writing-collab-locks>.md` → 挂 `docs/contracts/multi-human.md`、`docs/contracts/data-model.md`；
2. `notes/rejected/feature/<2026-09-24-runtime-self-modifying-skills>.md` → 挂 `docs/contracts/cultivation.md`；
3. `notes/rejected/architecture/<2026-09-26-dsh-user-account-and-permission-layer>.md` → 挂 `docs/contracts/multi-human.md`；
4. `notes/rejected/feature/<2026-11-09-worker-workflow-profile>.md` → 挂 `docs/contracts/delegation.md`、`docs/contracts/presets.md`；
5. `notes/rejected/process/<2026-10-04-parallel-adr-dir-and-generated-note-index>.md` → 挂 `docs/AGENTS.md`、`docs/decisions.md`。

---

## 方案与取舍

### 核心架构定案（完整吸纳 DSH 原生 SSOT + 融合本仓三边点查）

1. **三层唯一家**：`docs/contracts/*`（及顶层合同）承载现行语义 + 原地挂靠本域核心 `implemented/` 与全部活跃 `rejected/` 极短指针；`notes/` 为唯一 ADR 正本；`docs/decisions.md` 降维为按 6 域分节的跨切面宪法短锚（新决策默认不再发 D 号，且现行 D 号每行必带 ≥1 条非冻结活载体）。
2. **全仓统一「ADR 标准找法协议」**：① 读受影响域合同页看本域核心 `implemented/` 与全部 `rejected/` 禁区 + 改具体文件跑 **`pnpm notes:for <path>`**（默认仅活跃、`Owns` 置顶、含 `rejected/` 与合同出链反查）；② 扫 `docs/decisions.md` 对应领域小节 + 扫 `notes/rejected/` 目录树；③ 默认范围搜活跃 `notes/`（仓根 `.rgignore` 屏蔽 `/notes/archived/`，历史考古才显式查 `notes/archived/` 或 `pnpm notes:for <path> --archived`）。
3. **负知识吐出与复活核销闭环**：`issue-to-note.md` 在既有「三问准入 + bug 默认不产 Note」基础上嵌入四出口（`不做` / `消化` / `以后做` / `做` 伴生否决）负知识吐出检视并划清三类不入 `rejected/` 边界反例；`notes/AGENTS.md` 与 `close-out-definition` 补齐 `rejected/` 复活核销闭环（满足重启条件落地时，全量复活吸收理由并删旧 `rejected/` 同步摘合同链，局部复活收窄范围并互链）。

### 取舍记录

- **否决平行 `docs/decisions/<domain>.md` + `Domain:` 头 + 生成式 `INDEX.md`**：正面违背 `vendor/dsh` 原生裁决与 SSOT，产生三方同步债；仅以 `>32 KB`（~100 条宪法 D 号）作 `_backlog/triggers.md` 拆分重议触发。
- **否决删除 `docs/decisions.md`**：破坏 27 处 `#dN` 锚点引用与 1,599 处 `D#` 简称沟通锚点。
- **否决新增第 74/75 道门禁**：遵守 `policy §P2` 与 `MAX_GATES = 74` 棘轮，5 处机械判据全部并入既有 owner 门禁（保持 `73/74`）。
- **否决把已交付移除型 Note（如 `session-search-unmounted`、`no-shell`）搬进 `notes/rejected/`**：它们改变了 shipped 代码/配置且有活 `Owns`/`Pin`，正宗归属是 `notes/implemented/`（挂回对应合同页即可）。

---

## 判据形状

五处机械判据全部落入既有 owner（零影子逻辑，门禁总数保持 `73/74`）：

1. **`notes-supersession` 对称覆盖 `notes/rejected/` 活 `docs/` 入链（`tools/lib/session/notes-audit.mjs` + `checks/gates/notes-supersession.mjs`）**
   - **权威事实**：`walkAgentNoteTree(root)` 返回的 `lifecycle === 'rejected'` 活跃文件集合 + `docs/**/*.md` 中的相对 Markdown 链接。
   - **读取方**：`pnpm verify` 的 `notes-supersession` 门禁与 `pnpm notes:audit`（同源调用 `notes-audit.mjs`，零第二套实现）。
   - **坏输入**：任一活跃 `notes/rejected/<class>/*.md` 在 `docs/**/*.md` 中入链数为 `0`（仅自身出链、仅另一篇 Note、仅 `_backlog/` 均不算）→ **红**；删除 `rejected/` 文件而活 `docs/` 未摘链 → `md-links` 判 **红**（双向闭环）。
   - **旧形态**：原门禁仅查 `lifecycle === 'implemented'`；对称扩展 `rejected` 后，盘上 0 篇时不假红且通过语如实印出 `rejected ×N`，首批 5 篇落地后真树实跑 `rejected ×5`。
   - **反证**：`tests/checks/notes-supersession.test.mjs` 五态临时树测试 + `gate-mutation.test.mjs` 删分支漏过负控 + 真树未挂合同前红 → 挂合同后绿。

2. **`ledger-routing` 支持 6 域 `###` 子表 + 强制现行 D 号非冻结活载体（`checks/gates/ledger-routing.mjs`）**
   - **权威事实**：`docs/decisions.md` 的 `## 现行决定`（允许其下多个 `### <领域>` 子节各含一张三列表）与 `## 已退役` 表 + 链接目标路径。
   - **读取方**：`ledgerRoutingProblems(root)`（`pnpm verify` 的 `ledger-routing` 门禁）。
   - **坏输入**：`####` 四级标题 / `## 现行决定` 外出现 `###` / 空域节或表内空行 / 列数 ≠ 3 或漏尾竖线 / 缺 `<a id="dN"></a>DN` 锚点 / 子表内逆序 / 跨全表重号或 `D1..Dmax` 断档 / 表外散文超 10 行或单格超 100 字 / 现行表含 `~~` 或退役词 / **现行表行所有文件链接均落在 `notes/archived/`（零活载体）** / 目标不存在或 `#dN` 悬空 → 全 **红**。
   - **旧形态**：原门禁硬禁一切 `depth >= 3` 且放行纯 `notes/archived/` 链接；一次性替换，不留双轨豁免。
   - **反证**：`tests/checks/ledger-routing.test.mjs` 覆盖多域基线 + 全部坏输入 + 仅链 `notes/archived/` 判红 + `gate-mutation.test.mjs` 第 8 节变异查杀 + 真树修 25 条前先红后绿。

3. **`.rgignore` 屏蔽 `/notes/archived/` 守卫（`checks/gates/gitignore-shape.mjs`）**
   - **权威事实**：仓根 `.rgignore` 文件内容。
   - **读取方**：`pnpm verify` 的 `gitignore-shape` 门禁。
   - **坏输入**：`.rgignore` 缺失或不含 `^/notes/archived/$` → **红**。
   - **旧形态**：无 `.rgignore` 守卫；并入 `gitignore-shape` 同门管理仓根忽略文件形状。
   - **反证**：`tests/checks/gates-negative.test.mjs` 临时树缺失 `.rgignore` / 删 `/notes/archived/` 行 → 红；补全 → 绿。

4. **归档卡 `去向=rejected` 真实落点解析（`checks/lib/backlog-liveness.mjs`）**
   - **权威事实**：`_backlog/_archive/settled_issues/` 下 `opened ≥ 2026-12-04` 且卡顶声明 `去向=rejected` 的任意归档卡（覆盖 `不做`/`消化`/`以后做`/`做`）+ 目标文件存在性。
   - **读取方**：`backlogLivenessProblems(backlogRoot)`（`pnpm verify` 的 `backlog-liveness` 门禁）。
   - **坏输入**：`去向=rejected` 行无 Markdown 链接、写 inline code、链回卡自己、或链接未解析到 `notes/rejected/<class>/*.md` 真实文件 → **红**。
   - **旧形态**：原逻辑仅检查 `毕业：做` 且仅解析 `去向=note`；前向扩到 `去向=rejected`（旧卡按 `opened` 生效日豁免）。
   - **反证**：`tests/tools/backlog-liveness.spec.ts` 覆盖 `不做`/`消化` 卡 + `去向=rejected` 四态（无链/自链/错目录/合法 `notes/rejected/` 链接）。

5. **`notes:for` 行为与全仓 ADR 找法回归守卫（`tests/checks/notes-audit-cli.test.mjs` + `tests/checks/` 找法守卫）**
   - **权威事实**：`probes/analyze/notes-audit-probe.mjs` CLI 输出 + 仓根 `.rgignore`、`AGENTS.md`、`docs/README.md`、`docs/decisions.md`、`_backlog/AGENTS.md`、`notes/AGENTS.md`。
   - **读取方**：`pnpm test:checks`（秒级 keyless）。
   - **坏输入**：`notes:for` 漏扫 `rejected/`、默认混出 `archived/`、未将 `Owns` 精确命中置顶、或未反查合同页出链的 `rejected/`；或任一核心入口删丢 ADR / `notes/rejected/` / `notes:for` 指针 → **红**。
   - **旧形态**：无全仓找法防回归用例；`notes:for` 漏 `rejected/` 且混出归档噪音。
   - **反证**：临时树与负例注入先红后绿。

---

## 事实与读者

- 事实（新增/修改）：仓根 `.rgignore`、首批 5 篇历史 `notes/rejected/` 示范护栏、6 域 + 活载体 `docs/decisions.md`、34 篇核心 Note 合同挂链、`notes:for` 默认活跃与排序算法、5 处既有门禁扩展、全仓入口 ADR 找法协议与 `issue-to-note` 负知识吐出闭环。
- 唯一入口：现行合同 = `docs/contracts/*.md` 与顶层合同；ADR 正本 = `notes/`；宪法短锚 = `docs/decisions.md`；按路径点查 = `pnpm notes:for <path>`；机械校验 = `pnpm verify` + `pnpm test:checks`。
- 读载体 / 写载体：维护者与 Coding Agent 经入口文档 / `rg` / `pnpm notes:for` 只读消费；写入受 `notes-tree` / `notes-format` / `notes-supersession` / `ledger-routing` / `gitignore-shape` / `backlog-liveness` / `doc-budget` / `doc-taxonomy` / `nav-count-claims` / `md-links` 同 diff 约束。
- 环境坏法：根/叶（`.rgignore` 须位于仓根；`notes:for` 须同时支持 `--root` 临时树与真实仓根）、生命周期（248 篇 `notes/archived/` 零改动，`notes-archive-seal` 强守）、来源（`docs/` 禁链 `_backlog/`，`doc-taxonomy` 强守；导航面禁写篇数，`nav-count-claims` 强守）。

---

## 验收标准

| 切片 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| **S1** | `set -o pipefail && rg --files notes/ && node tests/checks/notes-supersession.test.mjs && node tests/checks/notes-audit-cli.test.mjs && node tests/checks/gates-negative.test.mjs && pnpm verify` | 默认 `rg --files notes/` 仅含活跃树（零 `notes/archived/`）且显式 `rg --files notes/archived/` 可查；5 篇首批历史 `notes/rejected/` 示范件全部通过 `notes-tree`/`notes-format`/`md-links`/`notes-supersession`（`rejected ×5`）；`pnpm notes:for` 默认仅活跃、`Owns` 置顶、含 `rejected/` 与合同出链反查、`--archived` 可展开 | 删 `.rgignore` 或 `/notes/archived/` 行 → `gitignore-shape` 红；删任一 `rejected/` 的活 `docs/` 入链 → `notes-supersession` 红；`notes:for` 混入归档或漏 `rejected/` → CLI 测试红 |
| **S2** | `set -o pipefail && node tests/checks/ledger-routing.test.mjs && node tests/checks/gate-mutation.test.mjs && pnpm verify` | `docs/decisions.md` 原位按 6 域重排、页首含 ADR 找法与 D 号严准入、25 条原纯归档 D 号均具 `doc-taxonomy` 合规活载体、`D1–D80` 全部锚点零断裂；`_backlog/triggers.md` 已登记 `>32 KB` 拆分触发；`ledger-routing` 单测与 5+ 分支变异全绿 | 现行 D 号仅链 `notes/archived/` 或跨域重号/断档/出现 `####` → `ledger-routing` 红；误链 `_backlog/` → `doc-taxonomy` 红 |
| **S3** | `set -o pipefail && pnpm verify && pnpm test:checks` | `docs/README.md:53`、`docs/policy.md:17`、`docs/guides/release-runbook.md:9` 漂移清零；34 篇核心活跃 Note 全挂回所属活合同/文档（零 Note 唯靠 `_backlog/issues/README.md` 吊命）；11 条核心归档 D 号边界在活合同表达清晰；全仓入口含一致 ADR 找法且 `doc-budget`（含 5% headroom）与 `nav-count-claims` 全绿；新增全仓找法防回归测试全绿 | 删去任一核心入口 ADR/`notes/rejected/`/`notes:for` 指针 → 找法守卫红；合同超 5% headroom → `doc-budget` 红；导航误写库存篇数 → `nav-count-claims` 红 |
| **S4** | `set -o pipefail && npx vitest run tests/tools/backlog-liveness.spec.ts && pnpm verify && pnpm test:checks && pnpm test` | `backlog-liveness` 四态 `去向=rejected` 落点解析全绿；`_backlog/issues/README.md`、`_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md` 与 3 份核心技能全部同步；冷启动从任意入口 ≤2 跳可达任意子系统的正反 ADR 与 `notes:for`；门禁总数保持 `73/74` | 注入 `opened ≥ 2026-12-04` 且 `去向=rejected` 链向非 `notes/rejected/` 的归档卡 → `backlog-liveness` 红；新增第 75 道门禁 → `gate-wiring` 红 |

---

## 关闭条件

- 用户确认整卡方案并授予实施权限，本卡翻为 `待落地`（已满足）；
- Slice 1–4 全部按验收标准实跑全绿，并通过 [policy §P5](../../../docs/policy.md#p5-自主优先协议d29) 无历史上下文只读独立子代理盲审（两轮盲审 APPROVE，blocker = 0，已满足）；
- 交付实现 Note [2026-12-04-adr-lineage-dsh-native-ssot.md](../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)（带完整 `Owns`/`Pin`/`Supersedes` 三边，与 D36 / D79 / 三边 Note / 决策台账 Note 互链，已满足）；
- 先过盲审后同变更将本卡归档至 `_backlog/_archive/settled_issues/`、将调研题 [adr-lineage-and-disclosure](../research/adr-lineage-and-disclosure/README.md) 整目录归档至 `_backlog/_archive/research/` 并同步两边索引（已满足）。

---

## 落地证据

- 改了哪些系统面（路径）：
  - **Slice 1**：`.rgignore`、`checks/gates/gitignore-shape.mjs`、`tools/lib/session/notes-audit.mjs`、`checks/gates/notes-supersession.mjs`、`tools/lib/core/markdown-links.mjs`、`probes/analyze/notes-audit-probe.mjs`、5 篇首批 `notes/rejected/` 示范件（`architecture/2026-09-29-redis-writing-collab-locks.md`、`feature/2026-09-24-runtime-self-modifying-skills.md`、`architecture/2026-09-26-dsh-user-account-and-permission-layer.md`、`feature/2026-11-09-worker-workflow-profile.md`、`process/2026-10-04-parallel-adr-dir-and-generated-note-index.md`）、挂链合同（`docs/contracts/{multi-human,data-model,cultivation,delegation,presets}.md`、`docs/AGENTS.md`）、`tests/checks/{notes-supersession,notes-audit-cli,gates-negative,gate-mutation}.test.mjs`、`tests/tools/notes-audit.spec.ts`；
  - **Slice 2**：`checks/gates/ledger-routing.mjs`、`docs/decisions.md`（原位 6 域重排 + 25 条现行 D 号活载体补全）、`_backlog/triggers.md`、`tests/checks/{ledger-routing,gate-mutation}.test.mjs`；
  - **Slice 3**：清零 `docs/README.md:53`、`docs/policy.md:17`、`docs/guides/release-runbook.md:9` 漂移；全仓入口 ADR 找法与 34 篇核心活跃 Note 挂链（`AGENTS.md`、`docs/{README,AGENTS,architecture,policy,testing}.md`、`docs/contracts/{client-ui,content-charter,cultivation,data-model,delegation,host-and-lib,multi-human,presets,profile,repo-hygiene}.md`、`docs/guides/{dev-loop,repo-handoff,release-runbook}.md`、`docs/reference/commands.md`、`_backlog/AGENTS.md`、`notes/{AGENTS,README,rejected/AGENTS}.md`）；新增 `tests/checks/adr-lookup-consistency.test.mjs` 与刷新 `tests/CENSUS.generated.md`；
  - **Slice 4**：`checks/lib/backlog-liveness.mjs`、`checks/gates/backlog-liveness.mjs`、`tests/tools/backlog-liveness.spec.ts`、`_backlog/issues/README.md`、`_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md`、`.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md`；交付实现 Note `notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md` 并与 `notes/implemented/process/2026-11-14-decision-ledger-unification.md` 双向互链。
- 实跑命令与结果：
  - 红→绿反证：`gitignore-shape` 缺 `.rgignore` 真红→绿；5 篇 `notes/rejected/` 未挂合同时 `notes-supersession` 真红 5 处→挂链后 `PASS notes-supersession ×123 篇（…rejected ×5 活 docs 入链齐全）`；`ledger-routing` 升级后未修 `docs/decisions.md` 真红检出全部 25 条纯归档现行 D 号→重排补活载体后 `PASS ledger-routing（现行 ×72（6 域） + 已退役 ×6，D1–D80…）`；`backlog-liveness` `去向=rejected` 四态负例与变异查杀红→绿；
  - 全量验证：`pnpm verify`（`verify: ALL PASS`，73/74 门）、`pnpm test:checks`（`19 PASS / 0 FAIL`）、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm notes:audit --strict`、`pnpm smoke:fast`（4 条 ALL PASS）、`pnpm test`（307 文件全绿）均以 `set -o pipefail` 实跑通过。
