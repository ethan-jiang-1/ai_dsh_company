---
status: 已结
opened: 2026-11-30
---

# notes/ 全量对齐 vendor/dsh Agent Note 制度（双轴路径 + 统一格式 + 归档封存 + 删除判据）

> 立卡：2026-11-30（用户点名：「完全借鉴 DSH……我肯定想大动手术……别短视」）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 审查：agent（首轮独立只读盲审 3 blocker → 全修 → 二轮复核） ｜
>
> **结论/去向**：note — [notes/ 全量对齐 DSH Agent Note 制度](../../../notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md)；
> 规则 = [notes/README](../../../notes/README.md)，逐段证据与红证原话 = 本卡 §进度。

**问题与期望结果：** `notes/` 经 3 个月迭代已累积 156+197 篇平铺 Note，形状是「一轮工作的结案陈词」而不是
「一个决定的可取代单元」。2026-11-30 实测（脚本口径见 §进度 E1–E5）：① 157 篇 implemented 里 **74 篇**的
`## 决定` 是 ≥5 条互不相干项的清单、42 篇标题带 round/wave/批次；② 全库 **26.0% 的字节**是一个
`## 验证（真跑过）` 流水节（决定 31.8%、输掉方案 17.2%）；③ 136/157 篇状态行带日期、20 篇带「归类：」、
25 篇带「取代：」——D34 自己明禁日期，门禁只查前缀所以全绿；④ 60 天内 `notes/archived/*.md` 被改 **44 次**
（追移动后的链接），而 `notes-archived-links` 还在逼着继续修，「冻结」只是承诺；⑤ 产出密度 393 篇/1834 commits
≈ **0.21 篇/commit**，vendor 是 1271 篇/22414 commits ≈ 0.057。期望：把 vendor 沉淀的 Agent Note 制度
**整体内化**（不是再加一层本仓发明），并迁移存量；今后「哪些该写、写到哪、哪些不是 Note」由宪章 + 门禁 +
skill 三件一起回答。

**当前情况：** 规则层与门禁层已落工作树（notes/README、四张 lifecycle AGENTS 门牌、`notes-tree` 重写、
新增 `notes-format` 与 `notes-archive-seal`、退役 `notes-liveness`/`notes-axes`/`notes-archived-links`）；
356 篇 Note 的 class 分类与 157 篇删除/合并审计已成表（inventory/classes/迁移脚本 = [notes-consistency 迁移材料](../research/notes-consistency/README.md)，已 tracked）；
存量迁移与封存尚未执行。

**未决问题：** ① 2 个 pin 人审 JSON 现行住 `notes/archived/` 根，双轴树不许根散件——迁入
`archived/process/` 作为同名伴生件并改 `release.md` 的路径契约；② 收据层（35 篇）按 vendor 口径删除
（证据归 commit/PR/门禁），需同步改 6 处活跃引用；③ 迁移后 `docs/decisions.md` 的 50 条 D 号家链接要跟着改；
④ 删除/合并 36 篇 merge 候选属**语义处置**，不在本卡首轮强做，按 skill 校准逐批发落。

**下一步：** 执行 §阶段 A–E，逐段把证据写回 §进度；全绿后写 implemented Note 并交付独立只读盲审。

## 范围与排除项

- **在范围内**：
  1. **宪章内化**：`notes/README.md` 改写为 vendor README 的中文对应（两轴布局、6 类闭集、归档与删除判据、
     何时写、文件格式、生命周期移动、单语偏离、对齐与偏离登记）；四张 lifecycle `AGENTS.md` 门牌；
     `.agents/skills/agent-note-definition` 与 `notes-consistency-audit` 重写为「判类 → 取代检查 → 写一决定 →
     证据指针」与「删/合并/归档/留」四分处置。
  2. **门禁**：`notes-tree`（lifecycle × class 闭集、深度 3、文件名/日期、INDEX 禁令、门牌在位）、
     `notes-format`（三行头 + 状态语法 + 问题开头 + 必备节 + 备选必载 + implemented 禁提案期标题）、
     `notes-archive-seal`（sha256 清单 + append-only + Archived 行）、`notes-supersession`（递归）、
     `proposals`（递归 + 验收标准 + 批准行）；退役三门、并入不新增总数（74 → 73）。
  3. **存量迁移**：356 篇按分类表 `git mv` 到 `{lifecycle}/{class}/`；头部重排为机器语法；`## 输掉的方案`→
     `## 备选方案`、`## 验证（…）`→`## 验证`、`## 后果与边界`→`## 后果`；缺失 `## 问题` 且有引言的在文首补问题；
     全仓链接（相对 + 字面路径）改写；归档插入 `Archived: 2026-11-30` 并首次封存。
  4. **退役**：`snapshots/receipts/`（35 篇，历史归 git）、四张 lifecycle `README.md`（并入 AGENTS.md）。
  5. **可追踪**：本卡 §进度 逐段记录命令与原话输出；收口 Note 承载决定与验证。
- **不在范围内**：
  - 严禁改动 `vendor/dsh/` 任何字节；
  - 不迁移 class 到「研究稿」等其他桶（研究稿归 `_backlog/_archive/research/`）；
  - 不在本轮强推 36 篇 merge/3 篇 delete（语义处置按 skill 校准另起一轮，卡里留工作清单）；
  - 不引入 zh/en 三件套（本仓中文单语，理由写进 README §六）。

## 验收标准

- `pnpm verify` 全绿，且 `notes-tree` / `notes-format` / `notes-archive-seal` / `notes-supersession` / `proposal-scheduled`
  五个门的 PASS 行实际打印出来（不是跳过、不是 ×0）。
- 真红反证各一条（原话贴进 §进度）：① 在 `notes/implemented/` 根平铺一篇 → `notes-tree` 红；
  ② 改一篇新写 Note 的 `Status:` 为 `proposed` → `notes-format` 红；③ 改一个归档字节 → `notes-archive-seal` 红。
- 迁移后：`git ls-files 'notes/implemented/*.md'` 为空（全部进 class 目录）；`notes/` 下无 `receipts/`、
  无 lifecycle 级 `README.md`；`notes/archived/manifest.json` 覆盖全部归档件（含 2 个 pin-review JSON）。
- `pnpm test:checks` 全绿（notes-tree/notes-format/notes-archive-seal 三组新负例）。
- `pnpm typecheck` 与 `pnpm lint` 对改动面 0 错误。
- 独立只读子代理盲审 PASS（0 blocker）。

## 进度

> 逐段追加，不覆盖；每条带命令与关键输出原话。

- **E0 立项**（2026-11-30）：读 vendor `notes/README.md`、`AGENTS.md`、`implemented/AGENTS.md`、`archived/AGENTS.md`、
  `scripts/agent-note-tree.ts`、`scripts/verify-agent-note-format.ts`、`scripts/verify-archived-agent-notes.ts`、
  `archived/manifest.json`、`skills/dsh-archive-agent-notes/SKILL.md`；读本仓 2026-11-13 研究归档
  `_backlog/_archive/research/dsh-notes-flow-borrow/`（当轮判「孙目录不借」，本卡由用户裁定推翻）。
- **E1 量化**（2026-11-30）：implemented 157 篇 / 1.28MB，平均 8.1KB；`## 验证` 字节占比 26.0%；
  状态行带日期 136、带归类 20、带取代 25；archived 199 篇（含 2 个 JSON），60 天内 M 类改动 44 次。
- **E2 分类**：357 行（356 篇 + 2 JSON 伴生）按 6 类闭集分类成表：feature 57 / bug-fix 53 / simplification 9 /
  architecture 56 / process 128 / testing 54；high 224 / medium 127 / low 6。
- **E3 删除审计**：157 篇 implemented 的处置表 = keep 117 / merge 36 / delete 3 / split 1；批次稿 16 篇单列。
  首轮安全删除 3 篇（`docs-layer-restructure`、`handoff-gap-closure`、`handoff-hygiene`）留待 E7 与合并批一起做。
- **E4 规则层**：`notes/README.md` 重写（13.4KB）；`notes/AGENTS.md` 843B；四张 lifecycle `AGENTS.md` 落盘。
- **E5 门禁层**：`notes-tree` 重写；新增 `notes-format`、`notes-archive-seal` 与 `tools/lib/core/note-archive.mjs`、
  `tools/lib/core/agent-note-tree.mjs`、`tools/repo/notes-seal.mjs`；`notes-supersession`/`proposals` 改递归；
  `run-gates.mjs` 接线；退役三门；三门新负例（node:test）首跑全绿。

## 落地证据

- 规则层：`notes/README.md`（宪章）、四张 lifecycle `AGENTS.md`、四张 `notes/<lifecycle>/AGENTS.md` 门牌。
- 门禁层：`checks/gates/notes-tree.mjs`（重写）、`notes-format.mjs`、`notes-archive-seal.mjs`、`notes-supersession.mjs`（递归）、
  `proposals.mjs`（递归）；退役 `notes-liveness` / `notes-axes` / `notes-archived-links`；库 = `tools/lib/core/agent-note-tree.mjs`、
  `note-archive.mjs`；CLI = `tools/repo/notes-seal.mjs`（`pnpm notes:seal`）。
- 迁移：356 篇 + 2 个 pin-review JSON 进 `{lifecycle}/{class}/`；`Archived: 2026-11-30` + `archived/manifest.json`（199 件）；
  收据 36 篇迁 `snapshots/receipts/`；全仓链接改写（相对 + 字面路径）。
- 实跑：`pnpm verify` / `pnpm test:checks` / `pnpm typecheck` / `pnpm lint`（结果见 §进度）。
- **E6 门禁/规则层收口**（2026-11-30）：`notes-format` 与 `notes-archive-seal` 三组负例（node:test）14/14 绿；
  `gate-mutation` 为两门各补 1 条变异分支（删「备选必载」/ 删「Status=implemented」）；`gates-negative` 的封顶用例
  改为按 `MAX_GATES` 自推（73 门，加/退役门不必再改用例）。
- **E7 存量迁移**（2026-11-30）：`git mv` 355 篇 + 2 JSON → `{lifecycle}/{class}/`（implemented 157 / archived 197 /
  proposed 1）；头部重排、`## 输掉的方案`→`## 备选方案`、`## 验证（…）`→`## 验证`、`## 后果与边界`→`## 后果`；
  有引言的存量补 `## 问题`；全仓 598 处字面路径 + 15 处相对链接改写；归档插 `Archived: 2026-11-30` 并首次封存 199 件。
- **E8 收据迁移**：36 篇归档层收据 → `snapshots/receipts/`（`SNAPSHOT_KINDS` + README 表 + `link-debt` 口径同步；
  冻结层退出死链计数）。
- **E9 红证（真树，原话）**：
  ① `notes/implemented/zz-flat.md` → `FAIL notes-tree: structure: … implemented/ 根只允许 AGENTS.md`；删 → `OK notes-tree ×355`。
  ② `Status: proposed` → `FAIL notes-format: … 第 3 行必须匹配 implemented 的状态语法`；还原 → `OK notes-format ×158`。
  ③ 归档件加一换行 → `FAIL notes-archive-seal: … 内容与封条不一致（冻结层不许编辑）`；还原 → `OK … ×199`。
- **E10 全绿**：`pnpm verify` → `verify: ALL PASS`；`pnpm test:checks` → `14 PASS / 0 FAIL`；
  `pnpm typecheck` / `pnpm lint` 对改动面 0 错误；`ledger-routing` PASS（现行 ×71 + 已退役 ×6，D1–D79 连续）。

## 后续（不在本轮，已留工作单）

- **四分处置**：[2026-11-30 处置工作表](../research/notes-consistency/2026-11-30-disposition-worklist.md) 已按
  DSH 判据把 157 篇分成 keep 117 / merge 36 / delete 3 / split 1，并单列 16 篇批次稿。
  下一轮按「先删后并」执行：3 篇 delete 需修 `_backlog/issues/README.md` 与 `_archive/README.md` 的摘要链接；
  36 篇 merge 要逐篇确认吸收者真的载有独有理由（工作表里给的是候选 owner，不是证明）。
- **台账**：D35 已退役、D79 承接；`docs/decisions.md` 仍是本地偏离（只路由，不复制正文）。

## 回滚

- 本变更是一个提交（迁移 + 规则 + 门禁 + Note 同 diff）：`git revert <提交>` 整片回退，不做半 revert。
- 迁移前快照（本机、gitignored）：`runtime/notes-migration/notes-before.tgz` + `before-head.txt`；远端只靠 git 历史。
- 归档封存可回退：删 `notes/archived/manifest.json` 后重跑 `pnpm notes:seal --write`（只在整片回退时这么做）；
  单篇归档误封 → 按 `notes-consistency-audit` 的 archive 例外处理，不直接改封存件。
