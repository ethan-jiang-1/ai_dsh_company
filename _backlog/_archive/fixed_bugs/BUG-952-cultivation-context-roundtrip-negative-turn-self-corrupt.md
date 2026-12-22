---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-952：培养 contexts 写读往返自相矛盾：pickSessionTurn 放行负 turn，落盘后被判损坏

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
`pickSessionTurn` 对 `turn: -1` 放行，但序列化后 `parseContextPayload` 报 `背景格式坏：turn 必须是非负安全整数。` 并清空整组 `contexts`；同时 `readTitleSnapshots` 的超 200 字 `title` 与 `entry.slug` 亦无上限校验（另导出 `CONTEXT_RECORD_MAX_BYTES = 8000` 从未执行）。

## 运行面
lib / host（``（L）；`host/cultivation/cultivation-context-read.ts:107-109,176,191`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch5.ts
# 输出：A7 negative turn roundtrip: { contexts: [], problem: '背景格式坏：turn 必须是非负安全整数。' }
```

## 根因与证据
写入路径仅判 `Number.isSafeInteger(event.data.turn)` 未要求 `>= 0`，且未对生成的 `CultivationContext` 做 `title`/`at`/总字节数归一化与往返自检。

## 失败类与同类排查
双解析器分裂 / Lossy Printer↔Parser Roundtrip（RE-51 Ch.03）。

## 修复方案与范围
写入前统一校验/裁剪 `turn >= 0`、`title <= 200`、`at <= 64` 且无控制字符，并在 `parseContextPayload` 中落实字节上限。

## 已修判定
`pickSessionTurn` 产出经 `contextPayloadText` 序列化后必被 `parseContextPayload` 无错读回。

## 修复证据

- 改动面：`packages/company-pack/src/lib/cultivation/cultivation-context.ts`、`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` BUG-952 负 turn 自损坏且无字节上限
- 绿：限制非负 turn、裁剪 title 并落实字节上限后 `pnpm exec vitest run tests/host/cultivation/cultivation-context.spec.ts` 绿
- 提交：commit 788941a1
