---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-453：`HqCultivationWorkshop` 在无有效主会话时构造伪造 `'hq-none'` 并发起全套轮询与 RPC 请求

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 98aad91d

## 症状

当工作区没有任何未归档的公司会话（`primarySession === undefined`，例如新工作区或只有 `standard`/已归档会话）时，打开 HQ 并切换到「培养工坊」标签：页面按设计显示 `hq.cultivationWaiting`（等待有公司会话后再使用工坊），但在后台立即用伪造的 `SessionId = 'hq-none'` 发起 6 次 `listJournal('hq-none', ...)`、1 次 `listRecords('hq-none', ...)` 与 `followEvents('hq-none', ...)` 远程订阅，同时挂载 30 秒定时轮询器与焦点刷新监听器。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/cultivation/cultivation-data.ts`）。

## 复现

```sh
git grep -n -C 5 "hq-none" packages/company-pack/src/client/ux/company-hq.tsx packages/company-pack/src/client/cultivation/
```

1. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:320-325`：
   `const effectiveSessionId = (mainSessionId ?? 'hq-none') as SessionId`
   `const panelData = useCultivationPanelData(cultivationFiles, effectiveSessionId)`
   `const feedback = useCultivationFeedback(followEvents, effectiveSessionId)`
2. 核对 `packages/company-pack/src/client/cultivation/cultivation-data.ts:242, 344-365, 397, 400-419`：`useCultivationPanelData` 与 `useCultivationFeedback` 均支持可选 `enabled`（默认 `true`），而 HQ 调用点没有传 `{ enabled: mainSessionId !== undefined }` / `mainSessionId !== undefined`。

## 根因与证据

`HqCultivationWorkshop` 为了满足 React Hook 顶层无条件调用约束构造了哨兵字符串 `'hq-none'`，却遗漏将两个数据 Hook 已经内建的 `enabled` 开关接上 `mainSessionId !== undefined`，导致等待空态下发生无效甚至报错的后台 RPC 与定时器泄漏。

## 失败类与同类排查

- 失败类：**哨兵默认值绕过 Hook 门控触发无效远端 RPC**。
- 同类排查：`CompanyHqPage` 中的 `usePrimaryProjection` 及 `Overview` / `Strategy` 分区在 `primarySession === undefined` 时已有门控或提前返回空态，仅 `HqCultivationWorkshop` 仍无条件启用数据读取 Hook。

## 修复方案与范围

- `HqCultivationWorkshop`（`company-hq.tsx:321-322`）向 `useCultivationPanelData` 传入 `{ enabled: mainSessionId !== undefined }`，向 `useCultivationFeedback` 传入 `mainSessionId !== undefined`。
- 零改 `vendor/dsh/`。

## 已修判定

- `mainSessionId === undefined` 时打开 HQ「培养工坊」，`listJournal`、`listRecords`、`followEvents` 调用次数均为 `0`，不抛 `'hq-none'` 错误且无后台 30s 轮询器；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：`mainSessionId === undefined` 时仍启用 `useCultivationPanelData` 与 `useCultivationFeedback` 向假 ID `'hq-none'` 发起 RPC 与轮询，运行 `npx vitest run tests/client/ux/company-hq.spec.ts` 中 `BUG-453` 用例红
- 绿：向两个 hook 传入 `mainSessionId !== undefined`（`enabled` 门控），同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit 98aad91d
