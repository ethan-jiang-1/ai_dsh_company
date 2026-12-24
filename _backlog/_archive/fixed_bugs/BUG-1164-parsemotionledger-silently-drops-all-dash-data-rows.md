---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1164：`parseMotionLedger` 把「全 `-` 单元格的数据行」当分隔行静默丢弃，不进 `badRows`

> 严重级别：P1（台账静默丢行，违反 BUG-303 契约）｜发现：2026-12-24｜状态：已修（d9b85ac2a2a633cc3c890b03afa1e4190d0b6f1a）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 99512071）— PASS（blocker 0；首轮 3 blocker 修复于 99512071 复核清零；主修复 d9b85ac2）
>
> **留痕**：commit d9b85ac2a2a633cc3c890b03afa1e4190d0b6f1a
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
分隔行判据 `cells.every(cell => cell.includes('-') && /^[-: ]*$/.test(cell))` 会命中 `| - | - | - | - | - | - | - |` 这类「全无数据」占位行，并直接 `continue`，不 push 到 `badRows`。BUG-303 的契约是「被跳过的表行必须能被面板说出来」，这条路径是静默丢行：面板头部的「总场数 / 成品数 / 未记墙钟数」与真实台账不一致，且没有任何「跳过 N 行」提示。

## 运行面
lib/accounting（ledger）＋ 经营仪表 / 台账面板

## 复现
```sh
node --import tsx/esm -e "
import { parseMotionLedger } from './packages/company-pack/src/lib/accounting/ledger.ts'
const text = ['| slug | date | type | participants | wallClock | deliverable | summary |', '| --- | --- | --- | --- | --- | --- | --- |', '| m1 | 2026-12-01 | decision | ceo | 1h | final.md | ok |', '| - | - | - | - | - | - | - |', '| m2 | 2026-12-02 | qa | cfo | 2h | final.md | ok |'].join('\n')
const r = parseMotionLedger(text)
console.log('rows:', r.rows.length, '| badRows:', JSON.stringify(r.badRows), '| headerOk:', r.headerOk)"
# 实测输出：
# rows: 2 | badRows: [] | headerOk: true
# （第 4 行全 '-' 的数据行被静默吞掉，既不在 rows 也不在 badRows）
```

## 根因与证据
`packages/company-pack/src/lib/accounting/ledger.ts:84-91`：分隔行判据要求「每格含 `-` 且只由 `-`/`:`/空格组成」，BUG-339 引入该判据时没给「数据行恰好全 `-`」留出口；`:92-100` 的空行与列数不符两条路径都会 push `badRows`，只有这条静默 `continue`。

## 失败类与同类排查
静默丢行 / 违反既有契约（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-303（跳过行必须可报）、BUG-339 / BUG-362（同文件不同判据）。同类排查：其它表解析器（`packages/company-pack/src/lib/docs/markdown-shape-core.ts` 的 `splitTableRow` 消费方、`lib/docs/prd-check.ts` 的 table-rows 形态）。

## 修复方案与范围

实际落地（commit d9b85ac2a2a633cc3c890b03afa1e4190d0b6f1a）：parseMotionLedger 加 separatorPending：分隔行只允许紧跟表头的首行；数据区全 - 形似分隔行 push badRows（reason all-dash-row），LedgerBadReason 联合补 all-dash-row，面板可报跳过条数。


## 已修判定
全 `-` 数据行出现在 `badRows` 中（或被明确判为分隔行且只允许紧跟表头），面板能说出跳过了几行。

## 修复证据

- 改动面：`packages/company-pack/src/lib/accounting/ledger.ts`、`tests/lib/accounting/ledger.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1164 的回归测试）运行 `pnpm exec vitest run tests/lib/accounting/ledger.spec.ts` 实测非零退出（表头分隔行之后的全 - 数据行被当分隔行静默丢弃，badRows 为空）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/lib/accounting/ledger.spec.ts` 实测通过（ledger.spec.ts 全绿（全 - 数据行进 badRows all-dash-row；表头后首行分隔行仍跳过））
- 提交：commit d9b85ac2a2a633cc3c890b03afa1e4190d0b6f1a
