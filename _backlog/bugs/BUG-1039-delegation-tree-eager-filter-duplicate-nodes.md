---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1039：buildDelegationTree 先 .filter(!seen.has) 再递归 visit() 产出重复节点

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
当 `root` 的 `subagentCatalog` 含 `[A, B]` 且 `A` 的目录也含 `B` 时，`.filter()` 在任意 `visit()` 运行前就同时放行 `A` 与 `B`，导致 `B` 在 `root.children` 和 `tree.nodes` 中重复出现。

## 运行面
lib（委派树）

## 复现
```sh
sed -n '246,254p' packages/company-pack/src/lib/delegation/delegation-tree.ts
# .filter(child => !seen.has(child.id)).sort(...).map(visit)
```

## 根因与证据
`packages/company-pack/src/lib/delegation/delegation-tree.ts:248-251` 在求值完毕的数组上执行含共享可变 `seen` 的递归 `.map()`。

## 失败类与同类排查
图遍历不变量违背（RE-31 Ch.03）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
改为 `for...of` 排序后的候选并在调用 `visit` 前即时检查 `if (seen.has(child.id)) continue`。

## 已修判定
上述 DAG 形状下 `tree.nodes` 每个 `id` 严格只出现一次。
