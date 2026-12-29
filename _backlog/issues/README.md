# issues/ · 还没结束的问题

一文件一张卡。先找已有问题，用户点名后再推敲；缺陷记在 [bugs](../bugs/README.md)。流程与关闭条件在 [backlog 入口](../README.md)。

issue 是「这一回要做这个」的显性化（Feature 或流程要求）：事实由 [research](../research/README.md) 吃透后升格而来。写卡按 [issue→note 方法](../methods/issue-to-note.md) 与 [notes 规则](../../notes/README.md) 的加工要求准备（问题、真实备选、验收、承载面、`去向`）——成 Note 要过三问，过不了就按 `implementation` / `none` 走，不是每张 issue 都成 Note。落地同变更归档，不留在活跃区。

## 活跃清单

| 问题卡 | 状态 | 类型 | 毕业 | 摘要 |
|---|---|---|---|---|
| [2026-12-29-r4-wave0-enforcing-host-tools-layer1-and-eval-isolation](./2026-12-29-r4-wave0-enforcing-host-tools-layer1-and-eval-isolation.md) | 待落地 | Feature | 做 | R4-W0：强执 `defineCompanyHostTool`（6/6 工具）、放开 `validate_deliverable`、Layer-1 五洞闭死与离线 Eval 隔离 |
| [2026-12-29-r4-wave1-tight-loop-telemetry-doc-relief-and-what-gate](./2026-12-29-r4-wave1-tight-loop-telemetry-doc-relief-and-what-gate.md) | 待落地 | Task | 做 | R4-W1：惰性门禁加载、单遍 `notes:drift`、57→56 门、`doc-budget` 解窒、遥测修复、`What 契约` 门与去矛盾 |
| [2026-12-29-r4-wave2-deep-module-boundaries-cultivation-codec-zod-and-seams](./2026-12-29-r4-wave2-deep-module-boundaries-cultivation-codec-zod-and-seams.md) | 待落地 | Task | 做 | R4-W2：三层零环与耦合棘轮、`/cultivation` codec、高危 Zod、HQ 活隐患修复与测试替换 |
| [2026-12-29-r4-wave3-close-motion-prompt-coherence-and-3layer-eval](./2026-12-29-r4-wave3-close-motion-prompt-coherence-and-3layer-eval.md) | 待落地 | Feature | 做 | R4-W3：宿主 `close_motion`、全角色预设去内战、校准集接 Layer-1 与真模型 Tier-A/B 验证 |

> 本页仅登记活跃问题卡与写卡规范（受 `doc-budget` 活跃索引上限约束，不再堆叠已结卡摘要或近期归档墙）。已结卡片与 L1 冷账索引见 [`_archive/settled_issues/`](../_archive/settled_issues/README.md)，叫停问题见 [`_archive/suspended_issues/`](../_archive/suspended_issues/README.md)，已剪枝 L2 原文按需运行 `pnpm backlog:history -- <stem>`；现行决策与合同索引见 [`docs/`](../../docs/README.md)。

## 边界与尺寸

卡的单位是**一个能说明的结果或待判问题**，不是一个技术主题、一个文件或一串任务。头部必须能读出期望结果、当前情况、未决问题、下一步；范围与排除项在讨论前写清。

- **简单问题**：几段话足以说明问题、结论与依据就简写，不强填全部章节。
- **正常问题**：围绕一个结果，记录事实、选择、范围、关闭条件；决定做的补验收标准。
- **大问题**：先在同卡保留粗粒度目标、判断依赖、尚未规定与范围外，只细化本轮讨论的分支。一次聚焦一个需要人判断的分支，独立事实查证可以并行。**长程 `/goal` 卡禁以裸行数/文件数当代理 KPI，禁按微切片逐篇写 Note 或刷台账 commit。**
- **何时拆卡**：能独立决定、独立关闭，且有不同结果或触发条件时考虑拆开；来源相同不意味着必须同卡。拆出内容保留来源链接，避免两个当前 owner。

分步确有必要时，每步写交付结果、验收和真实前提，仍留当前卡。小问题不发明分解；候选步骤不成为执行队列或实施授权。长证据移到 [research](../research/README.md)，短判断留卡；方法见 [澄清需求](../methods/requirements-elicitation.md) 与 [整理结论](../methods/requirements-synthesis.md)。

## 写一张卡

文件名 `YYYY-MM-DD-<slug>.md`。新卡可写 `Feature`（可观察行为改变）、`Task`（交出代码、文档、配置或结论）、`未定`；旧卡不强制回填类型。

```markdown
---
status: 推敲中
opened: YYYY-MM-DD
---

# 推敲：<标题>

> 立卡：YYYY-MM-DD ｜ 状态：推敲中 ｜ 类型：未定 ｜ 毕业：未定 ｜ 可关闭：否
>
> **结论/去向**：（关闭时写：结论 + `去向` 封闭值 — 落点；状态行只做镜像）

**问题与期望结果：** 触发、期望结果、如何判断本轮推敲完成。
**当前情况：** 已确认的事实与出处。
**未决问题：** 尚缺的事实或人的选择。
**下一步：** 谁来做什么，或等什么具体条件。

## 范围与排除项

## 已知与未决

- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for <path>` + `notes/rejected/` 目录树）：

## 方案与取舍

## 事实与读者

- 事实（新增/修改）：
- 唯一入口：
- 读载体 / 写载体：
- 环境坏法：根 / 叶 / 内容 / 生命周期 / 来源 里哪几条相关？

## What 契约

（决定「做」的卡必填：`Current -> Desired`、失败路径 User Stories、Schema 与硬不变量、预约定公开 Seam + 1 行权衡、`Out of Scope`；缺项停在推敲，不进 `待落地`。）

- Current -> Desired：
- 失败路径 User Stories：
- Schema / 硬不变量：
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：
- Out of Scope：

## 关闭条件

## 落地证据

（`去向=note|implementation` 必填；精确标题 `## 落地证据`）

- 改了哪些系统面（路径）：
- 实跑命令与结果：

## 抽象度

- 换公司要改吗？→ 会/不会 + 为什么
- 换产品类型要改吗？→ 会/不会 + 为什么
- 换做法要改吗？→ 会/不会 + 为什么
- 只有机制本身变才改吗？
- 第二消费者（或单例例外：复审日期 / 搬家成本 / 触发条件）：
- 搬家成本：高 ⇒ 第一天抽象；低成本内容先具体，放它该变的层
```

决定做的按 [验收设计](../methods/validation-design.md) 在同卡加 `## 验收标准`（至少三列：命令 | 断言 | 红形态；写不出可执行行 = 还没到 `待落地`），同时把 `status` 翻 `待落地`、卡顶写 `去向`（`rfc｜note｜implementation`）——这三样齐了才算过了定性门，缺一样门禁红。这描述下游做成什么算合格，不要求未来检查已执行；`关闭条件` 不复制实施验收。**新增或搬动内容**（角色/能力/方法/模板/政策）的卡另需 `## 抽象度`（四问 + 第二消费者 + 搬家成本；判据 = [内容宪章](../../docs/contracts/content-charter.md)），缺这节定性不算完成。

五道门与全部翻转规则唯一家 = [章程](../README.md)「五道门」「双轨状态生命周期」：门票 = **把问题说清 + 给出验收手段，由格式承载**（问题轨 = `待落地` 时 `## 验收标准`；缺陷轨 = `修复就绪` 时 `## 已修判定`）；`毕业：` 封闭头 `未定｜做｜以后做｜不做｜消化`；状态行镜像 frontmatter（门禁互查）。`待落地` **不是授权**——授权仍来自用户点名或已批 RFC。`去向=note|implementation` 的卡还必须写 `## 落地证据`（至少一个非 `_backlog/`/`notes/` 的路径 + 一条实跑命令）；`去向=rfc` 的卡在定性出口离场，不填这节。

## 关闭或叫停

按 [关闭条件](../README.md#关闭条件) 检查；翻转的守卫、谁翻、记录什么 = [章程](../README.md)「双轨状态生命周期」翻转表。需要后续处理的提交申请并记录去向；授权由用户裁决，RFC/Note 形态按 notes 规则。满足条件后写 `可关闭：是`，在卡顶补 `> **结论/去向**：<封闭值> — <落点>` 块、状态行补 `审查：`，并同次归档，不留活跃清单。

- 有结论：`git mv` 进 [settled_issues](../_archive/settled_issues/README.md)，frontmatter `status: 已结`，卡顶补 `结论/去向` 块、状态行补 `审查：agent｜用户｜跳过 — 理由`（状态行只做镜像）。若 `去向=rejected`（不做/消化/以后做/做均适用），必须用 Markdown 链接指向 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件并同 diff 挂入所属活 `docs/` 合同页（`backlog-liveness` + `notes-supersession` 双门强制）。
- 用户叫停且无结论：进 [suspended_issues](../_archive/suspended_issues/README.md)，`status: 叫停`；重启需用户明确新决定。

搬迁保留文件名和讨论正文，修相对链接，更新两边清单。frontmatter 不复制正文长说明：`status` 活跃用 `推敲中`、`待落地` 或 `等人拍板`，`opened` 为立卡日；离开时只改 `status`。🔒 卡只由用户判定触发，agent 不自行删卡或实施。
