---
status: 已修
severity: P0
opened: 2026-12-24
---

# BUG-1134：`runtime/cache/verify/fix-evidence.v2.json` 可伪造 → 「已修卡证据」门禁零读卡 PASS

> 严重级别：P0（阻断）｜发现：2026-12-24｜状态：已修（63de1b9461b7b124e2be5127430eff9ef0a11354）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 63de1b94）— PASS（blocker 0；首轮 2 个 blocker 已修复复验清零）
>
> **留痕**：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`fix-evidence` 是 2026-11-14 事故（只翻状态 + `git mv` 就算修好）之后立的机械门禁。命中 `runtime/cache/verify/fix-evidence.v2.json` 时它直接 `ok()` 返回，一张卡都不读：`parseFixEvidenceCache` 只要求 `headSha` / `packageScriptsHash` 是字符串、`checkedCount` 是数字、`checkedBins` 与 `checkedTargets` 是字符串数组——空数组让 `.every()` 恒真，`checkedCount` 任意。实测：植入一张完全没有 `## 修复证据` 的已修卡，冷跑 FAIL，伪造缓存后同一棵树返回 `ok(fix-evidence ×62 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）)`。

## 运行面
checks/gates（fix-evidence + lib/archive-cache）

## 复现
```sh
mkdir -p runtime/tmp/r8-repro && cat > runtime/tmp/r8-repro/bug-1134.ts <<'EOF'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const REAL = process.cwd()
const TMP = join(REAL, 'runtime/tmp/r8-repro/root2')
const git = (...a: string[]): string => execFileSync('git', a, { cwd: TMP, encoding: 'utf8' })
rmSync(TMP, { recursive: true, force: true })
mkdirSync(TMP, { recursive: true })
execFileSync('bash', ['-c', 'git -C ' + REAL + ' archive HEAD | tar -x -C ' + TMP])
git('init', '-q'); git('add', '-A')
git('-c', 'user.email=p@l', '-c', 'user.name=p', 'commit', '-qm', 'base')
writeFileSync(join(TMP, '_backlog/_archive/fixed_bugs/BUG-0721-zz-probe.md'),
  '---\nstatus: 已修\nseverity: P1\nopened: 2026-12-24\n---\n\n# BUG-0721：zz-probe\n\n> 状态：已修\n\n## 症状\nprobe\n')
git('add', '-A'); git('-c', 'user.email=p@l', '-c', 'user.name=p', 'commit', '-qm', 'plant')
const { run } = await import('../../../checks/gates/fix-evidence.ts')
const { hashSourceFiles, readCleanArchiveSnapshot } = await import('../../../checks/gates/lib/archive-cache.ts')
const cap = (noCache: boolean): { ok: boolean; fail: string[]; out: string[] } => {
  const r = { ok: false, fail: [] as string[], out: [] as string[] }
  run({ root: TMP, ok: (m: string) => { r.ok = true; r.out.push(m) }, fail: (_n: string, d: string) => { r.fail.push(d.slice(0, 90)) }, warn: () => {}, noCache })
  return r
}
console.log('cold  :', JSON.stringify(cap(true)))
const code = ['checks/gates/fix-evidence.ts', 'checks/gates/lib/archive-cache.ts', 'tools/lib/core/markdown-links.ts',
  'tools/lib/core/repo-markdown.ts', 'tools/lib/core/repository-layout.ts',
  'packages/company-pack/src/lib/docs/markdown-shape-core.ts', 'tools/lib/core/window-contract.ts'].map(p => join(REAL, p))
const snap = readCleanArchiveSnapshot(TMP, ['_backlog/_archive/fixed_bugs'])
const pkg = JSON.parse(readFileSync(join(TMP, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
const scriptsHash = createHash('sha256').update(JSON.stringify(pkg.scripts ?? {}), 'utf8').digest('hex')
mkdirSync(join(TMP, 'runtime/cache/verify'), { recursive: true })
writeFileSync(join(TMP, 'runtime/cache/verify/fix-evidence.v2.json'), JSON.stringify({
  version: 2, rootReal: snap?.rootReal, codeHash: hashSourceFiles(code), trees: snap?.trees,
  headSha: snap?.headSha, packageScriptsHash: scriptsHash, checkedBins: [], checkedTargets: [], checkedCount: 62,
}))
console.log('forged:', JSON.stringify(cap(false)))
EOF
node --import tsx/esm runtime/tmp/r8-repro/bug-1134.ts
# 实测输出：
# cold  : {"ok":false,"fail":["_backlog/_archive/fixed_bugs/BUG-0721-zz-probe-no-evidence.md 缺「## 修复证据」（已修卡必须给改动面/红/绿/提交…"]}
# forged: {"ok":true,"fail":[],"out":["fix-evidence ×62 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面）"]}
```

## 根因与证据
`checks/gates/fix-evidence.ts:443-462`：缓存命中且 `packageScriptsHash` / `binsOk` / `targetsOk` / `headOk` 成立即 `ok()` 返回；`:317-335` 的 `parseFixEvidenceCache` 不校验 `checkedCount` 与真实卡数的关系，也不校验 `checkedBins` / `checkedTargets` 非空；`:297-307` 的 `FIX_EVIDENCE_CODE_FILES` 与 `FIX_EVIDENCE_WATCH_DIRS` 都是可读常量，攻击面与 BUG-1133 同源（`checks/gates/lib/archive-cache.ts:132-152` 无签名）。

## 失败类与同类排查
门禁假绿 / 判据可被绕过（[failure classes](../../../tests/failure-classes.md)）。与 BUG-1133 同根（同一缓存原语的两个消费方）；修复应一次收口在 `checks/gates/lib/archive-cache.ts`。

边界（实跑核过）：`readCleanArchiveSnapshot` 要求监视目录 `git status --porcelain=v1 -uall -z` 为空、非浅克隆且 `realpath(toplevel) === realpath(root)`，所以伪造只在「干净树 + 当前 HEAD」下生效；CI fresh clone 没有 `runtime/` 仍会红。故本卡定级为「本地与 pre-push 面 P0、CI 面不受影响」。

## 修复方案与范围

实际落地（commit 63de1b9461b7b124e2be5127430eff9ef0a11354）：移除 fix-evidence 缓存命中即 ok 的分支与缓存写盘，每次全量逐卡实检；新增 fixed_bugs 目录零卡 fail-closed；同步更新三处旧缓存测试为不读缓存契约。


## 已修判定
存在缺 `## 修复证据` 或红/绿命令不可执行的已修卡时，任何 `runtime/cache/verify/` 缓存都不能让 `fix-evidence` 返回 `ok`。

## 修复证据

- 改动面：`checks/gates/fix-evidence.ts`、`tests/checks/fix-evidence.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1134 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/fix-evidence.test.ts` 实测非零退出（伪造缓存后坏红绿卡返回 ok(fix-evidence ×999)）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/fix-evidence.test.ts` 实测通过（34/34 passed；独立盲审复核 PASS）
- 提交：commit 63de1b9461b7b124e2be5127430eff9ef0a11354
