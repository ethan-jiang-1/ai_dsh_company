---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1021：workflow-runs 在显式 start.callId 未命中时回退 eligible[0] 且未知终态塌缩为 lost

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审拦截第二循环仍塌缩为 lost 后一并修复
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
若 `tool-workflow/run-start` 带显式 `callId` 但对应 `tool/call` 被跳过，`exactCall ?? eligible[0]` 会盗用更早同名的 `jobId`/`background`；此外 `timeout`/`max-tokens`/`refusal` 等真实 `run-end` 因不在 `TERMINAL` 集合被误报 `lost`。

## 运行面
host（委派脉冲）

## 复现
```sh
sed -n '35,40p;109,134p' packages/company-pack/src/host/delegation/workflow-runs.ts
# const call = exactCall ?? eligible[0]；TERMINAL 仅含 5 个值
```

## 根因与证据
`packages/company-pack/src/host/delegation/workflow-runs.ts`（L37,111-118,127-131）。

## 失败类与同类排查
配对回退错位 / 枚举缺项（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
显式 `start.callId` 存在时禁用 `eligible[0]` 回退；对任何已记录 `run-end` 的非标准终态保留原 `stopReason` 或映射为安全终态而非 `lost`。

## 已修判定
显式 `callId` 缺失不串用旧 call，`run-end` 为 `timeout` 时不返回 `lost`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/workflow-runs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/workflow-runs.spec.ts` BUG-1021 显式 callId 未命中盗用旧 call 且 timeout 误报 lost
- 绿：显式 callId 禁用 eligible[0] 回退且两处循环对任意 run-end 均映射安全终态后 `pnpm exec vitest run tests/host/delegation/workflow-runs.spec.ts` 绿
- 提交：commit c634a581
