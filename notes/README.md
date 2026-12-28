# notes/ —— Agent Notes（本目录的分类 owner）

> 定位：本目录只装一件事——**一个决定的持久理由**。代码、测试与现行文档说不清的 why 与放弃的备选住这里；
> 现行事实住 [docs/](../docs/README.md) 与代码，本目录不是现在时手册。制度来源 = 钉住的
> [vendor Agent Notes](../vendor/dsh/.agents/notes/README.md)（2026-11-30 全量对齐，见[对齐 Note](./implemented/process/2026-11-30-dsh-agent-note-alignment.md)）；
> 写前门 = [AGENTS.md](AGENTS.md)；整理/删除/归档 = [notes-consistency-audit](../.agents/skills/notes-consistency-audit/SKILL.md)。

## 一、布局与命名

每篇 Note 的两根轴都编码在**路径**里：`{lifecycle}/{class}/yyyy-mm-dd-topic-title.md`。

- **lifecycle**（顶层目录）= 状态；状态变化 = 文件在目录间移动：
  - **`proposed/`** —— 已批、未建成或只部分建成；正文可以写未来时（方案、迁移步骤、未决问题）。
  - **`implemented/`** —— 已交付。正文用现在时说已交付事实，**随实际交付就地改新**（路径/符号/默认值；[implemented/AGENTS.md](implemented/AGENTS.md) · [currency](./implemented/process/2026-10-09-implemented-note-currency.md)）。
  - **`rejected/`** —— 考虑过并否掉。只在其理由还能阻止一个可信的、有诱惑力的错误时保留，否则整篇删除。
  - **`archived/`** —— 已冻结的历史决定。保留历史决定价值、但不太可能再指导新工作的**已交付** Note 移到这里；
    它是历史快照，不是现行权威（见 §三与 [archived/AGENTS.md](archived/AGENTS.md)）。
- **class**（二级目录）= 决定的种类，闭集见 §二；新增类 = 同时改门禁 `AGENT_NOTE_CLASSES` 与本表，属刻意行为。
- 文件名日期 = 该主题**首次提出**日（以 git 史为准），不是最近编辑日。
- 互引只用**相对 markdown 链接**（`[主题](../../implemented/architecture/2026-…-….md)`），不写裸文件名或编号——
  这样可机械校验，且文件在目录间移动后仍能修。
- **不建 `INDEX.md`**：活跃树本身就是清单，浏览两层目录或全文检索即可；集中索引重复路径元数据，并让无关改动争用同一个文件。

## 二、分类

| 类 | 收什么 |
|---|---|
| `feature` | 新的、用户或模型可见的能力。 |
| `bug-fix` | 修正缺陷，或补上复盘暴露出的缺口。 |
| `simplification` | 删代码、删行为或删表面，不新增能力。 |
| `architecture` | 关于**我们交付的源码**的结构决定：包如何关联、运行时词汇、服务 seam、持久化/协议/会话语义、生命周期。 |
| `process` | 源码**周边**的工具、政策与工作流：门禁、包管理、vendor、发布与 pin、CI、提交卫生。不改变运行时行为。 |
| `testing` | 测试基础设施与策略：harness、lane、夹具、快照、eval、覆盖率、探针资产。 |

分界线：**architecture 是我们交付的源码，process 是围着源码的工具与流程**。（`refactor` 故意缺席——
它与 `simplification` 重叠，后者的判别器「可观察行为变了吗」已经覆盖。）

## 三、归档与删除

**先判删除，再判归档。** 判据是语义的，不按字数、年龄或配额；成对样例与操作步骤 = [notes-consistency-audit](../.agents/skills/notes-consistency-audit/SKILL.md)。

- **直接删除（implemented）**：只记了小的 UI 调整或纯机械改动的 Note，连同入链一起删。本地 bug 修复、
  性能改动、新能力、实质行为或所有权决定**不因实现规模小**而合格。
- **归档（implemented）**：交付完整、理由不太可能再指导新工作，但仍有历史决定价值。
  以下任一项仍有用就**留在活跃树**：备选、所有权边界、负向保证、durable/wire 语义、安全规则、重引入条件。
- **proposed 永不归档**：不再值得做的提案 → `rejected/`（写真实原因）或删除。
- **rejected 只当护栏**：失败提案仍是可信的、有诱惑力的错误时保留，且**必须挂回所属活 `docs/` 合同页**（`notes-supersession` 强制）；满足重启条件落地时执行**复活核销**——全量复活 = 吸收理由进新 `implemented/` Note 并删旧 `rejected/` 同步摘合同链（`md-links` 兜底），局部复活 = 收窄旧 `rejected/` 范围并互链；过时或不再可信 → 整篇删除，历史归 git。
- 归档路径 = `archived/{class}/`（**没有** `archived/implemented/`）；归档变更只允许四件事：
  ① 移动完整文件；② 在 `Status: implemented` 下插同一行 `Archived: YYYY-MM-DD`；③ 用 `--write` 重记
  [manifest](archived/manifest.json)；④ 修或删**入链**（活跃散文里的引用）。**正文零改动**：不翻译、不重排、
  不更新事实、不修出链。
- 封存后永久冻结：不编辑、不移动、不翻译、不重排、不修、不删；`docs` 类门禁跳过 archived 源（含它们的出链）。
  活跃散文可以链进 archived 来**有意引用历史**；**永远不要检查或修复归档件的出链**——允许它们腐烂。
- **完整取代可合并删除**：新 owner 已吸收旧文**每一条**独有理由、备选、后果、必需验证与点名的未覆盖缺口，
  修完入链后，才可删旧文。**不得把 git 历史当 rationale 的唯一副本**——合并前先写进 owner。
  部分取代不合格：双方保留并互链，继续更新仍现行的事实。
- **功能移除的合并要过五道门**：只有该能力在**生产代码、配置、schema、durable/wire 格式、迁移与兼容行为**里
  都已不存在，没有任何现行文档把它写成可用，也没有测试把它当受支持行为时，才允许并入移除 Note 后删除。
  移除 owner 必须保留：原始动机、为什么不再值得、完整移除之外的备选、放弃的能力、重引入条件、
  「确认已清零」的验证。过时的实现清单与只验证被删行为的测试**不算**现行验证证据。
  删掉一种传输、一个默认值、一份实现或一种呈现 = 部分取代，不合格；仍存活的 durable 数据或兼容处理同样不合格。
- 删除、合并、归档都要同步修入链；`pnpm verify` 的 `notes-supersession` 与 `md-links` 会抓漏网。

## 四、何时写

- **同 diff 义务**：只有**代码、测试与现行文档说不清**的持久决定理由才写 Note；已有的 owner 改原地，不新建副本。
- 尚未实施的实质提案从 `proposed/` 起步；已经做出的决定直接进 `implemented/`。
- 机械或局部改动（含局部 UI 表现与交互）豁免。
- 一篇 Note **不能**被编辑成另一个决定：翻案 = 新 Note + 互链。
- implemented 的 Note 跟事实走是**义务**不是禁止：背着它改路径/名字/默认值，就要同 diff 改新。
- **一篇一决定**：标题就是决定句。一轮里有多条互不相干的决定 → 多篇 Note；一轮里只有证据、没有持久理由 →
  不写 Note（证据进 commit/PR、门禁红绿与测试，不进 `notes/`）。

## 五、文件格式

活跃 Note 统一格式，由 `notes-format` 门禁执行（[checks/gates/notes-format.ts](../checks/gates/notes-format.ts)）。

### 头部

前三行**逐字**为：

```markdown
# Agent Note: <标题>

Status: <状态>
```

第四行空行。`Status:` 只有三种形态，且必须与所在 lifecycle 目录同轴（门禁交叉检查）：

- `Status: proposed`
- `Status: implemented`
- `Status: rejected — <一行原因>`

状态行不带日期/括号：文件名载日期，git 载其余。原因只属 `rejected`——读者来看的就是裁决。

### 三边（所有 implemented Note）

`Status:` 之后、正文之前写三行：

```markdown
> Owns: `packages/.../handbook.ts#registerHandbook`
> Pin: `tests/.../handbook.spec.ts`
> Supersedes: 无
```

`Owns` = 这篇 Note 约束的**那一个**交付面（仓库根相对路径；`vendor/`/`runtime/` 除外；`#anchor` 可选，三种写法都认——ASCII 符号按词边界、标题原文、标题的链接 slug；活跃 implemented 内唯一）。
`Pin` = 违反时哪条检查会红（具体门禁 id，或 `checks/ tests/ snapshots/` 下的**文件**；目录/越界/聚合命令都不算）。真钉不住才写 `无 — 代价`，代价要回答「这条决定为什么没有可观察的失败」；「存量/未钉/待回填」是占位词，红。
`Supersedes` = 写之前搜到的旧 owner（`notes/.../file.md` / `部分 <path>` / `无`）。

对**全部** implemented 强制，不按日期豁免（2026-11-30 回填收口后退切片，[三边机制 Note](./implemented/process/2026-11-30-notes-owner-anchored-edges.md)）；`archived/` 冻结层不出边。
提示词面写**行为不变量**，不抄文案；`content/**`（含 JSON/YAML）、`SKILL.md` 与 persona 字符串不写维护指针，
`presets/*/agent.cordis.yml` 的 YAML 注释可以。完整判据 = [agent-note-definition](../.agents/skills/agent-note-definition/SKILL.md)。

### 正文骨架

正文第一节是 `## 问题`：动机要能脱离方案独立成立（迁移前的存量见下方「生效日与存量」）。
之后按 lifecycle 取骨架；复现节只用这些规范名，真正的技术节（包拓扑、wire 契约、schema）可以在必需节之间自由组织。
`proposed/` 提案须含 What 契约（[模板](../_backlog/issues/README.md)）。

```markdown
# implemented/
## 问题
## 决定
…技术节…
## 备选方案
## 后果

# proposed/
## 问题
## 提案
## What 契约
…技术节…
## 备选方案
## 验收标准
## 风险

# rejected/
## 问题
## 提案
…保留提案期的节（建议附 `## 否决理由与证据`、`## 重启条件` 与 `## 历史出处`）…
（`## 备选方案` 仍然必需，且必须挂回所属活 `docs/` 合同页）
```

- `## 决定` 用现在时说已交付的事实，整篇随之保持现行。
- `## 后果`：写这笔交易**付出了什么、买到了什么**。
- 迁移前写成的 `## 状态事实与载体` / `## 未覆盖轴` 不删也不追补，按 bespoke 技术节保留；未覆盖缺口写进 `## 后果`。
- `## 验证` 是**指针节**：只写「哪条检查钉住它 + 红长什么样」。commit SHA、`N passed`、`N/M`、`×N`、`ALL PASS`
  是会腐烂的收据，归 commit 与 `snapshots/receipts/`。对全部 `implemented` 强制（带收据即红）。
- implemented **禁**提案期标题：`## 提案`、`## 计划`、`## 迁移计划`、`## 验收标准` 出现即红；
  现在时事实节（`## 验证`、`## 相关`、`## 现行语义`）可以留。
- `## 备选方案` 必载：每条真考虑过的备选 + 为什么输，一段一条或 `### 为什么不选 <X>` 一节一条。
  **备选只记录、不编造**；没有记录备选的决定会重新开讼，这正是 Note 要防的失败。

### 生效日与存量

格式自 **2026-11-30** 生效：文件名日期 ≥ 2026-12-01 的 Note 必须满足**完整**骨架（`## 问题` 开头 + `## 后果`）。
更早的存量：头部、分类、`## 备选方案`、禁提案期标题、三边与 `## 验证` 禁收据**全量生效**；
`## 问题`/`## 后果` 不追补——能补的已补，补不出的留给归档/删除分诊，不写空壳充数。

迁移前写成、且备选确实无法从记录复盘的 Note，用这行精确注释代替该节（门禁只对早于生效日的文件放行）：

```markdown
<!-- agent-note-format: alternatives-not-recorded (pre-format Agent Note) -->
```

### 生命周期之间移动

移动 = 同 diff 改 `Status:` 并满足目标目录的骨架，门禁不满足就红。具体地：

- `proposed/` → `implemented/`：`## 提案` 改写成现在时 `## 决定`；`## 验收标准` 与 `## 风险` 折进 `## 后果`
  （或现在时的 `## 验证`）——即删掉计划、只留已交付的。
- `proposed/` → `rejected/`：在 `Status:` 后加一行原因、补充否决理由与重启条件，并同 diff 挂回所属活 `docs/` 合同页（`rejected/` 属活跃负知识护栏层，非 `archived/` 冻结层；局部复活时可收窄范围）。

## 六、单语（与借源仓的偏离）

本仓**中文单语**：不设 `.zh.md` 对照与 `.i18n.yaml` sidecar，也没有翻译配对门禁。
机器 token（`# Agent Note: `、`Status:`、`Archived:`）保持英文**逐字**，正文中文——这样门禁读的是语法，
读者读的是中文。语言需求变化时，先改本节再改门禁。

## 七、机械面

| 门禁 | 判据 |
|---|---|
| `notes-tree` | 顶层 lifecycle 闭集、二级 class 闭集、深度 3、文件名 `yyyy-mm-dd-slug.md`、根白名单、`INDEX.md` 红（[对齐 Note](./implemented/process/2026-11-30-dsh-agent-note-alignment.md)；门牌注入 = [载体门 Note](./implemented/process/2026-11-14-notes-tree-and-carrier-gates.md)）。 |
| `notes-format` | 头部三行语法、状态与目录同轴、`## 问题` 开头、各 lifecycle 必需节、implemented 禁提案期标题、`## 备选方案` 必载、**三边（判据 = §五；全部 implemented，不按日期）**、全部 implemented `## 验证` 无收据、活跃 `implemented/rejected` 禁直连可剪枝 `_backlog/_archive/` 单卡/研究（写逻辑 ID）。 |
| `notes-archive-seal` | `archived/` 只许 class 目录 + `AGENTS.md` + `manifest.json`；每件 sha256 与 manifest 一致；**append-only**（相对 HEAD 不许改/删已封存项）。 |
| `notes-supersession` | 说「取代/部分取代」的新文，旧文必须出现新文文件名（archived 豁免）；全部 `implemented` Note 须有活区或其它 `implemented` Note 入链（`orphansAnyDoc === 0`）；全部活跃 `rejected` Note 须有活 `docs/**/*.md` 入链（`rejectedOrphansDocs === 0`）。 |
| `proposal-scheduled` | `proposed/` 只收已批 RFC：头部 12 个结构行内有「批准：」、`## 验收标准` 非空、状态仍是 `Status: proposed`。 |
| `md-links` / `bare-path` | `md-links` 扫活跃树（含 `rejected/`）+ `docs/` + `_backlog` 活区；`bare-path` 扫 `proposed/` + `implemented/`（豁免 `rejected/` 兼容未构建路径）。`notes/archived/` 与 `_backlog/_archive/` 里非索引正文的出链允许腐烂（`backlog-liveness` 另查归档卡 `去向=note/rejected` 落点）。`_backlog/_archive/**/README.md` 的相对链接必须能打开（`tests/repo/docs/archive-index.spec.ts`）。 |

升级触发（不预铺）：同一类漂移第二次复发 → 升成门禁并同 diff 带负例；`Status:` 词表新增 → 词表与门禁同 diff 更新。

## 八、长期维护

- **点查、检索与漂移**：`.rgignore` 默认屏蔽 `/notes/archived/`（`gitignore-shape` 强守），`rg` 直达活跃树；`pnpm notes:for <path>` 默认仅查活跃树（`Owns` → `rejected/` → 合同出链反查 → 活跃引用；考古加 `--archived`）；`pnpm notes:drift` 报 owner 面晚于 Note 的候选。`orphansAnyDoc` 与 `rejectedOrphansDocs` 已进 `notes-supersession` 硬门禁，仅 `orphans` 与 `pin` 候选由 `notes:audit` 单独报。
- **触碰即采用**：三边已全量强制；改到哪篇 Note，哪篇顺手把 `无 — 代价` 升成真 Pin、把 `## 验证` 收据收窄——不批量重写。
- **写侧防复发**：新 Note 说「取代/部分取代」时，同 diff 做三件事——① 旧 implemented Note 文首加「被…取代」指针
  （旧文已无现行内容则 `git mv` 到 `archived/{class}/` 并封存）；② 新 Note 的 `## 备选方案` 载明旧决定；
  ③ archived 不回写，由新 Note 单侧承载指针。**没有回链的取代 = 未收口。**
- **机械面**：`pnpm notes:audit`（只读工作表）枚举死路径、取代缺回链、仅 note→note 零入链、活区零入链、零活 `docs/` 入链 `rejected` 与状态行异常；归档的 `Archived:` 行与封条由 `notes-archive-seal` 硬查；
  它只出候选，不判语义、不删任何东西。
- **语义面**：机制改口、大版本前、或机械面成片报红时，走
  [notes-consistency-audit](../.agents/skills/notes-consistency-audit/SKILL.md)，按「删 / 合并 / 归档 / 留」四分处置。
  报告落 `_backlog/_archive/research/notes-consistency/`（报告不是 Note）。
- **节奏**：发布前按 [release runbook](../docs/guides/release-runbook.md) §0 跑机械审计；机制改口那轮做语义分诊（[governance](./implemented/process/2026-10-30-notes-consistency-governance.md)）。不设日历、不建集中清单（目录树 + 合同挂链 + `pnpm notes:for` 即清单）。
- **删除授权**：收据/流水不进 `notes/`；删现行 rationale owner 或仍有引用的 Note 需用户点头；其余按 §三 执行，git 留历史。
