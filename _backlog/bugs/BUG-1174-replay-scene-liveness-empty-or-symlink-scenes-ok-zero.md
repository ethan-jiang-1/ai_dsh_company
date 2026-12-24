---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1174：`replay-scene-liveness` 在场景目录为空或全为软链时 `ok(×0)`，fail-closed 责任外推给 `EXPECTED_SKIPS`

> 严重级别：P1（门禁自身不 fail-closed）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`replay-scene-liveness` 过滤场景时排除点前缀目录与符号链接，因此「`snapshots/replay/` 存在但零场景目录」或「全部场景被换成软链」时 `scenes = []` → `problems.length === 0` → `ok(replay-scene-liveness ×0)`。整轮 verify 之所以还红，只因为 `replay-fixture-freshness` 走了 `skip` 而该名字不在 `checks/run-gates.ts` 的 `EXPECTED_SKIPS` 三项白名单里——安全性依赖**另一个文件**里一张硬编码白名单。风险放大：skip 文案本身写着「公司行为回放已移私有仓」，维护者照此把 `replay-fixture-freshness` 登记进 `EXPECTED_SKIPS`，整条重放锚就彻底静默消失。

## 运行面
checks/gates（replay-scene-liveness）＋ checks/run-gates.ts（EXPECTED_SKIPS）＋ snapshots/replay

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, cpSync, mkdirSync, renameSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { run } = await import('./checks/gates/replay-scene-liveness.ts')
const root = mkdtempSync(join(tmpdir(), 'r8-replay-'))
cpSync('snapshots', join(root, 'snapshots'), { recursive: true })
mkdirSync(join(root, 'packages/company-pack/content'), { recursive: true })
cpSync('packages/company-pack/content/AGENTS.md', join(root, 'packages/company-pack/content/AGENTS.md'))
const cap = (label) => { const out = []; run({ root, ok: (m) => out.push('OK ' + String(m).slice(0, 70)), fail: (n, d) => out.push('FAIL ' + n + ': ' + String(d).slice(0, 60)), skip: (n) => out.push('SKIP ' + n), warn: () => {} }); console.log(label, '->', out.join(' | ')) }
cap('baseline')
for (const s of readdirSync(join(root, 'snapshots/replay'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)) renameSync(join(root, 'snapshots/replay', s), join(root, 'snapshots/replay', '.' + s))
cap('all scenes hidden')"
# 实测输出：
# baseline -> OK replay-scene-liveness ×5（…runnable 5 / archived 0 / baseline 0） | OK replay-fixture-freshness ×3 … | OK snapshot-index ×10 … | OK snapshots-budget …
# all scenes hidden -> OK replay-scene-liveness ×0（…runnable 0 / archived 0 / baseline 0） | SKIP replay-fixture-freshness | FAIL snapshot-index: 未登记的 snapshots 场景…
```

## 根因与证据
`checks/gates/replay-scene-liveness.ts:163-164`（`filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.isSymbolicLink())`）、`:206-215`（`problems.length === 0` → `ok(×${scenes.length})`，无零断言）；`checks/run-gates.ts:400`（`EXPECTED_SKIPS = new Set(['dist-freshness', 'pack-closure', 'ledger-participation'])`）、`:455-458`（未登记 skip → failure）。BUG-1119 修的是「目录缺失」分支（改 skip），本条是「目录存在但空 / 全软链」的新兄弟实例。

## 失败类与同类排查
空集真空假绿 + 跨文件隐式契约（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1119（缺目录）、BUG-1171（11 道门禁空树假绿）。同类排查：`checks/lib/snapshot-index.ts:24-28` 的单向索引（只查「目录 → README」）。

## 修复方案与范围
`scenes.length === 0` 时 fail-closed；`EXPECTED_SKIPS` 的登记要求理由与复核日期，且不得由 skip 文案诱导登记。

## 已修判定
`snapshots/replay/` 存在但零可用场景时 `replay-scene-liveness` 必须 FAIL。
