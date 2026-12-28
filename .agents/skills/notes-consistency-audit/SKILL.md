---
name: notes-consistency-audit
description: Use when notes/ feels noisy or conflicting, a mechanism is re-decided, post-migration, or pre-release — dispose Notes (delete/merge/archive/keep) by future decision value, apply calibrated examples, seal archives, and repair inbound links.
---

# notes/ 处置：删 / 合并 / 归档 / 留

适用：`notes/` “打架”或“像年鉴”、机制重决、迁移后、大版本前。单篇写法 → [agent-note-definition](../agent-note-definition/SKILL.md)。
规则唯一家 = [notes/README.md](../../../notes/README.md)。原则：**目录树是清单，现行合同是 now，最新决定赢；报告不是 Note；字数与年龄只是线索，不是判据。**

## 步骤

1. **机械基线。** 跑 `pnpm notes:audit`（只读工作表，含 `rejected` 活 `docs/` 入链缺口）、`pnpm notes:seal`（无 `--write` 只报不写）、`pnpm notes:for <path>`（活跃树 + `Owns` 置顶 + `rejected/` + 合同反查；考古加 `--archived`）、`pnpm notes:drift`；`.rgignore` 默认屏蔽 `/notes/archived/`。产出：入链、死路径、取代缺回链、孤儿 `rejected`、状态行异常、三边缺口、封条一致性。
2. **定现行真值。** 列「机制 → 现行 owner」（合同 / 代码符号 / 门禁 / Note `Owns`）；指不到的先别判旧文对错。
3. **逐篇四分**（一结论 + 一行证据）：
   - **delete**：纯小 UI/机械改动且理由已完整落入代码/文档/测试 → 删整篇并修入链。本地 bug 修复、性能、新能力、实质行为或所有权决定**不因实现小**而合格。
   - **merge**：批次/轮次稿已被完整吸收 → 先补迁独有理由，再删/并并修入链。部分吸收 = 保留互链，不 merge。
   - **archive**：已交付且不再指导新工作但有历史价值 → `archived/<class>/`，插 `Archived:` 行、`pnpm notes:seal --write`、修/删**入链**。**硬留活红线（对齐 `vendor/dsh`，不论年龄字数）**：备选、所有权边界、负向保证、durable/wire 语义、安全规则、重引入条件，或仍被活合同依赖时**禁归档**。
   - **keep**：现行决定 owner（决定+备选+后果）或仍阻可信重开（活跃 `rejected/` 受 `notes-supersession` 活 `docs/` 入链守护，过时才整篇删）。
   - **owner 异常**：缺 `Owns` = 回填候选；两主 = 合并或换锚点；owner 面消失 = 先判死路径。
4. **执行。** 删除须用户点头；归档仅四步（移动 / `Archived:` / 重记 manifest / 修入链），正文零改动。移动/删除同 diff 修全部反链；`pnpm verify` 与 `pnpm notes:audit` 双绿。keep 同 diff 补三边；`Owns` 回填后删旧 `## 状态事实与载体` 表。
5. **留痕。** 报告落 `_backlog/_archive/research/notes-consistency/<日期>-<范围>.md`（非 Note）：范围、命令、四分表、已执行/待批、残余。仅规则/机制变更才写 Note。
6. **防复发。** 同类漂移复发第二次 → 按 policy §P2 提门禁改动。

## 成对样例（校准，不按字数）

- **delete**：`2026-11-10-docs-layer-restructure`（目录清单被 `docs/README` 与 `docs/AGENTS` 两次取代，纯流水）；`2026-11-11-handoff-gap-closure`（0.11.3 收据；owner = `bootstrap.md` / `release.md`）。
- **keep**：`2026-10-09-implemented-note-currency`（定义事实改新 vs 正文冻结）；`2026-11-10-architecture-rationale`（单包/角色/preset 边界）；仍反直觉且未失效的用户否决（如「不 vendor patch」）。
- **archive**：被后续机制完整替代的迁移记录、已退役能力实施记录。

## 红旗

- 标题含「轮/批/收口/wave」且 `## 决定` ≥5 条互不相干 → 先判 **merge/split**。
- 自述「不是新决定 / 只记测量 / 批次流水」→ 收据，不进 `notes/`。
- 状态为 implemented 但首节是「方案/实施顺序」→ 提案体残留，改现在时或删。
- 两篇同面且规则冲突 → 现行合同/代码赢，旧文标「被…取代」或归档。
- 封条不符 → 查绕过 `notes:seal` 的来源，禁 `--write` 掩盖。

## 输出模板

```markdown
# notes 处置 · <日期> · <范围>
命令：`pnpm notes:audit` / `pnpm notes:seal` / `pnpm verify`
现行真值：<机制 → 合同/代码/门禁>

| Note | Owns | 结论 | 证据（行） | 吸收者 / 动作 |
|---|---|---|---|---|

## 待用户点头
- <删除整篇 / 删除仍有引用的 Note>：理由 + 恢复路径（git 提交）

## 已执行 / 残余
```

## 指针

[notes/README.md](../../../notes/README.md) · [agent-note-definition](../agent-note-definition/SKILL.md) · [close-out-definition](../close-out-definition/SKILL.md) · `pnpm notes:audit` / `pnpm notes:seal` · [testing.md](../../../docs/testing.md)
