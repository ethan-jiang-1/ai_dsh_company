---
status: 已修
severity: P0
opened: 2026-12-24
---

# BUG-1138：UI 金样形状判据只查「非空」→ 每页签文本改成 `x` 门禁仍绿

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：已修（b67fcfce029686a0b126de8bdff61ef356be61ac）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 eaf34fd0）— PASS（blocker 0；首轮 2 blocker 修复于 eaf34fd0 复核清零；主修复 b67fcfce）
>
> **留痕**：commit b67fcfce029686a0b126de8bdff61ef356be61ac
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`ui-expected-freshness` 用 `goldenProblems` 校验金样形状，而它只要求 `schema` / `scene` 正确、每个 catalog 页签文本非空、无多余页签。把 `ui.expected.json` 每个页签文本换成 `"x"`，门禁全绿；只有真跑 `ui-scene --expected` 才会红，而那条 lane 不在 pre-push（见 BUG-1137），且 `--refresh-expected` 一条命令就能把红洗成绿。UI 文案、空态与边界提示的回归因此对结构门禁完全不可见。

## 运行面
checks/lib（ui-expected）＋ checks/gates（ui-expected-freshness）＋ snapshots/visual

## 复现
```sh
node --import tsx/esm -e "
import { goldenProblems, compareGolden } from './checks/lib/ui-expected.ts'
const catalog = ['公司概览','待办','交付物','资源']
const gutted = { schema: 1, scene: 'company-shell', catalog, tabs: Object.fromEntries(catalog.map(t => [t, 'x'])) }
console.log('goldenProblems(gutted) =', JSON.stringify(goldenProblems(gutted, catalog)))
console.log('compareGolden(gutted vs real) tabProblems =', compareGolden(gutted, { catalog, tabTexts: Object.fromEntries(catalog.map(t => [t, '真实文本'])) }).tabProblems.length)"
# 实测输出：
# goldenProblems(gutted) = []
# compareGolden(gutted vs real) tabProblems = 4
```

## 根因与证据
`checks/lib/ui-expected.ts:63-77`：`goldenProblems` 对每个 catalog 页签只判 `normalizeText(tabs[title]) === ''`；`compareGolden`（`:44-60`）确实能发现差异，但只在 `checks/lanes/ui-scene.entry.ts` 真跑时执行。`checks/gates/ui-expected-freshness.ts` 只消费 `goldenProblems`。

补证（实跑）：把 `ui.expected.json` 全部页签文本换成 `"x"`（原「作战室」页签文本 200+ 字）后 `ui-expected-freshness` 仍 `PASS（2 页签；金样与注册面一致）`；而 `--expected` / `--refresh-expected` 在 `package.json`、`.githooks/`、`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml` 里零引用（CI 只跑 `--isolated --audit-layout --slash-check` / `--seeded` / `--lang en`）——金样文本比对从未被任何自动通道执行。定级依据：UI 回归网在自动通道上完全失明，属门禁假绿。

## 失败类与同类排查
审批文件判据过弱 / 有损投影（[failure classes](../../../tests/failure-classes.md)）。同类：其它「金样 / expected」形状校验（`snapshots/replay/**/tool-schemas.expected.json`、`workspace.expected/`）是否也只查非空。

## 修复方案与范围

实际落地（commit b67fcfce029686a0b126de8bdff61ef356be61ac）：goldenProblems 增 MIN_GOLDEN_TAB_TEXT_CHARS=24 最小真实文本长度与跨页签恒同判据，normalizeText 的 <UTC> 要求 UTC 或（世界时）后缀；ci.yml 与 fresh-clone.yml 的隔离 layout ui-scene 调用统一加 --expected（与 --audit-layout --slash-check 可共存）。


## 已修判定
把任一页签金样文本替换为无意义短串后，`pnpm verify` 的 `ui-expected-freshness` 必须 FAIL。

## 修复证据

- 改动面：`checks/lib/ui-expected.ts`、`checks/gates/ui-expected-freshness.ts`、`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`tests/ui/ui-expected.spec.ts`、`tests/repo/release/ci-cache-hygiene.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1138 的回归测试）运行 `pnpm exec vitest run tests/ui/ui-expected.spec.ts tests/repo/release/ci-cache-hygiene.spec.ts` 实测非零退出（goldenProblems 只查非空，占位短串/全同文本放行；CI 隔离 ui-scene 未带 --expected）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/ui/ui-expected.spec.ts tests/repo/release/ci-cache-hygiene.spec.ts` 实测通过（ui-expected.spec.ts 与 ci-cache-hygiene.spec.ts 全绿）
- 提交：commit b67fcfce029686a0b126de8bdff61ef356be61ac
