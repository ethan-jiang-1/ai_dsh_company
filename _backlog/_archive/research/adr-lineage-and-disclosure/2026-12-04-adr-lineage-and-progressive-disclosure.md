---
topic: 本仓 docs/decisions.md、notes/、docs/contracts/ 与 _backlog/ 的 ADR 脉络、历史否决考古与渐进式披露一手盘点诊断
intent: 以当前 HEAD 实测数据与历史档案考古，查清本仓 ADR 断点、纯归档 D 号、虚绿依赖、活面漂移，并挖出首批 5 篇真实 notes/rejected/ 历史示范件与边界反例
---

# 本仓 ADR 脉络、历史否决考古与渐进式披露一手盘点诊断

> **研究定位（2026-12-04）**：本报告基于当前 HEAD 源码、73 道门禁、全部 370 篇 Note、78 行 `docs/decisions.md`、13 份 `docs/contracts/*.md`、166 张归档问题卡、44 个归档研究题、历史搁置池与 `git log`，以及只读上游 `vendor/dsh/`（`dsh-v0.2.1-rc.5` @ `b830ec950f`）实测与考古生成；架构吸收与四切片落地方案见 [本仓 DSH 原生 SSOT 全面落地蓝图](2026-12-04-dsh-native-ssot-decision-architecture.md)，可执行实施票见问题卡 [2026-12-04-adr-lineage-dsh-native-ssot.md](../../settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)。

---

## 1. 核心诊断（Executive Summary）

本仓在 2026-11-14（[D36](../../../../docs/decisions.md#d36) 决策台账双表纯路由化）与 2026-11-30（[D79](../../../../docs/decisions.md#d79) `notes/` 全量对齐 DSH 双轴封存 + [三边机制](../../../../notes/implemented/process/2026-11-30-notes-owner-anchored-edges.md) + [三问准入](../../../../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md)）已打下极好的格式与机械地基：**122/122 篇活跃 `implemented` Note 均具备 `## 备选方案` 与完整的 `Owns`/`Pin`/`Supersedes` 三边，且无 `deadPaths` 与验证收据污染**。

但从“冷启动 Coding Agent 或人类维护者如何查清某子系统**选了什么、为何不选别的、什么条件能推翻**”的 ADR 视角全盘核查，本仓仍存在**七重结构性缺口**：

1. **`notes/rejected/` 全仓 git 史上长期为 0 篇，高价值历史否决全部沉死在归档层或散文里**。
   - 全仓 **370 篇 Note（2.50 MB）**中：`implemented` 122 篇（884.1 KB）、`proposed` 0 篇、**`rejected` 0 篇**、`archived` 248 篇（1,616.7 KB，占 **67.0%**）。
   - 核查 `git log -- notes/rejected/` 与 166 张归档卡：`notes/rejected/` 从未落过一篇真实否决件（`去向=rejected` 为 **0**）。实盘考古已挖出 **5 篇极高复犯诱惑力的真实历史否决案**（Redis 写作锁、分身运行时自改 skill、DSH 账号/权限层、`worker-workflow` 真模型 no-go、集中生成式 `INDEX.md`/平行 ADR 目录），目前要么被封进 `notes/archived/`（含 1 篇被错标成 `implemented` 塞进 `archived/simplification/` 的 `worker-workflow-no-go`），要么只剩合同里一句孤零零的散文。
2. **`docs/decisions.md` 72 行平铺混排，且 25 / 72 条现行 D 号（34.7%）在台账里“零活载体链接”**。
   - [docs/decisions.md](../../../../docs/decisions.md) 现已 **18,993 B**（72 现行 + 6 已退役，`D1–D80`），全领域混排在单一长表内（[ledger-routing.mjs](../../../../checks/gates/ledger-routing.mjs) 当前硬禁 `###` 三级标题）。
   - 更尖锐的是：72 条活跃 D 号中，**27 条（37.5%）唯一关联的 Note 已封入 `notes/archived/`**，其中 **25 条在 `决定的家` 列里连一条活合同/活门禁/活 Note 链接都没有**（仅指向冻结快照 `../notes/archived/...`），而现行 `ledger-routing.mjs` 只查文件存在、不拦“纯冻结链接”，与 [notes/archived/AGENTS.md](../../../../notes/archived/AGENTS.md)“归档不是现行权威”直接冲突。
3. **近半数活跃 `implemented` Note 对 `docs/` 隐身，且 5 篇核心 Note 唯靠 `_backlog/issues/README.md` 摘要墙虚绿吊命**。
   - 122 篇 `implemented` Note 中，仅 **32 篇（26.2%）**被 `docs/decisions.md` 链接、仅 **63 篇（51.6%）**被 `docs/` 任意文件链接；**59 篇（48.4%）在全部 `docs/` 中零入链**。
   - 其中 **48 篇 `architecture`/`feature` 核心 Note** 中，有 **20 篇（41.7%）在全部 `docs/` 零入链、29 篇（60.4%）在 `docs/contracts/` 与顶层合同零入链**（包括完整的 **8 篇委派/座位架构集群**在 [delegation.md](../../../../docs/contracts/delegation.md) 零入链，[data-model.md](../../../../docs/contracts/data-model.md) 对 `notes/` 零链接，[cultivation.md](../../../../docs/contracts/cultivation.md) 与 [multi-human.md](../../../../docs/contracts/multi-human.md) 对活跃 `implemented/` 零链接）。
   - 在 [notes-supersession.mjs](../../../../checks/gates/notes-supersession.mjs) 的 `orphansAnyDoc === 0` 绿灯下，隐藏着 **5 篇仅靠 `_backlog/issues/README.md`（37.8 KB 历史摘要墙）唯一入链存活的脆弱 Note**（`fuzz-bounded-differential-guards`、`hero-headline-brand-customization`、`notes-tree-and-carrier-gates`、`test-asset-naming`、`client-static-guards-and-contract-sweep`）以及 25 篇仅靠 note→note 互链的 Note；一旦清理 `issues/README.md` 归档摘要，即刻重演 2026-12-03 清理 `bugs/README.md` 后的孤儿雪崩。
4. **仓根缺少 `.rgignore`，默认全文检索混入 67% 冻结归档噪音**。
   - 上游 [vendor/dsh/.rgignore](../../../../vendor/dsh/.rgignore) 在仓根屏蔽 `/.agents/notes/archived/`；本仓无 `.rgignore`，常规 `rg` 每次扫描 `notes/` 都把 248 篇冻结历史混在结果里。
5. **本仓独有的强武器 `pnpm notes:for <path>` 既藏在地下，又漏扫 `rejected/` 且 70% 归档噪音压过主 owner**。
   - 全仓活跃主入口（根 `AGENTS.md`、`docs/README.md`、`docs/decisions.md`、`dev-loop.md`、`repo-handoff.md`、`_backlog/AGENTS.md`）零处提及 `pnpm notes:for <path>`。
   - 实跑 `pnpm notes:for packages/company-pack/src/client/index.ts` 返回 17 篇，其中 **12 篇（70.6%）是 `notes/archived/` 冻结噪音**，真正 `Owns: packages/company-pack/src/client/index.ts` 的主 owner 反而被压在第 3 位；且 [notes-audit-probe.mjs](../../../../probes/analyze/notes-audit-probe.mjs) 硬编码只读 `implemented/` + `archived/`，**完全盲视 `notes/rejected/` 与 `notes/proposed/`**，也不会顺着合同页出链反查挂靠的 `rejected/`。
6. **活文档已出现 4 处关于 `notes/` 生命周期的现成漂移与自相矛盾**。
   - [docs/README.md:53](../../../../docs/README.md) 仍写 `notes/archived/（冻结否决与 receipts/ 历史收据）`（D79 后收据已迁 `snapshots/receipts/`，`archived/` 只收已交付历史）；
   - [docs/policy.md:17](../../../../docs/policy.md) 仍写 `被推翻/过时的研究稿在 notes/rejected/`（与 [notes/rejected/AGENTS.md:8](../../../../notes/rejected/AGENTS.md) 直接冲突）；
   - [docs/guides/release-runbook.md:9](../../../../docs/guides/release-runbook.md) 将语义分诊指到 `notes/README §五`（实际 §五 是文件格式，长期维护在 §九、归档删除在 §三）；
   - [tools/lib/core/markdown-links.mjs:32](../../../../tools/lib/core/markdown-links.mjs#L32) 注释仍写 `Active implemented/postmortem Notes ARE sources (no rejected/ dir)`（代码实际已扫描 `notes/rejected/`）。
7. **`_backlog/` 推敲、关闭与收尾流程缺前置 ADR 找法、负知识吐出与 `rejected/` 复活核销闭环**。
   - [backlog-liveness.mjs](../../../../checks/lib/backlog-liveness.mjs) 只对 `毕业：做` 检查 `去向=note`，对 `不做`/`消化`/`以后做` 与 `去向=rejected` 零文件解析校验；
   - `_backlog/issues/README.md` 模板、`requirements-elicitation.md`、`requirements-synthesis.md`、`issue-to-note.md`、`notes/AGENTS.md` 与 `.agents/skills/{agent-note-definition,notes-consistency-audit,close-out-definition}/SKILL.md` 均未串联「三步找法 + 四出口负知识吐出 + 复活核销」。

---

## 2. 制度考古与三方对照（`vendor/dsh` × 兄弟仓 × 本仓）

### 2.1 上游 `vendor/dsh`（`dsh-v0.2.1-rc.5` @ `b830ec950f`）原生机制核验

一手核读本仓子模块内 [vendor/dsh/.rgignore](../../../../vendor/dsh/.rgignore)、[vendor/dsh/.agents/notes/README.md](../../../../vendor/dsh/.agents/notes/README.md)、[vendor/dsh/docs/subsystems/agent-team.md](../../../../vendor/dsh/docs/subsystems/agent-team.md) 及 4 篇核心过程 Note（`2026-07-19-remove-generated-agent-note-index.md`、`2026-06-20-agent-note-classification.md`、`2026-07-04-doc-tiers-and-budgets.md`、`2026-07-26-frozen-agent-note-archive.md`），确认上游在 1,270 篇 Note 规模下稳定运行的 5 条核心原则：

1. **Agent Notes 是唯一 ADR 正本**（无 `docs/decisions.md`）；`docs/` 只写现在时合同、架构与防御红线。
2. **渐进式披露靠「现行文档原地直链 owning Note」**（例如 `agent-team.md` 首段直链 owning Note），不建中央大表。
3. **亲手删除生成式 Note 索引、明确否决文件内分类头**（路径 `{lifecycle}/{class}/` 即唯一分类元数据）。
4. **预算只锁易堆砌的常驻入口，生长型参考面不设总字节死顶**。
5. **基础边界、持久化/wire 语义、安全规则、复发设计诱惑与未解重引入条件不论年龄与字数永留活跃树 + 仓根 `.rgignore` 屏蔽 `archived/`**。

### 2.2 兄弟仓 `ai_dsh_deep_research` 与本仓的完整对照（决定吸纳与适配边界）

| 维度 | 兄弟仓 `ai_dsh_deep_research` | 本仓 `ai_dsh_company` 实况 | 吸纳 / 适配策略 |
|---|---|---|---|
| **核心 SSOT 三层架构** | 合同挂链 + `notes/` 唯一正本 + `decisions.md` 6 域宪法短锚 | 同构，且 122 篇 `implemented` 已带 `Owns`/`Pin`/`Supersedes` 三边 | **全盘吸纳**三层边界，并将三边 + `pnpm notes:for` 融为本仓第一方抓手 |
| **默认检索屏蔽归档** | 新增仓根 `.rgignore` 屏蔽 `/notes/archived/` | 仓根无 `.rgignore` | **全盘吸纳**，并入 `gitignore-shape` 守卫（`.rgignore` 已被 `SURFACE_RULES` 的 `.*` 覆盖） |
| **`docs/decisions.md` 门禁** | 拆 `decisions-now.test.mjs` 20 KB 总字节死顶、支持多域表、保留活载体校验 | `ledger-routing.mjs` 已无总字节顶，但硬禁 `###` 且**漏查“至少 1 条非冻结活载体”**（导致 25 条现行 D 号纯链 `archived/`） | 改造 `ledger-routing.mjs` 支持 6 域 `###` 子表 **并补齐非冻结活载体硬门禁**，清偿 25 条纯归档 D 号 |
| **门禁总数与并门政策** | 扩 `c-notes.mjs` + `docs-consistency.test.mjs` | [gate-wiring.mjs](../../../../checks/gates/gate-wiring.mjs) 硬封顶 `73/74`（[policy §P2](../../../../docs/policy.md#p2-门禁准入原语垄断与资产封顶2026-09-28-立2026-11-14-升格) 强制并入既有 owner） | **零新增门禁（保持 73/74）**：规则并入 `notes-supersession`、`ledger-routing`、`gitignore-shape`、`backlog-liveness` + `tests/checks/` |
| **文档预算与专属门禁** | 有 `archived-note-pointers.json` 摩擦；仅 `docs/README.md` 剩 34 B | 无归档指针摩擦；但有 **`doc-budget` 5% headroom + >20% 反向棘轮**、**`doc-taxonomy` 禁 `docs/` 链 `_backlog/`**、**`nav-count-claims` 禁导航写篇数/计数** | 全程严守三门禁：紧约束文件先压冗余零提额；25 条纯归档 D 号活载体只链 `docs/`/`notes/`/`checks/`/`.agents/`（绝不链 `_backlog/`）；导航与找法文案绝不写死篇数 |
| **`notes/rejected/` 存量** | 现存 10 篇（含 `workflow/D45` 脱节案例） | **0 篇冷启动**，但历史档案中埋着多篇极高价值真实否决案 | **从本仓历史挖出 5 篇首批示范护栏**（见 §4），让真树机制首次实跑非空闭环 |
| **`_backlog/` 与技能体系** | `issue-to-note.md` 无三问；技能为 `reviewing-a-delivery`/`archiving-a-note` | 已有「五道门 + 三问准入 + bug 默认不产 Note」；技能为 `agent-note-definition`/`notes-consistency-audit`/`close-out-definition` | 将「四出口负知识吐出」无缝融进三问体系，扩展 `backlog-liveness` 验 `去向=rejected`，校准本仓三份技能 |

---

## 3. 本仓全盘定量实测（2026-12-04 HEAD）

### 3.1 `notes/` 规模与 `docs/` 可达性矩阵

全仓 **370 篇（2,500.8 KB）**：`implemented` 122 篇（884.1 KB，122/122 有 `## 备选方案` 与三边）、`proposed` 0 篇、`rejected` 0 篇、`archived` 248 篇（1,616.7 KB）。`pnpm notes:audit` 报死路径 0、收据候选 0、`## 验证` 收据 0、取代缺回链 0。

| `class` | 活跃总篇数 | 在 `docs/contracts/` 或顶层合同有入链 | 在 `docs/decisions.md` 有入链 | 在任意 `docs/` 有入链 | **在全部 `docs/` 零入链** |
|---|---:|---:|---:|---:|---:|
| `architecture` | 30 | 12 (40.0%) | 8 (26.7%) | 15 (50.0%) | **15 (50.0%)** |
| `feature` | 18 | 7 (38.9%) | 3 (16.7%) | 13 (72.2%) | **5 (27.8%)** |
| `process` | 43 | 6 (14.0%) | 16 (37.2%) | 27 (62.8%) | **16 (37.2%)** |
| `testing` | 18 | 1 (5.6%) | 5 (27.8%) | 6 (33.3%) | **12 (66.7%)** |
| `bug-fix` | 11 | 1 (9.1%) | 0 (0.0%) | 2 (18.2%) | **9 (81.8%)** |
| `simplification` | 2 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | **2 (100.0%)** |
| **合计** | **122** | **27 (22.1%)** | **32 (26.2%)** | **63 (51.6%)** | **59 (48.4%)** |

> **虚绿脆弱清单（5 篇唯靠 `_backlog/issues/README.md` 唯一入链存活）**：
> `architecture/2026-11-23-fuzz-bounded-differential-guards.md`、`feature/2026-12-03-hero-headline-brand-customization.md`、`process/2026-11-14-notes-tree-and-carrier-gates.md`、`testing/2026-11-13-test-asset-naming.md`、`testing/2026-11-23-client-static-guards-and-contract-sweep.md`。
> 另两篇旗舰负向护栏 `simplification/2026-11-02-remove-trajectory-terminal-ui.md`、`simplification/2026-11-29-retire-claude-compat-symlinks.md` 与 `process/2026-12-01-no-shell-product-surface.md`、`process/2026-11-10-materiality-and-trace-decision.md`、`process/2026-11-30-notes-owner-anchored-edges.md` 在全部 `docs/` 中均零入链。

### 3.2 `docs/decisions.md` 结构解剖与 25 条零活载体 D 号清单

- **规模**：18,993 B，78 行（72 现行 + 6 已退役，覆盖 `D1–D80`，均摊 244 B/行）；锚点列 1,370 B、一句话列 8,069 B、家列 6,797 B（URL 路径占 5,050 B）。
- **外部引用冷热分化**：规范锚点 `decisions.md#dN` 27 处，裸文本 `D1..D80` 1,599 处（极度集中于 `D1–D9/D13/D25/D28/D31/D32/D34` 等跨切面宪法短码，单次波次/清理 D 号几乎不被跨面引用）。
- **25 条在 `docs/decisions.md` 零活载体链接的现行 D 号**（仅指向 `../notes/archived/...`，不含已有活链的 `D23+D24` 与 `D43`）：
  `D15, D20, D22, D25, D27, D28, D31, D32, D33, D37, D39, D40, D41, D42, D44, D46, D47, D51, D57, D58, D70, D72, D75, D76, D77`。
- **10 条零 Note 链接的现行 D 号**：`D10, D12, D13, D16, D17, D18, D26, D29, D30, D34`（均指向活合同/指南/README，其中 `D10` 与 `D34` 的负向边界将在本轮获活 `rejected/` 或合同挂链加固）。

### 3.3 `docs/contracts/` 与顶层合同的 Note 挂链与预算余量

| 合同文件 | 现行 / 可用上限（余量） | 链 `implemented/` | 链 `archived/` | 链 `rejected/` | 核心缺口 |
|---|---|---:|---:|---:|---|
| [docs/architecture.md](../../../../docs/architecture.md) | 7,569 / 8,025 B（余 456 B） | 5 | 0 | 0 | 缺 v3 入口、内部英文 canonical 指针 |
| [docs/policy.md](../../../../docs/policy.md) | 14,428 / 14,470 B（**余 42 B**） | 1 | 0 | 1（门牌） | 第 17 行误定义 `rejected/`；缺 `materiality-and-trace-decision`、`no-shell` |
| [docs/testing.md](../../../../docs/testing.md) | 10,373 / 10,579 B（余 206 B） | 1 | 3 | 0 | 缺 `test-asset-naming`、`client-static-guards`、`eval-wave1/2` 活链 |
| [docs/contracts/client-ui.md](../../../../docs/contracts/client-ui.md) | 5,787 / 6,323 B（余 536 B） | 5 | 0 | 0 | 缺 `bilingual-company`、`hero-headline`、`cross-session-pending-approvals`、`remove-trajectory-terminal-ui` |
| [docs/contracts/content-charter.md](../../../../docs/contracts/content-charter.md) | 6,308 / 6,566 B（余 258 B） | 3 | 0 | 0 | 缺 `generic-specific-separation`、`delivery-mode-axis`、`prd-headings-definition`、两篇 product-type |
| [docs/contracts/cultivation.md](../../../../docs/contracts/cultivation.md) | 6,921 / 7,660 B（余 739 B） | **0** | 3 | 0 | 仅链归档；第 51 行自改 skill 否决缺 `rejected/`；缺 `diagnosable-failure` |
| [docs/contracts/data-model.md](../../../../docs/contracts/data-model.md) | 5,321 / 5,958 B（余 637 B） | **0** | **0** | 0 | **全篇零 Note 链接**；缺 `company-file-read-state`、`startup-settings`、Redis 锁否决 |
| [docs/contracts/delegation.md](../../../../docs/contracts/delegation.md) | 11,619 / 11,916 B（余 297 B） | 6 | 0 | 0 | **8 篇委派/座位架构 Note 集群全漏** + `worker-workflow` no-go 否决 |
| [docs/contracts/demo.md](../../../../docs/contracts/demo.md) | 3,426 / 3,891 B（余 465 B） | 2 | 0 | 0 | 良好 |
| [docs/contracts/host-and-lib.md](../../../../docs/contracts/host-and-lib.md) | 5,439 / 5,472 B（**余 33 B**） | 2 | 0 | 0 | 缺 `command-slug-boundary`、`shape-layer`、`src-tests-dir-alignment`、`fuzz-bounded`、`delivery-check-v2` |
| [docs/contracts/multi-human.md](../../../../docs/contracts/multi-human.md) | 6,908 / 7,417 B（余 509 B） | **0** | 2 | 0 | 仅链归档；缺 Redis 锁否决与 DSH 账号/权限层否决两篇 `rejected/` 挂链 |
| [docs/contracts/presets.md](../../../../docs/contracts/presets.md) | 15,110 / 15,321 B（余 211 B） | 4 | 0 | 0 | 缺 `producer-verifier`、`sa-sqa-method-packs`、`wiki-knowledge-map`、`no-shell`、`session-search-unmounted`、`worker-workflow` 否决 |
| [docs/contracts/profile.md](../../../../docs/contracts/profile.md) | 7,568 / 7,904 B（余 336 B） | 4 | 0 | 0 | 缺 `plugin-as-product-v3`、`startup-settings`、`remove-trajectory-terminal-ui` |
| [docs/contracts/release.md](../../../../docs/contracts/release.md) | 13,995 / 14,105 B（**余 110 B**） | 1 | 1 | 0 | 承接 D27/D42/D46/D54/D55 边界，预算极紧 |
| [docs/contracts/repo-hygiene.md](../../../../docs/contracts/repo-hygiene.md) | 5,916 / 6,201 B（余 285 B） | 1 | 1 | 0 | 缺 `retire-claude-compat-symlinks` 与 `.rgignore` 仓根约定 |
| [docs/contracts/runtime.md](../../../../docs/contracts/runtime.md) | 5,676 / 5,958 B（余 282 B） | 1 | 0 | 0 | 良好 |

---

## 4. `notes/rejected/` 历史考古：首批 5 篇真实示范件与三类边界反例

通扫 `_backlog/_archive/{settled_issues,suspended_issues,research,legacy}/`、`notes/archived/`、`docs/` 与 `git log`，按 [notes/rejected/AGENTS.md](../../../../notes/rejected/AGENTS.md) 门槛（明确否决 + 今天仍是可信且有诱惑力的错路 + 未由活跃 `implemented` Note 完整承载 + 原论证沉入归档黑洞或仅剩一句散文），挖出 **5 篇首批历史示范护栏**（文件名日期均取首提日，已获用户确认方向）：

| # | 拟建路径（相对 `notes/rejected/`） | 历史一手出处 | 一行否决裁决与防复犯价值 | 挂靠活合同 |
|---|---|---|---|---|
| 1 | `architecture/2026-09-29-redis-writing-collab-locks.md` | `_backlog/_archive/settled_issues/2026-09-29-writing-collab-locks-redis.md` + `notes/archived/architecture/2026-10-03-redis-r0-native-collab.md` | **架构诱惑型**：否决引入 Redis（SET NX EX 锁 + Streams）做多角色写作协作——把唯一事实源劈成两半、属上游两连否的 TTL 租约家族、外部写者仍绕过；原案 E1/E2 实测与 R2/R3 重启条件已沉入冻结层 | `multi-human.md` · `data-model.md` |
| 2 | `feature/2026-09-24-runtime-self-modifying-skills.md` | `notes/archived/feature/2026-09-24-twin-cultivation.md` + `_backlog/_archive/settled_issues/2026-10-13-agent-cultivation.md`（方案 D）+ [docs/contracts/cultivation.md:51](../../../../docs/contracts/cultivation.md) | **安全/归属红线型**：否决分身运行时直接改写 pack/方法层 skill 或自动自评升级——绕过人审污染共享技能、沙箱外被拒、自评不等于真改善；活合同目前只剩一句无锚点散文 | `cultivation.md` |
| 3 | `architecture/2026-09-26-dsh-user-account-and-permission-layer.md` | `notes/archived/feature/2026-09-26-multi-human-role-routing.md` + [docs/contracts/multi-human.md:8,62-64](../../../../docs/contracts/multi-human.md) | **架构边界红线型**：否决在 DSH 之上自造账号体系、权限模型、client/server 多服务或客户端身份过滤层——DSH 为单操作者设计、审批路由键是 `agent` 而非“人”，插件层硬造是假安全 | `multi-human.md` |
| 4 | `feature/2026-11-09-worker-workflow-profile.md` | `notes/archived/simplification/2026-11-09-worker-workflow-no-go.md` + `_backlog/_archive/settled_issues/2026-11-09-presets-delegation-architecture.md` | **真模型实证 no-go 型**：否决发布 `worker-workflow` 子档——真模型 P-K 实测及强化 persona 后仍多次正确挂 preset 却直接回文本不跑 workflow；原件当时被错放 `implemented` 后封入 `archived/simplification/`，活面完全隐身 | `delegation.md` · `presets.md` |
| 5 | `process/2026-10-04-parallel-adr-dir-and-generated-note-index.md` | `_backlog/_archive/settled_issues/2026-10-04-doc-snr-cleanup-audit.md`（D34）+ [docs/AGENTS.md](../../../../docs/AGENTS.md) §负知识 + 本轮 2026-12-04 架构裁决 | **治理/文档诱惑型**：否决集中生成式 `INDEX.md`、Note 文件内 `Domain:` 自定义头与平行 `docs/decisions/<domain>.md` 目录——正面违背 `vendor/dsh` 原生 SSOT 并在合同与 `notes/` 间造第三层同步债 | `docs/AGENTS.md` · `docs/decisions.md` |

### 三类“刻意不进 `notes/rejected/`”的边界校准反例

| 反例类别 | 本仓真实案例 | 正确归宿（为何不放 `notes/rejected/`） |
|---|---|---|
| **已落地的移除/禁用决定** | [session-search-unmounted](../../../../notes/implemented/architecture/2026-12-01-session-search-unmounted.md)（D53）、[no-shell-product-surface](../../../../notes/implemented/process/2026-12-01-no-shell-product-surface.md)、[remove-trajectory-terminal-ui](../../../../notes/implemented/simplification/2026-11-02-remove-trajectory-terminal-ui.md) | 留 **`notes/implemented/`**（改变了生产代码/配置，有活 `Owns`/`Pin` 守卫，挂回对应合同页即可） |
| **已被活跃 `implemented` Note 完整承载的同题备选** | Wiki 上向量 RAG / 一页一 skill（[wiki Note](../../../../notes/implemented/feature/2026-11-12-wiki-knowledge-map-landing.md)）；preset YAML 生成器（[delegation-model Note](../../../../notes/implemented/architecture/2026-11-09-presets-delegation-model.md) §10）；backlog 加 `落地中`/`待审`（[five-gates Note](../../../../notes/implemented/process/2026-11-02-backlog-five-gates.md)） | 留主 owner Note 的 **`## 备选方案`**，不拆第二份文件破坏 SSOT |
| **已被翻案或前提已消失的旧否决** | 2026-11-13 否决 `class` 子目录（`_backlog/_archive/research/dsh-notes-flow-borrow/README.md`，已被 D79 翻案）；2026-10-09 否决批量清 120 条旧死指针（`_backlog/_archive/settled_issues/2026-10-09-stale-pointer-cleanup.md`，活区已清零） | **淘汰不入库**（过时或已翻案的否决按 DSH 规则退出） |

---

## 5. 渐进式披露与防误选工作流的五个断点

1. **断点 1（`decisions.md` 72 行平铺 + 25 条纯归档行）**：跨领域流水账无法按子系统扫读，且超过三分之一现行 D 号仅链冻结快照。
2. **断点 2（29/48 篇 `architecture`/`feature` 核心 Note 脱离合同页）**：读完 `delegation.md`、`data-model.md`、`client-ui.md`、`host-and-lib.md`、`presets.md` 仍看不见该域最核心的架构理由与移除禁区。
3. **断点 3（无 `.rgignore` + `notes:for` 70% 归档噪音且漏 `rejected/`）**：默认 `rg` 混入 248 篇归档；`pnpm notes:for <path>` 同样被 12/17 篇归档压过主 owner 且盲视 `rejected/`。
4. **断点 4（全仓入口说法不一 + 4 处活面漂移）**：根 `AGENTS.md` 未教 ADR 找法与 `notes:for`；[docs/README.md:17](../../../../docs/README.md) 漏合同挂链与 `rejected/`、第 53 行仍留旧口径；[docs/policy.md:17](../../../../docs/policy.md) 误定义 `rejected/`；[docs/guides/release-runbook.md:9](../../../../docs/guides/release-runbook.md) 错指 `notes/README §五`；[docs/AGENTS.md:26](../../../../docs/AGENTS.md) 未明示合同页应挂靠短指针。
5. **断点 5（`_backlog/` 与收尾缺负知识吐出与复活核销闭环）**：`_backlog/issues/README.md` 无 ADR 核对提示，[_backlog/methods/requirements-elicitation.md](../../../methods/requirements-elicitation.md) 与 [_backlog/methods/requirements-synthesis.md](../../../methods/requirements-synthesis.md) 未绑定三步找法与 `rejected/` 重启条件，`issue-to-note.md` 缺四出口负知识吐出，`backlog-liveness` 不验 `去向=rejected`，[notes/AGENTS.md](../../../../notes/AGENTS.md) 与 [close-out-definition](../../../../.agents/skills/close-out-definition/SKILL.md) 缺 `rejected/` 复活核销检查。

---

## 6. 附录：34 篇待挂回活文档的核心 `implemented` Note 归属全表

（覆盖全部 29 篇未挂合同的 `architecture`/`feature` Note + 3 篇负向护栏 + 2 篇唯靠 `_backlog/issues/README.md` 吊命的 `process`/`testing` Note）：

| 目标活合同 / 顶层文档 | 待补挂的核心活跃 Note（相对 `notes/implemented/`） |
|---|---|
| `docs/architecture.md` | `architecture/2026-11-01-plugin-as-product-v3-native-entry.md`、`architecture/2026-11-12-internal-english-canonical.md` |
| `docs/contracts/delegation.md` | `architecture/2026-11-09-delegation-surface-single-source.md`、`2026-11-09-presets-delegation-model.md`、`2026-11-10-capability-surface-enforcement.md`、`2026-11-11-capability-seat-single-source.md`、`2026-11-11-delegation-contract-truth.md`、`2026-11-11-delegation-policy-capability-scoped.md`、`2026-11-11-seat-matrix-team-collaboration.md`、`2026-11-11-seat-spawn-depth.md`（8 篇委派/座位集群） |
| `docs/contracts/content-charter.md` | `architecture/2026-11-09-generic-specific-separation.md`、`architecture/2026-11-11-delivery-mode-axis.md`、`architecture/2026-11-13-prd-headings-definition.md`、`feature/2026-11-10-business-software-product-type.md`、`feature/2026-11-10-motion-product-type.md` |
| `docs/contracts/presets.md` | `feature/2026-11-10-producer-verifier-quality-loop.md`、`feature/2026-11-10-sa-sqa-method-packs.md`、`feature/2026-11-12-wiki-knowledge-map-landing.md`、`process/2026-12-01-no-shell-product-surface.md`、`architecture/2026-12-01-session-search-unmounted.md` |
| `docs/contracts/client-ui.md` | `feature/2026-11-12-bilingual-company.md`、`feature/2026-11-21-cross-session-pending-approvals.md`、`feature/2026-12-03-hero-headline-brand-customization.md`、`simplification/2026-11-02-remove-trajectory-terminal-ui.md`、`testing/2026-11-23-client-static-guards-and-contract-sweep.md` |
| `docs/contracts/host-and-lib.md` | `architecture/2026-11-10-command-slug-boundary.md`、`architecture/2026-11-14-shape-layer-and-structure-semantics.md`、`architecture/2026-11-15-src-tests-dir-alignment.md`、`architecture/2026-11-23-fuzz-bounded-differential-guards.md`、`feature/2026-11-11-delivery-check-v2.md` |
| `docs/contracts/data-model.md` | `architecture/2026-11-20-company-file-read-state.md`、`feature/2026-11-12-startup-settings.md` |
| `docs/contracts/cultivation.md` | `feature/2026-11-21-diagnosable-failure-and-scope.md` |
| `docs/contracts/profile.md` | 同步挂 `architecture/2026-11-01-plugin-as-product-v3-native-entry.md`、`feature/2026-11-12-startup-settings.md`、`simplification/2026-11-02-remove-trajectory-terminal-ui.md` |
| `docs/contracts/repo-hygiene.md` | `simplification/2026-11-29-retire-claude-compat-symlinks.md` |
| `docs/policy.md` | `process/2026-11-10-materiality-and-trace-decision.md`（其 `Owns` 即 `docs/policy.md` §P1-B） |
| `docs/testing.md` | `testing/2026-11-13-test-asset-naming.md`（§1.1 `naming-contract` 依据） |
| `notes/README.md` | `process/2026-11-14-notes-tree-and-carrier-gates.md`（§七 `notes-tree` 依据） |
