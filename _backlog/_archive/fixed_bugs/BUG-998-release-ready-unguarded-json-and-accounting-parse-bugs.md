---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-998：release-ready 裸 JSON.parse 崩；board-decision/signoff/rotate-seats 解析误判

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（342691a6）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent ec76c89a — 盲审抓出 legacySlugs 漏 live、applyAuditToLedger 漏拷贝与不反对除非条件，全部修复复核；306/306 + typecheck 绿
>
> **留痕**：commit 342691a6

## 症状
1) `release-ready.ts` 对损坏 `package.json` 抛未捕获 `SyntaxError`（另 `engines.dsh` 用 `includes()`）；2) `parseStanceKind("无条件支持")` 与 `"反对，除非满足条件"` 均误判 `"caution"`；3) `parseSignoffReason("line: [metric] foo | 10% | 20%")` 将首行误吞进 `summary`；4) `parseEnvFile("A='C:\\foo\\'")` 未剥引号。

## 运行面
checks / lib / tools（``（L）；`lib/accounting/board-decision.ts:86-98`；`lib/accounting/signoff.ts:138-168`；``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
pnpm exec tsx runtime/tmp/round5/verify-batch2.ts
# 输出：
# G12 release-ready threw uncaught: SyntaxError: ...
# G-bonus board-decision stance: caution caution
# G-bonus signoff metric header: { line: 'line', summary: '[metric] foo | 10% | 20%', detail: '' }
# G-bonus rotate-seats env: 'C:\foo\'
```

## 根因与证据
各解析器缺少 `try/catch` 兜底、否定词/位置边界与单引号转义规范。第四轮候选（`release-ready`）复核确认。

## 失败类与同类排查
解析边界与启发式误判（RE-31 Ch.02/03）。

## 修复方案与范围
分别补齐 `try/catch` 与精确词边界、`parseStanceKind` 否定词检查、`[metric]` 仅在非首行解析及 POSIX 单引号字面规则。

## 已修判定
四处输入分别返回 `fail(...)`、`support`/`oppose`、正常 `line` 标题及正确剥离单引号值。

## 修复证据

- 改动面：`checks/gates/release-ready.ts`、`packages/company-pack/src/lib/accounting/board-decision.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`tools/lib/dev/rotate-seats.ts`
- 红：修复前 `pnpm exec vitest run tests/checks/gates-negative.test.ts tests/lib/accounting/board-decision.spec.ts tests/lib/accounting/signoff.spec.ts tests/tools/deploy-assets.spec.ts` BUG-998 裸 JSON.parse、立场/首行 [metric]/POSIX 单引号解析误判
- 绿：补齐 try/catch+顶层对象与版本边界、排除无条件/不反对、首行保留 [metric] 及单引号字面规则后 `pnpm exec vitest run tests/checks/gates-negative.test.ts tests/lib/accounting/board-decision.spec.ts tests/lib/accounting/signoff.spec.ts tests/tools/deploy-assets.spec.ts` 绿
- 提交：commit 342691a6
