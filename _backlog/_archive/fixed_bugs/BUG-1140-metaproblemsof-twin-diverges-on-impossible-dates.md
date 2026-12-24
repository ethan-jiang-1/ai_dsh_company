---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1140：`metaProblemsOf` 双实现分裂——不可能日历日期上产品面板判红、仓库审计与索引判绿

> 严重级别：P1（判据分裂）｜发现：2026-12-24｜状态：已修（996cea8ba6cae2eef05ad82c3c76e5cebe44cad3）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 996cea8b）— PASS（blocker 0）
>
> **留痕**：commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
同一份 `meta.md`，`packages/company-pack/src/lib` 的 TS 实现用 `isCalendarDate()`（真日历校验），`tools/lib/company` 的孪生实现只用 `/^\d{4}-\d{2}-\d{2}$/`。`kickoff: 2026-02-30` / `2026-13-01` / `2026-00-10` / `2026-11-00` 这类不可能日期：产品面板标「meta 形状错误」，而走孪生实现的 `checks/lib/deliverables-audit.ts` 与 `tools/repo/deliverables-index.ts` 生成的 `kb/deliverables-index.json` 判合法——同一交付物在两个面结论相反。

## 运行面
tools/lib/company ↔ packages/company-pack/src/lib（deliverables meta 判据）

## 复现
```sh
node --import tsx/esm -e "
import { metaProblemsOf as ts } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { parseMeta as parseTs } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { metaProblemsOf as twin, parseMeta as parseTwin } from './tools/lib/company/deliverables.ts'
const body = 'slug: foo\nkickoff: 2026-02-30\ntype: decision\nresult: accepted\n'
console.log('TS  :', ts(parseTs(body).fields))
console.log('twin:', twin(parseTwin(body).fields))"
# 实测输出：
# TS  : [ 'kickoff 不是 YYYY-MM-DD：「2026-02-30」' ]
# twin: []
```

## 根因与证据
`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:202` 用 `isCalendarDate(kickoff)`；`tools/lib/company/deliverables.ts:196` 用 `/^\d{4}-\d{2}-\d{2}$/`。两实现本应逐字等价（`tests/tools/meta-shape-parity.spec.ts` 就是为此而立），但该 parity spec 的 14 条夹具没有任何一条不可能日期，只有 `2026/11/20` 这类格式错，因此对这一类完全空转。

## 失败类与同类排查
双实现漂移 / 对拍夹具覆盖空洞（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1141（`parseMeta` 层分裂）。全仓应排查 `packages/company-pack/src/lib` 与 `tools/lib/company` 的同名文件对。

## 修复方案与范围

实际落地（commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3）：新增 tools/lib/core/calendar-date.ts 的 isCalendarDate 纯原语（与 TS prd-check 同实现：Date UTC 解析 + toISOString 回比），agent-note-tree 改为 import + re-export，twin metaProblemsOf 改用它；parity 夹具补不可能日期与闰年边界。


## 已修判定
不可能日期在产品面板与仓库审计/索引两侧给出同一结论，且 parity spec 有对应夹具。

## 修复证据

- 改动面：`tools/lib/core/calendar-date.ts`、`tools/lib/core/agent-note-tree.ts`、`tools/lib/company/deliverables.ts`、`tests/tools/meta-shape-parity.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1140 的回归测试）运行 `pnpm exec vitest run tests/tools/meta-shape-parity.spec.ts` 实测非零退出（不可能日期（2026-02-30 等）与闰年边界上 twin metaProblemsOf 判绿，与 TS 面板结论相反）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/meta-shape-parity.spec.ts` 实测通过（meta-shape-parity.spec.ts 全绿（含 2026-02-30/13-01/00-10/11-00 与 2024/2026/2000/1900 闰年边界三处一致））
- 提交：commit 996cea8ba6cae2eef05ad82c3c76e5cebe44cad3
