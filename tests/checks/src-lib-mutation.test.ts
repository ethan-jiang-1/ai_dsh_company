// 状态：常驻
// 何时跑：改 packages/company-pack/src/lib/{deliverables/deliverables-catalog,accounting/ledger,accounting/signoff,presence/doors}.ts 后；
//         `pnpm test:checks` 与 `tsx checks/lanes/generative.e2e.ts`（Eval Wave 4 Slice 4C）。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/src-lib-mutation.test.ts`
// 证明什么：打破纯行覆盖率幻觉——对 src/lib 4 个核心纯逻辑模块在进程内动态 import 注入 7 组真实 BUG 级变异体
//         （BUG-002/232/362/369/371、fail-closed 漏放、en roundtrip 破坏），基线全绿且 7/7 变异体均因真实 AssertionError 被杀死。
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SRC_LIB = join(ROOT_DIR, 'packages/company-pack/src/lib')
const MUTANT_CACHE = join(ROOT_DIR, 'runtime/tmp/src-lib-mutations')

interface TargetUrls {
  readonly catalogUrl: string
  readonly ledgerUrl: string
  readonly signoffUrl: string
  readonly doorsUrl: string
}

interface CatalogModule {
  parseMeta(text: string): { readonly fields: Record<string, string> }
  deliverableSlug(fields: Record<string, string>, dirName: string): string
  metaProblemsOf(fields: Record<string, string>): readonly string[]
  ledgerSlugsFromText(text: string): ReadonlySet<string>
}

interface LedgerModule {
  parseMotionLedger(text: string): {
    readonly rows: readonly { readonly slug: string }[]
    readonly headerOk: boolean
  }
}

interface SignoffModule {
  signoffReason(
    input: { readonly line: string; readonly summary: string; readonly detail?: string },
    localize: (zh: string, en: string) => string,
  ): string
  parseSignoffReason(text: string): { readonly line?: string; readonly summary: string; readonly detail?: string }
  signoffDecisionNote(outcome: string): string
}

interface DoorsModule {
  doorsFromSessions(
    rows: readonly {
      readonly sessionId: string
      readonly cwd?: string | undefined
      readonly agentPreset?: string | undefined
      readonly running: boolean
    }[],
  ): {
    readonly hasDuplicate: boolean
    readonly rows: readonly { readonly preset: string | null; readonly duplicateWarning: boolean }[]
  }
}

function rewriteRelativeImports(source: string, fileDir: string): string {
  return source.replace(
    /((?:import|export)\s+(?:[^'"]*?\s+from\s+|type\s+[^'"]*?\s+from\s+)?|import\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2/g,
    (_full, prefix: string, quote: string, relSpec: string) =>
      `${prefix}${quote}${pathToFileURL(resolve(fileDir, relSpec)).href}${quote}`,
  )
}

let probeVersion = 0

async function runInProcessProbe(urls: TargetUrls): Promise<void> {
  const version = `?v=${String(++probeVersion)}`
  const [catalogMod, ledgerMod, signoffMod, doorsMod] = await Promise.all([
    import(/* @vite-ignore */ `${urls.catalogUrl}${version}`) as Promise<CatalogModule>,
    import(/* @vite-ignore */ `${urls.ledgerUrl}${version}`) as Promise<LedgerModule>,
    import(/* @vite-ignore */ `${urls.signoffUrl}${version}`) as Promise<SignoffModule>,
    import(/* @vite-ignore */ `${urls.doorsUrl}${version}`) as Promise<DoorsModule>,
  ])

  // 1. deliverables-catalog & ledger: BUG-232 slug fallback + BUG-371 slug date rejection + BUG-362 duplicate/bad header
  const metaNoSlug = catalogMod.parseMeta('kickoff: 2026-11-29\ntype: production\nresult: accepted\n')
  assert.equal(catalogMod.deliverableSlug(metaNoSlug.fields, '2026-11-29-alpha'), 'alpha')
  const metaBadSlug = catalogMod.parseMeta('slug: 2026-11-29-alpha\nkickoff: 2026-11-29\ntype: production\n')
  assert.ok(catalogMod.metaProblemsOf(metaBadSlug.fields).some(p => p.includes('日期前缀')), 'expected date-prefix slug rejection')
  assert.equal(catalogMod.ledgerSlugsFromText('| wrong | header |\n|---|---|\n| alpha | done |\n').size, 0)
  const parsedLedger = ledgerMod.parseMotionLedger(
    '| slug | date | type | participants | wallClock | deliverable | summary |\n'
    + '|---|---|---|---|---|---|---|\n'
    + '| alpha | 2026-11-29 | decision | CEO | 2m | ✅ | ok |\n'
    + '| slug | date | type | participants | wallClock | deliverable | summary |\n',
  )
  assert.deepEqual(parsedLedger.rows.map(r => r.slug), ['alpha'])

  // 2. signoff: en roundtrip + fail-closed default
  const enReason = signoffMod.signoffReason({ line: 'Gross Margin', summary: '22% < 25%', detail: 'opt B' }, (_zh, en) => en)
  assert.deepEqual(signoffMod.parseSignoffReason(enReason), { line: 'Gross Margin', summary: '22% < 25%', detail: 'opt B' })
  const timeoutNote = signoffMod.signoffDecisionNote('timeout')
  assert.ok(timeoutNote.includes('不要按原结论落稿') && !timeoutNote.includes('已批准'), 'timeout must fail closed')

  // 3. doors: BUG-002 duplicate warning + BUG-369 null preset sorted last
  const doors = doorsMod.doorsFromSessions([
    { sessionId: 'u1', cwd: '/w', agentPreset: undefined, running: false },
    { sessionId: 'c1', cwd: '/w', agentPreset: 'ceo', running: true },
    { sessionId: 'c2', cwd: '/w', agentPreset: 'ceo', running: false },
    { sessionId: 'e1', cwd: '/w', agentPreset: 'cmo', running: false },
  ])
  assert.equal(doors.hasDuplicate, true)
  assert.equal(doors.rows.find(r => r.preset === 'ceo')?.duplicateWarning, true)
  assert.equal(doors.rows[doors.rows.length - 1]?.preset, null)
}

interface MutantCase {
  readonly name: string
  readonly key: keyof TargetUrls
  readonly rel: string
  readonly from: string
  readonly to: string
}

test('Eval Wave 4 Slice 4C：src/lib 核心纯逻辑模块基线全绿且 7 个定向 BUG 变异体全部被进程内杀死', async () => {
  const baselineUrls: TargetUrls = {
    catalogUrl: pathToFileURL(join(SRC_LIB, 'deliverables/deliverables-catalog.ts')).href,
    ledgerUrl: pathToFileURL(join(SRC_LIB, 'accounting/ledger.ts')).href,
    signoffUrl: pathToFileURL(join(SRC_LIB, 'accounting/signoff.ts')).href,
    doorsUrl: pathToFileURL(join(SRC_LIB, 'presence/doors.ts')).href,
  }
  await runInProcessProbe(baselineUrls)

  const cases: readonly MutantCase[] = [
    {
      name: 'deliverables BUG-232: drop directory slug fallback',
      key: 'catalogUrl',
      rel: 'deliverables/deliverables-catalog.ts',
      from: "if (raw === '') return slugFromDirName(dir)",
      to: "if (raw === '') return raw",
    },
    {
      name: 'deliverables BUG-371: skip date-prefix slug check',
      key: 'catalogUrl',
      rel: 'deliverables/deliverables-catalog.ts',
      from: "if (slug !== '' && /^\\d{4}-\\d{2}-\\d{2}-/.test(slug))"
        + " problems.push('slug 字段写剥前缀形式（不带日期前缀——日期住 kickoff 字段）')",
      to: "if (false && slug !== '') problems.push('unreachable')",
    },
    {
      name: 'ledger BUG-362: stop skipping repeated header rows',
      key: 'ledgerUrl',
      rel: 'accounting/ledger.ts',
      from: 'if (HEADERS.some(header => header.length === cells.length && header.every((name, i) => cells[i] === name))) continue',
      to: 'if (false && HEADERS.some(header => header.length === cells.length && header.every((name, i) => cells[i] === name))) continue',
    },
    {
      name: 'signoff en separator: disable ": " parsing',
      key: 'signoffUrl',
      rel: 'accounting/signoff.ts',
      from: "const enSep = body.indexOf(': ')",
      to: 'const enSep = -1',
    },
    {
      name: 'signoff fail-closed: turn timeout default into allowed-once',
      key: 'signoffUrl',
      rel: 'accounting/signoff.ts',
      from: "default: return text('无人应答（fail-closed）——不要按原结论落稿；把该事项写进稿件未决项并告知 CEO。',"
        + " 'No decision (fail-closed) — do not finalize the original conclusion;"
        + " record the item as an open question in the deliverable and tell the CEO.')",
      to: "default: return text('已批准本次（一次性）——可按结论落稿。', 'Allowed once')",
    },
    {
      name: 'doors BUG-002: suppress duplicateWarning',
      key: 'doorsUrl',
      rel: 'presence/doors.ts',
      from: 'duplicateWarning: entry.ids.length >= 2,',
      to: 'duplicateWarning: false,',
    },
    {
      name: 'doors BUG-369: sort null preset first instead of last',
      key: 'doorsUrl',
      rel: 'presence/doors.ts',
      from: "return (left === null ? '\\uffff' : left).localeCompare(right === null ? '\\uffff' : right)",
      to: "return (left === null ? '' : left).localeCompare(right === null ? '' : right)",
    },
  ]

  mkdirSync(MUTANT_CACHE, { recursive: true })
  // mutant 写在 runtime/tmp 下：裸 `zod` 从那里向上找不到 pnpm 的包级 node_modules
  // （CI 实测 ERR_MODULE_NOT_FOUND；本机只是 ~/node_modules 里恰好有 zod 才绿）。
  // 挂一个指向 packages/company-pack/node_modules 的链接，让 mutant 走真实包依赖解析。
  const mutantNodeModules = join(MUTANT_CACHE, 'node_modules')
  const nodeModulesTarget = join(ROOT_DIR, 'packages/company-pack/node_modules')
  let nodeModulesLinkOk = false
  try {
    nodeModulesLinkOk = readlinkSync(mutantNodeModules) === nodeModulesTarget
  } catch { /* 缺失或不是链接 → 重建 */ }
  if (!nodeModulesLinkOk) {
    rmSync(mutantNodeModules, { recursive: true, force: true })
    symlinkSync(nodeModulesTarget, mutantNodeModules, 'dir')
  }
  const tempRoot = mkdtempSync(join(MUTANT_CACHE, 'run-'))
  let killed = 0
  try {
    for (const [idx, item] of cases.entries()) {
      const absPath = join(SRC_LIB, item.rel)
      const src = readFileSync(absPath, 'utf8')
      assert.ok(src.includes(item.from), `mutation anchor missing in ${item.rel}: ${item.name}`)
      const mutated = rewriteRelativeImports(src.replace(item.from, item.to), dirname(absPath))
      const outPath = join(tempRoot, `mutant-${String(idx)}.ts`)
      writeFileSync(outPath, mutated, 'utf8')
      await assert.rejects(
        () => runInProcessProbe({ ...baselineUrls, [item.key]: pathToFileURL(outPath).href }),
        (err: unknown) => err instanceof assert.AssertionError,
        `mutant survived or threw non-assertion error: ${item.name}`,
      )
      killed += 1
    }
    assert.equal(killed, cases.length)
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})
