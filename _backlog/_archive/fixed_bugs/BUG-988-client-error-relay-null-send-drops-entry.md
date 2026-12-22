---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-988：createErrorRelay 在 options.send 返回 null 时先 shift 丢条再抛 TypeError

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（9f1e0121）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 306/306 + typecheck 绿
>
> **留痕**：commit 9f1e0121

## 症状
`options.send` 返回 `null` 时，队列元素已被 `shift()` 弹出，随后 `(null as Promise).catch` 抛 `TypeError` 并错误回调 `onSendError` 且不再重入队。

## 运行面
client（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：F5 createErrorRelay null send err: TypeError: Cannot read properties of null (reading 'catch')
```

## 根因与证据
第 329 行仅判断 `result !== undefined`，漏掉 `result !== null`。

## 失败类与同类排查
错误路径数据丢失。

## 修复方案与范围
改为 `result !== null && result !== undefined && typeof result.catch === "function"`。

## 已修判定
`send: () => null` 不触发 `onSendError` 且不抛 `TypeError`。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/error-ring.ts`
- 红：修复前 `pnpm exec vitest run tests/client/wiring/error-relay.spec.ts` BUG-988 send 返回 null 抛 TypeError
- 绿：增加 result !== null 守卫后 `pnpm exec vitest run tests/client/wiring/error-relay.spec.ts` 绿
- 提交：commit 9f1e0121
