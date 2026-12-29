---
name: agent-note-definition
description: Use when writing or updating notes/ files or completing a non-trivial change — decide if a Note is warranted, pick closed lifecycle/class, draft decision+alternatives+consequences with pointer-only evidence, wire supersession, and keep factual paths current in the same diff.
---

# 写 Note 的完成定义

适用：增改 `notes/` 文件，或非平凡变更收尾（同 diff 义务）。规则唯一家 = [notes/README.md](../../../notes/README.md)；本 skill 只管次序与完成判据。

## 步骤

1. **先判要不要写，再搜重。** 三测全过才写：
   - **反事实**：删掉它，下个 agent 会否在同一交付面做更差的决定？不会 → 不写。
   - **单一 owner**：能否指到现成交付面？不能 → 不是决定。
   - **重开**：挡住哪一个具体的可重提错误？说不出 → 是收据。
   - 分流：决定 → `notes/`；收据/证据 → commit 或 `snapshots/receipts/`；现行事实 → `docs/` 或代码；未成熟思考 → `_backlog/issues/`；文案微调/局部 UI → 不写。
   - **bug 修复与纯重构/拆并/补覆盖默认不产 Note**：仅当长出可复用规则（守卫/所有权边界/负向保证/重引入条件）才写规则，不写施工日记或清单（判据 = [issue→note 材料](../../../_backlog/_archive/research/notes-governance/2026-11-30-note-routing.md)）。
   - 确认要写后先查重：改文件先跑 `pnpm notes:for <path>`，并搜活跃树（`notes/`、`docs/`、`_backlog/`）与 `notes/rejected/`（`.rgignore` 默认屏蔽 `notes/archived/`）。
     - 完整取代 → 吸收独有理由后**同 diff 删旧文**并修入链；部分取代 → 互链，旧文标「被…取代」。
     - 命中 `notes/rejected/` 重启条件：**全量复活** = 吸收进新 `implemented/`、删旧 `rejected/`、同 diff 摘活 `docs/` 链接；**局部复活** = 收窄旧文范围并互链。
     - 未搜即写 = 第二本账。
2. **定闭集 lifecycle 与 class。**
   - `implemented/<class>/`：已落地；核心决定同 diff 挂回活 `docs/` 合同页（不建集中台账）。
   - `proposed/<class>/`：已批未实施；头部后带 `> 批准：…` 与非空 `## 验收标准`。
   - `rejected/<class>/`：被否提案；**必挂回活 `docs/` 合同页**（`notes-supersession` 强制）。已落地的移除/禁用仍归 `implemented/`。
   - class 六选一：`feature` / `bug-fix` / `simplification` / `architecture` / `process` / `testing`（README §二）。
3. **一篇一决定 + 合法头路径。** 路径 = `{lifecycle}/{class}/yyyy-mm-dd-<slug>.md`（日期 = 首次提出日）；前三行逐字合法（`# Agent Note: <决定>` / 空行 / `Status:`，无日期，与目录同轴）。多条独立决定拆多篇；纯证据不写。
4. **写骨架 + 三边。**
   - `implemented`（日期 ≥ 2026-12-01 必齐）：`## 问题` → `## 决定` → 技术节 → `## 备选方案` → `## 后果`。`proposed` 加 `## 提案` / `## 验收标准` / `## 风险`。
   - 正文前写三边（所有 `implemented`，不按日期）：`> Owns:`（活跃树唯一；锚点 = ASCII 符号 / 标题原文 / slug）、`> Pin:`（具体门禁/spec，真钉不住写 `无 — 代价` 并答「为何无可见失败」，禁写「存量/未钉」）、`> Supersedes:`（旧 Note 路径 / `部分 …` / `无`）。
   - 备选须真考虑过（**反口号审计**：禁稻草人，命名原则须指明改变了哪一决定）；后果写**付出与买到**。提示词面写**行为不变量**，不抄文案进 `## 决定`，不在 `content/` 或 `SKILL.md` 写维护指针。
5. **证据只留指针。** `## 验证` 只写「检查名 + 红形态」。禁进 Note：命令输出、commit SHA、`N passed`、`N/M`、`×N`、`ALL PASS`、文件清单、覆盖率数字（归 commit/CI/`snapshots/receipts/`）。未验写未验。
6. **事实落点保持现行。** 决定正文冻结（翻案 = 新 Note + 互链）；路径/符号/默认值随改就地更新。写现在时，历史归 git。
7. **归档封存。** 停指导新工作时：插 `Archived: YYYY-MM-DD` → `pnpm notes:seal --write` → 修/删**入链**。归档后正文零改动，**不修出链**。

## 完成判据

- [ ] 遵守 [policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)。
- [ ] 第 1 步三测/查重/bug 规则门槛均答过；一篇一决定，无收据混入 `implemented/`。
- [ ] 路径、class、头部三行、骨架（≥ 2026-12-01）与三边均合法（`Owns` 唯一、`Pin` 可解析或合格代价、`Supersedes` 已裁决）。
- [ ] 备选过反口号审计；无 prompt 文案拷贝或 `content/`/`SKILL.md` 维护指针；验证节零禁止数字/输出。
- [ ] 取代/复活核销完整，`rejected/` 已挂活 `docs/`，archived 零回写。
- [ ] `pnpm verify` 全绿（`notes-tree` / `notes-format` / `notes-supersession` / `notes-archive-seal`）。

## 指针

[notes/README.md](../../../notes/README.md) · [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾) · [notes-consistency-audit](../notes-consistency-audit/SKILL.md) · [proposed/AGENTS](../../../notes/proposed/AGENTS.md)
