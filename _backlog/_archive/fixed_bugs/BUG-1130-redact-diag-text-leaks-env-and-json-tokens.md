---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1130：redactDiagText 与 dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token= 与 JSON token 键

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`TOKEN_QUERY_RE` 要求 `token=` 前为 `?`/`&`/`\b`，漏掉下划线连接的 `COMPANY_HUB_TOKEN=`、`access_token=` 及 JSON `"hubToken":"..."`；`dev-tab-diag/client.js` 另有漂移副本。

## 运行面
tools（dev / diagnostics）

## 复现
```sh
node --import tsx/esm -e "
import { redactDiagText } from './tools/lib/core/dev-instance.ts';
console.log(redactDiagText('COMPANY_HUB_TOKEN=abc123456789 {"access_token":"xyz987654","hubToken":"deadbeef12"}'));"
# 实测输出：整串原样未脱敏
```

## 根因与证据
`tools/lib/core/dev-instance.ts`（行 22-26,35-43） 与 `tools/dev/dev-tab-diag/client.js:12-20`（同类：`session-diagnose.ts:12`）。

## 失败类与同类排查
凭证脱敏遗漏 + 重复正则漂移（RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
收口脱敏规则覆盖 `*_TOKEN=`/`*_token=` 与 JSON `"*token*"` 键并同步 `dev-tab-diag/client.js`。

## 已修判定
上述全部形态均被脱敏。

## 修复证据

- 改动面：`tools/lib/core/dev-instance.ts`、`tools/dev/dev-tab-diag/client.js`、`tests/tools/dev-instance.spec.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/dev-instance.spec.ts` redactDiagText 与 dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token=、JSON hubToken 及异种引号口令
- 绿：修复后 `pnpm exec vitest run tests/tools/dev-instance.spec.ts` 10/10 + 5/5 passed（双端正则同步覆盖并保留非敏感字段）
- 提交：commit ab488e9e
