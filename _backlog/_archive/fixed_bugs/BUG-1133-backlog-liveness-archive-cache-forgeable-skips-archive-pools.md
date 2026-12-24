---
status: 已修
severity: P0
opened: 2026-12-24
---

# BUG-1133：`runtime/cache/verify/backlog-liveness.v4.json` 可伪造 → 归档池整体跳过，盲审硬闸被零痕迹绕过

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：已修（63de1b9461b7b124e2be5127430eff9ef0a11354）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 63de1b94）— PASS（blocker 0；首轮 2 个 blocker 已修复复验清零）
>
> **留痕**：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`pnpm verify` 的 `backlog-liveness` 打印 `ok(…)`，并声称「归档去向 note/rejected、五道门、ledger/水位/触发器」全部核过，实际上一张归档卡都没读：缓存命中即 `skipArchivePools: true`，整池归档检查被跳过——包括 `opened ≥ 2026-12-24` 的 P0 与多卡修复批「禁止自审 / 跳过审查」硬闸、`已结` 卡必须写「撤回/非缺陷」、归档去向 `note`/`rejected` 落点核验、归档索引交叉核对。缓存字段（`rootReal` / `codeHash` / `trees` / `archiveNoteRefs`）全部可由 agent 用 git 与 node 从可读源码算出，缓存写在 gitignored 的 `runtime/`，伪造后零 git 痕迹。实测：植入一张「已修但无审查记录」的 P0 归档卡时，冷跑正确 FAIL，伪造缓存后同一棵树返回 `ok`。

## 运行面
checks/gates（backlog-liveness + lib/archive-cache）

## 复现
```sh
mkdir -p runtime/tmp/r8-repro && cat > runtime/tmp/r8-repro/bug-1133.ts <<'EOF'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
const REAL = process.cwd()
const TMP = join(REAL, 'runtime/tmp/r8-repro/root')
const git = (...a: string[]): string => execFileSync('git', a, { cwd: TMP, encoding: 'utf8' })
rmSync(TMP, { recursive: true, force: true })
mkdirSync(TMP, { recursive: true })
execFileSync('bash', ['-c', 'git -C ' + REAL + ' archive HEAD | tar -x -C ' + TMP])
git('init', '-q'); git('add', '-A')
git('-c', 'user.email=p@l', '-c', 'user.name=p', 'commit', '-qm', 'base')
writeFileSync(join(TMP, '_backlog/_archive/fixed_bugs/BUG-0720-zz-probe.md'),
  '---\nstatus: 已修\nseverity: P0\nopened: 2026-12-24\n---\n\n# BUG-0720：zz-probe\n\n> 状态：已修\n')
git('add', '-A'); git('-c', 'user.email=p@l', '-c', 'user.name=p', 'commit', '-qm', 'plant')
const { run } = await import('../../../checks/gates/backlog-liveness.ts')
const { hashSourceFiles, readCleanArchiveSnapshot } = await import('../../../checks/gates/lib/archive-cache.ts')
const cap = (noCache: boolean): { ok: boolean; fail: string[] } => {
  const r = { ok: false, fail: [] as string[] }
  run({ root: TMP, ok: () => { r.ok = true }, fail: (_n: string, d: string) => { r.fail.push(d.slice(0, 90)) }, warn: () => {}, noCache })
  return r
}
console.log('cold  :', JSON.stringify(cap(true)))
const code = ['checks/gates/backlog-liveness.ts', 'checks/gates/lib/archive-cache.ts', 'checks/lib/backlog-liveness.ts',
  'tools/lib/repo/backlog-ledger.ts', 'tools/lib/core/agent-note-edges.ts', 'tools/lib/core/agent-note-tree.ts',
  'tools/lib/core/markdown-links.ts', 'tools/lib/core/repo-markdown.ts', 'tools/lib/core/repository-layout.ts',
  'tools/lib/core/window-contract.ts'].map(p => join(REAL, p))
const snap = readCleanArchiveSnapshot(TMP, ['_backlog/_archive', 'notes'])
mkdirSync(join(TMP, 'runtime/cache/verify'), { recursive: true })
writeFileSync(join(TMP, 'runtime/cache/verify/backlog-liveness.v4.json'), JSON.stringify({
  version: 4, rootReal: snap?.rootReal, codeHash: hashSourceFiles(code), trees: snap?.trees, archiveNoteRefs: [],
}))
console.log('forged:', JSON.stringify(cap(false)))
EOF
node --import tsx/esm runtime/tmp/r8-repro/bug-1133.ts
# 实测输出：
# cold  : {"ok":false,"fail":["_backlog/_archive/fixed_bugs/BUG-0720-zz-probe-forged-cache.md:1 归档「已修」卡缺有效审查记录（opened ≥ 2026-12-24…"]}
# forged: {"ok":true,"fail":[]}
```

## 根因与证据
`checks/gates/backlog-liveness.ts:117-125`：缓存命中即 `cacheHit = true` → `skipArchivePools: cacheHit`；`:84-92` 的 `parseArchiveNoteRefs` 只要求 `archiveNoteRefs` 是字符串数组（`[]` 合法），`:94-107` 的 `archiveNoteRefsValid` 对空数组直接返回 true。`checks/gates/lib/archive-cache.ts:132-152` 的 `readArchiveCache` 只比对 `version` / `rootReal` / `codeHash` / `trees`，既无签名也无「缓存必须由本进程写」的判据，而 `codeHash` 与 `trees` 都能从可读源码与 `git rev-parse` 算出。被跳过的归档池正是 `checks/lib/backlog-liveness.ts:367-376` 盲审硬闸的所在。

## 失败类与同类排查
门禁假绿 / 判据可被绕过（[failure classes](../../../tests/failure-classes.md)）。同类：`fix-evidence` 用同一缓存原语（BUG-1134）；`checks/gates/lib/archive-cache.ts` 的两个消费方都缺「缓存来源可信」判据。

## 修复方案与范围

实际落地（commit 63de1b9461b7b124e2be5127430eff9ef0a11354）：移除 archive-cache 缓存旁路（删除 checks/gates/lib/archive-cache.ts），backlog-liveness 始终全量实检归档池（不再 skipArchivePools），负例缓存文件被完全忽略。


## 已修判定
存在「已修但无审查记录 / 无修复证据 / 去向落点不存在」的归档卡时，任何 `runtime/cache/verify/` 下的缓存都不能让 `backlog-liveness` 返回 `ok`。

## 修复证据

- 改动面：`checks/gates/backlog-liveness.ts`、`tests/checks/gates-negative.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1133 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测非零退出（伪造 backlog-liveness.v4.json 后无审查记录卡仍报 OK）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` 实测通过（40/40 passed；独立盲审亦全量 PASS）
- 提交：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
