---
status: 调查中
severity: P1
opened: 2026-12-05
---

# BUG-570：侧栏工作区/会话树与搜索结果完全不可键盘操作，纯键盘用户无法切换会话

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：调查中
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

## 已修判定

不使用鼠标的情况下，用户能 Tab 进入树、用 ↑↓ 选中会话、Enter 打开、←→ 展开/收起工作区；搜索结果可用 ↑↓+Enter 打开；行内「…」可键盘触达。
