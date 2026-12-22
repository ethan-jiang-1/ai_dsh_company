---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-990：startupStore reset(scope) 泄漏 lastFace；startupFaceFrom 将截断误诊为 corrupt

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（9f1e0121）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 306/306 + typecheck 绿
>
> **留痕**：commit 9f1e0121

## 症状
1) `createStartupStore` 在 `set(wsA, "session-A"); reset("session-A"); get()` 后仍返回 `wsA`；2) `startupFaceFrom` 忽略 `eof: false` 把截断 JSON 误诊为 `"corrupt"`；同类 UI 状态问题还包括 `BoardDecisionCard` waterfall dismiss 误清草稿、`MotionDossierTab` 手动刷新永久遮蔽 `baseSnap`、`picker-store` 更新后重载失败同步旧默认。

## 运行面
client（``（L）；`client/startup/startup-load.ts:24-39`；`client/ux/board-decision-card.tsx:435-440`；`client/ux/company-resources.tsx:396,965`；`client/preset-picker/picker-store.ts:333-348`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# F10 startupStore leaked after reset: true
# F11 startupFaceFrom truncated: corrupt
```

## 根因与证据
`lastFace` 独立于作用域桶且 `reset(scope)` 不更新；`startupFaceFrom` 未检查 `settings.eof`/`options.eof`。

## 失败类与同类排查
跨作用域状态泄漏 / 有损投影。

## 修复方案与范围
移除或作用域化 `lastFace`；读取层检测 `eof === false` 时映射为截断/不可读状态。

## 已修判定
`reset(scope)` 后 `get()` 不返回已删作用域状态；`eof: false` 不报 `"corrupt"`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/startup-store.ts`、`packages/company-pack/src/client/startup/startup-load.ts`、`packages/company-pack/src/client/ux/board-decision-card.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/preset-picker/picker-store.ts`
- 红：修复前 `pnpm exec vitest run tests/client/contract/scoped-store.spec.ts` BUG-990 reset(scope) 泄漏 lastFace 且 eof:false 报 corrupt
- 绿：改记 lastScope、识别 eof===false 报 unreadable 并顺手收口关联 UI 状态点后 `pnpm exec vitest run tests/client/contract/scoped-store.spec.ts` 绿
- 提交：commit 9f1e0121
