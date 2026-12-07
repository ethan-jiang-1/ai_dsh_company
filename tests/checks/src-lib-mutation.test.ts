// 状态：常驻
// 何时跑：改 packages/company-pack/src/lib/{deliverables/deliverables-catalog,accounting/signoff,presence/doors}.ts 后；
//         `pnpm test:checks` 与 `node checks/lanes/generative.e2e.mjs`（Eval Wave 4 Slice 4C）。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/src-lib-mutation.test.ts`
// 证明什么：打破纯行覆盖率幻觉——对 src/lib 3 个核心纯逻辑模块注入 7 组真实 BUG 级变异体（BUG-002/232/362/369/371、
//         fail-closed 漏放、en roundtrip 破坏），基线全绿且全部 7 个变异体必须当场失败被捕获（killed = 7/7）。
import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SRC_LIB = join(ROOT_DIR, 'packages/company-pack/src/lib')
const MUTANT_CACHE = join(ROOT_DIR, 'node_modules/.cache/src-lib-mutations')

interface TargetUrls {
  readonly catalogUrl: string
  readonly signoffUrl: string
  readonly doorsUrl: string
}

function rewriteRelativeImports(source: string, fileDir: string): string {
  return source.replace(
    /((?:import|export)\s+(?:[^'"]*?\s+from\s+|type\s+[^'"]*?\s+from\s+)?|import\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2/g,
    (_full, prefix: string, quote: string, relSpec: string) =>
      `${prefix}${quote}${pathToFileURL(resolve(fileDir, relSpec)).href}${quote}`,
  )
}

function buildProbeProgram(urls: TargetUrls): string {
  return `
    import assert from 'node:assert/strict'
    import { parseMeta, deliverableSlug, metaProblemsOf, ledgerSlugsFromText } from ${JSON.stringify(urls.catalogUrl)}
    import { signoffReason, parseSignoffReason, signoffDecisionNote } from ${JSON.stringify(urls.signoffUrl)}
    import { doorsFromSessions } from ${JSON.stringify(urls.doorsUrl)}

    // 1. deliverables-catalog: BUG-232 slug fallback + BUG-371 slug date rejection + BUG-362 header check
    const metaNoSlug = parseMeta('kickoff: 2026-11-29\\ntype: production\\nresult: accepted\\n')
    assert.equal(deliverableSlug(metaNoSlug.fields, '2026-11-29-alpha'), 'alpha')
    const metaBadSlug = parseMeta('slug: 2026-11-29-alpha\\nkickoff: 2026-11-29\\ntype: production\\n')
    assert.ok(metaProblemsOf(metaBadSlug.fields).some(p => p.includes('日期前缀')), 'expected date-prefix slug rejection')
    assert.equal(ledgerSlugsFromText('| wrong | header |\\n|---|---|\\n| alpha | done |\\n').size, 0)

    // 2. signoff: en roundtrip + fail-closed default
    const enReason = signoffReason({ line: 'Gross Margin', summary: '22% < 25%', detail: 'opt B' }, (_zh, en) => en)
    assert.deepEqual(parseSignoffReason(enReason), { line: 'Gross Margin', summary: '22% < 25%', detail: 'opt B' })
    const timeoutNote = signoffDecisionNote('timeout')
    assert.ok(timeoutNote.includes('不要按原结论落稿') && !timeoutNote.includes('已批准'), 'timeout must fail closed')

    // 3. doors: BUG-002 duplicate warning + BUG-369 null preset sorted last
    const doors = doorsFromSessions([
      { sessionId: 'u1', cwd: '/w', agentPreset: undefined, running: false },
      { sessionId: 'c1', cwd: '/w', agentPreset: 'ceo', running: true },
      { sessionId: 'c2', cwd: '/w', agentPreset: 'ceo', running: false },
      { sessionId: 'e1', cwd: '/w', agentPreset: 'cmo', running: false },
    ])
    assert.equal(doors.hasDuplicate, true)
    assert.equal(doors.rows.find(r => r.preset === 'ceo')?.duplicateWarning, true)
    assert.equal(doors.rows[doors.rows.length - 1]?.preset, null)
  `
}

function runProbe(urls: TargetUrls): SpawnSyncReturns<string> {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', '--input-type=module', '-e', buildProbeProgram(urls)],
    { cwd: ROOT_DIR, encoding: 'utf8' },
  )
}

interface MutantCase {
  readonly name: string
  readonly key: keyof TargetUrls
  readonly rel: string
  readonly from: string
  readonly to: string
}

test('Eval Wave 4 Slice 4C：src/lib 3 个核心纯逻辑模块基线全绿且 7 个定向 BUG 变异体全部被杀死', () => {
  const baselineUrls: TargetUrls = {
    catalogUrl: pathToFileURL(join(SRC_LIB, 'deliverables/deliverables-catalog.ts')).href,
    signoffUrl: pathToFileURL(join(SRC_LIB, 'accounting/signoff.ts')).href,
    doorsUrl: pathToFileURL(join(SRC_LIB, 'presence/doors.ts')).href,
  }
  const baseRun = runProbe(baselineUrls)
  assert.equal(baseRun.status, 0, `baseline probe failed:\n${baseRun.stderr}\n${baseRun.stdout}`)

  const cases: readonly MutantCase[] = [
    {
      name: 'deliverables BUG-232: drop directory slug fallback',
      key: 'catalogUrl',
      rel: 'deliverables/deliverables-catalog.ts',
      from: "return raw === '' ? slugFromDirName(dir) : raw",
      to: 'return raw',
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
      name: 'deliverables BUG-362: skip bad ledger header guard',
      key: 'catalogUrl',
      rel: 'deliverables/deliverables-catalog.ts',
      from: 'if (!headerOk) return new Set()',
      to: 'if (false && !headerOk) return new Set()',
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
      const res = runProbe({ ...baselineUrls, [item.key]: pathToFileURL(outPath).href })
      assert.notEqual(res.status, 0, `mutant survived undetected: ${item.name}`)
      killed += 1
    }
    assert.equal(killed, cases.length)
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})
