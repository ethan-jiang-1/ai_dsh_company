---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1253：侧栏树键盘 ←/→ 语义错：leaf 的 ← 跳到平级上一行，展开行的 → 跳到下一行而不是首个子项

> 严重级别：P2（无障碍：ARIA tree 方向键约定被破坏）｜发现：2026-12-27｜状态：已修（483b0388）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 483b03889894f015b8f3f2cae9c060b685f87b9f

## 症状

`treeKeyAction` 对 ArrowLeft 在 leaf 时 `index-1`（应回父级）；ArrowRight 在 expanded 行时 `index+1`（展开状态无可聚焦子项/应去首子项）。实测：`treeKeyAction([{expanded:true},{expanded:undefined},{expanded:undefined}],2,'ArrowLeft') → focus index 1`；`([{expanded:true},{expanded:false}],0,'ArrowRight') → focus index 1`。

## 运行面

client 侧栏会话树 keyboard 模型（sidebar-tree-keyboard.ts）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1253" --reporter=verbose
# 修复前（红）：leaf ← 跳 index-1 / 展开行 → 盲跳下一行；修复后（绿）：parentIndex 结构 ← 回父、→ 首子。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1253 的回归测试）运行 `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1253"` 实测 1 failed | 1 passed | 14 skipped (16)（真实 DOM 下 leaf ← 未回父 / 展开行 → 未到首子）（盲审 blocker 后按真实上游 DOM 形状的用例红→绿）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1253"` 实测 2 passed | 14 skipped (16)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 483b0388
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
