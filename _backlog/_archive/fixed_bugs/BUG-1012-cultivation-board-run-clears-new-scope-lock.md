---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1012：BUG-959 不完整修复：useCultivationBoard.run() finally 跨作用域清锁

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（97374b60）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：自审 + 回归测试
>
> **留痕**：commit 97374b60
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在作用域 A 发起对记录 `id` 的操作后切换到作用域 B 并再次发起同一 `id` 操作，A 的晚到 RPC 结束时无条件删除新作用域 B 的 `inFlight` 与 `pendingIds`，放开双击保护允许重复提交破坏性命令。

## 运行面
client（培养）

## 复现
```sh
sed -n '158,185p' packages/company-pack/src/client/cultivation/use-cultivation-board.tsx
# finally 无条件 inFlight.current.delete(key) / setPendingIds，scope 检查放在 finally 之后
```

## 根因与证据
`packages/company-pack/src/client/cultivation/use-cultivation-board.tsx:159-180` 在 `BUG-959` 只守住了 `openContextOf()`，漏改 `run()`。

## 失败类与同类排查
状态机跨作用域竞态 / 第五轮修复不全（`175ea0ef`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
用 `lastScopeRef.current === runScope`（或每请求 token）守卫 `finally` 中的 `inFlight.delete` 与 `setPendingIds`。

## 已修判定
A 的 RPC 在切换至 B 后才完成时，B 的按钮仍保持 pending 且重复点击被拦截。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/use-cultivation-board.tsx`、`tests/client/cultivation/cultivation-board-actions.spec.ts`
- 红：`pnpm exec vitest run tests/client/cultivation/cultivation-board-actions.spec.ts`（修前旧作用域晚到 finally 无条件删除新作用域 inFlight/pendingIds 锁）
- 绿：`pnpm exec vitest run tests/client/cultivation/cultivation-board-actions.spec.ts`（45/45 全绿）
- 提交：commit 97374b60
