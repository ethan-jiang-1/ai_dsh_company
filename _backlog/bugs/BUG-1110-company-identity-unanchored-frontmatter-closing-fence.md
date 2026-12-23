---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1110：parseCompanyIdentity frontmatter 闭合 --- 未锚定行尾，放行损坏围栏 ---corrupt

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`parseCompanyIdentity` 使用 `/^---\r?\n([\s\S]*?)\r?\n---/` 缺失 `(?:\r?\n|$)` 锚定，把 `---corrupt` 误作合法闭合行（`BUG-942` 在客户端的遗漏同类）。

## 运行面
client（contract）

## 复现
```sh
node --import tsx/esm -e "
import { parseCompanyIdentity } from './packages/company-pack/src/client/contract/company-identity.ts';
console.log(parseCompanyIdentity('---\ncompany: Acme\n---corrupt\n'));"
# 实测输出：{ company: 'Acme', productName: '', productType: '', timeZone: '' }（应为 null）
```

## 根因与证据
`packages/company-pack/src/client/contract/company-identity.ts:48`。

## 失败类与同类排查
双解析分裂 / 围栏未锚定（`BUG-942` 客户端同类，RE-31 Ch.02）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
复用共享 `scanDocumentDetailed` / `frontmatterEndOffset` 原语或将闭合分隔符锚定行尾。

## 已修判定
`---corrupt` / `----` 返回 `null`。
