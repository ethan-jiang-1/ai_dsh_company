---
name: agent-note-definition
description: Use when writing or updating a file under notes/ and before claiming a non-trivial change is done, to run the Agent Note definition of done — decide whether the change even deserves a Note, pick one lifecycle and one class, title the decision, record the alternatives that lost, point at the checks that pin it instead of pasting their output, wire the supersession check, and keep factual realization current in the same diff.
---

# 写 Note 的完成定义

适用：在 `notes/` 下新增或修改任何文件；以及任何非平凡变更宣布完成之前（同 diff 义务）。
规则唯一家 = [notes/README.md](../../../notes/README.md)——**本 skill 只管「按什么次序做、做到什么算完」，不复述规则**。

## 步骤

1. **先判“要不要写”，再判类，再搜。** 三个问题：这是**决定**还是**收据**？它**取代了谁**？**谁还会读**？
   - 只有代码、测试与现行文档说不清的**持久理由**才写 Note；局部 UI、纯机械修正、轮次流水**不写**——
     证据留在 commit/PR 与门禁红绿里。
   - 收据（轮次收尾、探针首跑、发布记录、状态快照）→ `snapshots/receipts/` 或 `snapshots/`，**不进 `notes/`**。
   - 是决定，再在活跃树（`notes/`、`docs/`、`_backlog/`）搜同一决定、同一机制或被否备选。
     完整取代 → 吸收独有理由后**同 diff 删旧文**并修入链；部分取代 → 双方互链、旧文加「被…取代」。
     都没搜就写 = 第二本账（D34/D36 两次实地案例）。
2. **定 lifecycle 与 class（都是闭集）。** 决定已随本次变更落地 → `implemented/<class>/`；
   已批未实施 → `proposed/<class>/`（头部之后带 `> 批准：…`，且有非空 `## 验收标准`）；
   被否的提案 → `rejected/<class>/`；未成熟的思考住 `_backlog/issues/`，不进 `notes/`。
   class 六选一：feature / bug-fix / simplification / architecture / process / testing（判据 = README §二）。
3. **一篇一决定。** 标题 = 决定句（`# Agent Note: <决定>`，不带日期）。一轮里有多条互不相干的决定 → 多篇；
   一轮只有证据、没有持久理由 → 不写。
4. **写骨架。** implemented = `## 问题` → `## 决定` → 技术节 → `## 备选方案` → `## 后果`；
   proposed 再加 `## 提案` / `## 验收标准` / `## 风险`。备选只记录真实考虑过的，不编造；后果写**付出与买到**。
5. **证据只留指针。** `## 验证` 最多写「哪条检查钉住它 + 红长什么样」；命令输出、提交号、文件清单、
   覆盖率数字**不进 Note**——它们会腐烂，且属于 commit/CI/收据。未验的如实写未验，不写成绿。
6. **事实落点保持现行。** 决定正文冻结（翻案 = 新 Note + 互链），但路径/符号/默认值随改动就地改新；
   不追变更史——Note 写现在时，历史归 git。
7. **归档走封存。** 不再指导新工作时：插入 `Archived: YYYY-MM-DD` → `pnpm notes:seal --write` → 修或删**入链**。
   归档后正文零改动，**永远不修归档件的出链**（允许腐烂）。

## 完成判据

- [ ] 第 1 步答过，且「为什么写 / 取代了谁 / 谁还会读」在 Note 里说得出。
- [ ] 收据/流水没有写进 `implemented/`；一篇只装一个决定。
- [ ] 路径 = `{lifecycle}/{class}/yyyy-mm-dd-<slug>.md`，class 合法，日期 = 首次提出日。
- [ ] 头部三行逐字合法（`# Agent Note:` / 空行 / `Status:`），状态与目录同轴。
- [ ] 新写（日期 ≥ 2026-12-01）满足完整骨架：`## 问题` 开头 + `## 决定` + `## 备选方案` + `## 后果`。
- [ ] 「备选方案」非空，且每条是真考虑过的（不是凑数的稻草人）。
- [ ] 验证节是**指针**：点名实跑的检查与红形态，没有粘贴输出/SHA/清单。
- [ ] 若取代了旧 Note：旧文有回链（或已归档封存）；archived 未被回写。
- [ ] `pnpm verify` 全绿（`notes-tree` / `notes-format` / `notes-supersession` / `notes-archive-seal`）。

## 指针（别复述）

规则与词表 = [notes/README.md](../../../notes/README.md)；收尾动作清单 = [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)；
删除/合并/归档判据 = [notes-consistency-audit](../notes-consistency-audit/SKILL.md)；
RFC 执行合同（TDD 红绿环）= [proposed/AGENTS](../../../notes/proposed/AGENTS.md)。
