---
topic: 06-what-and-eval-not-how 与 Matt Pocock 全套 Skill 逐项采纳矩阵与全局 Skill 桥接设计
intent: 逐条核对 06 包四分支与 01–05 / 全局已装 Matt Skills 在本仓的归属（已有/纠偏/采纳/不搬），严守既定 ADR 与否决护栏，杜绝双份上下文税
---

# `06-what-and-eval-not-how` 与 Matt Pocock Skill 采纳矩阵

> 判定口径：**已有且更优**（保持现状，不重复建） · **已有但缺位或倒挂→纠偏**（原地改方向或松绑） · **空白高杠杆→采纳**（补进真实工作流） · **撞既定 ADR→明确不搬**（明文挡回，防重复争论）。
> 外部原典来源：`mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/`（及 `01`–`05` 同源材料）与本机全局已安装的 Matt Pocock 全套 skills。

## 一、`06-what-and-eval-not-how` 逐条对照矩阵

### 1.1 `INDEX.md` — 核心方程与停手/放手契约

| 条目 | 判定 | 本仓现状与依据 | 具体采纳动作 |
|---|---|---|---|
| 核心方程：可靠系统 =（概念/Schema + 公开 Seam + 硬不变量/不可糊弄验收）+ AI 自治实现 | 已有但缺位或倒挂→纠偏 | 投入严重倒挂在过程 HOW 护栏与事后点补测试（见 [解剖页](./2026-12-28-repo-reality-and-bug-anatomy.md)） | 作为后续架构减熵与流程瘦身的唯一顶层判据，不再以加门/加文档回应缺陷逃逸 |
| 停手反推契约（遇过程指令/未决分支/未确认 Seam/模糊硬不变量/非二元验收立刻停） | 空白高杠杆→采纳 | Plan Mode 已存在，但缺少“公开 Seam 附 1 行权衡拍板”与“把过程指令反译成 Behavioral What”的硬出口 | 写进 Plan Mode 与 `_backlog/issues/` 定性出口模板，缺 Seam 权衡或失败路径不进入实现 |
| 全权自主推进契约（What 与 Seam 锁定后中段自治，仅在门禁/永久检查/单向门汇报） | 已有且更优 | `docs/guides/dev-loop.md` Kickoff Bar（可逆自决 vs 4 类不可逆暂停）已落地 | 保留现有 Kickoff Bar，去掉周边重复叮嘱 |

### 1.2 `what-to-build.md` — 事前锁死 4 项 What

| 条目 | 判定 | 本仓现状与依据 | 具体采纳动作 |
|---|---|---|---|
| 设计树 `frontier` 分轮追问 + 事实归 Agent、决定归人 | 已有但缺位或倒挂→纠偏 | `_backlog/` 推敲制度已强调事实与决定分离，但缺乏显式 `frontier` 批量追问与“每题带推荐答案”协议 | 在需求/方案未决时直接调用全局 `grilling` skill |
| 零实现细节 `GLOSSARY.md` 领域词表 | 空白高杠杆→采纳 | [docs/reference/glossary.md](../../../docs/reference/glossary.md) 仅 20 行 DSH 路径对照；`attention`/`completion`/`seat`/`presence`/`loaded`/`truncated` 等词长期混用引发成片缺陷 | 在既有词表之外补一页零实现细节的业务概念词表（明确不写文件路径与代码实现），用全局 `domain-modeling` 随决策维护 |
| 详尽失败路径 User Stories（含异常/边界/模型失灵）前置 | 空白高杠杆→采纳 | 异常/截断/在途空态长期在写完代码后的 8 轮 Bug Hunt + 3 轮 E2E 中补写 | 升为 feature/issue 的必填前置段落，直接 1:1 映射下游 Seam 测试与 Eval entries |
| 具名 Schema 与系统级硬不变量（剥离行号/路径清单） | 已有但缺位或倒挂→纠偏 | `host-and-lib`/`data-model` 已钉部分契约，但缺 `BoundedResult<T>`（**二轮勘误**：仓内已有 `Bounded<T>`，应复用收口而非新建，见 [二轮勘误](./2026-12-28-round2-primary-source-verification-and-corrections.md)）、`Loadable<T>`、`SessionScoped<T>` 等横切不变量 | 把 4 个高频复发缺陷簇收口为显式共享类型契约，写进公开 Seam |
| 预约定公开 Seam（理想 = 1）+ 1 行权衡（抓什么/漏什么/耗时） | 空白高杠杆→采纳 | 955 条 `test → src` 直引 241/265 源文件（90.9%），测试表面默认贴实现文件 | 开工前必须列出候选 Seam + 1 行权衡并获确认；优先复用既有高层 Seam |
| 垂直切片 Tracer Bullets + 宽重构 Expand–Contract | 已有且更优 | `company-ui-change-definition` 与 `dev-loop.md` 已采用垂直切片 | 对 `company-hq.tsx` / `cultivation.ts` / `locales.ts` 跨文件收口显式采用 Expand–Migrate–Contract 保绿迁移 |
| 一次性可交互原型拍板（逻辑单文件 HTML / UI 多变体） | 已有且更优 | `dev-loop.md` 已接 `runtime/tmp/` 一次性原型；历史归档 `research/` 已有多个 HTML 原型 | 直接复用全局 `prototype` skill，拍板后仅摘核心 Schema/状态机骨架进契约 |

### 1.3 `what-to-evaluate.md` — 公开 Seam 行为、2 秒必红与物理隔离裁判

| 条目 | 判定 | 本仓现状与依据 | 具体采纳动作 |
|---|---|---|---|
| 公开 Seam 行为测试 + **Replace, don't layer**（删被覆盖旧浅层单测） | 已有但缺位或倒挂→纠偏 | `vi.mock` 仅 3 处很好；但 90.9% 直引 + `bug-coverage-baseline.json`（只升不降）+ 逐文件 `coverage-baseline.json` 变相阻止删旧浅测 | 设计显式“深 Seam / 不变量测试承接旧 `BUG-NNN`”迁移路径，允许删除冗余浅测并同步 `--prune` 基线 |
| 独立事实源断言（杜绝 Tautological）+ 垂直红绿切片（重构延至 Review） | 已有且更优 | [docs/testing.md](../../../docs/testing.md) §3 与 `workspace.expected/` 独立编写纪律已落地 | 与全局 `tdd` skill 配合，禁止实现中途无边界重构与横向堆测试 |
| SDK 风格具名外部边界 Mock | 已有且更优 | 本仓测试默认直跑真实 `SessionStore`、`SlotTestRuntime`、真实文件系统替身 | 重点把该范式迁移至 LLM 能力调用层（见 1.4） |
| 排障先立 **2 秒必红** 反馈环（Red/Deterministic/Fast/Agent-runnable） | 已有且更优 | `_backlog/methods/bug-fix.md` 与 `backlog-liveness` 已强守“没红不修”，但方法页膨胀至 **24,152 B** | 压薄 `bug-fix.md`，把通用诊断步骤委托全局 `diagnosing-bugs` skill；缺 Seam 时允许书面报告“架构缺 Seam” |
| **Fresh-Context 双轴隔离审查（Spec 轴 + Standards 轴 + 12 Fowler 坏味道）** | 空白高杠杆→采纳 | 仓内**无 `CODING_STANDARDS.md`**；现行 `interrogate` 盲审把遗漏、合同与 Note 完整性混在单通道，无独立坏味道 Standards 轴 | 新建极薄 `CODING_STANDARDS.md`，把 `policy.md §P5` 盲审升级为并行双轴（分开呈报、不合并排序） |
| 证据型 PR（最小可视化 + Before/After + 单/双向门风险） | 空白高杠杆→采纳 | 现有收尾六行回执覆盖全面但缺乏直观最小可视化与显式单/双向门标识 | 引入全局 `pr` skill 的三块结构升级阶段收口 Brief（保留机械证据链接） |

### 1.4 `what-to-evaluate-ai.md` — 混合 AI 三层切分与真模型行为评测门

| 条目 | 判定 | 本仓现状与依据 | 具体采纳动作 |
|---|---|---|---|
| 按确定性切三层（逻辑 / 编排接线 / 模型行为），各走各门 | 已有但缺位或倒挂→纠偏 | 仓内已有 L1–L4 分层意识，但 `quality-loop-verifier` 混评确定性追溯与主观语义，导致 9/9 好稿误杀 | 把可机械判定的结构/引用/数值一致性下沉 Layer 1 代码，仅保留真语义判断在 Layer 3 |
| **SDK 风格具名 LLM Seam（Seam 近侧毫秒测试 / 远侧独立回归）** | 空白高杠杆→采纳 | 现有行为评测只有整会话端到端多角色重跑（旗舰题 14 min / 417k tok），缺秒级原子认知决策评测 | 新增 Tier A 原子能力评测集，把 CEO 轻重分流、派发、CFO 签核判线、VP-Eng 缺 MRD 拦截、Verifier 单项判断分别抽成快测远侧 |
| 活评测集与失败路径 1:1 + 真实失败回流 | 已有但缺位或倒挂→纠偏 | `cases.json` 20 题偏流程合规、`goldFixture` 1 行即过，4 个 preset 零覆盖，缺 `/feedback` 真实错题回流 | 补内容实质断言 + 覆盖盲区 preset + 建立真实失败 Trace 回流管线 |
| 真模型一手证据 + **无凭据显式阻塞规则** | 已有且更优 | `agent-eval-definition` 与 `verifier-calibration-audit.ts` 已禁 mock 顶替 live | 严格守住无 Key 即显式声明阻塞并交一键复跑命令 |
| 三层验收门（自动层 / 人工抽验层 / 真人终验层） | 空白高杠杆→采纳 | 自动层重、人工抽验清单薄——缺少专门捕“结构全对但回答不好”的抽验表 | 为 Tier B 评测报告标配固定人工抽验清单与 `unverified` 诚实退路 |

### 1.5 `cut-the-how.md` — 减法、机械升级与三段式人机节奏

| 条目 | 判定 | 本仓现状与依据 | 具体采纳动作 |
|---|---|---|---|
| 逐句删 `no-ops` 与 `Environment Cache` | 空白高杠杆→采纳 | `AGENTS.md`（7,978B）、`_backlog/AGENTS.md`（5,975B）、`bug-fix.md`（24,152B）、11 份 skills（57,307B）存在明显跨文件复述与环境缓存 | 调用全局 `writing-for-agents` skill 逐句剪枝，让常驻文件随时间净变短 |
| 机械违规转工具检查（先扫基线报批，证 `Pass → Fail → Pass`） | 已有但缺位或倒挂→纠偏 | 已有 58 道强门禁与反证文化，但 **29/58（50%）** 都在管元治理簿记；新增门禁已触封顶 | **绝不新增第 59 门**；后续机械规则仅落入既有 owning gate 或 `oxlint`/`company-static-audit` |
| 判断类规范迁入低压力 Review 态（`CODING_STANDARDS.md`） | 空白高杠杆→采纳 | 实现态背负全部散文规范，审查态无独立判断标准文件 | 建立只在审查态加载的 `CODING_STANDARDS.md`，同步给 `AGENTS.md` / `docs/policy.md` 减负 |
| 三段式人机节奏（左端定 What / 中段自治 / 右端 Brief 验收） | 已有但缺位或倒挂→纠偏 | 已有 Plan Mode + 自主推进，但高频事务提交与 6 步归档噪音拉高人类审阅负担 | 右端统一交紧凑决策 Brief + 可观察证据（Before/After + 单/双向门），减少过程草稿刷屏 |

## 二、明确尊重的既有 ADR 与不搬清单（防走回头路）

1. **严守 `vendor/dsh/` 零字节改动**：任何采纳均不得碰 `vendor/dsh/`（[docs/policy.md §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
2. **严守 `MAX_GATES = 58` 封顶**：不因采纳 `06` 新增第 59 道 gate（[docs/policy.md §P2](../../../docs/policy.md#p2-门禁准入原语垄断与资产封顶2026-09-28-立2026-11-14-升格)）。
3. **不照搬 `dependency-cruiser` 与“每域 index + 路径深度定公私”大重排**：延续 [deep-modules-and-layout-harvest](../../_archive/research/deep-modules-and-layout-harvest/2026-12-26-digestion-matrix.md) 实测结论（全 `src` 0 环、`src-layering` 已守更高杠杆 WHOM 方向，硬改会搅动 282 条同层跨组边）。
4. **不机械剥除 `src/` 中 `BUG-NNN` 注释、不靠同模型辩论直接删运行态提示词**：延续 [2026-12-27 rejected Note](../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)——源码 `BUG-NNN` 是冷库溯源锚点；运行态提示词瘦身必须过活跑非劣效消融。
5. **不把重型 diff-mutation 塞进秒级 `pre-push`**：延续 [2026-12-21 rejected Note](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。
6. **不另设零散暂存池、不复制 Matt Skills 正文进仓**：防止出现两套规范彼此漂移的双份上下文税。

## 三、全局已装 Matt Skills ↔ 本仓 `.agents/skills/` 桥接设计

| 职责平面 | 唯一权威载体 | 保留 / 瘦身原则 |
|---|---|---|
| **通用软件工程基本功**（需求追问、词表建模、原型、深模块设计、架构巡检、TDD、排障、双轴审查、PR、复盘、Agent 文档写法） | 全局 Matt Skills：`grilling`、`domain-modeling`、`prototype`、`codebase-design`、`improve-codebase-architecture`、`tdd`、`diagnosing-bugs`、`code-review`、`pr`、`retro`、`writing-for-agents` | **零正文复制进仓**；仅在根 `AGENTS.md` / `docs/guides/dev-loop.md` 挂极薄路由指针 |
| **DSH 插件与本仓专属完成定义** | 仓内 11 份 `.agents/skills/`：`agent-eval-definition`、`test-asset-definition`、`company-ui-change-definition`、`preset-change-definition`、`web-window-ops`、`pev-verification`、`capability-addition-definition`、`gate-change-definition`、`agent-note-definition`、`notes-consistency-audit`、`close-out-definition` | **只留本仓独有的 DSH/合同/门禁约束**；删掉与全局 Matt Skills 重叠的通用说教与 P0 重复样板，确保每篇明显低于 8,192B 上限 |
| **审查态专属判断基准** | 拟新建根部 `CODING_STANDARDS.md`（不在常驻上下文，仅 Review 子代理读取） | 只放工具查不到的结构/命名/状态/错误边界判断规矩，叠加 `code-review` 的 Fowler 12 坏味道基线 |
