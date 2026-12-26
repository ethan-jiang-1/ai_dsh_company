---
name: agent-note-definition
description: Use when writing or updating a file under notes/ and before claiming a non-trivial change is done, to run the Agent Note definition of done — decide whether the change even deserves a Note, pick one lifecycle and one class, title the decision, record the alternatives that lost, point at the checks that pin it instead of pasting their output, wire the supersession check, and keep factual realization current in the same diff.
---

# 写 Note 的完成定义

适用：在 `notes/` 下新增或修改任何文件；以及任何非平凡变更宣布完成之前（同 diff 义务）。
规则唯一家 = [notes/README.md](../../../notes/README.md)——**本 skill 只管「按什么次序做、做到什么算完」，不复述规则**。

## 步骤

1. **先判“要不要写”，再判类，再搜。** 三个测试（全过才写）：
   - **反事实**：删掉它，下一个 agent 会不会在同一交付面做一个更差的决定？不会 → 不写。
   - **单一 owner**：它能指到一个现在就能打开的交付面吗？指不到 → 不是决定。
   - **重开**：它挡住哪一个具体的、可能被重新提出的错误？说不出 → 是收据。
   - 分流：决定 → `notes/`；收据/证据 → commit 或 `snapshots/receipts/`；现在时事实 → `docs/` 或代码；
     没想清楚的思考 → `_backlog/issues/`；prompt 一句文案调优/局部 UI → 不写。
   - **bug 修复默认不产 Note**：只有修复长出可复用规则（守卫 / 所有权边界 / 负向保证 / 重引入条件）才写，
     且写规则、不写 bug 清单。判据 = [issue→note 材料](../../../_backlog/_archive/research/notes-governance/2026-11-30-note-routing.md)。
   - 是决定，再在活跃树（`notes/`、`docs/`、`_backlog/`）与 `notes/rejected/` 目录树搜索同一决定、同一机制或被否路线（改具体文件先跑 `pnpm notes:for <path>`；`.rgignore` 默认屏蔽 `notes/archived/`）。
     完整取代 → 吸收独有理由后**同 diff 删旧文**并修入链；部分取代 → 双方互链、旧文加「被…取代」。
     若满足某篇 `notes/rejected/` 的重启条件并落地：**全量复活** = 吸收独有理由进新 `implemented/` Note 并删旧 `rejected/`、同 diff 摘掉活 `docs/` 合同链接；**局部复活** = 收窄旧 `rejected/` 适用范围并互链。
     都没搜就写 = 第二本账（历史上因此多次返工）。
2. **定 lifecycle 与 class（都是闭集）。** 决定已随本次变更落地 → `implemented/<class>/`（**核心决定同 diff 挂回所属活 `docs/` 合同页**，不建集中决策台账）；
   已批未实施 → `proposed/<class>/`（头部之后带 `> 批准：…`，且有非空 `## 验收标准`）；
   被否的提案 → `rejected/<class>/`（**必须同 diff 挂回所属活 `docs/` 合同页**，`notes-supersession` 强制；已落地的移除/禁用仍归 `implemented/`，不进 `rejected/`）；未成熟的思考住 `_backlog/issues/`，不进 `notes/`。
   class 六选一：feature / bug-fix / simplification / architecture / process / testing（判据 = README §二）。
3. **一篇一决定。** 标题 = 决定句（`# Agent Note: <决定>`，不带日期）。一轮里有多条互不相干的决定 → 多篇；
   一轮只有证据、没有持久理由 → 不写。
4. **写骨架 + 三边。** implemented = `## 问题` → `## 决定` → 技术节 → `## 备选方案` → `## 后果`；
   正文之前写 `> Owns:`（一个交付面，活跃树唯一）、`> Pin:`（具体门禁/spec 路径，或 `无 — 代价`）、
   `> Supersedes:`（旧 Note 路径 / `部分 …` / `无`）。proposed 再加 `## 提案` / `## 验收标准` / `## 风险`。
   备选只记录真实考虑过的，不编造（**反口号审计**：禁稻草人备选表演，引用的命名原则须写明改变了哪一具体决策）；后果写**付出与买到**。提示词面写**行为不变量**，不抄文案。
5. **证据只留指针。** `## 验证` 最多写「哪条检查钉住它 + 红长什么样」；命令输出、提交号、文件清单、
   覆盖率数字**不进 Note**——它们会腐烂，且属于 commit/CI/收据。未验的如实写未验，不写成绿。
6. **事实落点保持现行。** 决定正文冻结（翻案 = 新 Note + 互链），但路径/符号/默认值随改动就地改新；
   不追变更史——Note 写现在时，历史归 git。
7. **归档走封存。** 不再指导新工作时：插入 `Archived: YYYY-MM-DD` → `pnpm notes:seal --write` → 修或删**入链**。
   归档后正文零改动，**永远不修归档件的出链**（允许腐烂）。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：不得借 Note/RFC 擅改 `vendor/dsh/` 或主动提议升 pin，调整仅限人类显性指令经 `sync-dsh.ts` 与上游同步）。
- [ ] 第 1 步答过，且「为什么写 / 取代了谁 / 谁还会读」在 Note 里说得出。
- [ ] 收据/流水没有写进 `implemented/`；一篇只装一个决定。
- [ ] 路径 = `{lifecycle}/{class}/yyyy-mm-dd-<slug>.md`，class 合法，日期 = 首次提出日。
- [ ] 头部三行逐字合法（`# Agent Note:` / 空行 / `Status:`），状态与目录同轴。
- [ ] 新写（日期 ≥ 2026-12-01）满足完整骨架：`## 问题` 开头 + `## 决定` + `## 备选方案` + `## 后果`。
- [ ] 「备选方案」非空且均为真考虑过的方案（过反口号审计：禁稻草人表演，命名原则须指明改变了哪一具体决策）。
- [ ] 三边齐全（所有 implemented，不按日期）：`Owns` 在活跃树唯一（锚点：ASCII 符号 / 标题原文 / 标题 slug）、`Pin` 是可解析的具体检查——真钉不住才写 `无 — 代价`，且代价答「为什么没有可观察的失败」而非「存量/未钉」、`Supersedes` 有裁决。
- [ ] 没把 prompt 文案抄进 `## 决定`；没在 `content/` 或 `SKILL.md` 写维护指针。
- [ ] bug 修复：先答“长出了哪条可复用规则”，答不出就不写。
- [ ] 验证节是**指针**（全部 implemented 带 commit SHA / `N passed` / `N/M` / `×N` / `ALL PASS` 即红）：点名会红的检查与红形态；输出归 commit，收据归 `snapshots/receipts/`。
- [ ] 若取代了旧 Note 或复活了 `rejected/` 禁区：旧文有回链/复活核销（或已归档封存）；`rejected/` 均已挂回活 `docs/` 合同页；archived 未被回写。
- [ ] `pnpm verify` 全绿（`notes-tree` / `notes-format` / `notes-supersession` / `notes-archive-seal`）。

## 指针（别复述）

规则与词表 = [notes/README.md](../../../notes/README.md)；收尾动作清单 = [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)；
删除/合并/归档判据 = [notes-consistency-audit](../notes-consistency-audit/SKILL.md)；
RFC 执行合同（TDD 红绿环）= [proposed/AGENTS](../../../notes/proposed/AGENTS.md)。
