# _backlog/ · 区门牌（薄——规则唯一家 = [章程](README.md) 与各目录 README，这里只路由）

> 你为什么看到本文件：第一次动 `_backlog/` 下的文件时它随文件操作自动注入（平台机制，整链有字节预算）。看完即可干活；要规则原文按下面指针走，本门牌不复述事实。

## 五个目录是什么

| 目录 | 装什么 |
|---|---|
| [issues/](issues/README.md) | 还没结束的问题卡（推敲层，不是任务源） |
| [bugs/](bugs/README.md) | 这次不修的缺陷卡（修复工作项） |
| [research/](research/README.md) | 研究题（目录 + 题名页）；随末张活卡整目录归档 |
| [methods/](methods/README.md) | 走卡方法（常驻 SOP，不归档） |
| [_archive/](_archive/README.md) | 离开活跃区的卡（L0/L1/L2 三层代谢，契约见 [_archive/AGENTS.md](_archive/AGENTS.md)，默认不读，点名才开） |

## 起手与收尾

需要预研先 [research](research/README.md)、成熟才升格 [issue](issues/README.md)；落地 / 修好的卡与失活 research 同变更归档。规则细节 = [章程](README.md)「一件事怎么走」；用户说「收口」= 全量清扫。

## 手上有个 bug：先分诊

**材料性** → 立缺陷卡 + 请示（同一份请示里报留痕）；**非材料性** → 当场修，commit 写根因与影响面，不建卡。判据唯一家 = [docs/policy.md §P1-B](../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)。
流程 = [诊断与修复缺陷](methods/bug-fix.md)：先判 DSH 面（host / lib / client / preset / content / composition / tooling / release / vendor / environment），再建红循环、确认根因、拿同一条命令红→绿。**没红不修；根因未证不翻 `修复就绪`。**
多卡同轮先按根因聚类（组 / 卡 / 共同根因 / 顺序 / 证据），**批次 ≠ 所有活跃卡**；**bug 默认不产 Note**：修复 = 缺陷卡 + `## 修复证据` + commit，只有长出可复用规则才写 Note，且写规则、不写 bug 清单。判据 = [issue→note](methods/issue-to-note.md)（三问 + 分流表 + 四出口负知识检视）。

## 五道门：`status` 就是你的位置

研究 → 定性 → 落地 → 审 → 归档。看 frontmatter `status` 对下表；一格只有一个出口物，写不出来就翻不动（`pnpm verify` 查形状）。

| `status` | 下一步 | 出口物（写不出就翻不动） |
|---|---|---|
| `推敲中` / `调查中` | 补事实或命名结论（做 / 以后做 / 不做 / 消化）；只有缺人的选择才 `等人拍板` | 结论 + 范围与排除；做 → 门票 + `去向` |
| `待落地` | 有用户点名或已批 RFC 就实施，否则等——**卡本身不是授权**；交付与 Note、归档同一次变更 | `## 验收标准` 非空 + `去向 ∈ rfc｜note｜implementation` + 毕业头 `做` |
| `修复就绪` | 门票即授权（限 P1/P2 修复型）；**排除项见 [docs/policy.md §P1-B](../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)**，此处不复述 | `## 复现` + `## 根因与证据` + `## 失败类与同类排查` + `## 已修判定` 非空；落树翻 `修复已落地` |
| `修复已落地` | 判据与证据齐了，记 `审查：`，归档 | `审查：agent｜用户｜跳过 — 理由`（跳过要写理由）+ 归档时 `## 修复证据`（改动面/红/绿/提交）齐 |
| `等人拍板` | 停手，只报告；用户答复才动 | 用户明确答复（🔒 仅用户可判） |
| `已结` / `已修` / `待修` / `叫停` | 归档区，默认不读，点名才开 | — |

**“落地”与“走流程”**：**落地** = 系统面出现可验证变更（代码/文档/门禁/模板/技能）+ 实跑证据；写 RFC、搬卡、归档或写计划都不算落地（`去向=rfc` 在定性出口离场；缺陷轨另见 `fix-evidence` 与 [章程](README.md)「缺陷的通道」）。**走流程** = 用门禁/证据保落地正确，而非替代落地；纯文档轮须明说“这是立项/交接，不是落地”。

`去向` 是封闭集：`rfc`（→ proposed）/ `note`（→ implemented）/ `implementation`（提交即载体）/ `pending`（用户持有）/ `none` / `rejected`（负知识）。写作 `> **结论/去向**：<值> — <落点>`；未落地的落点用 inline code，别链未来文件（`md-links` 会红）。

研究题：[题名页](research/README.md) `status: 调研中｜已定性` + `opened`，`已定性` 要 `> 结论：`；材料不设 status（材料是证据）。模板与字段顺序 = 各目录 README，本页不复述。

## 入口铁律与 ADR 找法

- **推敲前查 ADR（防重复造错路）**：① 读受影响域 `docs/contracts/*.md` 看核心 `implemented/` 与全部 `rejected/` 禁区，改具体路径跑 `pnpm notes:for <path>`；② 扫 `notes/rejected/` 目录树并用默认 `rg` 搜活跃 `notes/`（仓根 `.rgignore` 屏蔽 `/notes/archived/`）。
- `待落地` = 等授权，不是任务源；用户让你「从卡里挑」= 先列候选 + 请示，不自行开工。任务源唯一家 = [dev-loop §1](../docs/guides/dev-loop.md#1-任务入口与交接)。
- **状态枚举**（翻转表唯一家 = [章程](README.md)「双轨状态生命周期」）：活跃与离场值见上方「五道门」表；状态行镜像 frontmatter `status`（问题卡另带 `毕业：` 封闭头：未定/做/以后做/不做/消化）。

## 铁律一句话

卡上的状态、方案、建议和交接不授予实施权限（唯一例外 = 上面的 `修复就绪` 自授权）。🔒 卡只由用户判定触发；清单与目录保持一致（`pnpm verify` 查）。**`vendor/dsh/` 绝对只读铁律**（[policy §P0](../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）：推敲方案与验收均不得改动 `vendor/dsh/` 一字节，撞上游限制只走本包降级或登记反哺（`.githooks/pre-commit` + `vendor-pin/vendor-clean` 机械强守）。
