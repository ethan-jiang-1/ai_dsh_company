---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1174：`replay-scene-liveness` 在场景目录为空或全为软链时 `ok(×0)`，fail-closed 责任外推给 `EXPECTED_SKIPS`

> 严重级别：P1（门禁自身不 fail-closed）｜发现：2026-12-24｜状态：已修（51bfd98449ef6e6368d1545f49b4c46284794e1f）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 51bfd984）— PASS（blocker 0；独立盲审后追加非阻断加固并通过测试）
>
> **留痕**：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
空集真空假绿 + 跨文件隐式契约（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1119（缺目录）、BUG-1171（11 道门禁空树假绿）。同类排查：`checks/lib/snapshot-index.ts:24-28` 的单向索引（只查「目录 → README」）。

## 修复方案与范围

实际落地（commit 51bfd98449ef6e6368d1545f49b4c46284794e1f）：scenes.length === 0 时直接 fail 并 return，不依赖 runner EXPECTED_SKIPS 外推 fail-closed。


## 已修判定
`snapshots/replay/` 存在但零可用场景时 `replay-scene-liveness` 必须 FAIL。

## 修复证据

- 改动面：`checks/gates/replay-scene-liveness.ts`、`tests/checks/meta-gate-fail-closed.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1174 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测非零退出（snapshots/replay 存在但零场景时返回 replay-scene-liveness ×0 OK）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测通过（meta-gate-fail-closed.test.ts 全绿；既有 BUG-1119 缺目录 skip 用例亦 PASS）
- 提交：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
