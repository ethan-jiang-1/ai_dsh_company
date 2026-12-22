---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-983：workflowRunRows 未校验 name===workflow、回退失败调用且将 aborted 报 lost

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（13ace731）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 盲审子代理随后并行复核；143/143 + typecheck 绿
>
> **留痕**：commit 13ace731

## 症状
`workflowRunRows` 把任意带 `{ script, meta: { name } }` 参数的非 workflow 工具（如 `write`）配对为 workflow 启动，且将 `stopReason: "aborted"` 的 `run-end` 报告为 `"lost"`；另漏读 `source.callId` 与 `/as job (\S+)/` 捕获尾标点。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch8.ts
# 输出：E6 workflowRunRows: [ { runId: 'r1', name: 'wf', background: false, status: 'lost', children: [] } ]
```

## 根因与证据
第 65 行缺 `data.name === "workflow"` 过滤；第 36 行 `TERMINAL` 缺 `"aborted"`/`"failed"`；第 100 行 `?? preceding[0]` 覆盖了 BUG-097 的失败过滤。

## 失败类与同类排查
双解析器漂移 / ParseGap。

## 修复方案与范围
限定 `data.name === "workflow"`，移除 `?? preceding[0]` 失败回退，补 `source.callId` 与终态集合。

## 已修判定
非 `workflow` 工具不被配对；`aborted` 正确映射终态而非 `"lost"`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/workflow-runs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/workflow-runs.spec.ts` BUG-983 非 workflow 工具被配对且 aborted 报 lost
- 绿：限定 data.name==='workflow'、移除失败回退并补 aborted/failed 终态后 `pnpm exec vitest run tests/host/delegation/workflow-runs.spec.ts` 绿
- 提交：commit 13ace731
