---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-606：工作区行内 `+`（「在“...”中新建会话」）空白 no-op 未归还焦点，且侧栏树 roving tabindex 锁死首行工作区不跟随激活会话

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

两处在真浏览器实测复现的侧栏键盘无障碍回归（`BUG-570` / `BUG-572` 包内降级层漏网边界）：
1. 在空白会话中点击某个工作区行右侧的 `+` 按钮（`aria-label="在“company-workspace”中新建会话"` / `"New session in company-workspace"`），上游复用当前空白会话后，焦点停死在 `+` 按钮上（`activeElement = <button aria-label="在“company-workspace”中新建会话">`），用户直接打字被静默吞掉；
2. 侧栏树（`[role="tree"]`）在激活某个会话（`aria-selected="true"`）后，该激活会话行的 `tabIndex` 仍是 `-1`，而顶部首个工作区行（如折叠的 `rehearsal-workspace`）永久锁死 `tabIndex="0"`；用户按 `Tab` 进入侧栏树总是落到首行工作区而非当前激活会话。

## 运行面

`packages/company-pack/src/client/wiring/new-session-focus-return.ts`、`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`packages/company-pack/src/client/index.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/wiring/new-session-focus-return.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts
```

1. 点击 `aria-label="在“company-workspace”中新建会话"`（由 DSH `workspace` 字典 `actions.newSession.aria` 渲染）且 `sessionBefore === sessionAfter` → `focusComposer` 未被调用；
2. 树初始化时无 `aria-selected="true"` 行，`sync()` 把首行工作区缓存进 `roving`；随后某会话行获得 `aria-selected="true"`（焦点在树外）并触发 MutationObserver 重同步 → `tabIndex="0"` 仍锁在首行工作区而非 `aria-selected="true"` 行。

## 根因与证据

1. `packages/company-pack/src/client/wiring/new-session-focus-return.ts:59-60` 仅比对 `button.getAttribute('aria-label') === sidebar('session.new.label')`（顶部主「新建会话」按钮），未匹配工作区行内 `+` 按钮（其无障碍名来自 `vendor/dsh/packages/client/ui-workspace/src/client/locales.ts` L106/L232 的 `actions.newSession.aria` = `'在“{name}”中新建会话'` / `'New session in {name}'`），且原监听挂在冒泡阶段会被 `Rows.tsx:338` 的 `e.stopPropagation()` 截断；
2. `packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts:111-121` 的 `sync()` 无条件优先保留 `roving.get(tree)` 缓存的旧行 `previous`，即便 `doc.activeElement` 不在 `tree` 内且 `aria-selected="true"` 已移至另一个会话行，也不会更新 roving 入口。

## 失败类与同类排查

- 失败类：#9 client UI / 键盘无障碍与焦点管理（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：核查 `new-session-focus-return.ts`（覆盖所有触发 `startSession()` 的侧栏按钮：顶栏主按钮 + 工作区行内 `+` 按钮，均从 DSH `sidebar`/`workspace` 字典动态取模板，不硬编码文案）与 `sidebar-tree-keyboard.ts`（确保在树内按方向键移动时不抢焦点，仅在焦点位于树外且存在 `aria-selected="true"` 时同步入口）。

## 修复方案与范围

- `new-session-focus-return.ts` 与 `index.ts`：新增可选 `matchesNewSessionTrigger?: (ariaLabel: string) => boolean`（或 `workspaceNewSessionTemplate: () => { prefix: string; suffix: string }`，通过向 DSH `workspace` 字典 `actions.newSession.aria` 传入哨兵 `{ name: SENTINEL }` 动态拆出前后缀，自动兼容 DSH 0.2.2 全部 8 种语言零硬编码），命中顶栏按钮或工作区行内 `+` 按钮均在 no-op 后归还 composer 焦点；
- `sidebar-tree-keyboard.ts`：`sync()` 检查 `doc.activeElement` 是否落在当前 `tree` 内——若焦点在树内，保持用户正在游标的 `activeRow ?? previous`；若焦点在树外，优先对齐 `aria-selected="true"` 行（仅在树内无任何选中行时才保留 `previous` 或回退首行）；
- 补充 `BUG-606` 回归用例覆盖工作区行内 `+` 按钮中英文 no-op 聚焦返还，以及树外选中态变化时 roving `tabIndex=0` 自动追随（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-606` 用例验证：① 点击工作区行内 `在“company-workspace”中新建会话` / `New session in Project` 在空白会话 no-op 后正确归还 composer 焦点；② 焦点在树外时，当会话行变更为 `aria-selected="true"`，侧栏树 `tabIndex="0"` 自动同步到该激活会话行且焦点在树内游标时不乱跳；先红后绿；
- `npx vitest run tests/client/wiring/new-session-focus-return.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/new-session-focus-return.ts`、`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`packages/company-pack/src/client/index.ts`、`tests/client/wiring/new-session-focus-return.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`
- 红：工作区 `+` 按钮冒泡被截断且树外 roving `tabIndex=0` 锁死首行工作区（2 failed），实跑 `npx vitest run tests/client/wiring/new-session-focus-return.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts` 失败
- 绿：capture 阶段动态匹配多语 `+` 模板还焦（含 `dispose` 清定时器）且树外同步 `aria-selected="true"` 行（17/17 PASS），实跑 `npx vitest run tests/client/wiring/new-session-focus-return.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts` 全绿
- 提交：commit 01319ad8
