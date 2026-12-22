---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1007：BUG-949 不完整修复：readSessionContext 信任调用方自报的 ref.parentSessionId

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（64dcbf4e）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 16c76ac7 — 盲审拦截缺 callerSessionId 回退 ref.parentSessionId 后改为严格 fail-closed
>
> **留痕**：commit 64dcbf4e
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
用户/模型可在 `--context=` 中传入他人子会话 `ref.ref` 及该子会话真实 `parentSessionId`，绕过 BUG-949 归属检查读取跨会话 subagent 历史。

## 运行面
host（培养）

## 复现
```sh
sed -n '85,96p' packages/company-pack/src/host/cultivation/cultivation-context-read.ts
# 仅比对 observation.header.parentSession === ref.parentSessionId（两者均来自不可信入参）
```

## 根因与证据
`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`（L87-94,210-217） 与 `cultivation.ts:612` 从未把当前真实调用会话 ID 传入 `readContext`。

## 失败类与同类排查
授权自证绕过 / 第五轮修复不全（`788941a1`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
将真实执行会话 ID 传给 `readContext`/`readSessionContext`，要求 `observation.header.parentSession` 与真实调用会话（或其已知根）匹配。

## 已修判定
传入他人子会话 ID + 他人 `parentSessionId` 时被拒绝读取。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` BUG-1007 未校验真实调用会话 ID
- 绿：透传并严格匹配真实 callerSessionId（绝不回退信任 ref.parentSessionId）后 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` 绿
- 提交：commit 64dcbf4e
