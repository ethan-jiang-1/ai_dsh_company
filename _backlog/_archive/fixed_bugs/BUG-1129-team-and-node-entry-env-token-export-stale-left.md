---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1129：team.ts writeTokenEnvFile 与 node-entry.ts 残留 export/空白/制表符前缀旧 token（BUG-1060 同类）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`team.ts:183` 只过滤行首裸 `COMPANY_NODE_TOKEN=` / `COMPANY_HUB_TOKEN=`，残留 `export ` / 前导空白旧 token；`node-entry.ts:116` 只去 `'export '`（ASCII 空格），漏去 `export\t`。

## 运行面
tools（dev / deploy）

## 复现
```sh
sed -n '179,190p' tools/dev/team.ts && sed -n '110,122p' tools/deploy/node-entry.ts
```

## 根因与证据
`tools/dev/team.ts:179-189` 与 `tools/deploy/node-entry.ts:116` 未复用 `BUG-1060` 在 `tools/lib/dev/rotate-seats.ts` 收口的 dotenv 解析原语。

## 失败类与同类排查
`BUG-1060` 不完整同类收口（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
统一复用 `rotate-seats.ts` 的 `export\s+` 与行首空白处理原语。

## 已修判定
`export `、`export\t` 与缩进旧 token 行在写新 token 后被完全替换。

## 修复证据

- 改动面：`tools/lib/dev/rotate-seats.ts`、`tools/dev/team.ts`、`tools/deploy/node-entry.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` team.ts 与 node-entry.ts 未复用 rotate-seats.ts 解析器，残留 export / export\t / 缩进旧 token
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 5/5 passed（三处统一复用 parseEnvAssignmentLine）
- 提交：commit ab488e9e
