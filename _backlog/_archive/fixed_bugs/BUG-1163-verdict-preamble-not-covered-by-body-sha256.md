---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1163：裁决头行之前的内容不计入 `body-sha256` → 完整性缺口

> 严重级别：P1（完整性判据覆盖不全）｜发现：2026-12-24｜状态：已修（9951207126e8ab3131d462d78e77437674ece696）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 99512071）— PASS（blocker 0；首轮 3 blocker 修复于 99512071 复核清零；主修复 d9b85ac2）
>
> **留痕**：commit 9951207126e8ab3131d462d78e77437674ece696
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
完整性覆盖域与口径不一致（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1097（同文件不同判据）。同类排查：其它「头 + 正文」哈希判据（`packages/company-pack/src/lib/docs/markdown-shape-core.ts` 的 frontmatter 区间、`host/ledger/presented-ledger.ts` 的账本指纹）。

## 修复方案与范围

实际落地（commit 9951207126e8ab3131d462d78e77437674ece696）：三解析器 split 增 preamble；hashedVerdictText 以 index 判定：index 0 走旧 body 口径（旧 hash 不变），有 preamble 用 JSON.stringify([index, preamble, body]) 把行数与边界绑进哈希；check/fix 同口径；mjs --fix 回显用同一 hashed 文本。


## 已修判定
在头行之前插入或篡改任意内容后 `checkVerdictText` 必须失败（或哈希覆盖该区域）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/verdict-hash.ts`、`tools/lib/company/quality-loop.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`、`tests/tools/quality-loop.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1163 的回归测试）运行 `pnpm exec vitest run tests/tools/quality-loop.spec.ts` 实测非零退出（头行前 preamble 不进 body-sha256，篡改 preamble 后 checkVerdictText 仍 ok（三解析器））
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/quality-loop.spec.ts` 实测通过（quality-loop.spec.ts 全绿（preamble 篡改 fail、fix 后覆盖、边界搬移与单前导空行 fail、三解析器同口径））
- 提交：commit 9951207126e8ab3131d462d78e77437674ece696
