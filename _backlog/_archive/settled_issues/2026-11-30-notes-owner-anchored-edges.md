---
status: 已结
opened: 2026-11-30
---

# notes 三边机制：Owns / Pin / Supersedes + 派生视图

> 立卡：2026-11-30（用户点名：「全部都要做，长期的，正确的」）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审：5 blocker 全修 + 稳定 verify）｜
>
> **结论/去向**：note — [Note](../../../notes/implemented/process/2026-11-30-notes-owner-anchored-edges.md)

**问题与期望结果：** `notes/` 借到了 DSH 的路径/头部/封存，但 Note 与交付面之间没有边：87/159 篇带旧载体表、148/159 篇贴验证流水、103/159 篇引用的路径在最后一次编辑后又变过，而 `dead path` 检查只证明文件还在。期望：给每篇新 implemented Note 三条机器可读的边——`Owns`（一个交付面，活跃树内唯一）、`Pin`（具体门禁/spec/eval，或 `无 — 代价`）、`Supersedes`（旧 Note 或 `无`）——并让“改这个面之前看哪几篇”“哪些 Note 的 owner 变过”成为可算的视图，而不是人的记性。

**当前情况：**

- `tools/lib/core/agent-note-edges.mjs` 已落：三边语法、路径存在、anchor 可见、Pin 形态、Supersedes 存在性、重复 owner 判定。
- `checks/gates/notes-format.mjs` 已扩（不新增门禁）：对日期 ≥ 2026-12-01 的 implemented Note 强制执行三边；`formatProblems` 先收全量 owner 再逐篇判。
- `tests/checks/notes-format.test.mjs` 已补 7 组负例（缺/重/坏 anchor/坏 pin/坏 supersedes/旧日期豁免/重复 owner），21 tests 全绿。
- 真树红证已跑：临时放一篇 `2026-12-01-temp-edge-red.md` → `FAIL notes-format: 缺 \`> Owns:\`…；缺 \`> Pin:\`…；缺 \`> Supersedes:\`…`；删除后 `PASS notes-format ×159`，`verify: ALL PASS`。
- 文档与视图未落：`notes/README.md`、`notes/AGENTS.md`、`agent-note-definition`、`notes-consistency-audit` 还没写三边；`notes:audit` 还没有缺边计数；`notes:for` / `notes:drift` 还没有。

**未决问题：** ① `notes:drift` 用 `git log -1` 比较 owner 面与 Note 的最后提交时间，噪声多大需要实测；② `Owns` 是否允许目录（只允许文件，目录级 owner 太宽）；③ 旧 Note 的 `Owns` 回填是否由存量处置卡统一做（本卡只做机制，不批量改旧文）。

**下一步：** 补文档 + 视图 + `notes:audit` 缺边计数；`pnpm verify` / `pnpm test:checks` / `pnpm typecheck` 全绿后，交独立只读盲审；然后接[存量处置卡](2026-11-30-notes-corpus-disposition.md)。

## 范围与排除项

- **在范围内**：
  1. 三边语法与判据（`tools/lib/core/agent-note-edges.mjs`）；
  2. `notes-format` 扩展（不新增门禁，守 73/74）；
  3. `notes:audit` 的缺边计数 + `notes:for <path>` + `notes:drift`（probe，不是 gate）；
  4. `notes/README.md`、`notes/AGENTS.md`、`.agents/skills/agent-note-definition/SKILL.md`、`.agents/skills/notes-consistency-audit/SKILL.md` 同步三边与五路分流；
  5. 真树红→绿 + 临时树负例 + 独立盲审。
- **不在范围内**：
  - 不批量回填 159 篇旧 Note（归存量处置卡）；
  - 不改 `_backlog` 的 `去向` 规则（归 issue→note 边界卡）；
  - 不新增门禁（门禁总数 73/74，只剩一个空位）；
  - 不碰 `vendor/dsh/` 任何字节。

## 验收标准

- 新写 implemented Note 缺 `> Owns:` / `> Pin:` / `> Supersedes:` 各红；重复 Owns、坏路径、坏 anchor、坏 Pin、坏 Supersedes 各红；日期 < 2026-12-01 缺三边绿。
- 真树红证原话写进本卡 §进度；还原后 `pnpm verify` 全绿。
- `pnpm notes:audit` 打印三边覆盖数（有 Owns / 有 Pin / 有 Supersedes）且不把旧文算成红。
- `node probes/analyze/notes-audit-probe.mjs --for <path>` 返回该面的 Note（0–3 篇）；`--drift` 返回 owner 面晚于 Note 最后编辑的候选，按时间差排序。
- `pnpm test:checks` 全绿；`pnpm typecheck` 对改动面 0 错误。
- 独立只读子代理盲审 PASS（0 blocker）。

## 进度

- **2026-11-30 · 机制首片**：新增 `agent-note-edges.mjs`；`notes-format` 扩三边；7 组负例；
  真树红证 `FAIL notes-format: 缺 \`> Owns:\`…；缺 \`> Pin:\`…；缺 \`> Supersedes:\`…` → 删除临时件后
  `PASS notes-format ×159（头部语法 / 三边 / 问题开头 / 必需节 / 备选必载）`、`verify: ALL PASS`。
- **2026-11-30 · 研究**：[notes-governance 题名页](../research/notes-governance/README.md) 与三份材料落盘；
  四张卡（本卡 + 存量处置 + issue→note 边界 + 提示词面契约）同日立。

- **2026-11-30 · 收口**：`notes/README.md` / `notes/AGENTS.md` / 两个 skill / `docs/reference/commands.md` 同步；`pnpm test:checks` 16/16、`pnpm verify` ALL PASS、`pnpm typecheck` 0；Note 落 [2026-11-30-notes-owner-anchored-edges](../../../notes/implemented/process/2026-11-30-notes-owner-anchored-edges.md)。

## 落地证据

- `node tests/checks/notes-format.test.mjs` → 25 tests pass；`pnpm test:checks` 16/16；`pnpm verify` ALL PASS；`pnpm typecheck` 0。
- `pnpm notes:audit` → implemented 141 / archived 215；三边 3/141（三篇新 Note）；死路径 0；取代缺回链 0。
- `pnpm notes:for packages/company-pack/src/host/prompt/handbook.ts` → 3 篇；`pnpm notes:drift` → 有 Owns 的 3 篇，0 条漂移（新 Note 刚写）。
