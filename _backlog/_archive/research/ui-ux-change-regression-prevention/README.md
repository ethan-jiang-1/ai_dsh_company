---
status: 已定性
opened: 2026-12-05
---

# UI/UX 变更防回归架构与测试资产重构：从 `BUG-544..574` 自然实验看如何避免「改一次 UI 露一串 Bug」

> 问题：为什么四轮 UI/UX 大改屡次引爆 24–143 张缺陷卡，甚至在 Defense Wave 1–3 全部落地并全绿之后仍立即逃逸 31 张 P0/P1 UI/UX 缺陷（`BUG-544..574`）？在门禁（72/72）、冒烟（20/20）、探针（6/6）全部封顶且严守 `vendor/dsh` 零改动的前提下，今后避免 UI/UX 改动露出成片缺陷的最合理工程组合是什么？
> 消费者：用户 2026-12-05 委托的 UI/UX 变更防回归专题调研（承接已归档 [post-ux-bug-leakage-anatomy](../post-ux-bug-leakage-anatomy/README.md)，以 Wave 1–3 落地后的 `BUG-544..574` 为自然实验做纵深复盘）。
> 产出的卡：[UI/UX 变更防回归四层体系 Note](../../../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md)（已实现；四层防线、8 条无擦除交互旅程、`cdp-probe` 压力审计与 WCAG Contrast 修复已合并落地并经独立盲审复核零阻塞）
> 归档：2026-12-05
> 结论：靠继续堆砌结构门禁或事后 `BUG-nnn` 单测已触及边际零收益（`BUG-184..574` 具名守卫已达 100%，但 14 天逃逸率反升至 `53.89 bugs/100 commits`，Client UI 占 54.9%）。`BUG-544..574` 揭示了 Wave 1–3 之后的四道真实防线断层：① 架构缝「建成未强制」（`registerCompanySlot` 仅 1/29 槽位接入、`createScopedStore` 仅 2/9 仓接入、`workshop-sessions` 顶层 `const Map` 绕过 R5）；② Keyless 测试停留在「5/22 槽位孤立只读渲染 + 假 `useResource` + 失真种子」；③ 真浏览器 `ui-scene`/`cdp-probe` 跑在「空盘宽屏单标签 + 合成 DOM 假卡片 + 零点击/零键盘/零 `390px` 实战」上；④ 缺乏针对大爆炸 UI 提交、神文件与过时 UI Skill（`company-ui-change-definition` 仍只查双语文案且链向不存在的 `client-copy` 门禁）的过程护栏。今后最优解是零新增 gate/probe 的四层组合：AST 强制架构缝 + 升级 Keyless 全槽位/8 条端到端交互旅程 + 真浏览器压力盘/命中检测/窄屏键盘/vendor 钩子心跳 + 6 轴 UI 完成定义与垂直小切片。

> **性质声明**：本题全部材料为只读实证调研与方案设计，未修改任何产品代码、测试、门禁、Skill 或 `vendor/dsh/`。文中计数、文件行数、提交 SHA 与源码盲区均取自 2026-12-05 当前工作树与 Git 历史实盘查验。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-05-git-history-and-post-wave3-escape-audit.md](2026-12-05-git-history-and-post-wave3-escape-audit.md) | 纵向历史 + 自然实验实证：四轮 UI/UX 变更→缺陷爆发时间线、Wave 1–3 后逃逸 `BUG-544..574`（31 张）MECE 穿透聚类与七道现行防线逐项盲区 | 2026-12-05 |
| [2026-12-05-prevention-architecture-and-future-playbook.md](2026-12-05-prevention-architecture-and-future-playbook.md) | 今后怎么做：测试/Gate 能力边界表、零新增 Gate/Probe 的四层防回归体系、对 `BUG-544..574` 的反事实回测、分期路线与待拍板取舍 | 2026-12-05 |

## 与前序研究的增量关系

- 已归档专题 [post-ux-bug-leakage-anatomy](../post-ux-bug-leakage-anatomy/README.md) 于 2026-12-05 早晨剖析了 `BUG-400..543` 并催生了 Defense Wave 1–3（真 `SlotRenderer`、`ui-scene` 接入 CI、R3/R4/R5 适应度函数、`dsh-contract-fixtures`、Host/Client 六维矩阵、`createScopedStore` 与 `registerCompanySlot`）。
- **本专题的增量价值**：以 Wave 1–3 全部落地后紧接着爆发的 **`BUG-544..574`（31 张，含 1 P0 + 30 P1）** 为严格「自然实验」，回答两个前序研究尚未回答的问题：
  1. **新防线全绿之后，为什么仍然立刻漏出了 31 个 UI/UX Bug？**（精确到 `company-panel-contract-generator.spec.ts`、`cdp-probe.mjs`、`ui-scene.entry.mjs`、`client-css.spec.ts`、`company-static-audit.mjs`、`company-ui-change-definition/SKILL.md` 的源码级穿透路径。）
  2. **在 `checks/gates/`（72/72）、`MAX_SMOKES`（20/20）、`MAX_PROBES`（6/6）全部触顶且 `vendor/dsh` 零改动的约束下，哪些手段性价比最高、哪些做法是反模式（如截图像素对比、`pre-push` 塞 Chromium、继续堆 `BUG-nnn` 散点单测）？**
