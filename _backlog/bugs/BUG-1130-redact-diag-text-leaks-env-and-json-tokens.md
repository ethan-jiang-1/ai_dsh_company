---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1130：redactDiagText 与 dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token= 与 JSON token 键

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
凭证脱敏遗漏 + 重复正则漂移（RE-31 Ch.07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
收口脱敏规则覆盖 `*_TOKEN=`/`*_token=` 与 JSON `"*token*"` 键并同步 `dev-tab-diag/client.js`。

## 已修判定
上述全部形态均被脱敏。
