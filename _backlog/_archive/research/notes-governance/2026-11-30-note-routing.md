---
topic: issue/bug → Note 的转化边界
intent: 回答“什么进 Note、什么不进”，把 DSH 的“决定 vs 收据”判据落成一张可执行的分流表，并给出 bug 修复默认不产 Note 的规则与机械收口点。
---

# issue/bug → Note 的转化边界

## 0. 一句话

`去向=note` 不是“材料性”的同义词，也不是“做完一件事”的默认落款。**Note 只在“删掉它，下一个 agent 会在同一个交付面上做一个更差的决定”时成立；bug 修复默认由缺陷卡 + `## 修复证据` + commit 承载，只有修复长出可复用规则时才写 Note，且 Note 拥有规则、不拥有 bug 清单。**

## 1. 现行规则长什么样

### 1.1 `_backlog/methods/issue-to-note.md`

已经写了“三个决定，三个 owner”：

- **Authorization**：用户决定做不做、范围。
- **Downstream need**：agent 提议 `rfc/note/implementation/pending/none/rejected`。
- **Note necessity and form**：当类型是 `note` 时，notes owner 按 `notes/README.md` 判“真备选 + 持久取舍”；判不成立就回落到 `implementation` 或 `none`。

方向是对的，但**判据仍是两句散文**（“real alternatives + lasting tradeoff”），没有可执行的三问，也没有 bug 轨的专门规则。结果是不同 agent 对“持久取舍”给出不同答案。

### 1.2 `_backlog/README.md` 的 `去向` 表

`note` 的落点是 `notes/implemented/`，关闭条件是“交付同变更”。表里没有说“什么形状才配 note”；`implementation` 被写成“小授权改动”，容易被读成“不重要的才走 implementation”，于是材料性工作天然倾向 `note`。

### 1.3 缺陷轨

- 非材料性：当场修，commit 写根因与影响面，不建卡。
- 材料性：缺陷卡 + `## 复现` / `## 根因与证据` / `## 失败类与同类排查` / `## 已修判定` + `## 修复证据`（改动面/红/绿/提交）+ 归档。
- `留痕规则`：材料性修复在请示里同时给 `Note / commit / none — 理由`。

`fix-evidence` 只查四行证据，不要求 Note；这是对的。问题在“留痕建议”没有判据，agent 往往默认写 `Note`。

## 2. 失败形状（本仓实测）

- `2026-11-27-ux-ui-round3-batch-fixes`：7 张 bug 卡、5 批修复、逐文件/逐提交/逐测试输出。它的“决定”是“收敛为五批”，不是持久规则；真正的规则（单一守卫、错误环栈恢复、双语命令）已在代码和 spec 里。它仍全绿，因为骨架只问“有没有 `## 决定`”。
- `2026-11-22-e2e-round*`：轮次连续剧，每轮一篇；读者要读完 6 篇才知道“边界声明”这一个决定。
- `2026-11-11-handoff-gap-closure` 系列：收尾回执，worklist 判 delete。
- 30 个文件名带 round/wave/batch/e2e；16 篇被单列为“批次稿”。

共同点：**它们记录的是“这轮做了什么”，不是“以后遇到同类事该怎么做”。** 前者是收据，后者才是决定。

## 3. 三问准入（写 Note 前）

1. **反事实**：删掉这篇，下一个 agent 会不会在同一个交付面上做一个更差的决定？
   - 不会 → 不写。证据进 commit / `snapshots/receipts/`。
2. **单一 owner**：它能指到一个我现在就能打开的交付面吗？（代码符号 / preset 行 / content 节 / 门禁 / 合同）
   - 指不到 → 它不是决定，是观察/偏好/流水。
3. **重开**：它挡住的是哪一个具体的、可能被重新提出的错误？
   - 说不出 → 它是收据，不是决定。

三问都过 → 写；`## 备选方案` 里必须写出那个“诱人的错误”，否则第三问是空的。

## 4. 五路分流（什么进哪里）

| 你要写的东西 | 家 | 判据 |
|---|---|---|
| 一个决定 + 输掉的备选 + 代价 + 一个 owner 面 + 一条 pin | `notes/implemented/` | 三问全过 |
| 已批、未实施的方案 | `notes/proposed/` | 有「批准：」+ 验收标准；不是任务授权 |
| 还没批 / 没想清楚的思考 | `_backlog/issues/` 或 `research/` | 结论未确认；卡不是授权 |
| 现在时的事实、合同、用法 | `docs/` 或代码 | 读者要的是“现在是什么”，不是“为什么” |
| 这轮的证据、命令、SHA、覆盖数字 | commit / PR / `snapshots/receipts/` | 会腐烂；不属于决定 |
| prompt 的一句文案调优、局部 UI | 不写；commit 说清 | 没改行为不变量 |

## 5. bug 规则（本次要固化的重点）

**默认：bug 不产 Note。**

- 修复 = 缺陷卡 + `## 修复证据`（改动面/红/绿/提交）+ commit。证据是四行，不是一篇 Note。
- 立 Note 的唯一条件：修复长出**可复用规则**，且规则能过三问。可复用规则包括：
  - 新守卫 / 新门禁（例：`fix-evidence`、`notes-format`）；
  - 所有权边界（例：`handbookSkipPresets` 按 archetype 派生，不按 ID 白名单）；
  - 负向保证（例：`WeakSet` 不是 re-run guard）；
  - durable/wire 语义或安全规则；
  - 重引入条件（例：多模态落地时再引入 image block）。
- 写 Note 时，标题写**规则句**，不写 bug 号；`## 决定` 写规则，`## 验证` 写“哪条检查会红”，bug 卡只作为上游链接。
- 反例：把“7 张 bug 卡收敛为 5 批”写成 `## 决定`——这是施工计划，不是规则。

**缺陷卡的 `留痕：` 裁决**也按同一条线：`Note` 只在“长出规则”时选；否则选 `commit`（材料性）或 `none`（非材料性），并写一句理由。

## 6. 机械收口点（建议）

- **归档时**：`去向=note` 的卡，落点必须解析到 `notes/` 下真实文件；该 Note 必须已有 `Owns` / `Pin`（新日期）。这条可以并进 `backlog-liveness`，不新增门禁。
- **`fix-evidence`**：不改四行结构；只加一句注释说明“Note 不是第五行证据”，防止有人把 Note 当证据。
- **新卡的 `去向=note`**：卡顶必须写计划 Note 的 `Owns` / `Pin`（inline code），让“这篇 Note 要约束什么”在立项时就说得出；写不出就回 `implementation` / `none`。
- **日期**：与 `notes-format` 的三边同生效日（2026-12-01），老卡祖父豁免。

## 7. 未决问题

- 卡顶写 `Owns` / `Pin` 会不会变成第二份 Note 元数据？——只在 `去向=note` 的卡上写，且关闭时以 Note 为准；卡归档后冻结，不维护。
- `implementation` 的“非材料性”定义是否要再收窄？——本轮不改 `policy §P1-B` 的材料性判据；只改“材料性 ≠ note”这一层。
- 研究材料是否也要过三问？——研究材料是证据，不是决定；三问只用于 Note。研究结论升格为 Note 时再判。
