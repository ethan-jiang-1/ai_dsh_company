---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1093：presented-ledger.ts presentedOf 使用未锚定正则致跨路径别名并无 Object.hasOwn 读 JSON 对象

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`presentedOf` 的 `dirMatch` 正则缺少 `^` 锚点，使 `foo/bar/.dsh-company/deliverables/real-deal/final.md` 错误匹配并继承 `real-deal` 的签核/否决态；且 `:206,:215,:229,:235,:238,:241` 直接读 `JSON.parse` 对象未用 `Object.hasOwn`。

## 运行面
host（ledger）

## 复现
```sh
node --import tsx/esm -e "
import { applyAuditToLedger, emptyPresentedLedger, presentedOf } from './packages/company-pack/src/host/ledger/presented-ledger.ts';
const lTrue = applyAuditToLedger('/ws', emptyPresentedLedger(), '.dsh-company/deliverables/real-deal/final.md', true);
console.log('nested prefix:', presentedOf(lTrue, 'foo/bar/.dsh-company/deliverables/real-deal/final.md', 'real-deal'));"
# 实测输出：nested prefix: true（应为 null）
```

## 根因与证据
`packages/company-pack/src/host/ledger/presented-ledger.ts`（行 206,213,215,229,235,238,241）（对比 `auditRelPath:329` 已锚定）。

## 失败类与同类排查
正则锚点漂移 + 原型链读取漏网（`BUG-1032` 相邻遗漏，RE-31 Ch.02）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
将 `dirMatch` 锚定到 `^`（并复用 `auditRelPath`），全部字典读取改用 `Object.hasOwn`。

## 已修判定
带前缀嵌套路径返回 `null`，且原型键不命中 `presentedOf`。
