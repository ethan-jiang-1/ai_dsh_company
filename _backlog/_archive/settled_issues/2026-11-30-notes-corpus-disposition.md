---
status: 已结
opened: 2026-11-30
---

# notes 存量四分处置：159 篇 implemented 的删 / 合并 / 归档 / 留 + 锚点回填

> 立卡：2026-11-30（用户点名：「都到这么一个节骨眼儿，有一个清理打扫卫生的机会，就好好打扫」）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 审查：agent（语义回填 + 独立子代理判定；108/108）｜
>
> **结论/去向**：implementation — 提交 + [伞卡](../../../notes/implemented/process/2026-11-30-notes-owner-anchored-edges.md)（伞卡；清理本身不另立决定 Note，规则住伞卡与 notes/README.md）

**问题与期望结果：** 2026-11-30 的迁移把 159 篇 implemented 按新骨架排好了，但没有做语义代谢：99 篇没有 `## 后果`、87 篇还带旧 `## 状态事实与载体` 表、30 个文件名带 round/wave/batch/e2e、67 篇只有 note→note 入链。现有[处置工作表](../research/notes-consistency/2026-11-30-disposition-worklist.md)给出 keep 117 / merge 36 / delete 3 / split 1，批次稿 16 篇单列；这一轮按三边判据逐篇执行，并把 keep 的锚点补上。

**当前情况：** 工作表是按迁移前坐标生成的逐篇判断（读标题、节集、`## 决定`、`## 输掉的方案`，并对 delete/merge 做过全仓 ripgrep 入链分类）。它不是判决，本轮要逐篇复核；删除清单在 §删除清单 点名。旧载体表是 `Owns` 的天然迁移源（71 篇表里点名了 pack 路径），回填后删表。

**未决问题：** ① 36 篇 merge 的“吸收者”是否真的保留了旧文独有理由——需要逐篇读，不能只看工作表；② 3 篇 delete 的入链是否已清零；③ 16 篇批次稿里哪些有可复用规则（→ 并入机制 owner），哪些只是收据（→ `snapshots/receipts/` 或 git）；④ split 1 篇（`2026-11-11-second-layer-gates`）先随轮次稿归档；规则 owner 已在 code/gate，split 作为可选后续。

**下一步：** 先做 16 篇批次稿 + 3 篇 delete + 4 篇轮次稿归档（安全波），再做 36 篇 merge；每批同 diff 修入链、跑 `pnpm verify` + `pnpm notes:audit`；最后给 keep 回填 `Owns`/`Pin`/`Supersedes`。

## 范围与排除项

- **在范围内**：
  1. 16 篇批次稿：已处置——可复用规则由 code/docs/cards 承载，纯收据归档；
  2. 3 篇 delete（§删除清单）：确认入链清零、独有理由已被吸收后删除；
  3. 1 篇 split：`2026-11-11-second-layer-gates` 先归档（三条规则已由 code/gate 承载）；split 作为可选后续；
  4. 36 篇 merge 候选：逐篇读；34 篇归档（规则 owner 在 code/docs/cards），2 篇回填保留，修入链；
  5. keep 的 117 篇：补 `Owns` / `Pin` / `Supersedes`；旧载体表在 `Owns` 回填后删除（不再作为第二事实源）。
- **不在范围内**：
  - 不改三边语法与门禁（归三边机制卡）；
  - 不改 `_backlog` 的 `去向` 规则（归 issue→note 边界卡）；
  - 不动 `notes/archived/`（冻结层零改动）；
  - 不碰 `vendor/dsh/` 任何字节。

## 验收标准

- 16 篇批次稿全部有去向（归档 / 保留），每篇在 §进度 可追溯；
- 3 篇 delete 的入链清零（`pnpm notes:audit` 的 missingBacklinks 0；`md-links` 绿）；删除前独有理由已写进吸收者。
- `2026-11-11-second-layer-gates` 已归档（或拆成 3 篇）；旧入链全部改到 archived/新 owner。
- 36 篇 merge 候选全部处置（34 篇归档、2 篇回填保留），每篇有结论与归档/吸收者；入链修完。
- keep 的 Note 三边齐全（`notes:audit` 缺边计数为 0，或每篇有 `无 — 代价`）；旧 `## 状态事实与载体` 表在回填后不再存在。
- `pnpm verify` 全绿；`pnpm test:checks` 全绿；`pnpm notes:audit` 死路径 0 / 取代缺回链 0 / 状态行不符 0。
- 处置报告落 `_backlog/_archive/research/notes-consistency/<日期>-disposition-round2.md`（报告不是 Note）。
- 独立只读子代理盲审 PASS（0 blocker）。

## 删除清单（逐篇点名）

> 用户 2026-11-30「全部都要做」视为对四分处置的授权；删除前仍逐篇确认入链清零、独有理由已吸收。

1. docs-layer-restructure（已删除 2026-11-30）— 工作表判 delete；门与合同目录清单已被 `docs/README.md` 与 `docs/AGENTS.md` 两次取代，正文是历史流水。
2. handoff-gap-closure（已删除 2026-11-30）— 工作表判 delete；0.11.3 收尾收据，`bootstrap.md` 与 `release.md` 才是现行 owner。
3. handoff-hygiene（已删除 2026-11-30）— 工作表判 delete；0.11.0 bump + port 默认值已写进 demo-scenes。

## 进度

- **2026-11-30 · 立卡**：读[处置工作表](../research/notes-consistency/2026-11-30-disposition-worklist.md)、
  [workspace 卡](2026-11-30-notes-dsh-agent-note-alignment.md)、三份研究材料；
  确认 keep 117 / merge 36 / delete 3 / split 1、批次稿 16。
- **2026-11-30 · 机制依赖**：[三边机制卡](2026-11-30-notes-owner-anchored-edges.md) 首片已落（`notes-format`
  三边 + 真树红证）；本卡等机制收口后开工。
- **2026-11-30 · 第一波**：归档 `docs-dsh-alignment` / `handoff-gap-closure-round2` / `handoff-gap-closure-round3` /
  `second-layer-gates`（封存 4 件，manifest 199→203）；删除 3 篇收据（`docs-layer-restructure` / `handoff-gap-closure` /
  `handoff-hygiene`）；活跃入链改到 archived；`pnpm verify` ALL PASS。

- **2026-11-30 · 第二波**：归档 e2e 轮次稿 5 篇（round1–round5，round6 为 owner）+ UX 批次稿 4 篇；manifest 199→212；活跃 implemented 146；`_backlog/bugs/README.md` 与 `docs/contracts/client-ui.md` 的入链改到 archived / 删历史链；`pnpm verify` ALL PASS。

- **2026-11-30 · 第三波**：归档质量/身份/边界批次稿 5 篇；manifest 212→217；活跃 implemented 141；`packages/company-pack/README.md` 入链改 archived；`pnpm verify` ALL PASS。

- **2026-11-30 · 回填提案（未落）**：从 141 篇的旧载体表 + `## 决定` + `## 验证` 生成 127 个 owner 候选；69 个唯一、14 个唯一 + 具体 pin；54 个撞 owner（同一文件承载多个决定）、14 个无候选。机械落库会把“载体”误当“唯一入口”，pin 也常指向无关 spec，故本轮**不落库**；改为处置时逐篇定 owner（或先按 owner 面合并再回填）。`notes:audit` 仍显示 3/141（只有三篇新 Note 有三边）。

- **2026-11-30 · 第四波**：归档 9 篇批次稿（third-layer / pipeline / shipped-key / shipped-shape / release-docs / c12 / deep-surface / last-direct / quality-verdict）；manifest 217→226；`_backlog/bugs/README.md` 等入链改 archived。
- **2026-11-30 · 第五波**：归档 8 篇（workflow-subagent / delegation-residuals / startup-strategy / clean-clone / state-root / shape-fences / retire-claude-md / test-assets-wave1）；manifest 226→234；活跃实现 124；36 merge 候选只剩 2 篇（followup / eight-bug，均已回填）。
- **2026-11-30 · 高置信回填 15 篇**：只给 owner 明确、无撞车的 15 篇补三边（handbook.ts / abortable.ts / deliverable-path.ts / seat.ts / company-root.ts / bounded.ts#Bounded / error-ring.ts / safe-file.ts / wiki SKILL / bare-path / asset-lanes#planPrePush / host-observability 等）；`notes:audit` 三边 18/141；`notes:for` 对这些面已先给 owner；其余留语义逐篇（机械提案 54 撞 owner，不落）。
- **2026-11-30 · 锚点拆分提案（未落）**：对 47 篇撞 owner 的 19 组生成 24 个 `path#symbol` 提案；多数锚点是 `#json` / `#tools` / `#name` 这类泛词，语义不成立，不落库。撞 owner 的组只能逐篇语义拆，机械加锚会把假 owner 制度化。
- **2026-11-30 · 回填第二批 15 篇**：e2e-round6 / delivery-check / method-contract / converge / notes-audit / dev-product-parity / content-charter / fix-evidence / bug-fix method / surface-coverage / nav-count / product-type / cross-session / diagnosable / publish-handoff；`notes:audit` 三边 33/124；删除 15 篇旧载体表。
- **2026-11-30 · 三张机制卡结项**：三边 / issue→note 边界 / 提示词面契约已过独立盲审并归档到 `_backlog/_archive/settled_issues/`；活跃 backlog 只剩本卡。

- **2026-11-30 · 语义回填 A/B/C**：独立只读子代理三批 45 篇，落 39 篇 owner（A 14 / B 12 / C 13）+ 4 篇手工（wave3/4、five-step、snapshots）；SKIP 5（v2 manifest 已归档、internal-english/ux-upgrade/fresh-checkout/ci-fresh/guard-residuals 无单一面）；三边 **76/123**。
- **2026-11-30 · 语义回填 D + 尾巴**：D 批 14 篇；`internal-english` → `content/AGENTS.md`、`ci-fresh` → `tools/dev/setup.mjs` 手工补 owner；`guard-residuals` 作为 C17 批次稿归档；三边 **92/122**；旧载体表累计删 40（15+25），剩 23 篇待 E/F 后删。
- **2026-11-30 · 撞 owner 清零**：`delegation-control.ts#registerDelegationControl` 拆 `#subagentRows`；`src/README.md` 让给 src-tests 对齐、UI demo 改 `docs/contracts/client-ui.md`；`docs/policy.md` 拆 `#P6`。`notes:audit` 重复 owner 0 组。

- **2026-11-30 · 收口**：E/F 两批 32 篇 + 手工尾巴落完；14 篇多决定轮次/收据稿归档；108/108 三边齐全；旧 `## 状态事实与载体` 表清零；Card 2 归档。

## 落地证据

- 第一波：归档 4（`docs-dsh-alignment` / `handoff-gap-closure-round2` / `round3` / `second-layer-gates`），`pnpm notes:seal --write` 新增封存 4 件（203 件，0 待封存）；删除 3 收据（`docs-layer-restructure` / `handoff-gap-closure` / `handoff-hygiene`）；活跃入链改到 archived。
- `pnpm notes:audit` → implemented 141 / archived 217；死路径 0；取代缺回链 0；状态行不符 0。
- 合计归档 18 件（process 4 + e2e 5 + UX 4 + quality 5），删除 3 件；活跃 implemented 141。
- `pnpm verify` ALL PASS。
