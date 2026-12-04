# Agent Note: 每篇新 Agent Note 声明 Owns / Pin / Supersedes 三边

Status: implemented

> Owns: `tools/lib/core/agent-note-edges.mjs#noteEdgeProblems`
> Pin: `tests/checks/notes-format.test.mjs`
> Supersedes: 无

## 问题

`notes/` 借到了 DSH 的路径、头部与封存，但 Note 与交付面之间没有边。2026-11-30 实测（逐篇数字见
[研究材料](../../../_backlog/_archive/research/notes-governance/2026-11-30-notes-diagnosis.md)）：多数 Note 还带旧
`## 状态事实与载体`（事实副本），成片贴 `## 验证` 流水，相当一部分引用的代码路径在 Note 最后一次编辑后变过；
而 `dead path` 检查只证明“文件还在”，不证明“语义还是那个”。产品是代码 + 提示词组成的智能体，提示词没有编译器兜底，
所以“事实随改动更新”只是一句义务，没有触发点。

同时，骨架只问“有没有 `## 决定`”，不问“这是不是一个决定”：轮次/批次稿成片，有的单篇装几十个二级节。
不同 Coding Agent 都能把“这轮做了什么”写成 `## 决定`，跨 agent 的唯一硬保证是 `pnpm verify`，而它只查形状。
退役也没有触发：归档是移动，不是过滤。

## 决定

**每篇 implemented Note，在 `Status:` 之后、正文之前声明三行**（2026-11-30 回填收口后退日期切片；`archived/` 不出边）：

```markdown
> Owns: `packages/.../handbook.ts#registerHandbook`
> Pin: `tests/<role>/handbook.spec.ts`
> Supersedes: 无
```

- **`Owns`**：这篇 Note 约束的那**一个**交付面。仓库根相对路径（`packages/ presets/ docs/ checks/ tests/ tools/ probes/ _backlog/ .agents/ snapshots/`）；
  `#anchor` 可选，写了就必须按符号词边界/标题找到，`#` 后不能为空。活跃 implemented 内同一 `Owns` 只能有一个 owner。
  代码面写符号，提示词面写 `presets/<role>/agent.cordis.yml#persona` 或 `content/<...>.md#<heading>`，流程面写门禁/合同。
- **`Pin`**：违反这个决定时哪条检查会红。具体门禁 id（`notes-format`），或 `checks/ tests/ snapshots/` 下的**文件**；
  目录、`..`、`vendor/`、聚合命令（`pnpm verify`）都不算。真钉不住才写 `无 — <为什么无法机械钉住>`——代价要回答
  「这条决定为什么没有可观察的失败」；「存量/未钉/待回填」是占位词，红（2026-11-30 实测 31/108 篇这样写，其中 24 篇本可钉住）。
- **`Supersedes`**：写之前搜到的旧 owner。`notes/<lifecycle>/<class>/<file>.md`、`部分 <path>`（允许反引号与括号理由），或 `无`；
  `notes-supersession` 仍查回链，三边只是把“搜过了”留成纸面证据。

只对 implemented 强制；proposed 用验收标准当 pin，rejected 以活 `docs/` 合同挂链为入口（不出三边）；`archived/` 冻结层不出边。
日期切片已于 2026-11-30 退掉（回填 108/108 后无存在理由）；`Owns` 锚点同日认标题 slug（带空格的中文标题只能这样写）。

**派生视图不建索引，算出来：** `pnpm notes:for <path>` 回答“改这个面之前该看哪几篇”（2026-12-04 升级见 [ADR 原生 SSOT Note](2026-12-04-adr-lineage-dsh-native-ssot.md)：默认仅查活跃树，`Owns` 精确/前缀置顶 + `rejected/` 护栏 + 合同出链反查，历史考古加 `--archived`）；`pnpm notes:drift` 回答“哪些 Note 的 owner 面在它最后一次编辑后变过”（git；未跟踪回退 mtime），pin 没了 / 零入链由 `notes:audit` 单独报。两者都是待读队列，不是 gate。

**提示词面：** Note 写行为不变量，不抄文案。`content/**`（含 JSON/YAML 文本）、`presets/*/skills/**/SKILL.md` 与
persona `prefix` 字符串是模型可见面，不写维护指针或 `notes/` 引用；`presets/*/agent.cordis.yml` 的 `# 注释` 不进模型，
可以写 `# 历史决策 Note = ...`。

## 三边怎么被检查

`tools/lib/core/agent-note-edges.mjs` 是唯一解析与判据：只读 `Status:` 之后、第一个二级标题之前的结构 blockquote
（正文/代码块示例不算）；`Owns` 查路径存在、锚点三种写法（ASCII 词边界 / 标题原文 / 标题 slug）、活跃 implemented 内唯一；
`Pin` 查门禁 id 或 `checks/ tests/ snapshots/` 下的文件，`无 — 代价` 拒占位词；`Supersedes` 查目标 Note 文件名合法且存在。
`checks/gates/notes-format.mjs` 对**全部** implemented 调用它，并通过语打出实际判了几篇（`三边 ×N`，×0 即红）。

## 备选方案

**加一个总索引 / 第二本台账。** 否决——D34 已禁；信息会过期，无关改动争用同一文件。视图要算出来，不要抄出来。

**按字数 / 年龄 / 配额清理。** 否决——借源制度明文反对；校准样例里 248 词的 event-sourced sessions 被留、
972 词的被否提案被删。会先删掉最短但最承重的那篇。

**新增一道 `notes-edges` 门禁。** 否决——门禁总数 73/74，只剩一个空位；`notes-format` 已经读头部、骨架与日期，
是这三行的天然 owner。扩它，不新增。

**给“理由质量”加语义门禁。** 否决——判不了；只会逼出假合规，比没有更糟。

**把 Note 塞进 prompt / 让公司角色读。** 否决——读者是维护 agent，不是公司角色；同时污染模型可见面。

**从 commit 自动生成 Note。** 否决——生成的是收据，不是决定；只会把噪声自动化。

## 后果

- **得到**：一个改动面在 `notes:for` 下能算出候选 Note；owner 面变了会被 `notes:drift` 标出来；
  同一面两篇新 Note 会在 `pnpm verify` 红；退役不再只靠日历。
- **付出**：每篇多三行；`Owns` 可能“撒谎”（门禁只查存在/唯一，不查语义，靠审计复核）；drift 一开始会吵，
  锚点太宽就收窄；存量要回填，旧载体表在回填后删除。
- **未做**：语义对错仍归人读；`notes:drift` 的噪声阈值要等回填后实测；`docs/decisions.md` 的 D 号路由暂不强制对账。

## 验证

- `tests/checks/notes-format.test.mjs`：覆盖缺/重/坏 anchor/坏 Pin/坏 Supersedes/旧日期缺边**仍红**/`archived/` 豁免/标题 slug 锚点/`无 — 代价` 占位词红/重复 owner/头部边界/部分取代写法。
- 真树红→绿（2026-11-30）：临时放一篇 2026-12-01 的 implemented Note 无三边 → `FAIL notes-format: 缺 > Owns / Pin / Supersedes`；
  删除后 `PASS`、`verify: 全绿`（当轮）。
- `pnpm notes:audit` 打印三边覆盖数（存量回填工作表）；`pnpm notes:for <path>` 出候选；`pnpm notes:drift` 对未跟踪文件回退 mtime。
- `pnpm test:checks` / `pnpm typecheck` 全绿；`pnpm verify` 全绿（收口轮）。
