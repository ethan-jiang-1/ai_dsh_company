---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-570：侧栏工作区/会话树与搜索结果完全不可键盘操作，纯键盘用户无法切换会话

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）
>
> 运行面：**vendor**（DSH `ui-workspace` 的树与搜索列表）；公司包只在行上注入角色/信号装饰。修复只能走上游提案。

## 症状

1. 侧栏工作区行、会话行、搜索结果行均为 `div[role="treeitem"]`，**无 tabindex、无 onKeyDown**（DOM 实测 `tabindex=null`）。
2. 在侧栏按 Tab：`新建会话 → 收起侧边栏 → 新建会话 → 梦之队总部 → 搜索会话 → 视图选项 → 添加工作区 → 账号菜单 → 打开右侧边栏`——**一次都不经过任何工作区/会话行**。
3. 鼠标点中一行后按 `ArrowDown`/`Enter`，选中不变（焦点仍在 composer）；点搜索输入查询出结果后按 `ArrowDown`/`Enter` 无反应；从搜索框 Tab 直接跳到 `清除搜索 → 账号菜单`，结果行被完全跳过。
4. 行 hover 才出现的「…」菜单（重命名/归档/置顶）同样只能鼠标。

影响：纯键盘用户无法切换/打开会话、展开工作区、从侧栏重命名/归档会话，也无法激活搜索结果——这是产品主流程，不是装饰。

## 运行面

`vendor`：`vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.tsx`（`ProjectRowItem` / `SessionNodeItem` / `SearchResultItem` 无键盘支持）、`WorkspaceBrowser.tsx`。

## 复现

```text
1. 1440×900，已选 company-workspace 并展开，存在真实会话行「介绍你自己」。
2. 焦点放到侧栏「梦之队总部」，连按 Tab ×8：焦点不进入任何工作区/会话行。
3. 鼠标点会话行 → 按 ArrowDown、Enter：选中行不变。
4. ⌥⌘K 或点搜索图标 → 输入「介绍」→ 等结果 → ArrowDown、Enter：结果不打开；Tab 从输入框直接跳走。
```

截图：`runtime/uxprobe/shots/shell-001-tree-keyboard-proof.png`、`shell-002-search-keyboard-proof.png`；辅助 `shell-001-kbd-start.png`、`shell-004-kbd-search.png`。

## 根因与证据

- 运行时 DOM：`div.a6BzpG_projectRow[role="treeitem"]`、`div.a6BzpG_sessionRow[role="treeitem"][aria-selected]`、`div.a6BzpG_searchResultRow[role="treeitem"]` 三者 `tabindex=null`，无 keydown 处理器。
- Tab 序列实测（原样）：`["BUTTON[添加文件或调用指令]","BUTTON[访问模式…]","BUTTON[选择模型…]","BODY","BUTTON[新建会话]","BUTTON[收起侧边栏]","BUTTON[新建会话]","BUTTON[梦之队总部]"]`——树不在其中。
- 无 console/pageerror，排除加载失败。
- 与 BUG-517/518/522/533/534/540/559/560/565 无关；不是 554/550。

## 失败类与同类排查

- 失败类：ARIA role 有、交互能力无（`role=tree` 但无 roving tabindex / 方向键 / Enter 激活）；只做了语义标注未做键盘实现。
- 同类：搜索结果列表（`role=treeitem` 但跳过）；行内 hover 操作（菜单按钮不在 Tab 序）。
- 未覆盖轴：屏幕阅读器 announcement；树的 aria-expanded/selected 状态是否正确。

## 修复方案与范围

- **上游提案**：给 `WorkspaceBrowser` 的树/搜索列表做 roving tabindex（容器 tabindex=0 + active item tabindex=0 + ↑↓ Home/End + ←→ 展开收起 + Enter 打开）；行内「…」按钮进入 Tab 序。
- 公司包不改 vendor；可在包内登记 `docs/reference/external.md` 的上游能力反哺项，并评估是否需要短期快捷键兜底（不推荐重造树）。
- 不改 `vendor/dsh/` 任何字节。

**本批落法（2026-12-05，包内降级）**：`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts` 只接管「带 `data-row-key` 的工作区/会话行或 `_searchResultRow`」的 `role=tree` 容器：roving tabindex（整树一个 Tab 位）+ `↑↓/Home/End/←→/Enter/Space`，行内动作按钮在行获得焦点时显形（`ui/styles.ts` 的焦点环与 `:focus-within` 规则）。JsonTree/子代理谱系树等自带键盘语义的树不接管；typeahead 与 `aria-activedescendant` 不在本卡范围。上游建议（留在本卡）：树行应有 roving tabindex 与方向键语义，行内动作进 Tab 序。退役条件见 `notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md` 的「后果」节。

## 已修判定

不使用鼠标的情况下，用户能 Tab 进入树、用 ↑↓ 选中会话、Enter 打开、←→ 展开/收起工作区；搜索结果可用 ↑↓+Enter 打开；行内「…」可键盘触达。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/wiring/sidebar-tree-keyboard.spec.ts`（把 roving 行写成恒 `tabIndex=-1` 后实跑：3 failed / 7 passed，Tab 位/键盘行走/行内动作显形用例红）
- 绿：`pnpm test tests/client/wiring/sidebar-tree-keyboard.spec.ts`（修复后 10 passed）
- 提交：commit 41cf4183
- 真浏览器：`node runtime/uxprobe/shell-27-keyboard-proof.mjs` → 树行 `tabindex` 0/-1、搜索行 `tabindex=0`、Tab 序列进入树；临时探针 → 焦点行 `↓` 换行、`Enter` 换会话（`dsh.sessions.current` 变化）
