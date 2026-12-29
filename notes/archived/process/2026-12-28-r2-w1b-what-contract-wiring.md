# Agent Note: Left-End What 契约进入 issue / RFC 模板并接线 W0A 文件

Status: implemented
Archived: 2026-12-29

> Owns: `_backlog/issues/README.md`
> Pin: `md-links`
> Supersedes: 无

## 问题

二轮 confidence gate G1–G3 复核确认：W0A 承诺的 Left-End What 锁（Behavioral What、失败路径 User Stories、Schema/硬不变量、预约定公开 Seam、Out of Scope）没有进入任何真实模板；`CODING_STANDARDS.md` 只有 2 条活链、`GLOSSARY.md` 只有 1 条活链且被 `_backlog/methods/requirements-elicitation.md` 的「不要建平行词表」一句直接反驳。

## 决定

1. `_backlog/issues/README.md` 模板新增 `## What 契约` 必填节（Current -> Desired / 失败路径 User Stories / Schema 与硬不变量 / 预约定公开 Seam + 1 行权衡 / Out of Scope）。
2. `notes/README.md` §正文骨架补一句：`proposed/` 提案须含 What 契约（模板见 issues README）——唯一家是 notes/README.md，`notes/proposed/AGENTS.md` 指向它。
3. `docs/policy.md` §P1 补一条：决定「做」的 issue / RFC 须写 What 契约五字段，缺项停在推敲、不进 `待落地`（不链 `_backlog/`）。
4. `docs/guides/dev-loop.md` §3 链到根 `GLOSSARY.md` 与 `CODING_STANDARDS.md`；`.agents/skills/close-out-definition/SKILL.md` 的指针行补 `CODING_STANDARDS.md`。
5. `_backlog/methods/requirements-elicitation.md` 第 40 行改为指向根 `GLOSSARY.md`，不再反驳。

## 备选方案

- **在 `notes/proposed/AGENTS.md` 写整段 What 字段**：会复制 `notes/README.md` 的骨架唯一家；改为在 `notes/README.md` 写、proposed 门牌保留指针。
- **新增第 59 道门禁强制 What 字段**：违反 policy §P2 封顶且不是机械可判项；留给 review。
- **在 `docs/policy.md` 链 `_backlog/` 模板**：违反 `doc-taxonomy`（docs 不依赖 `_backlog/`）；policy 的句子自包含、不链。

## 后果

- **买到**：Left-End What 锁进入真实模板（issue / RFC / policy）；`GLOSSARY.md` 与 `CODING_STANDARDS.md` 接入 dev-loop / close-out / 方法文档。
- **付出**：`docs/policy.md` 增至 15,410 B（headroom 仍在）；`docs/guides/dev-loop.md` 增至 11,108 B（仍在 95% 线内）；`notes/README.md` 压到 16,889 B（cap 16,896 B，余 7 B）——后续改它需先搬/压。
- **未覆盖**：不做机械 gate 强制 What 字段；W1-A2 的 39 份紧绷文档放宽留白不在本变更内。

## 验证

- `pnpm verify`：`doc-budget`、`md-links`、`doc-taxonomy`、`notes-format` 全绿；模板含 5 字段；policy §P1 句在场；requirements-elicitation 第 40 行已改。
- `pnpm verify` 的 `md-links` / `doc-budget` / `doc-taxonomy`：文档链接或预算回归时红（模板文字本身无机械 test，靠 review Spec 轴）。
- 相关：W1-A [doc-budget slack WARN](2026-12-28-r2-w1-doc-budget-slack-warn.md)。

相关：W1-C [BUG 毕业账本](2026-12-28-r2-w1c-bug-graduation-ledger.md)。

相关：W2 [validate_deliverable 工具](2026-12-28-r2-w2-validate-deliverable-tool.md)。
