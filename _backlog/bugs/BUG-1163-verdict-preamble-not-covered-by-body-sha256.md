---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1163：裁决头行之前的内容不计入 `body-sha256` → 完整性缺口

> 严重级别：P1（完整性判据覆盖不全）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`splitVerdictText` 在全文找第一个头行，`body = lines.slice(index + 1)`。头行之前的任何内容（前言、标题、frontmatter）既不进哈希也不被 `check` 覆盖——篡改它不会让 `body-sha256` 失配，`fix` 会原样保留这些字节但同样不覆盖它们。裁决文件的完整性判据因此只覆盖「头行之后」，与「文件即裁决」的口径不一致。

## 运行面
lib/docs（verdict-hash）＋ host/commands（verdict-hash-tool）

## 复现
```sh
node --import tsx/esm -e "
import { splitVerdictText } from './packages/company-pack/src/lib/docs/verdict-hash.ts'
const text = 'intro line not hashed\n<!-- quality-loop: round=1 body-sha256=zzz -->\nreal body\n'
const s = splitVerdictText(text)
console.log('header index:', s.index, '| body:', JSON.stringify(s.body))"
# 实测输出：
# header index: 1 | body: "real body\n"
# （第 0 行 'intro line not hashed' 不在 body 里 → 不进 body-sha256）
```

## 根因与证据
`packages/company-pack/src/lib/docs/verdict-hash.ts:92-108`（`:106` `body: lines.slice(index + 1).join('\n')`）、`:77-79` 的 `findVerdictHeaderIndex` 在全文找第一个头行。BUG-1097 修的是 `verdict-hash-tool` 的 check 范围与同步读盘 DoS，未覆盖 preamble。

## 失败类与同类排查
完整性覆盖域与口径不一致（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1097（同文件不同判据）。同类排查：其它「头 + 正文」哈希判据（`packages/company-pack/src/lib/docs/markdown-shape-core.ts` 的 frontmatter 区间、`host/ledger/presented-ledger.ts` 的账本指纹）。

## 修复方案与范围
哈希覆盖域扩到头行之前的 preamble（或明确契约「头行必须是第 0 行，否则 check 拒绝」）；`check` 对 preamble 非空报问题。

## 已修判定
在头行之前插入或篡改任意内容后 `checkVerdictText` 必须失败（或哈希覆盖该区域）。
