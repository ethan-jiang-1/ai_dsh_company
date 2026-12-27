import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createVirtualProgram,
  findUnknownCasts,
  runStaticAudit,
} from '../../checks/lib/company-static-audit.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const V_TYPES = resolve(ROOT, 'packages/company-pack/src/client/virtual-types.ts')

const BOUNDARY_DEFS = `
export interface DeliverablesCatalog { readonly schema: 1; readonly entries: readonly { slug: string }[]; readonly skipped: number }
export type WorkspaceTextRead = { readonly ok: true; readonly text: string; readonly eof: boolean } | { readonly ok: false; readonly reason: string }
export interface PendingApprovals { readonly items: readonly string[]; readonly capped: number }
export interface Bounded<T> { readonly items: readonly T[]; readonly total: number; readonly capped: number; readonly truncated: boolean }
export interface MotionLedger { readonly rows: readonly string[]; readonly badRows: readonly number[]; readonly headerOk: boolean }
export function parseCatalog(): DeliverablesCatalog | null { return { schema: 1, entries: [], skipped: 0 } }
export async function readWorkspace(): Promise<WorkspaceTextRead> { return { ok: true, text: '', eof: true } }
export async function remoteRead(): Promise<{ readonly ok: true; readonly value: { readonly text: string; readonly eof: boolean } } | { readonly ok: false }> {
  return { ok: true, value: { text: '', eof: true } }
}
export function readApprovals(): PendingApprovals { return { items: [], capped: 0 } }
export function takeBounded<T>(items: readonly T[]): Bounded<T> { return { items, total: items.length, capped: 0, truncated: false } }
export function readLedger(): MotionLedger { return { rows: [], badRows: [], headerOk: true } }
export interface PendingAcrossSessions { readonly items: readonly string[]; readonly asksCapped: number; readonly scanned: number; readonly failed: number; readonly window: 'none' | 'some' }
export type HistoryCandidates = { readonly ok: true; readonly ids: readonly string[]; readonly total: number; readonly capped: number } | { readonly ok: false; readonly reason: 'workspace-unknown' }
export type ContextSourceResult = { readonly ok: true; readonly value: readonly string[]; readonly skipped?: number; readonly capped?: number } | { readonly ok: false; readonly problem: string }
export interface CultivationPanelData { readonly journalRows: readonly string[] | null; readonly records: readonly string[] | null; readonly recordsProblem: string | null; readonly brokenRecords: readonly string[]; readonly unexpandedRecords: number; readonly refresh: () => void }
export type FollowFrame = { readonly type: 'snapshot'; readonly records: readonly string[]; readonly hasMore: boolean } | { readonly type: 'event'; readonly event: string }
export function readAcross(): PendingAcrossSessions { return { items: [], asksCapped: 0, scanned: 0, failed: 0, window: 'none' } }
export function pickCandidates(): HistoryCandidates { return { ok: true, ids: [], total: 0, capped: 0 } }
export function listContext(): ContextSourceResult { return { ok: true, value: [], skipped: 0, capped: 0 } }
export function readPanel(): CultivationPanelData { return { journalRows: null, records: null, recordsProblem: null, brokenRecords: [], unexpandedRecords: 0, refresh: () => {} } }
export async function* followFrames(): AsyncIterable<FollowFrame> { yield { type: 'snapshot', records: [], hasMore: false } }
export function readPaginated(): { readonly events: readonly string[]; readonly hasMore: boolean } { return { events: [], hasMore: false } }
export async function readSessionPage(): Promise<{ readonly ok: true; readonly value: { readonly records: readonly string[]; readonly hasMore: boolean } } | { readonly ok: false }> {
  return { ok: true, value: { records: [], hasMore: false } }
}
`

function runVirtual(relPath: string, code: string, extraOptions?: Parameters<typeof runStaticAudit>[1]) {
  const abs = resolve(ROOT, relPath)
  const program = createVirtualProgram({ [V_TYPES]: BOUNDARY_DEFS, [abs]: code })
  return runStaticAudit(ROOT, { programs: [program], ...extraOptions })
}

function r1Violations(report: ReturnType<typeof runStaticAudit>) {
  return report.violations.filter(v => v.rule === 'R1:must-use-boundary')
}

describe('company-static-audit · R1 边界使用判据的未走形态', () => {
  it('简写对象返回与方法体 return 都被视为整对象转发，不误报', () => {
    const report = runVirtual('packages/company-pack/src/client/r1-shorthand-method.ts', `
      import { parseCatalog } from './virtual-types.js'
      export function shorthand() {
        const c = parseCatalog()
        return { c }
      }
      class Holder {
        run() { return parseCatalog() }
      }
      export const holder = new Holder()
    `)
    expect(r1Violations(report)).toEqual([])
  })

  it('三元 false 支、赋值表达式、数组字面量与非 Promise.all 调用按同一判据处理', () => {
    const report = runVirtual('packages/company-pack/src/client/r1-expr-forms.ts', `
      import { parseCatalog, readSessionPage } from './virtual-types.js'
      export function cond(ready: boolean) {
        const c = ready ? null : parseCatalog()
        return c?.entries
      }
      export function assign() {
        let c: ReturnType<typeof parseCatalog>
        c = parseCatalog()
        return c?.entries
      }
      export const list = [parseCatalog()]
      export async function allSettled() {
        const [c] = await Promise.allSettled([parseCatalog()])
        return c
      }
      export const boundaryProp = parseCatalog()?.skipped ?? 0
      export async function wrapperProp() {
        return (await readSessionPage()).ok
      }
      export function plus() { return parseCatalog() + 1 }
    `)
    const violations = r1Violations(report)
    expect(violations).toHaveLength(2)
    expect(violations.map(v => v.line).sort((a, b) => a - b)).toEqual([4, 9])
  })

  it('wrapper 的 value 解构/整体 value 返回都算转发，Promise.all 的缺元素/嵌套数组/属性赋值都早退', () => {
    const report = runVirtual('packages/company-pack/src/client/r1-wrapper-and-all.ts', `
      import { remoteRead, readSessionPage, readApprovals, parseCatalog } from './virtual-types.js'
      export async function destructuredForward() {
        const { value } = await remoteRead()
        return value
      }
      export async function wrapperReturn() {
        const page = await readSessionPage()
        return page.value
      }
      export async function omitted() {
        const [, x] = await Promise.all([readApprovals()])
        return x
      }
      export async function noElements() {
        const [] = await Promise.all([readApprovals()])
      }
      export async function nestedArray() {
        const [[a]] = await Promise.all([readApprovals()])
        return a
      }
      export function propertyAssign(o: { x: unknown }) {
        o.x = parseCatalog()
        return o
      }
    `)
    expect(r1Violations(report)).toEqual([])
  })

  it('for-of：非边界迭代早退、对象解构丢 hasMore 判红、整帧转发放行', () => {
    const report = runVirtual('packages/company-pack/src/client/r1-forof-forms.ts', `
      import { followFrames } from './virtual-types.js'
      export async function nonBoundaryLoop() {
        for (const s of ['a', 'b']) { void s }
      }
      export async function destructuredLoop() {
        for await (const { records } of followFrames()) { void records }
      }
      export async function forwardLoop() {
        const out: unknown[] = []
        for await (const frame of followFrames()) { out.push(frame) }
        return out
      }
    `)
    const violations = r1Violations(report)
    expect(violations).toHaveLength(1)
    expect(violations[0]?.message).toContain('destructures loop item without')
    expect(violations[0]?.message).toContain('hasMore')
  })

  it('同一程序内同签名跨 program 去重：重复 program 不产生双份 R1 违规', () => {
    const code = `
      import { parseCatalog, followFrames } from './virtual-types.js'
      export function once() { const c = parseCatalog(); return c?.entries }
      export async function loopOnce() {
        for await (const frame of followFrames()) { if (frame.type === 'snapshot') void frame.records }
      }
    `
    const abs = resolve(ROOT, 'packages/company-pack/src/client/r1-dedupe.ts')
    const first = createVirtualProgram({ [V_TYPES]: BOUNDARY_DEFS, [abs]: code })
    const second = createVirtualProgram({ [V_TYPES]: BOUNDARY_DEFS, [abs]: code })
    const one = runStaticAudit(ROOT, { programs: [first], r4Caps: {} })
    const two = runStaticAudit(ROOT, { programs: [first, second], r4Caps: {} })
    expect(r1Violations(one).length).toBeGreaterThan(0)
    expect(r1Violations(two)).toEqual(r1Violations(one))
  })
})

describe('company-static-audit · R4/R5 边界形态', () => {
  it('Promise .catch 的 handler 形态（无参/标识符/括号/void/非平凡）按是否静默吞错分类', () => {
    const report = runVirtual('packages/company-pack/src/client/r4-catch-forms.ts', `
      export function hygiene(p: Promise<unknown>, handler: (e: unknown) => unknown) {
        p.catch(() => { return })
        p.catch(() => (null))
        p.catch(() => void 0)
        p.catch(() => 1)
        p.catch(handler)
        p.catch()
        p.catch(function () {})
        const x: unknown = 1
        if (x === 1 || x) {}
        if (x || x) {}
        if (x == undefined || x) {}
        if (undefined === x || x) {}
        if (x === undefined || x) {}
        return x
      }
    `)
    // ()=>{} 空块、(x)=>{return}、(null)、(void 0) 都算静默；=>1 / handler / 无参 / 非平凡块不算
    expect(report.metrics.silentPromiseCatch).toBe(4)
  })

  it('client 单例：属性访问工厂、export default、无 initializer、无参 new Map、嵌套函数与对象方法 inject', () => {
    const report = runVirtual('packages/company-pack/src/client/singleton-edges.ts', `
      declare const ns: { createFooStore: () => number }
      declare const createBarState: () => number
      declare const registry: { register: (x: unknown) => void }
      export const store = ns.createFooStore()
      export default createBarState()
      export const bare: number
      export const m = new Map
      export const weird = (() => 1)()
      registry.register({ inject: () => 1 })
      registry.register({ inject() { return { t: 1 } } })
      registry.register({ inject: () => { const helper = () => ({ t: 2 }); return { t: 1 } } })
    `, { baselines: { clientTopLevelCollectionAllowlist: {} }, r4Caps: {} })
    const singletons = report.violations.filter(v => v.rule === 'R5:no-client-module-singleton')
    expect(singletons).toHaveLength(3)
    expect(singletons.some(v => v.message.includes('createFooStore'))).toBe(true)
    expect(singletons.some(v => v.message.includes('createBarState'))).toBe(true)
    expect(singletons.some(v => v.message.includes('new Map'))).toBe(true)
    const staticT = report.violations.filter(v => v.rule === 'R5:no-slot-inject-static-t')
    expect(staticT).toHaveLength(2)
  })

  it('R5：header 冻结读超 cap 判红、allowlist 内 fs import 放行、client URL 模板根路径判红', () => {
    const headerReport = runVirtual('packages/company-pack/src/host/header-edge.ts', `
      declare const obj: { header: { cwd: string; agentPreset: string } }
      declare const ctx: { inject: (deps: string[], cb?: unknown) => void }
      export function headerRead() { return obj.header.cwd + obj.header.agentPreset }
      export function injectNonCallback() { ctx.inject(['tools'], 42) }
    `, { baselines: { frozenHeaderReadAllowlist: { 'packages/company-pack/src/host/header-edge.ts': 0 } }, r4Caps: {} })
    const headerViolations = headerReport.violations.filter(v => v.rule === 'R5:frozen-header-read')
    expect(headerViolations).toHaveLength(1)
    expect(headerViolations[0]?.message).toContain('exceed allowlist cap (0)')

    const allowedFs = runVirtual('packages/company-pack/src/host/fs-allow-edge.ts', `
      import { readFileSync } from 'node:fs'
      export function read(p: string) { return readFileSync(p, 'utf8') }
    `, { baselines: { hostDirectFsAllowlist: ['packages/company-pack/src/host/fs-allow-edge.ts'] }, r4Caps: {} })
    expect(allowedFs.violations.filter(v => v.rule === 'R5:host-direct-fs')).toEqual([])

    const urlReport = runVirtual('packages/company-pack/src/client/url-template-edge.ts', `
      export function apiUrl(id: string) { return new URL(\`/api/\${id}\`, location.origin) }
      export function safeUrl(id: string) { return new URL(\`/other/\${id}\`, location.origin) }
    `, { r4Caps: {} })
    const urlViolations = urlReport.violations.filter(v => v.rule === 'R5:no-client-root-api-path')
    expect(urlViolations).toHaveLength(1)
    expect(urlViolations[0]?.message).toContain('URL')
  })
})

describe('company-static-audit · walkTsFiles / test escape / baseline prune 边界', () => {
  it('tests 目录缺失不炸；存在时只扫 .ts/.tsx 并累计 test escape 指标', () => {
    const root = mkdtempSync(join(tmpdir(), 'audit-tests-walk-'))
    try {
      const empty = runStaticAudit(root, { programs: [], scanTests: true, r4Caps: {} })
      expect(empty.metrics.testAsNever).toBe(0)
      expect(empty.metrics.testAsUnknownAs).toBe(0)

      mkdirSync(join(root, 'tests/sub'), { recursive: true })
      // 夹具源码在运行时拼出 cast 文本，避免本 spec 自身成为静态扫描面的新 cast。
      const asUnknownAs = ['1 as', 'unknown as number'].join(' ')
      const asNever = ['1 as', 'never'].join(' ')
      writeFileSync(join(root, 'tests/a.spec.ts'), `export const a = (${asUnknownAs})\n`)
      writeFileSync(join(root, 'tests/sub/b.ts'), `export const b = (${asNever})\n`)
      writeFileSync(join(root, 'tests/skip.d.ts'), 'declare const y: number\n')
      const scanned = runStaticAudit(root, { programs: [], scanTests: true, r4Caps: {} })
      expect(scanned.metrics.testAsUnknownAs).toBe(1)
      expect(scanned.metrics.testAsNever).toBe(1)
      expect(scanned.violations.filter(v => v.rule === 'R3:test-type-escape-ratchet')).toHaveLength(2)
      expect(scanned.violations.some(v => v.file === 'tests/skip.d.ts')).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('baseline 不高于实际时不报 surplus；prune 按各字段存在与否分别收紧，缺失基线文件时早退', () => {
    const zeroBaseline = runVirtual('packages/company-pack/src/client/no-surplus.ts', 'export const clean = 1', {
      baselines: { srcAsUnknownAs: { 'packages/company-pack/src/client/no-surplus.ts': 0 } },
    })
    expect(zeroBaseline.baselineSurplus).toEqual([])

    const missing = runVirtual('packages/company-pack/src/client/missing-baseline.ts', 'export const clean = 1', {
      baselines: { srcAsUnknownAs: { 'packages/company-pack/src/client/missing-baseline.ts': 5 } },
      baselinesPath: 'no-such-baselines-file.json',
      pruneBaselines: true,
    })
    expect(missing.baselineSurplus).toHaveLength(1)

    const root = mkdtempSync(join(tmpdir(), 'audit-prune-shapes-'))
    try {
      mkdirSync(join(root, 'tests'), { recursive: true })
      writeFileSync(join(root, 'tests/a.spec.ts'), 'export const a = 1\n')
      const baseline = join(root, 'baselines.json')
      writeFileSync(baseline, JSON.stringify({ testAsNever: { 'tests/a.spec.ts': 3 } }))
      const onlyTestFields = runStaticAudit(root, {
        programs: [], baselinesPath: 'baselines.json', scanTests: true, pruneBaselines: true, r4Caps: {},
      })
      expect(onlyTestFields.baselineSurplus.map(e => e.metric)).toEqual(['testAsNever'])
      expect(JSON.parse(readFileSync(baseline, 'utf8'))).toEqual({ testAsNever: {} })

      mkdirSync(join(root, 'packages/company-pack/src'), { recursive: true })
      writeFileSync(join(root, 'packages/company-pack/src/x.ts'), 'export const x = 1\n')
      writeFileSync(baseline, JSON.stringify({ srcAsUnknownAs: { 'packages/company-pack/src/x.ts': 2 } }))
      const onlySrcFields = runStaticAudit(root, {
        programs: [], baselinesPath: 'baselines.json', scanTests: true, pruneBaselines: true, r4Caps: {},
      })
      expect(onlySrcFields.baselineSurplus.map(e => e.metric)).toEqual(['srcAsUnknownAs'])
      expect(JSON.parse(readFileSync(baseline, 'utf8'))).toEqual({ srcAsUnknownAs: {} })

      writeFileSync(baseline, JSON.stringify({
        srcAsUnknownAs: { 'packages/company-pack/src/x.ts': 2 },
        testAsNever: { 'tests/a.spec.ts': 3 },
      }))
      const noTestScan = runStaticAudit(root, {
        programs: [], baselinesPath: 'baselines.json', pruneBaselines: true, r4Caps: {},
      })
      expect(noTestScan.baselineSurplus.map(e => e.metric)).toEqual(['srcAsUnknownAs'])
      const saved = JSON.parse(readFileSync(baseline, 'utf8')) as Record<string, unknown>
      expect(saved.testAsNever).toEqual({ 'tests/a.spec.ts': 3 })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('checkRawCredentialsParse 走文件树（无 .git）时按前缀/后缀筛选并跳过 symlink', () => {
    const root = mkdtempSync(join(tmpdir(), 'audit-raw-cred-walk-'))
    try {
      mkdirSync(join(root, 'tools'), { recursive: true })
      mkdirSync(join(root, 'other'), { recursive: true })
      writeFileSync(join(root, 'README.md'), '# readme\n')
      writeFileSync(join(root, 'other/ignored.ts'), 'export const ok = 1\n')
      const credFile = ['.credentials', 'yaml'].join('.')
      writeFileSync(join(root, 'tools/bad-cred.ts'), [
        "import { readFileSync } from 'node:fs'",
        `export const key = readFileSync('${credFile}', 'utf8')`,
        '',
      ].join('\n'))
      symlinkSync(join(root, 'tools/bad-cred.ts'), join(root, 'tools/link.ts'))
      const report = runStaticAudit(root, { programs: [], checkRawCredentialsParse: true, r4Caps: {} })
      const raw = report.violations.filter(v => v.rule === 'R5:no-raw-credentials-parse')
      expect(raw).toHaveLength(1)
      expect(raw[0]?.file).toBe('tools/bad-cred.ts')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('runStaticAudit 的默认入口选项：默认入口导出与默认 manifest JSDoc 用临时树验证，默认凭据扫描只多出凭据规则', () => {
    const raw = runStaticAudit(ROOT, { programs: [], checkRawCredentialsParse: true, r4Caps: {} })
    expect(raw.scannedFiles).toBe(0)
    expect(raw.violations.every(v => v.rule === 'R5:no-raw-credentials-parse')).toBe(true)

    const entryRoot = mkdtempSync(join(tmpdir(), 'audit-default-entries-'))
    const jsdocRoot = mkdtempSync(join(tmpdir(), 'audit-default-jsdoc-'))
    try {
      const entries = runStaticAudit(entryRoot, { programs: [], checkPluginEntryExports: true, r4Caps: {} })
      expect(entries.violations.filter(v => v.rule === 'R6a:plugin-entry-exports')).toHaveLength(2)

      mkdirSync(join(jsdocRoot, 'packages/company-pack/src'), { recursive: true })
      writeFileSync(join(jsdocRoot, 'packages/company-pack/package.json'), JSON.stringify({
        exports: { '.': './lib/a.js' },
      }))
      const absEntry = resolve(jsdocRoot, 'packages/company-pack/src/a.ts')
      writeFileSync(absEntry, 'export function f(): void {}\n')
      const program = createVirtualProgram({ [absEntry]: 'export function f(): void {}\n' })
      const jsdoc = runStaticAudit(jsdocRoot, { programs: [program], checkExportJsdoc: true, r4Caps: {} })
      expect(jsdoc.violations.some(v => v.rule === 'R6b:export-jsdoc' && v.message.includes("exported function 'f'"))).toBe(true)
    } finally {
      rmSync(entryRoot, { recursive: true, force: true })
      rmSync(jsdocRoot, { recursive: true, force: true })
    }
  })

  it('默认 unknown-cast 基线路径在自建临时树上生效（不依赖共享工作树的其它 spec）', () => {
    const root = mkdtempSync(join(tmpdir(), 'audit-default-cast-baseline-'))
    try {
      mkdirSync(join(root, 'packages/company-pack/src'), { recursive: true })
      mkdirSync(join(root, 'tests'), { recursive: true })
      mkdirSync(join(root, 'checks/lib'), { recursive: true })
      writeFileSync(join(root, 'packages/company-pack/src/a.ts'), 'export const x = 1\n')
      writeFileSync(join(root, 'tests/clean.spec.ts'), 'export const s = 1\n')
      writeFileSync(join(root, 'checks/lib/no-unknown-casts-baseline.json'), '{}\n')
      const report = runStaticAudit(root, { programs: [], checkUnknownCasts: true, r4Caps: {} })
      expect(report.violations.filter(v => v.rule.startsWith('R3:no-unknown-casts'))).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('libCjkCounts 多文件按名字排序；负 cap 的 silentPromiseCatch 违规回退到默认 file/line/col', () => {
    const absA = resolve(ROOT, 'packages/company-pack/src/lib/zeta.ts')
    const absB = resolve(ROOT, 'packages/company-pack/src/lib/alpha.ts')
    const program = createVirtualProgram({ [absA]: 'export const z = 1\n', [absB]: 'export const a = 1\n' })
    const report = runStaticAudit(ROOT, { programs: [program], r4Caps: {} })
    expect(Object.keys(report.libCjkCounts)).toEqual([
      'packages/company-pack/src/lib/alpha.ts',
      'packages/company-pack/src/lib/zeta.ts',
    ])

    const negativeCap = runVirtual('packages/company-pack/src/client/clean-r4.ts', 'export const x = 1', {
      r4Caps: { silentPromiseCatch: -1 },
    })
    const violation = negativeCap.violations.find(v => v.rule === 'R4:silent-promise-catch')
    expect(violation).toMatchObject({ file: 'packages/company-pack/src', line: 1, col: 1 })
  })

  it('无 .git 的临时树也走 hostIndexDir 兜底扫描：非 .spec.ts 跳过、已入 AST 的文件去重', () => {
    const root = mkdtempSync(join(tmpdir(), 'audit-host-index-'))
    try {
      mkdirSync(join(root, 'packages/company-pack/src'), { recursive: true })
      mkdirSync(join(root, 'tests/host/index'), { recursive: true })
      writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { strict: true, noLib: true, target: 'ES2022', module: 'ESNext', types: [] },
        include: ['packages/company-pack/src/**/*.ts', 'tests/host/index/**/*.ts'],
      }))
      writeFileSync(join(root, 'packages/company-pack/src/a.ts'), 'export const a = 1\n')
      writeFileSync(join(root, 'tests/host/index/included.spec.ts'), 'export const ok = 1\n')
      writeFileSync(join(root, 'tests/host/index/other.spec.ts'), 'export const o = 1\n')
      writeFileSync(join(root, 'tests/host/index/readme.txt'), 'not a spec\n')
      const report = runStaticAudit(root, { tsconfigs: ['tsconfig.json'], r4Caps: {} })
      expect(report.violations).toEqual([])
      expect(report.scannedFiles).toBe(3)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('unknown cast 的 JSDoc 子节点不参与指纹 token，避免注释变化改指纹', () => {
    const unknownType = ['as', 'unknown'].join(' ')
    const plain = findUnknownCasts('a.ts', `(value) ${unknownType}`)
    const withDoc = findUnknownCasts('a.ts', `/** doc */ (value) ${unknownType}`)
    expect(withDoc).toHaveLength(1)
    expect(withDoc[0]?.fingerprint).toBe(plain[0]?.fingerprint)
  })
})

// 2026-12-25 覆盖率补齐：括号包裹的 catch fallback/noop 语句。
describe('company-static-audit · 括号包裹的 catch 回退语句', () => {
  it('catch 的括号字面量回退与括号 void 语句都被识别为静默', () => {
    const report = runVirtual('packages/company-pack/src/host/r4-catch-parenthesized.ts', `
      export function a(): null { try { throw new Error('x') } catch { return (null) } }
      export function b(): void { try { throw new Error('x') } catch { (void 0) } }
      export function c(): void { try { throw new Error('x') } catch { void (0) } }
    `, { r4Caps: {} })
    expect(report.metrics.silentCatchReturn).toBe(1)
    expect(report.metrics.silentCatch).toBe(2)
  })
})

// 2026-12-25 覆盖率补齐：hostRawFsMutatorAllowlist 允许路径、client 集合变异、header 解构读。
describe('company-static-audit · 允许路径与解构读', () => {
  it('hostRawFsMutatorAllowlist 内的五种 safe-file 引用形态都放行', () => {
    const rel = 'packages/company-pack/src/host/commands/allowlisted-mutators.ts'
    const report = runVirtual(rel, `
      import * as safe from '../fs/safe-file.ts'
      import { removeHostPath } from '../fs/safe-file.ts'
      export * from '../fs/safe-file.ts'
      export { writeHostAtomic } from '../fs/safe-file.ts'
      export async function run() { return import('../fs/safe-file.ts') }
      export const touch = () => [safe, removeHostPath]
    `, {
      baselines: {
        hostDirectFsAllowlist: ['packages/company-pack/src/host/fs/safe-file.ts'],
        hostRawFsMutatorAllowlist: [rel],
        frozenHeaderReadAllowlist: {},
      },
      r4Caps: {},
    })
    expect(report.violations.filter(v => v.rule === 'R5:host-direct-fs')).toEqual([])
  })

  it('client 只读集合类型放行；可变集合 .set/.add 计入顶层集合单例', () => {
    const rel = 'packages/company-pack/src/client/collection-edges.ts'
    const report = runVirtual(rel, `
      export const readonlyMap: ReadonlyMap<string, number> = new Map([['a', 1]])
      export const readonlySet: ReadonlySet<string> = new Set(['a'])
      const mutated = new Map([['a', 1]])
      mutated.set('b', 2)
      export { mutated }
      const empty = new Set()
      empty.add(1)
    `, { baselines: { clientTopLevelCollectionAllowlist: { [rel]: 0 } }, r4Caps: {} })
    const singleton = report.violations.filter(v => v.rule === 'R5:no-client-module-singleton')
    expect(singleton.some(v => v.message.includes('new Map()/Set()'))).toBe(true)
  })

  it('解构 .header 的 cwd / agentPreset 也计入冻结读', () => {
    const rel = 'packages/company-pack/src/host/header-destructure-edge.ts'
    const report = runVirtual(rel, `
      declare const obj: { header: { cwd: string; agentPreset: string } }
      export function headerRead() { const { cwd, agentPreset } = obj.header; return cwd + agentPreset }
    `, { baselines: { frozenHeaderReadAllowlist: { [rel]: 0 } }, r4Caps: {} })
    const headerViolations = report.violations.filter(v => v.rule === 'R5:frozen-header-read')
    expect(headerViolations).toHaveLength(1)
    expect(headerViolations[0]?.message).toContain('exceed allowlist cap (0)')
  })
})

describe('company-static-audit · 破壁 2 收口（异步注释豁免与 void err 绕过）', () => {
  it('异步 .catch 带 intentional-fallback 却无参数绑定或未有效引用 error → 计入 unfilteredFallbackCatch 阻断', () => {
    const rel = 'packages/company-pack/src/host/r4-promise-fallback-bypass.ts'
    const report = runVirtual(rel, `
      export function badNoParam(p: Promise<unknown>) {
        return p.catch(() => { /* intentional-fallback: ignore */ return null })
      }
      export function badVoidParam(p: Promise<unknown>) {
        return p.catch((err: unknown) => { /* intentional-fallback: ignore */ void err; return null })
      }
      export function badUnusedAlias(p: Promise<unknown>) {
        return p.catch((err: unknown) => { /* intentional-fallback: ignore */ const _ignored = err; return null })
      }
      export function goodFiltered(p: Promise<unknown>, isAbort: (e: unknown) => boolean, warn: (e: unknown) => void) {
        return p.catch((error: unknown) => { /* intentional-fallback: expected abort */ if (!isAbort(error)) warn(error); return null })
      }
    `, { baselines: { srcUnfilteredFallbackCatch: {} }, r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } })
    expect(report.metrics.unfilteredFallbackCatch).toBe(3)
    expect(report.violations.some(v => v.rule === 'R4:hygiene-ratchet' && v.file === rel)).toBe(true)
  })

  it('同步 catch 用 void err / 裸 err; / 未读 _alias 欺骗引用检测 → 计入 unfilteredFallbackCatch 阻断', () => {
    const rel = 'packages/company-pack/src/host/r4-sync-void-err-bypass.ts'
    const report = runVirtual(rel, `
      export function badVoid() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: ignore */ void err; return undefined }
      }
      export function badBareExpr() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: ignore */ err; return undefined }
      }
      export function badAlias() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: ignore */ const _x = err; return undefined }
      }
      export function goodCheck(isEnoent: (e: unknown) => boolean, warn: (e: unknown) => void) {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: expected enoent */ if (!isEnoent(err)) warn(err); return undefined }
      }
    `, { baselines: { srcUnfilteredFallbackCatch: {} }, r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } })
    expect(report.metrics.unfilteredFallbackCatch).toBe(3)
    expect(report.violations.some(v => v.rule === 'R4:hygiene-ratchet' && v.file === rel)).toBe(true)
  })

  it('括号 void (err)、箭头体 () => void err、非下划线别名、无参 .catch 与字符串字面量伪造 intentional-fallback 均被拦截', () => {
    const rel = 'packages/company-pack/src/host/r4-blind-review-bypasses.ts'
    const report = runVirtual(rel, `
      export function badParenVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => { void (err); return { ok: false as const, reason: 'read-failed' } })
      }
      export function badArrowVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => void err)
      }
      export function badArrowParenVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => void (err))
      }
      export function badNonUnderscoreAlias(p: Promise<unknown>) {
        return p.catch((err: unknown) => { const alias = err; void alias; return { ok: false as const, reason: 'read-failed' } })
      }
      export function badNoParamObject(p: Promise<unknown>) {
        return p.catch(() => ({ ok: false as const, reason: 'read-failed' }))
      }
      export function badStringLiteralMarker(p: Promise<unknown>) {
        return p.catch((err: unknown) => { const tag = 'intentional-fallback: fake'; void tag; void err; return { ok: false as const, reason: 'read-failed' } })
      }
      export function badSyncParenVoid() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: ignore */ void (err); return undefined }
      }
      export function badSyncAlias() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: ignore */ const alias = err; void alias; return undefined }
      }
      export function goodArrowLogger(p: Promise<unknown>, warn: (e: unknown) => void) {
        return p.catch((error: unknown) => { warn(error); return { ok: false as const, reason: 'read-failed' } })
      }
    `, { baselines: { srcUnfilteredFallbackCatch: {}, srcSilentCatchReturn: {} }, r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } })
    expect(report.metrics.unfilteredFallbackCatch).toBe(6)
    expect(report.metrics.silentPromiseCatch).toBe(2)
    expect(report.violations.some(v => v.rule === 'R4:hygiene-ratchet' && v.file === rel)).toBe(true)
    expect(report.violations.some(v => v.rule === 'R4:silent-promise-catch' && v.file === rel)).toBe(true)
  })

  it('闭合二次盲审残留：外包括号 (void err)、断言/非空 void、if 分支 void、遮蔽别名、同步字符串伪造标记与多语句纯弃置 catch', () => {
    const rel = 'packages/company-pack/src/host/r4-second-review-bypasses.ts'
    const report = runVirtual(rel, `
      export function badWrappedVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => { (void err); return { ok: false as const, reason: 'read-failed' } })
      }
      export function badWrappedArrowVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => /* intentional-fallback: x */ (void err))
      }
      export function badAsVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => { void (err as unknown); return { ok: false as const, reason: 'read-failed' } })
      }
      export function badNonNullVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => { void err!; return { ok: false as const, reason: 'read-failed' } })
      }
      export function badConditionalVoid(p: Promise<unknown>) {
        return p.catch((err: unknown) => { if (false) void err; return { ok: false as const, reason: 'read-failed' } })
      }
      export function badShadowedAlias(p: Promise<unknown>) {
        return p.catch((err: unknown) => {
          const alias = err
          const fn = (alias: number) => alias + 1
          void fn
          return { ok: false as const, reason: 'read-failed' }
        })
      }
      export function badShadowedCatchAndBlock(p: Promise<unknown>) {
        return p.catch((err: unknown) => {
          const alias = err
          try { throw new Error('inner') } catch (alias) { void alias }
          { const alias = 1; return { ok: false as const, n: alias } }
        })
      }
      export function badShadowedFnDecl(p: Promise<unknown>) {
        return p.catch((err: unknown) => {
          const alias = err
          { function alias() { return 1 } return { ok: false as const, n: alias() } }
        })
      }
      export function goodSideEffectCatch(warn: (m: string) => void) {
        try { throw new Error('x') } catch { warn('boom'); return undefined }
      }
      export function badSyncWrappedVoid() {
        try { throw new Error('x') } catch (err) { /* intentional-fallback: x */ (void err); return undefined }
      }
      export function badSyncStringMarker() {
        try { throw new Error('x') } catch (err) { const tag = 'intentional-fallback: fake'; void tag; void err; return undefined }
      }
      export function badSyncMultiStmtDiscard() {
        try { throw new Error('x') } catch (err) { void err; return undefined }
      }
    `, { baselines: { srcUnfilteredFallbackCatch: {}, srcSilentCatchReturn: {} }, r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } })
    expect(report.metrics.unfilteredFallbackCatch).toBe(11)
    expect(report.violations.some(v => v.rule === 'R4:hygiene-ratchet' && v.file === rel)).toBe(true)
  })
})
