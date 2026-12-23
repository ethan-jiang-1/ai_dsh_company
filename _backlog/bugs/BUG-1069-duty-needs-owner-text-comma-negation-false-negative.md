---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1069：dutyNeedsOwnerText 仍将同句逗号分隔的「否定 + 需要本人批准」整句跳过导致漏报

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91` / `BUG-1043`）仅按 `[。\n；;]+` 分句，导致 `无需本人签核，但需要本人批准` 整句命中否定正则并 `continue`，错误返回 `false`，漏掉真实Owner 升级需求。

## 运行面
lib（company / duty-owner-answer）

## 复现
```sh
node --import tsx/esm -e "
import { dutyNeedsOwnerText } from './packages/company-pack/src/lib/company/duty-owner-answer.ts';
console.log(dutyNeedsOwnerText('无需本人签核，但需要本人批准'));"
# 实测输出：false（应为 true）
```

## 根因与证据
`packages/company-pack/src/lib/company/duty-owner-answer.ts:59-61` 分句分隔符缺少逗号，但内部正则假设逗号为子句边界。

## 失败类与同类排查
`BUG-1043` 不完整修复（RE-31 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
将逗号（`[，,]`）与转折连词（如 `但`/`但是`/`不过`）纳入子句切分或改写肯定/否定判定顺序。

## 已修判定
`无需本人签核，但需要本人批准` 返回 `true`，纯否定句 `无需本人签核，已完成` 仍返回 `false`。
