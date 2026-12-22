---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-981：并发后台工作流时前台 workflow 被误升为永不清理的 bgwf:* 并阻塞后续注册

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 盲审子代理随后并行复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
只要 `bgCallIds` 非空，新启动的前台 workflow 即被标为 `bgwf:*`，`turn/end` 永远不清理它；且 `hasActiveWorkflow` 为真期间会抑制所有无关 `subagent/catalog` 注册。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch8.ts
# 输出：E4 bgwf after turn/end: [ 'bgwf:r_fg' ]
```

## 根因与证据
第 712 行仅凭 `state.bgCallIds.length > 0` 将任意 `run-start` 标成 `bgwf:*`；第 233-242 行在缺少 `bgRunId` 时批量提升全部 `wf:*`。

## 失败类与同类排查
状态机卡死 / 跨调用污染。

## 修复方案与范围
按具体 `callId`/`runId` 精确关联前后台工作流，不得全量升级；`turn/end` 按前台归属清理。

## 已修判定
并发后台启动时，前台 `r_fg` 不被升为 `bgwf:*`，`turn/end` 后被清理。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/company-session-pulse.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` BUG-981 并发 bgCallIds 将前台 wf 升为 bgwf:*
- 绿：精确匹配 callId 且缺 bgRunId 仅唯一候选升级后 `pnpm exec vitest run tests/host/delegation/company-session-pulse.spec.ts` 绿
- 提交：commit 13ace731
