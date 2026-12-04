# Agent Note: issue/bug 到 Note 的转化用三问准入，bug 默认不产 Note

Status: implemented

> Owns: `_backlog/methods/issue-to-note.md`
> Pin: `tests/tools/backlog-liveness.spec.ts`
> Supersedes: 无

> （2026-11-30；2026-12-04 经 [ADR 原生 SSOT Note](2026-12-04-adr-lineage-dsh-native-ssot.md) 扩展四出口负知识吐出与 `opened ≥ 2026-12-04` 归档卡 `去向=rejected` 真实文件解析）

## 问题

`_backlog/methods/issue-to-note.md` 只在散文里说“真备选 + 持久取舍”，`_backlog/README.md` 的 `去向` 表把
`note` 写成“交付同变更”的默认落款，缺陷轨的 `留痕：` 裁决也没有判据。结果是批次稿、收尾回执、bug 施工日志
都以 `note` 落进 `notes/implemented/`：2026-11-30 实测，轮次/批次稿成片；`2026-11-27-ux-ui-round3-batch-fixes` 的 `## 决定` 是 5 批 7 张 bug 卡的逐文件施工日志，仍然全绿。

确定“什么进 Note”不能靠每个 Coding Agent 的自觉：写侧 skill 是可选加载，README 很长，跨 agent 的唯一硬保证
是 `pnpm verify`。所以准入必须同时有纸面判据和机械落点。

## 决定

**写 Note 前过三问，全过才写：**

1. **反事实**：删掉它，下一个 agent 会不会在同一个交付面上做一个更差的决定？不会 → 不写。
2. **单一 owner**：它能指到一个现在就能打开的交付面吗？（代码符号 / preset 行 / content 节 / 门禁 / 合同）指不到 → 不是决定。
3. **重开**：它挡住的是哪一个具体的、可能被重新提出的错误？说不出 → 是收据。

`## 备选方案` 必须写出第三问里那个“诱人的错误”；写不出，第三问就是空的。

**分流规则：** 决定 → `notes/implemented/`；已批未实施 → `notes/proposed/`；明确否决且有防复犯价值 → `notes/rejected/`（并同 diff 挂活 `docs/` 合同）；没想清楚 → `_backlog/issues/` 或
`research/`；现在时事实/合同/用法 → `docs/` 或代码；这轮证据/命令/SHA/覆盖数字 → commit / PR /
`snapshots/receipts/`；prompt 一句文案调优/局部 UI → 不写。

**bug 轨默认不产 Note。** 修复 = 缺陷卡 + `## 修复证据`（改动面 / 红 / 绿 / 提交）+ commit。只有修复长出
**可复用规则**才写 Note：新守卫/门禁、所有权边界、负向保证、durable/wire 语义、安全规则、重引入条件。
Note 拥有规则，不拥有 bug 清单：标题写规则句，`## 决定` 写规则，bug 卡只作上游链接。

**机械落点：** 归档 `去向=note` 的卡，落点必须解析到 `notes/` 下真实文件；且卡 `opened ≥ 2026-11-03`
（去向封闭集生效日）时，目标 Note 必须有 `Owns` / `Pin`（`Pin: 无 — 代价` 也可，代价不许是占位词）。没有三边 =
它不是决定，是流水；卡应回 `implementation` / `none`。三边自 2026-11-30 收口后不按 Note 日期豁免；`notes/archived/`
冻结件不作落点。自 `opened ≥ 2026-12-04` 起，任意归档问题卡（不做/消化/以后做/做）的非空去向均须落封闭集，且声明 `去向=rejected` 时必须解析到 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件。

## 备选方案

**只改方法文档、不加机械落点。** 否决——写侧判据已经在散文里存在过，失败形状照样复发；没有 `pnpm verify` 的
出口，agent 可以永远写“这轮做了什么”。

**要求所有材料性工作都写 Note。** 否决——材料性定义的是“要不要留痕、要不要请示”，不是“要不要写决定”；
把两者等同会把 bug 卡、收尾回执、批次日志全推回 `notes/`。

**bug 一律不写 Note。** 否决——修复长出守卫/所有权/负向保证时，Note 是唯一能阻止重开的地方；禁死会丢规则。

**新增一道 `backlog-note` 门禁。** 否决——门禁 73/74；并进 `backlog-liveness` 的归档分支，复用已有的
`去向=note` 落点解析。

## 后果

- **得到**：`note` 不再是材料性的默认落款；bug 施工日志有明确去处（缺陷卡 + `## 修复证据` + commit）；
  新卡的 `去向=note` 在归档时会被机械检查“目标 Note 有没有交付面与检查”。
- **付出**：卡顶要能写出 `Owns` / `Pin`（写不出就得回 `implementation`/`none`，多一次判断）；老卡的
  `去向=note` 落点不改，但新卡的 Note 必须回填三边；`backlog-liveness` 的归档分支多一次读文件。
- **未做**：不批量重写已归档卡；不改 `policy §P1-B` 的材料性定义；不要求活跃卡在 `待落地` 时就写三边
  （只在归档时查目标 Note）。

## 验证

- `tests/tools/backlog-liveness.spec.ts` 覆盖新卡/旧卡/有三边/无三边四向；红形态 = 目标 Note 未满足三边
  （`Owns`/`Pin` 缺失）；绿 = 有三边，或目标在 `notes/archived/` 冻结层。
- 真树红→绿（2026-11-30）：临时卡 + 无三边目标 Note → `FAIL backlog-liveness: …未满足三边…`；删卡后 `verify: 全绿`（当轮）。
- `pnpm test:checks` 全数绿（`gate-mutation` 的 mutation 锚点已同步）。
