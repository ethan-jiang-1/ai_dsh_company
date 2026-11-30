---
status: 已定性
opened: 2026-11-30
---

# notes 治理：从「决定日志」到「owner-anchored 决定语料」

> 问题：`notes/` 在长期迭代后同时出现三类病——与代码/提示词漂移、不同 Coding Agent 写出的批次流水堆积、废弃件不退役。DSH 的 Agent Note 制度能借到哪一层？缺的那一层该补在写侧、门禁还是流程？bug/issue 往 Note 上转的口子该怎么收？
> 消费者：[三边机制卡](../../settled_issues/2026-11-30-notes-owner-anchored-edges.md)、[存量处置卡](../../settled_issues/2026-11-30-notes-corpus-disposition.md)、[issue→note 边界卡](../../settled_issues/2026-11-30-backlog-note-handoff-boundary.md)、[提示词面契约卡](../../settled_issues/2026-11-30-prompt-surface-note-contract.md)、[体检三口径卡](../../settled_issues/2026-11-30-notes-steady-state.md)
> 产出的卡：上述五张
> 结论：DSH 制度把「形状」做硬、把「判断」留给人；本仓的产品是代码 + 提示词组成的智能体，提示词没有编译器兜底，所以必须在 Note 与交付面之间补一条 owner 边（`Owns`）、在 Note 与检查之间补一条 pin 边（`Pin`）、在写侧补一条取代裁决（`Supersedes`）。退役不再靠日历，靠 owner 变更 / pin 消失触发的派生视图；存量按四分法处置；bug 修复默认不产 Note，只有长出可复用规则时才产，且 Note 拥有规则、不拥有 bug 卡。
> 归档：2026-12-01

## 结论摘要

- **漂移不是「同步不勤」**：`dead path` 检查只证明路径还在，不证明语义还是那个；87/159 篇还带 `## 状态事实与载体`（事实副本），148/159 篇贴 `## 验证` 流水，50 篇直接引用 persona/提示词。Note 在持有状态，而 DSH 的 statelessness 不适用于它。
- **堆积不是「写得太多」**：0.21 篇/commit（vendor 0.057）；30 个文件名带 round/wave/batch/e2e；一篇 57 个二级节。骨架只问「有没有 `## 决定`」，不问「这是不是一个决定」；跨 agent 的唯一硬保证是 `pnpm verify`。
- **噪声不是「删得不够」**：197 archived vs 159 active，归档是移动不是过滤；退役没有触发，`release-runbook §0` 才跑一次机械审计。信噪比是**检索问题**：在当前改动点上，相关的那几篇能不能被算出来、过时的能不能被标出来。
- **补三条边**：`Owns`（一个交付面，活跃树内唯一）、`Pin`（具体门禁/spec/eval，或 `无 — 代价`）、`Supersedes`（旧 Note 或 `无`）。三行头换来点查、漂移、去重、退役四种能力；不新增门禁，扩 `notes-format` + probe。
- **转化口子**：`去向=note` 不是「材料性」的同义词。写 Note 前过三问——反事实（删了会不会做更差的决定）、单一 owner（指不指得到一个交付面）、重开（挡住哪个具体的错误）。三条都答不上 = 收据/提交，不是 Note。bug 修复默认走缺陷卡 + `## 修复证据` + commit；只有修复长出**可复用规则**（新守卫、所有权边界、负向保证、重引入条件）才写 Note，而且 Note 写规则、不写 bug 清单。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-11-30-notes-diagnosis.md](2026-11-30-notes-diagnosis.md) | 三类病的实测证据、DSH 插件四根与 notes 三不变的映射、三边设计与否决备选 | 2026-11-30 |
| [2026-11-30-note-routing.md](2026-11-30-note-routing.md) | issue/bug → Note 的现行规则、失败形状、三问准入与五路分流、bug 规则 | 2026-11-30 |
| [2026-11-30-prompt-surface.md](2026-11-30-prompt-surface.md) | 模型可见面的投影链、`content/` 逐字注入的证据、Note 写不变量不写文案的边界 | 2026-11-30 |
| [2026-11-30-notes-first-physical.md](2026-11-30-notes-first-physical.md) | 处置轮收口后的首次全量体检：285 个符号引用真腐化 2 个、三边全量生效只红 1 篇、`## 验证` 20.9% 收据密度、三个口径问题 | 2026-11-30 |

## 边界

- 本课题不重写 DSH 的 Agent Note 制度；只解释本仓为什么需要在它之上补一条 owner 边。
- 本课题不判单篇 Note 的去留；四分处置的逐篇工作表在[存量处置卡](../../settled_issues/2026-11-30-notes-corpus-disposition.md)。
- 本课题不替代 [design/](../../../../notes/README.md) 的现在时合同；结论落地形态以五张卡与最终 implemented Note 为准。
