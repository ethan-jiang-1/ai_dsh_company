---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-573：归档当前打开的会话后主区被踢回「选择工作区」，与侧栏矛盾；撤销不恢复选中且丢失置顶

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）
>
> 运行面：**vendor**（DSH `ui-workspace` 会话归档/撤销与置顶状态）；公司包未实现归档动作。修复只能走上游提案。

## 症状

1. 在 `company-workspace` 打开会话（例如「介绍你自己」）并置顶它，然后从行内「…」菜单选择「归档会话」。
2. 归档后：会话行消失，`dsh.sessions.current` 变成 `{}`，主区显示「选择工作区 / 选择一个工作区开始」；但左侧 `company-workspace` 仍处于展开态并列着其它会话。主区与侧栏自相矛盾，用户不知道当前是否还有工作区。
3. 点 toast「撤销」：会话行回来了，但主区仍停在「选择工作区」、不重新选中该会话；**原置顶状态丢失**（行落到列表末尾，菜单从「取消置顶」变回「置顶会话」）。用户必须手点同工作区的另一条会话行才能继续输入（已验证可恢复，所以不是 P0 死路）。
4. 归档时还有一个附带错乱：归档另一条当前打开的会话后，撤销恢复的行不再置顶，且原先的 `dsh.sessions.current` 不会恢复。

## 运行面

`vendor`：DSH Web 会话树 / 归档 / 撤销 / 置顶（`ui-workspace` 的 workspace store 与 session 菜单动作）。

## 复现

```text
1. 1440×900，已选 company-workspace，打开「介绍你自己」并置顶（行内 … → 置顶会话）。
2. 行内 … → 归档会话。
   实测：dsh.sessions.current = {}；composer placeholder = 选择一个工作区开始；侧栏仍列 company-workspace 及其它会话。
3. 点 toast「撤销」。
   实测：行回来但未选中；主区仍是选择工作区；置顶标记消失、行排到末尾。
4. 手点同工作区其它会话行 → 主区恢复（可恢复路径）。
```

截图：`runtime/uxprobe/shots/life-002-l15-after-archive.png`（主区/侧栏矛盾）、`life-002-l18-after-undo.png`（撤销后仍未选中）、`life-003-l19-archived-again.png`、`life-004-l19-after-sibling-click.png`。

## 根因与证据

- 归档动作把 `dsh.sessions.current` 清空，但没有选择 fallback 会话，也没有切走工作区；侧栏的 workspace expansion 与主区状态来自不同来源，导致矛盾。
- 撤销路径只恢复会话实体的存在，未恢复选中态与置顶元数据（置顶是 workspace store 的字段）；`life-19` 实测恢复后菜单文本为「置顶会话」。
- 无 console error；不是加载/环境问题。
- 与 BUG-563（归档父会话的子代理/跨工作区 live pending 泄漏）不同；与 BUG-517/518/540/556/557/559/560/565/566/567 均无关。

## 失败类与同类排查

- 失败类：删除/归档后的 fallback 选择缺失 + 撤销只恢复实体不恢复状态（选中、置顶、顺序）。
- 同类：删除工作区后当前会话/主区的回退；归档父会话后子代理视图的回退（BUG-563 的邻近面）。
- 未覆盖轴：归档后立刻刷新是否恢复；多工作区下归档最后一个会话；撤销的时间窗。

## 修复方案与范围

- **上游提案**：归档当前会话后自动选中同工作区下一条会话（或新建空白会话），并保持工作区处于选中态；撤销时恢复选中、置顶与排序位置。
- 公司包可在自己的会话菜单/归档 entry 上做包内降级（若未来接管该入口），但当前不接管原生动作。
- 不改 `vendor/dsh/` 任何字节。

**本批落法（2026-12-05，包内降级）**：`packages/company-pack/src/client/wiring/session-archive-fallback.ts` 订阅 `sessions.list` / `workspaces.list` 公开快照，只在「上一拍有选中 → 本拍没有且它进入归档集」这一跳动作：选中同工作区下一条非归档非子代理会话（**没有候选就保持原状，不替用户新建会话**）；撤销（离开归档集）后，主区仍空或仍停在本兜底自己选中的那条 ⇒ 重新选中；归档前是置顶 ⇒ 重新 `pinSession`。用户自己另选后不抢选中。上游建议（留在本卡）：归档当前会话后应自动选同工作区下一条并保持工作区选中；撤销应恢复选中与 pin/排序。退役条件见 `notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md` 的「后果」节。

## 已修判定

归档当前打开的会话后，主区自动落到同工作区下一条非归档会话（工作区真的没有其它会话时保持空态，不替用户新建会话）；撤销后若用户没有另选，重新选中该会话；归档前置顶的，置顶标记恢复（同批多置顶时排到置顶段前部，不保证置顶内部次序）。恢复窗口 = 5 分钟（撤销 toast 生命期）。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/session-archive-fallback.ts`、`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/wiring/session-archive-fallback.spec.ts`（把归档落点分支改成不调用 `openSession` 后实跑：3 failed / 5 passed，落点与撤销恢复用例红）
- 绿：`pnpm test tests/client/wiring/session-archive-fallback.spec.ts`（修复后 8 passed）
- 提交：commit 41cf4183
- 真浏览器：打开并置顶「介绍你自己」→ 归档后主区直接落到同工作区下一条（`dsh.sessions.current` 非空、无「选择工作区」）；点「撤销」后重新选中该会话、菜单回到「取消置顶」
