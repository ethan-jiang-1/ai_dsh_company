---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-989：instance-guard shouldWarn 对合法 JSON "null" 抛 TypeError 阻断启动

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（9f1e0121）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 306/306 + typecheck 绿
>
> **留痕**：commit 9f1e0121

## 症状
当 `localStorage` 中存有 `"null"` 时，`JSON.parse` 成功返回 `null`，`Object.entries(null)` 抛 `TypeError`，且 `startInstanceGuard` 的 `check()` 未包 `try/catch` 导致插件启动与每 10s 轮询持续抛错。

## 运行面
client（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：F6 shouldWarn null threw: TypeError: Cannot convert undefined or null to object
```

## 根因与证据
解析后未校验 `beats` 为非空普通对象（`isRecord`）。

## 失败类与同类排查
解析边界崩溃（RE-31 Ch.03）。

## 修复方案与范围
校验 `typeof beats === "object" && beats !== null && !Array.isArray(beats)`，否则返回 `null`。

## 已修判定
`shouldWarn("null", 1000, "tab-a") === null` 且不抛错。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/instance-guard.ts`
- 红：修复前 `pnpm exec vitest run tests/client/wiring/instance-guard.spec.ts` BUG-989 shouldWarn('null') 抛 TypeError
- 绿：增加 isPlainRecord 校验后 `pnpm exec vitest run tests/client/wiring/instance-guard.spec.ts` 绿
- 提交：commit 9f1e0121
