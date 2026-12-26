---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1253：侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项

> 严重级别：P2（无障碍：ARIA tree 方向键约定被破坏）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`treeKeyAction` 对 ArrowLeft 在 leaf 时 `index-1`（应回父级）；ArrowRight 在 expanded 行时 `index+1`（展开状态无可聚焦子项/应去首子项）。实测：`treeKeyAction([{expanded:true},{expanded:undefined},{expanded:undefined}],2,'ArrowLeft') → focus index 1`；`([{expanded:true},{expanded:false}],0,'ArrowRight') → focus index 1`。

## 运行面

client 侧栏会话树 keyboard 模型（sidebar-tree-keyboard.ts）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
npx tsx -e "import { treeKeyAction } from './packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts'; console.log(treeKeyAction([{expanded:true},{expanded:undefined},{expanded:undefined}],2,'ArrowLeft')); console.log(treeKeyAction([{expanded:true},{expanded:false}],0,'ArrowRight'))"
# → { kind: 'focus', index: 1 } 两次（都错）
```

## 根因与证据

- `packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts:54-60`：`ArrowLeft` leaf 走 `index-1`，`ArrowRight` expanded 走 `index+1`。
- ARIA Authoring Practices treeview 的左右键语义。

## 失败类与同类排查

失败类 9（无障碍键盘）。去重：无。

## 最低层下沉

client 纯函数。载体：`tests/client/wiring/sidebar-tree-keyboard*.spec.ts`。

## 修复方案与范围

ArrowLeft: leaf → 父节点；ArrowRight: expanded → 第一个子节点（或 no-op）；按树结构查找。

## 已修判定

两个示例分别得到父节点 / 第一个子节点（或 undefined）。
