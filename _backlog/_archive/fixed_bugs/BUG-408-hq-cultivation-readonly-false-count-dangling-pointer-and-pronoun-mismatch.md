---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-408：HQ 培养工坊跨角色只读巡检误报全工作区记录数、指向不存在的下方区块且第一人称错位

> 严重级别：P1（状态失真：只读查看 0 记录的 VP-Eng 与仅 1 条已采纳记录的 CFO 时，均提示「没有需要你处理的记录（共 2 条，已处理的在下面）」，计数混入其他角色且下方无对应区块，同时标题仍使用第一人称「我的分身 / 当前培养」）｜发现：2026-11-28｜状态：已修（`acbeb827` / `a586b619`）｜审查：独立只读盲审两轮通过（`cb8cce44-b1f2-40a6-84de-e920b6427d70`，0 阻断）｜留痕：Note [2026-11-28-flagship-ux-ui-dsh-showcase.md](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)

## 症状

在 HQ 培养工坊以 CEO 会话只读巡检其他高管角色方法层时（实图 `runtime/tmp/gap-audit-after/r15-hq-cultivation-from-role.png` 与 `r16-hq-cultivation-cfo.png`）：
1. 切换到全盘 0 条自身记录的 `VP-Eng`，或仅有 1 条已采纳记录的 `CFO` 时，「需要我处理」均显示 **`没有需要你处理的记录（共 2 条，已处理的在下面）。`**
2. 全工作区 2 条记录分别是 CEO 的 `open` 记录与 CFO 的 `adopted` 记录——对 `VP-Eng` 而言既没有 2 条记录，下方也没有任何「我提交的 · 我已处理」区块，用户顺着「已处理的在下面」往下看只看到「我的分身还没有已采纳的方法」。
3. 上方横幅已写「当前以只读视角查看 VPE 的方法层（活动会话为 CEO）」，但紧挨着的看板标题仍写「我的分身：VP-Eng」「当前培养：VP-Eng」「需要我处理」「我的分身还没有已采纳的方法」，主语自相矛盾。

## 运行面

- **面 = client**：
  - [CultivationInbox.tsx](../../../packages/company-pack/src/client/cultivation/CultivationInbox.tsx#L58-L80)
  - [CultivationBoard.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx#L108-L152)
  - [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx#L45-L60,L107-L143)
  - [cultivation-copy.ts](../../../packages/company-pack/src/client/cultivation/cultivation-copy.ts)

## 复现

```sh
pnpm test tests/client/cultivation/cultivation-board.spec.ts
```

在 `viewerRole='vp-eng'`、`readOnlyRole=true`、且工作区记录仅为 CEO 的 `open` 记录与 CFO 的 `adopted` 记录时，旧实现渲染出「没有需要你处理的记录（共 2 条，已处理的在下面）」与「我的分身：VP-Eng」。

## 根因与证据

1. [CultivationInbox.tsx](../../../packages/company-pack/src/client/cultivation/CultivationInbox.tsx#L75-L79) 在 `inbox.needsDecision.length === 0` 且 `records.length > 0` 时，直接拿全工作区 `records.length` 拼 `CULTIVATION_COPY.inboxNoPending(records.length)`，未按当前查看角色在下方实际可见的已处理集合（`inbox.mine ∪ inbox.processedForViewer ∪ inbox.adoptedForViewer` 去重计数）区分「该角色有已处理记录见下方」与「该角色暂无记录、其他角色共有 N 条」。
2. `CultivationBoard` / `CultivationInbox` / `CultivationMine` / `CultivationAdopted` 在 `readOnlyRole === true` 时只隐藏了写按钮和本会话赞踩，未将第一人称标题/空态文案切换为只读角色视角（zh/en 双语均缺）。

## 失败类与同类排查

- **失败类**：跨角色聚合读模型把全工作区总数当成单角色计数、只读态复用第一人称写态文案导致同屏前后矛盾。
- **同类排查**：核查培养看板全部 4 个子块（头部、Inbox、Mine、Adopted）与 zh/en 双语词表，确认所有受 `readOnlyRole` 影响的标题与空态均成对切换；保留 `BUG-291`（全盘真为空点名工作区）与 `BUG-294`（工作区有记录时不否认工作区有记录）既有契约。

## 已修判定

- 同一条命令 `pnpm test tests/client/cultivation/cultivation-board.spec.ts` 修前红、修后绿；
- 负例与正例覆盖：① `readOnlyRole=true` 查看 0 记录角色（`vp-eng`）且工作区另有其他角色 2 条记录时，显示角色只读标题、不出现「我的分身 / 已处理的在下面」，诚实告知该角色暂无记录且工作区其他角色共有 2 条；② `readOnlyRole=true` 查看仅有 1 条已采纳记录的角色（`cfo`）时，仅计该角色下方可见的 1 条已处理记录，不把 CEO 的 open 记录混入总数；③ 常规非只读态工作区仅他角色有记录时也不给悬空「已处理的在下面」；④ zh 与 en 双语完整覆盖且 en 零 CJK；⑤ 既有 `BUG-291`/`BUG-294`/`BUG-302` 用例全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/cultivation-copy.ts`、`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/cultivation/CultivationBoard.tsx`、`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`、`tests/client/cultivation/cultivation-board.spec.ts`。
- 红：先加 4 条 `BUG-408` 负例测试后实跑 `pnpm test tests/client/cultivation/cultivation-board.spec.ts` → `4 failed | 34 passed (38)`（只读查看 `vp-eng` 仍渲染「我的分身：VP-Eng」与「共 2 条，已处理的在下面」，`cfo` 误计 CEO 的 `open` 记录）；首轮独立盲审检出 B1 后补齐 `readOnlyRole=true` 人类自纠正负例复跑 `pnpm test tests/client/cultivation/cultivation-board.spec.ts` → `1 failed | 37 passed (38)`（仍渲染「我的纠正」「待我决定」「aria-label="我提交的 …"」）。
- 绿：按角色下方真实可见集合（`mine ∪ processedForViewer ∪ adoptedForViewer`）去重计数，并补齐 `CultivationBoard`/`CultivationInbox`/`CultivationMine`/`CultivationAdopted` 全部 `zh`/`en` 第三人称只读词表（含只读人类自纠正行文案与 aria 标签）后复跑 `pnpm test tests/client/cultivation/cultivation-board.spec.ts` → `38 passed (38)`（首修 `acbeb827`，B1 清零 `a586b619`）；真 Chromium 实拍 `r15-hq-cultivation-from-role.png` 与 `r16-hq-cultivation-cfo.png` 逐屏核实。
- 提交：commit a586b619
