---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-976：provider.consultHub 忽略 acked 下的 ok:false 误判 completed，且长轮询缺单次超时

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
1) `hub-store.ts:479` 可将 `failed` 转为 `acked`，但 `consultHub` 在 `state==="acked"` 时不检 `result.ok===false`，将失败会诊返 `stopReason: "completed"`；2) `?wait=25000` 缺单次超时（半开连接挂 31m）；3) 直连 `consultRemote` 亦不检 `payload.ok===false` 且 `timeoutMs<=0` 抛 `RangeError`。

## 运行面
host（``（L）；`hub-store.ts:479`）

## 复现
```ts
// 源码定位：provider.ts:320,326-336,466,534-545
// if (message.state === 'done' || message.state === 'acked') { ... return { ..., stopReason: 'completed' } }
// 对比 hub-duty.ts:432 已使用 AbortSignal.any([signal, AbortSignal.timeout(pollWaitMs + 15_000)])
```

## 根因与证据
仅按 `state` 字符串未检查 `result.ok` 语义；直连与 Hub 长轮询漏对齐 `hub-duty` 的单次超时保护。

## 失败类与同类排查
双解析器协议错配 / 失败伪装成功（相邻 BUG-893/921）。

## 修复方案与范围
在 `consultHub` 与 `consultRemote` 中优先判定 `ok === false`；给 `?wait=` 补单次超时并校验 `timeoutMs > 0`。

## 已修判定
`acked` + `ok: false` 返回 `stopReason: "error"` 并保留 `diagnostic`；半开长轮询 ~40s 内重试。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/provider.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/provider.spec.ts` BUG-976 acked+ok:false 误判 completed 且长轮询无单次超时
- 绿：先判 ok===false、逐次创建 40s 超时信号并守卫 timeoutMs>0 后 `pnpm exec vitest run tests/host/company-node/provider.spec.ts` 绿
- 提交：commit f63c6380
