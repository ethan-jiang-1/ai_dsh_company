---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-959：useCultivationBoard.openContextOf 缺 try/catch、缺作用域守卫且单槽状态互覆

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
1) `props.openContext` reject 时 `openingContextId` 永久卡住（按钮永久禁用）；2) 切换会话后旧请求错误写进新会话；3) 并发点两条时单槽 `openingContextId` 覆盖导致双击与提前解禁。另 `scopeKey` 切换未清 `pendingIds`/`inFlight`/`highlightId`。

## 运行面
client（``（L）；`CultivationInbox.tsx:214-217`）

## 复现
```ts
// 源码定位：use-cultivation-board.tsx:76-82
// setOpeningContextId(recordId); const result = await props.openContext(context); setOpeningContextId(null)
// 无 try/catch/finally，无 lastScopeRef.current !== runScope 判断，单 string|null 状态
```

## 根因与证据
`openContextOf` 未复用 `run()` 的异常兜底与作用域守卫；且 `openingContextId` 设计为单值而非集合。

## 失败类与同类排查
有状态 UI 并发 / 跨作用域泄漏。

## 修复方案与范围
改为 `ReadonlySet<string>` + `try/catch/finally` + `runScope` 守卫，并在 `scopeKey` 变更时重置。

## 已修判定
reject、双击与切会话场景均无永久禁用与串作用域错误回显。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/use-cultivation-board.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` BUG-959 openContextOf 异常/串作用域
- 绿：改 ReadonlySet + try/catch/finally + scope 守卫后 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` 绿
- 提交：commit 175ea0ef
