# Agent Note: 加工环路的入口与事实检查点

Status: implemented

> Owns: `docs/guides/dev-loop.md`
> Pin: `backlog-liveness`
> Supersedes: 无

> 批准：用户 2026-11-13「按照我们的流程，把这个落地吧」
> 上游：[问题卡](../../../_backlog/_archive/settled_issues/2026-11-13-workflow-entry-and-fact-checkpoint.md)（已结）

## 问题

fresh-context 走查暴露的不是一处缺口，而是四层：

1. **入口**：活跃 `_backlog` 没有合法可开工任务——`待落地` 被写得像「下一步」，但它只是等授权；
   fresh agent 只能纸面假设「用户点名」才敢继续。
2. **一致性**：沿路撞到六处文档自相矛盾（落地出口 vs `implementation` 不建 Note、proposed 定义 vs 唯一 RFC
   已部分实现、`data-model` 声称有 readers/writers 表头却没有、`src/README` 命令数、`triggers.md` 不收用户点名等）。
3. **发现**：事实/载体问题不是任何一步的必答项，`company-root-carriers` 要等 `verify` 才红——代码已经写完。
4. **验收**：`proposals` 只查「验收」标题、`notes-liveness` 只查「决定」标题、`backlog-liveness` 只查非空，
   「测试通过」「见 RFC」也能绿；语义审连续 24 次标「未执行」。

证据 = [fresh agent 走查](../../../_backlog/_archive/research/workflow-entry-and-fact-checkpoint/2026-11-13-fresh-agent-walkthrough.md) /
[规则 × 门禁对账](../../../_backlog/_archive/research/workflow-entry-and-fact-checkpoint/2026-11-13-workflow-gate-audit.md)。

## 决定

四层各自落地为可执行的入口或门禁：

1. **入口握手**：`待落地` = 等授权，不是任务源；用户让「从卡里挑」= 先列候选 + 请示。
   住 `_backlog/AGENTS.md` 的入口铁律与根 `AGENTS.md` 的任务源一句，两处都是现行指针。
2. **六处矛盾逐条消账**：`_backlog/README.md` 的落地出口改成「去向落点 + 真证据」；半实施 RFC 已毕业到
   `implemented/feature/`；`src/README` 不再抄命令计数（D28）；FTS 的页数触发写回 issue 卡、`triggers.md`
   只收可观察事件；notes 的 proposed 定义随 D79 换新模型。
3. **事实检查点**：`dev-loop §1/§3` 的切片与四问前置「事实 / 唯一入口 / 读载体 / 环境轴」；卡模板加
   `## 事实与读者`；`notes/AGENTS.md`、`tests/AGENTS.md` 作为按目录自动注入的门牌；`_backlog/AGENTS.md`
   只加指针，不复述第二份手册。
4. **验收可执行**：`backlog-liveness` 对 `待落地` 卡的 `## 验收标准` 与 `## 落地证据` 要求命令/脚本/Given/assert；
   `proposals` 自 2026-11-30 起同样要求 `## 验收标准` 带可执行标记（`pnpm`/`node`/`git`/`rg`/`source`/`npx` 命令、
   Given-When-Then 或 `assert`），并配负例（写「测试通过」→ 红）。

**与 D79 的边界**：notes 侧的 `## 状态事实与载体` / `## 未覆盖轴` 必填与 `notes-liveness` 已被
[notes/ 全量对齐 DSH](2026-11-30-dsh-agent-note-alignment.md) 取代；本 Note 只保留入口、一致性、
事实检查点与「验收可执行」四条仍现行的决定，不再要求旧节。

## 事实与载体

- 事实：入口规则（`待落地` ≠ 任务源）、四问式事实检查点、验收的可执行判据。
- 唯一入口：`_backlog/AGENTS.md`（入口）+ `docs/guides/dev-loop.md` §1/§3（执行）+
  `notes/AGENTS.md`（写 Note 的门）+ 根 `AGENTS.md`（任务源一句）。
- 读载体：fresh agent、卡/RFC/Note 作者、门禁维护者。
- 写载体：同上 + `checks/lib/backlog-liveness.mjs`、`checks/gates/proposals.mjs`。
- 一致性判据：同一规则只住一个 owner；门牌只指路；模板与门禁同 diff；允许的偏离（`implementation` 不建 Note）
  必须在入口处写明。

## 备选方案

**先加更多测试资产**：资产是锤子；不先修入口与一致性，fresh agent 会先卡在「没活 / 两份说法」。

**新流水线或新索引**：现有 `_backlog`/`notes`/门禁够用；新层只会再造一本账。

**每个目录都放 AGENTS.md**：门多了是噪音；只加 `notes/`、`tests/` 两扇，`_backlog/AGENTS.md` 改一行指针。

**把语义审做成门禁**：机器只能判形状；语义审要人或独立 agent，门只保证载体在场。

**一步全上 P0/P1/P2**：入口没修就加事实门，fresh agent 仍会先卡在「没活」；按档推进并各自验收。

## 后果

- **得到**：入口可判定（一句话说出「现在能不能开工」）；规则单一 owner；事实/载体在动工前被点名；
  「验收可执行」从散文变成两道门禁。
- **付出**：模板与门禁要同 diff 维护；卡与 RFC 的验收不能再用「测试通过」交差。
- **放弃独立 `acceptance-carrier` 门禁**：`command-refs`、`bare-path`、卡侧可执行检查、RFC 可执行检查已覆盖
  主要路径；再建一道逐 bullet 的载体门，误报成本高于收益。复发触发 = 出现一条「没有可解析载体却过门禁」的
  验收（那时再建，并带 zz 负例）。`handoff-carrier` / `env-bound-evidence` 两条同类，按同一触发再做。
- **偏差**：`data-model` 没有加「读者」列——逐行读者不可知，改成「读者/写者由 RFC 事实与载体或 Note 决定/后果
  正文点名」，比空列诚实。
- **被取代的部分**：notes 侧的 `状态事实与载体`/`未覆盖轴` 必填与 `notes-liveness` 已由 D79 退役，见上。

## 验证

- 可执行验收的负例（真树实跑）：临时建一篇 `zz-prose` RFC（`## 验收标准` 写「测试通过即可。」）
  → `FAIL proposal-scheduled: … 的「## 验收标准」没有可执行标记 …`；删文件 → `OK proposal-scheduled ×1`。
- 判据回归：`tests/checks/proposals.test.mjs`（5 例：prose 红 / 命令绿 / 缺批准红 / 状态错位红 / 空目录绿）。
- 卡的验收可执行判据回归 = `checks/lib/backlog-liveness.mjs` 的 `EXECUTABLE` 与负例（见该门禁头注）。
- `pnpm verify` ALL PASS；`pnpm test:checks` 16/16。
