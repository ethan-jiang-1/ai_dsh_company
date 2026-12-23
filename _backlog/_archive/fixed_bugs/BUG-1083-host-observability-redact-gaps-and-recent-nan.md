---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1083：host-observability.ts redactLogText 漏脱敏多种凭证且 recent(NaN) 倾倒全部日志环

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`redactLogText` 对大写 `?TOKEN=`、`api_key=`、URL userinfo、`Authorization: Basic`、短 Bearer（<8 字符）、JSON `"hubToken"` 与 `COMPANY_HUB_TOKEN=` 原样落盘；且 `hostLog.recent(NaN)` 返回整个 200 条环、`recent(0)` 返回 1 条。

## 运行面
host（logging）

## 复现
```sh
node --import tsx/esm -e "
import { redactLogText } from './packages/company-pack/src/host/logging/host-observability.ts';
console.log(redactLogText('https://u:p@hub/?TOKEN=abc&api_key=xyz123 Authorization: Basic dXNlcjpwYXNz Bearer short7 {"hubToken":"s3cr3t"}'));"
# 实测输出：整串原样返回未脱敏
```

## 根因与证据
`packages/company-pack/src/host/logging/host-observability.ts`（行 122-132,289） 正则大小写敏感且覆盖不全，`slice(-Math.max(1, limit))` 未防 `NaN` / `0`。

## 失败类与同类排查
凭证泄露 + `NaN` 代数边界（RE-31 Ch.03/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
收口统一脱敏原语覆盖 URL userinfo、大小写不敏感参数、Basic/Bearer、JSON/env token 键；`recent()` 对 `!Number.isFinite(limit) || limit <= 0` 返回 `[]`。

## 已修判定
上述全部凭证形态均被脱敏；`recent(NaN)` / `recent(0)` 返回空数组。

## 修复证据

- 改动面：`packages/company-pack/src/host/logging/host-observability.ts`、`tests/host/logging/host-observability.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/host/logging/host-observability.spec.ts` redactLogText 漏脱敏大小写/Basic/短 Bearer/userinfo/JSON/env/异种引号且 recent(NaN/0/0.5) 倾倒日志环
- 绿：修复后 `pnpm exec vitest run tests/host/logging/host-observability.spec.ts` 11/11 passed（全部凭证形态脱敏，recent 对 NaN/<=0/<1 返回 []）
- 提交：commit ab488e9e
