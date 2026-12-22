---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-962：useCultivationFeedback 首流失败永久卡死 loading 且重连 history 重复追加

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
`company-hq.tsx:775` 硬编码 `feedbackReachable={true}`；首连 `followEvents` 抛错或零帧结束时，`feedback` 永久停留在 `null`（界面永远显示“正在读取…”）；重连若再发 `history` 帧则 `events.push(...frame.events)` 造成重复。

## 运行面
client（``（L）；`client/ux/company-hq.tsx:775`）

## 复现
```ts
// 源码定位：cultivation-data.ts:498-524 & company-hq.tsx:775
// catch {} 吞掉异常保持 feedback === null；if (frame.kind === 'history') events.push(...frame.events)
```

## 根因与证据
未暴露流不可达状态，且重连 `history` 未替换旧缓冲。

## 失败类与同类排查
Lossy UI Projection / 错误状态吞没。

## 修复方案与范围
`history` 帧改为 `events.length = 0; events.push(...frame.events)`，并将流失败映射为真实 `reachable: false` 状态。

## 已修判定
首连失败显示降级提示而非永久加载；重连收到 `history` 不出现重复条目。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-data.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` BUG-962 首连失败保持 reachable=true 与重复 history
- 绿：暴露真实 reachable 与替换 history 后 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` 绿
- 提交：commit 175ea0ef
