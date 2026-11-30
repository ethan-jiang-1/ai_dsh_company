---
status: 已结
opened: 2026-11-30
---

# issue/bug → Note 的转化边界：把「什么进 Note」固化成流程

> 立卡：2026-11-30（用户点名：「你应该去调整一下 issue 往 note 上转那个地方了……bug 往往不会是出 notes……尽量固化到我们的流程里」）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审：5 blocker 全修 + 稳定 verify）｜
>
> **结论/去向**：note — [Note](../../../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md)

**问题与期望结果：** 现行 `_backlog/methods/issue-to-note.md` 只在散文里说“真备选 + 持久取舍”，`_backlog/README.md` 的 `去向` 表把 `note` 写成“交付同变更”的默认落款，缺陷轨的 `留痕：` 裁决也没有判据。结果是批次稿、收尾回执、bug 施工日志都能以 `note` 落进 `notes/implemented/`（30 个文件名带 round/wave/batch/e2e；16 篇批次稿）。期望：把 DSH 的“决定 vs 收据”判据落成三问 + 五路分流 + bug 规则，并在归档时机械收口，让“什么进 Note”不再取决于哪个 agent 写的。

**当前情况：**

- `issue-to-note.md` 已有“Authorization / Downstream need / Note necessity”三个 owner，方向对；缺可执行判据与 bug 轨规则。
- `_backlog/README.md` 的 `去向` 表：`note` = `notes/implemented/`；`implementation` = 提交/合同，只用于“非材料性结论”；材料性结论用 `note` 或 `implementation` + 伞卡。**没有说“什么形状才配 note”。**
- `fix-evidence` 只查四行证据（改动面/红/绿/提交），不要求 Note——这是对的；但`留痕：` 裁决没有判据，agent 常默认写 `Note`。
- `backlog-liveness` 已查“归档 `去向=note` 的落点必须解析到 notes/ 下真实文件”；**没有查目标 Note 是否有三边**。

**未决问题：** ① 三问准入放 skill 还是 README？——放 skill（判据） + README（规则一句话），门禁只收口“落点必须有边”；② 归档时要求目标 Note 有三边，会不会把老卡也红？——只对 `opened ≥ 2026-12-01` 的卡生效，老卡祖父；③ `去向=note` 的卡顶是否要预写 `Owns`/`Pin`？——建议要，写不出就回 `implementation`/`none`；④ bug 的“可复用规则”边界要不要枚举成闭集？——先用四类（守卫/所有权/负向保证/重引入条件），不闭死。

**下一步：** 写[研究材料](../research/notes-governance/2026-11-30-note-routing.md)的结论进 `issue-to-note.md`、`_backlog/README.md`、`_backlog/AGENTS.md`；扩 `backlog-liveness`（不新增门禁）做归档收口；补测试与真树红证；落 Note。

## 范围与排除项

- **在范围内**：
  1. `_backlog/methods/issue-to-note.md`：三问准入、五路分流、bug 规则、Note necessity 的回落顺序；
  2. `_backlog/README.md`：`去向` 表加“note 的准入形状”；缺陷轨 `留痕：` 裁决按同一判据；
  3. `_backlog/AGENTS.md`：一句话门牌（bug 默认不产 Note；规则才产）；
  4. `checks/gates/backlog-liveness.mjs`：归档 `去向=note` 时，目标 Note 必须已有 `Owns`/`Pin`（新日期）；带临时树负例；
  5. 一篇 implemented Note 记录判据与代价。
- **不在范围内**：
  - 不改 `policy §P1-B` 的材料性定义（材料性 ≠ note，这一层在本卡）；
  - 不改 `fix-evidence` 的四行结构；
  - 不新增门禁（并进 `backlog-liveness`）；
  - 不批量重写已归档卡（老卡祖父豁免）。

## 验收标准

- `issue-to-note.md` 有三问（反事实/单一 owner/重开）与五路分流表；bug 规则明确“默认不产 Note，只有长出可复用规则才产，Note 拥有规则不拥有 bug 清单”。
- `_backlog/README.md` 的 `去向` 表写清 `note` 的准入形状；`_backlog/AGENTS.md` 有一句门牌。
- `backlog-liveness` 对“归档 `去向=note`、目标 Note 缺 `Owns`/`Pin`、`opened ≥ 2026-12-01`”报红；对老卡与 `implementation`/`none` 保持绿；临时树负例与真树红证各一条。
- `pnpm verify` / `pnpm test:checks` / `pnpm typecheck` 全绿。
- 一篇 implemented Note 落 `notes/implemented/process/`，`Owns` 指向 `_backlog/methods/issue-to-note.md`（或 `backlog-liveness`），`Pin` 指向新门禁分支的测试。
- 独立只读子代理盲审 PASS（0 blocker）。

## 进度

- **2026-11-30 · 立卡 + 研究**：读 `issue-to-note.md`、`_backlog/README.md`、`fix-evidence`/`backlog-liveness`；
  盘上证据（30 个 round 文件名 / 16 篇批次稿 / 67 篇零外部入链）写进[研究材料](../research/notes-governance/2026-11-30-note-routing.md)。

- **2026-11-30 · 规则 + 门禁**：`issue-to-note.md` 三问/五路分流/bug 规则；`_backlog/README.md` 去向表与留痕规则；`_backlog/AGENTS.md` 门牌；`backlog-liveness` 归档收口；38 tests + 真树红证；Note 落 [2026-11-30-backlog-note-handoff-boundary](../../../notes/implemented/process/2026-11-30-backlog-note-handoff-boundary.md)。

## 落地证据

- `tests/tools/backlog-liveness.spec.ts` 38 tests green；`pnpm test:checks` 16/16；`pnpm verify` ALL PASS。
- 真树红证：`_archive/settled_issues/2026-12-01-zz-edge-red.md`（opened 2026-12-01，去向链到无三边 Note）→ `FAIL backlog-liveness: …目标 Note 缺三边（Owns/Pin）…`；删卡后 ALL PASS。
