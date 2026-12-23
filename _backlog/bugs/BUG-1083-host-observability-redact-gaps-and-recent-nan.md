---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1083：host-observability.ts redactLogText 漏脱敏多种凭证且 recent(NaN) 倾倒全部日志环

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
凭证泄露 + `NaN` 代数边界（RE-31 Ch.03/07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
收口统一脱敏原语覆盖 URL userinfo、大小写不敏感参数、Basic/Bearer、JSON/env token 键；`recent()` 对 `!Number.isFinite(limit) || limit <= 0` 返回 `[]`。

## 已修判定
上述全部凭证形态均被脱敏；`recent(NaN)` / `recent(0)` 返回空数组。
