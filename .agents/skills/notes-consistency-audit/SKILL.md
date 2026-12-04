---
name: notes-consistency-audit
description: Use when notes/ feels noisy or self-contradictory, when a mechanism is re-decided, after a migration, or before a major release, to run the Agent Note disposition pass — decide delete vs merge vs archive vs keep by future decision value (not age or size), apply the calibrated examples, seal archived triplets, and repair inbound links.
---

# notes/ 处置：删 / 合并 / 归档 / 留

适用：`notes/` 读起来“打架”或“像年鉴”；某机制被重新决定；迁移后；大版本前。
**不适用**：单篇 Note 的写法（→ [agent-note-definition](../agent-note-definition/SKILL.md)）。

规则唯一家 = [notes/README.md](../../../notes/README.md)；本 skill 只管**次序与判据**，不复述词表。
原则：**目录树是清单，现行合同是 now，最新决定赢；报告不是 Note；字数与年龄只是发现线索，不是判据。**

## 步骤

1. **机械基线。** `pnpm notes:audit`（只读工作表，含 `rejected` 活 `docs/` 入链缺口）+ `pnpm notes:seal`（封存完整性，不带 `--write` 只报不写）+
   `pnpm notes:for <path>`（默认仅查活跃树、`Owns` 置顶、含 `rejected/` 与合同反查；历史考古加 `--archived`）/ `pnpm notes:drift`。仓根 `.rgignore` 默认屏蔽 `/notes/archived/`。
   *完成*：拿到每篇入链、死路径、取代缺回链、孤儿 `rejected`、状态行异常、三边缺口，以及归档封条是否一致。
2. **定现行真值。** 画「机制 → 现行 owner」表：合同文档 / 代码符号 / 门禁 / **Note 的 `Owns` 面**。
   *完成*：每条被 Note 断言的行为都能指到一个**现在**的 owner；指不到就先别判旧文对错。
3. **逐篇四分**（一篇只给一个结论，附一行证据）：
   - **delete**：只记小 UI 调整或纯机械改动，理由已被代码/文档/测试完整承载 → 整篇删，修入链。
     本地 bug 修复、性能改动、新能力、实质行为或所有权决定**不因实现小**而合格。
   - **merge**：批次/轮次稿，其持久决定已被另一篇 Note、合同或门禁完整吸收 → 先补全旧文独有理由，
     再删/并，并修入链。部分被吸收 = 保留双方互链，不 merge。
   - **archive**：已交付、完整、理由不太可能再指导新工作，但仍有历史决定价值 → `archived/<class>/`，
     插 `Archived:` 行、`pnpm notes:seal --write`、修或删**入链**。**硬留活红线（对齐 `vendor/dsh`，不论年龄与字数）**：以下任一仍有效就**必须留在活跃树**——
     备选、所有权边界、负向保证、durable/wire 语义、安全规则、重引入条件，或仍被活跃 `docs/decisions.md` 现行 D 号 / 活合同依赖（严禁归档后令现行 D 号沦为零活载体，`ledger-routing` 直接判红）。
   - **keep**：仍是现行决定的 owner（决定 + 备选 + 后果），或仍能阻止一个可信的重开（活跃 `rejected/` 同受 `notes-supersession` 活 `docs/` 入链守护，过时才整篇删）。
   - **owner 面无主 / 两主**：`Owns` 缺 = 回填候选；同一面两篇 = 合并或换锚点；owner 面已不存在 = 先判死路径。
4. **执行。** 删除需用户点头；归档只做四件事（移动 / `Archived:` 行 / 重记 manifest / 修入链），正文零改动。
   移动或删除后同 diff 修全部反链；`pnpm verify` 与 `pnpm notes:audit` 都要绿。keep 的 Note 同 diff 补三边；
   旧 `## 状态事实与载体` 表在 `Owns` 回填后删除（它不再是第二事实源）。
5. **留痕。** 报告落 `_backlog/_archive/research/notes-consistency/<日期>-<范围>.md`（不是 Note）：
   范围、命令、四分表、已执行/待批、残余。只有**规则或机制变了**才写 Note。
6. **防复发。** 同一类漂移第二次复发 → 按 policy §P2 提议门禁改动；不靠下一次人工清扫。

## 成对样例（校准，不按字数）

**delete**（已交付但只是机械/局部）：

- `2026-11-10-docs-layer-restructure`：门与合同的目录清单被 `docs/README` 与 `docs/AGENTS` 两次取代，正文已是历史流水。
- `2026-11-11-handoff-gap-closure`：0.11.3 收尾收据；`bootstrap.md` 与 `release.md` 才是现行 owner。

**keep**（仍有未来指导价值）：

- `2026-10-09-implemented-note-currency`：区分「事实落点改新」与「决定正文冻结」，是全部 Note 维护规则的根。
- `2026-11-10-architecture-rationale`：单包/角色/preset 的边界，删了就会有人重新发明第二个包。
- 被用户裁决过、且理由仍反直觉的否决（如「不 vendor patch」）：保留直到触发条件消失。

**archive**（完整、历史价值、不再指导）：被后续机制完整替代的迁移记录、已退役能力的实施记录。

## 红旗

- 标题带「轮 / 批 / 收口 / wave」且 `## 决定` 是 ≥5 条互不相干项 → 先判 **merge/split**，不直接 keep。
- 状态行/正文自述「不是新决定 / 只记测量 / 批次流水」 → 收据，不进 `notes/`。
- 首节是「方案 / 实施顺序」而状态是 implemented → 提案体残留，改写成现在时或删。
- 两篇都自称同一机制的 owner 且规则不一致 → 现行合同/代码赢，旧文加「被…取代」或归档。
- 归档件内容与封条不符 → 先查是谁绕过了 `notes:seal`，不要用 `--write` 掩盖。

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

## 指针（别复述）

规则与词表 = [notes/README.md](../../../notes/README.md)；Note 写法 = [agent-note-definition](../agent-note-definition/SKILL.md)；
收尾与语义审 = [close-out-definition](../close-out-definition/SKILL.md)；机械面 = `pnpm notes:audit` / `pnpm notes:seal`；
证据分层 = [testing.md](../../../docs/testing.md)。
