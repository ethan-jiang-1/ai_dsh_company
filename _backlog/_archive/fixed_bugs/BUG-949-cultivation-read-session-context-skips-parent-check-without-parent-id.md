---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-949：readSessionContext 省略 parentSessionId 时跳过子会话归属与 origin 校验

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
调用方读取 `origin: "subagent"` 会话时只要不传 `parentSessionId`，即可绕过父会话归属检查与 `origin === "subagent"` 校验，将任意其他父会话的子会话摘录写入培养记录。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch7.ts
# 输出：A3 readSessionContext without parentSessionId: { context: { kind: 'session', ref: 'child-1', ..., excerpt: '分身：secret subagent msg' } }
```

## 根因与证据
`cultivation-context-read.ts:87` 将 `parentSession` 与 `origin` 检查包在 `if (ref.parentSessionId !== undefined)` 内；这与 `lib/cultivation/cultivation-context.ts:43` 声明的“`origin=subagent` 时必填”合同违背。

## 失败类与同类排查
RES-REM / 越权读。第四轮候选复核确认。

## 修复方案与范围
先检查 `observation.header.origin === "subagent"`：若为 subagent 则强制要求 `ref.parentSessionId` 存在且与 `observation.header.parentSession` 相等。

## 已修判定
未传 `parentSessionId` 读取 `origin: "subagent"` 会话必须拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` BUG-949 省 parentSessionId 读取成功
- 绿：subagent 强制校验 parentSessionId 后 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` 绿
- 提交：commit 788941a1
