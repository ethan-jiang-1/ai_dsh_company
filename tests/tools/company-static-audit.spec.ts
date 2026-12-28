/**
 * Domain static audit tests (`checks/lib/company-static-audit.ts`):
 * proves R1 (TypeChecker boundary consumption), R2 (CJK/punct AST guard + lib ratchet),
 * R3 (`undefined/null as never` ban + baseline metrics), R4 (read-only hygiene counts),
 * and R5 (Cordis lifecycle guards) on real tsconfig loading + injected negative controls.
 * Full-repo 178-file scan is enforced by `pnpm lint` (`checks/audit/company-static-audit.ts --strict`)
 * and `pre-push`, keeping this Vitest spec sub-second.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  countUnknownCasts,
  createVirtualProgram,
  findRawCredentialsParseViolations,
  findUnknownCasts,
  formatStaticAuditReport,
  LIB_CJK_RATCHET,
  loadTsProgram,
  runStaticAudit,
  scanUnknownCasts,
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

describe('company-static-audit · 真实 tsconfig 加载、磁盘扫描与格式', () => {
  it('真实 tsconfig + 磁盘 tests/host/index 扫描零误报且格式化输出完整（全仓 178 文件扫描由 pnpm lint 执行）', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-static-audit-'))
    try {
      mkdirSync(join(tempRoot, 'packages/company-pack/src/client'), { recursive: true })
      mkdirSync(join(tempRoot, 'tests/host/index'), { recursive: true })
      writeFileSync(join(tempRoot, 'tsconfig.mini.json'), JSON.stringify({
        compilerOptions: { strict: true, noLib: true, target: 'ES2022', module: 'ESNext' },
        include: ['packages/company-pack/src/**/*.ts'],
      }))
      writeFileSync(
        join(tempRoot, 'packages/company-pack/src/client/clean.ts'),
        'export const answer = 42\nexport function greet(name: string): string { return `hi ${name}` }\n',
      )
      writeFileSync(
        join(tempRoot, 'tests/host/index/clean.spec.ts'),
        'export const ok = true\n',
      )
      const report = runStaticAudit(tempRoot, { tsconfigs: ['tsconfig.mini.json'] })
      expect(report.scannedFiles).toBe(2)
      expect(report.violations).toEqual([])
      expect(LIB_CJK_RATCHET.size).toBeGreaterThan(0)
      const formatted = formatStaticAuditReport(report)
      expect(formatted).toContain('scanned=2 violations=0')
      expect(formatted).toContain('metrics(baseline):')
    } finally {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  })

  it('无效 tsconfig 路径立即抛错（fail-loud）', () => {
    expect(() => loadTsProgram('/tmp/nonexistent-company-pack-tsconfig.json')).toThrow(/tsconfig read failed/)
  })

  it('同 compilerOptions 复用标准库 SourceFile，不同 compilerOptions 缓存键互不碰撞', () => {
    const abs = resolve(ROOT, 'packages/company-pack/src/client/virtual-opt.ts')
    const p1 = createVirtualProgram({ [abs]: 'export const x = 1\n' }, { target: 7, lib: ['lib.es5.d.ts'] })
    const p1b = createVirtualProgram({ [abs]: 'export const x = 11\n' }, { target: 7, lib: ['lib.es5.d.ts'] })
    const p2 = createVirtualProgram({ [abs]: 'export const x = 2\n' }, { target: 9, lib: ['lib.es5.d.ts'] })
    const lib1 = p1.getSourceFiles().find(sf => sf.fileName.endsWith('/lib.es5.d.ts'))
    const lib1b = p1b.getSourceFiles().find(sf => sf.fileName.endsWith('/lib.es5.d.ts'))
    const lib2 = p2.getSourceFiles().find(sf => sf.fileName.endsWith('/lib.es5.d.ts'))
    expect(lib1).toBeDefined()
    expect(lib1b).toBe(lib1)
    expect(lib2).toBeDefined()
    expect(lib1).not.toBe(lib2)
    expect(lib1?.languageVersion).toBe(7)
    expect(lib2?.languageVersion).toBe(9)
    expect(runStaticAudit(ROOT, { programs: [p1, p1b, p2] }).violations).toEqual([])
  })
})

describe('R1 must-use-boundary · 负例与正例', () => {
  it('读 catalog.entries 却忽略 catalog.skipped ⇒ 阻断', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-catalog.ts', `
      import { parseCatalog } from './virtual-types.js'
      export function bad() {
        const catalog = parseCatalog()
        if (!catalog) return []
        return catalog.entries
      }
    `)
    expect(report.violations.map(v => v.rule)).toContain('R1:must-use-boundary')
  })

  it('解构/行内/封装 value 只取 data 不读 eof/capped/badRows ⇒ 阻断', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-reads.ts', `
      import { parseCatalog, readWorkspace, remoteRead, readApprovals, readLedger } from './virtual-types.js'
      export async function badAll() {
        const a = parseCatalog()?.entries
        const { items } = readApprovals()
        const { rows } = readLedger()
        const txt = await readWorkspace()
        const textVal = txt.ok ? txt.text : ''
        const rem = await remoteRead()
        const remText = rem.ok ? rem.value.text : ''
        return { a, items, rows, textVal, remText }
      }
    `)
    const r1 = report.violations.filter(v => v.rule === 'R1:must-use-boundary')
    expect(r1.length).toBeGreaterThanOrEqual(5)
  })

  it('三元表达式、useMemo 封装、嵌套 value 解构与 console.log 假透传均不可绕过 R1', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-wrappers.ts', `
      import { parseCatalog, readApprovals, readLedger, remoteRead, takeBounded } from './virtual-types.js'
      declare function useMemo<T>(fn: () => T, deps: unknown[]): T
      export async function wrapped(ready: boolean) {
        const l = ready ? readLedger() : null
        const rows = l ? l.rows : []
        const asks = useMemo(() => readApprovals(), [])
        const items = asks.items
        const { value: { text } } = await remoteRead()
        const c = parseCatalog()
        console.log(c)
        const ce = c ? c.entries : []
        const bItems = takeBounded(['a', 'b']).items
        return { rows, items, text, ce, bItems }
      }
    `)
    const r1 = report.violations.filter(v => v.rule === 'R1:must-use-boundary')
    expect(r1.length).toBeGreaterThanOrEqual(5)
  })

  it('同时消费 boundary 字段或透传整个结果对象 ⇒ 通过（零误报）', () => {
    const report = runVirtual('packages/company-pack/src/client/good-reads.ts', `
      import { parseCatalog, readWorkspace, remoteRead, readApprovals, readLedger, takeBounded } from './virtual-types.js'
      export async function goodAll() {
        const c = parseCatalog()
        const entries = c ? { rows: c.entries, skipped: c.skipped } : null
        const { items, capped } = readApprovals()
        const b = takeBounded(['a', 'b'])
        const bt = takeBounded(['c'])
        const { rows, badRows, headerOk } = readLedger()
        const w = await readWorkspace()
        const text = w.ok && w.eof ? w.text : ''
        const rem = await remoteRead()
        const remText = rem.ok && rem.value.eof ? rem.value.text : ''
        return {
          entries, items, capped,
          bItems: b.items, bCapped: b.capped,
          btItems: bt.truncated ? bt.items : [],
          rows, badRows, headerOk, text, remText,
        }
      }
      export function passthrough() {
        const res = readApprovals()
        return res
      }
    `)
    expect(report.violations).toEqual([])
  })
})

describe('R2 no-literal-cjk-or-punct · R3 no-type-escape · R4 hygiene', () => {
  it('src/client 非字典中文、JSX 中文文本、.join("；")、以及 src/lib 新泄漏均被 R2 拦截', () => {
    const clientReport = runVirtual('packages/company-pack/src/client/bad-i18n.tsx', `
      export function Bad({ items }: { items: string[] }) {
        const s = '未翻译错误'
        const joined = items.join('；')
        return <div>{'标签'}{joined}{s}<span>面板文本</span></div>
      }
    `)
    const r2Client = clientReport.violations.filter(v => v.rule === 'R2:no-literal-cjk-or-punct')
    expect(r2Client.length).toBeGreaterThanOrEqual(4)
    expect(r2Client.some(v => v.message.includes('Chinese join separator'))).toBe(true)

    const libReport = runVirtual('packages/company-pack/src/lib/new-leak.ts', `
      export const leak = '不该出现的中文提示'
    `)
    expect(libReport.violations.map(v => v.rule)).toContain('R2:no-literal-cjk-or-punct')
  })

  it('注释、正则、类型字面量与字典白名单不误报', () => {
    const okReport = runVirtual('packages/company-pack/src/client/locales.ts', `
      /* 中文注释 */
      export const re = /中文正则/
      export type Kind = '决策' | '生产'
      export const zh = { title: '中文标题' }
    `)
    expect(okReport.violations).toEqual([])
  })

  it('全量 src as never 被 R3 阻断；R4 棘轮（含裸 intentional-fallback catch）计数准确', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-escape.tsx', `
      export function Demo(x: unknown, a?: string) {
        const u = undefined as never
        const n = (null) as never
        const o = x as never
        const j = JSON.parse('{}') as { ok: boolean }
        try {
          if (a === undefined || a === 'x') return { u, n, o, j }
        } catch {}
        try { return o } catch { /* intentional-fallback: suppressed */ }
        try { return o } catch (err) { /* intentional-fallback: filtered */ if (err instanceof Error) return o }
        return <input defaultValue="hi" />
      }
    `)
    const r3 = report.violations.filter(v => v.rule === 'R3:no-type-escape')
    expect(r3).toHaveLength(3)
    expect(report.metrics.asNever).toBe(3)

    const r3Variants = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/client/bad-never-variants.ts')]: `
          export function v(x: unknown) {
            const a: string = x as (never)
            const b: string = x as never & string
            const c: string = <never>x
            return { a, b, c }
          }
        `,
      })],
    })
    expect(r3Variants.violations.filter(v => v.rule === 'R3:no-type-escape')).toHaveLength(3)
    expect(r3Variants.metrics.asNever).toBe(3)
    expect(report.metrics.jsonParseAs).toBe(1)
    expect(report.metrics.silentCatch).toBe(1)
    expect(report.metrics.unfilteredFallbackCatch).toBe(1)
    expect(report.metrics.jsxDefaultValue).toBe(1)
    expect(formatStaticAuditReport(report)).toContain('FAIL [R3:no-type-escape]')
    expect(formatStaticAuditReport(report)).toContain('silentCatchReturn=')
    expect(formatStaticAuditReport(report)).toContain('unfilteredFallbackCatch=1')

    const abs = resolve(ROOT, 'packages/company-pack/src/client/bad-r4-ratchet.ts')
    const r4Prog = createVirtualProgram({
      [abs]: `
        export function f(a?: string) {
          try { if (a === undefined || a === 'ok') return 1 } catch {}
          try { return 1 } catch { /* intentional-fallback: bare */ }
          try { return 1 } catch (err) { /* intentional-fallback: void-only */ void err }
          try { return 1 } catch (err) { /* intentional-fallback: bound */ if (err instanceof Error) return 0 }
          return 0
        }
      `,
    })
    const r4Fail = runStaticAudit(ROOT, {
      programs: [r4Prog],
      r4Caps: { silentCatch: 0, unfilteredFallbackCatch: 0 },
    })
    expect(r4Fail.violations.filter(v => v.rule === 'R4:hygiene-ratchet')).toHaveLength(2)
    expect(r4Fail.metrics.unfilteredFallbackCatch).toBe(2)
    const r4Pass = runStaticAudit(ROOT, {
      programs: [r4Prog],
      r4Caps: { silentCatch: 1, unfilteredFallbackCatch: 2 },
    })
    expect(r4Pass.violations.filter(v => v.rule === 'R4:hygiene-ratchet')).toEqual([])

    const r3HintFail = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/client/bad-ratchet-hint.ts')]: `
          export function g(x: unknown): number { return x as unknown as number }
          export const map: Record<string, unknown> = {}
        `,
      })],
      baselines: { srcAsUnknownAs: {}, srcRecordUnknown: {} },
    })
    const r3Hints = r3HintFail.violations.filter(v => v.rule === 'R3:src-type-escape-ratchet')
    expect(r3Hints).toHaveLength(2)
    expect(r3Hints.every(v => v.message.includes('satisfies') && v.message.includes('Zod/type-guard narrowing'))).toBe(true)

    const r3Surplus = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/client/clean-surplus.ts')]: 'export const ok = 1\n',
      })],
      baselines: { srcRecordUnknown: { 'packages/company-pack/src/client/clean-surplus.ts': 2 } },
      failOnBaselineSurplus: true,
    })
    expect(r3Surplus.violations.filter(v => v.rule === 'R3:static-audit-baseline-surplus')).toHaveLength(1)

    const r5Slot = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/client/bad-slot-path.ts')]: `
          export function reg(ctx: { slots: { register(x: object): void } }) {
            ctx.slots.register({ id: 'x' })
          }
        `,
      })],
      baselines: { clientRawSlotRegisterAllowlist: {} },
    })
    const r5Msg = r5Slot.violations.find(v => v.rule === 'R5:raw-slot-register')?.message ?? ''
    expect(r5Msg).toContain('packages/company-pack/src/client/contract/company-slot-register.ts')
    expect(existsSync(resolve(ROOT, 'packages/company-pack/src/client/contract/company-slot-register.ts'))).toBe(true)
  })
})

// 负例留证 2026-11-24：删掉左枝解包 / Promise.all 绑定 / requireAllBoundaryProps / host 扫描 / 字典拆分任一项 ⇒ 对应用例红。BUG-340
describe('BUG-340 · 六条绕过缝隙的负控', () => {
  it('?? 左枝默认兜底、Promise.all 数组解构、MotionLedger 只读 headerOk 都被 R1 拦住', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-bypass.ts', `
      import { parseCatalog, readWorkspace, readLedger } from './virtual-types.js'
      export async function leftDefault() {
        const { entries } = parseCatalog() ?? { schema: 1 as const, entries: [], skipped: 0 }
        return entries
      }
      export async function viaPromiseAll() {
        const [a] = await Promise.all([readWorkspace()])
        return a.ok ? a.text : ''
      }
      export function partialLedger() {
        const { rows, badRows } = readLedger()
        return { rows, badRows }
      }
    `)
    const r1 = report.violations.filter(v => v.rule === 'R1:must-use-boundary')
    expect(r1.length).toBeGreaterThanOrEqual(3)
  })

  it('Promise.all 里嵌套对象解构不放过；spread 前移的位次不误报', () => {
    const nested = runVirtual('packages/company-pack/src/client/bad-nested-all.ts', `
      import { readLedger } from './virtual-types.js'
      export async function nested() {
        const [{ rows }] = await Promise.all([Promise.resolve(readLedger())])
        return rows
      }
    `)
    expect(nested.violations.filter(v => v.rule === 'R1:must-use-boundary').length).toBeGreaterThanOrEqual(1)

    const spread = runVirtual('packages/company-pack/src/client/spread-all.ts', `
      import { readLedger } from './virtual-types.js'
      export async function spread(rest: Promise<unknown>[]) {
        const [, y] = await Promise.all([...rest, readLedger()])
        return y.rows
      }
    `)
    // spread 前面的位置不可静态确定：按「位置未知」跳过，不误报。
    expect(spread.violations).toEqual([])
  })

  it('新纳管的边界类型（跨会话/候选/背景源/培养面板）丢边界字段都拦住', () => {
    const report = runVirtual('packages/company-pack/src/client/bad-new-boundaries.ts', `
      import { readAcross, pickCandidates, listContext, readPanel } from './virtual-types.js'
      export function across() { const p = readAcross(); return p.items }
      export function candidates() { const h = pickCandidates(); if (!h.ok) return []; return h.ids }
      export function context() { const c = listContext(); return c.ok ? c.value : [] }
      export function panel() { const d = readPanel(); return d.records }
    `)
    const r1 = report.violations.filter(v => v.rule === 'R1:must-use-boundary')
    expect(r1.length).toBeGreaterThanOrEqual(4)
  })

  it('src/host 新增文件写死中文被 R2 拦住；已有基线文件不误报', () => {
    const hostBad = runVirtual('packages/company-pack/src/host/commands/new-leak.ts', `
      export const message = 'host 新写死的中文回执'
    `)
    expect(hostBad.violations.map(v => v.rule)).toContain('R2:no-literal-cjk-or-punct')

    const hostBaseline = runVirtual('packages/company-pack/src/host/commands/blocked-text.ts', `
      export const message = '公司数据已停写（原因：运行前提未满足）；先处理该原因再设置。'
    `)
    expect(hostBaseline.violations).toEqual([])
  })

  it('cultivation-actions 逻辑区不再整文件豁免；字典文件仍是白名单', () => {
    const logic = runVirtual('packages/company-pack/src/client/contract/cultivation-actions.ts', `
      export const bad = '逻辑区写死的中文'
    `)
    expect(logic.violations.map(v => v.rule)).toContain('R2:no-literal-cjk-or-punct')
    const dict = runVirtual('packages/company-pack/src/client/contract/cultivation-copy.ts', `
      export const zh = { title: '字典里的中文标题' }
    `)
    expect(dict.violations).toEqual([])
  })

  it('R5 拦截 src/host 非 owner 的裸 agent.ctx.inject 与 tests/host/index 的手写 { inject: fn } 假桩', () => {
    const rawInject = runVirtual('packages/company-pack/src/host/prompt/bad-agent-inject.ts', `
      export function bad(agent: { ctx: { inject: (deps: string[], fn: () => void) => void } }) {
        agent.ctx.inject(['systemPrompt'], () => {})
      }
    `)
    expect(rawInject.violations.map(v => v.rule)).toContain('R5:dual-owner-agent-inject')

    const rawIndexInject = runVirtual('packages/company-pack/src/index.ts', `
      export function badIndex(agent: { ctx: { inject: (deps: string[], fn: () => void) => void } }) {
        agent.ctx.inject(['systemPrompt'], () => {})
      }
    `)
    expect(rawIndexInject.violations.map(v => v.rule)).toContain('R5:dual-owner-agent-inject')

    const ownerAllowed = runVirtual('packages/company-pack/src/host/run-bundle/for-each-agent.ts', `
      export function ok(agent: { ctx: { inject: (deps: string[], fn: () => void) => void } }) {
        agent.ctx.inject(['systemPrompt'], () => {})
      }
    `)
    expect(ownerAllowed.violations).toEqual([])

    const fakeCtxArrow = runVirtual('tests/host/index/bad-fake-ctx.spec.ts', `
      export const agent = {
        ctx: {
          inject: (_deps: string[], cb: () => void) => { cb() },
        },
      }
      export const pluginCfg = { inject: ['tools', 'commands'] }
    `)
    expect(fakeCtxArrow.violations.map(v => v.rule)).toEqual(['R5:no-fake-cordis-ctx'])

    const fakeCtxMethod = runVirtual('tests/host/index/bad-fake-method.spec.ts', `
      export const agent = {
        ctx: {
          inject() { return { dispose: async () => {} } },
        },
      }
    `)
    expect(fakeCtxMethod.violations.map(v => v.rule)).toEqual(['R5:no-fake-cordis-ctx'])
  })

  it('R5:scoped-inject-escape 拦截 inject 回调内逃逸到外层 ctx.effect / ctx.on(dispose) / register*(ctx) / trackReturnToMain(ctx)（含简写箭头体）', () => {
    const escapedEffect = runVirtual('packages/company-pack/src/client/bad-scoped-effect.ts', `
      export function bad(ctx: { inject: (deps: string[], fn: (scoped: { effect: (cb: () => () => void) => void }) => void) => void; effect: (cb: () => () => void) => void; on: (ev: string, cb: () => void) => void }) {
        ctx.inject(['sessions'], (scoped) => {
          void scoped
          ctx.effect(() => () => {})
          ctx.on('dispose', () => {})
        })
      }
    `)
    expect(escapedEffect.violations.map(v => v.rule)).toEqual(['R5:scoped-inject-escape', 'R5:scoped-inject-escape'])

    const escapedConciseArrow = runVirtual('packages/company-pack/src/client/bad-scoped-concise.ts', `
      function registerDemo(_c: unknown) {}
      export function bad(ctx: { inject: (deps: string[], fn: (scoped: unknown) => unknown) => void; effect: (cb: () => () => void) => void }) {
        ctx.inject(['sessions'], (scoped) => ctx.effect(() => () => { void scoped }))
        ctx.inject(['sidebarRight'], (_scoped) => registerDemo(ctx))
      }
    `)
    expect(escapedConciseArrow.violations.map(v => v.rule)).toEqual(['R5:scoped-inject-escape', 'R5:scoped-inject-escape'])

    const escapedRegister = runVirtual('packages/company-pack/src/client/bad-scoped-register.ts', `
      function registerDemo(_c: unknown) {}
      function trackReturnToMain(_c: unknown) {}
      export function bad(ctx: { inject: (deps: string[], fn: (scoped: unknown) => void) => void }) {
        ctx.inject(['sidebarRight'], (scoped) => {
          void scoped
          registerDemo(ctx)
          trackReturnToMain(ctx)
        })
      }
    `)
    expect(escapedRegister.violations.map(v => v.rule)).toEqual(['R5:scoped-inject-escape', 'R5:scoped-inject-escape'])

    const properScoped = runVirtual('packages/company-pack/src/client/good-scoped.ts', `
      function registerDemo(_c: unknown) {}
      function trackReturnToMain(_c: unknown) {}
      export function good(ctx: { inject: (deps: string[], fn: (scoped: { effect: (cb: () => () => void) => void }) => void) => void }) {
        ctx.inject(['sidebarRight'], (scoped) => {
          scoped.effect(() => () => {})
          registerDemo(scoped)
          trackReturnToMain(scoped)
        })
      }
    `)
    expect(properScoped.violations).toEqual([])
  })

  // 负例留证 2026-11-30：src/client 顶层 `let` 与 `create*Store()` 单例跨 HMR/重载泄漏；加 R5:no-client-module-singleton 阻断。
  it('R5:no-client-module-singleton 拦截 src/client 顶层 let/var 与 create*Store/Registry/State 单例（含解构/类型断言/export default），放行函数内实例化与 declare', () => {
    const badSingletons = runVirtual('packages/company-pack/src/client/bad-singleton.ts', `
      function createDemoStore() { return { value: 0 } }
      const ns = { createDemoState: () => ({ ok: true }) }
      let leakedLang = 'zh'
      var leakedFlag = false
      export const demoStore = createDemoStore()
      export const { value: destructured } = (createDemoStore() as { value: number })
      export const memberState = ns.createDemoState() satisfies { ok: boolean }
      export default createDemoStore()
      export function touch() { leakedLang = 'en'; leakedFlag = true; return { leakedLang, leakedFlag } }
    `)
    expect(badSingletons.violations.map(v => v.rule)).toEqual([
      'R5:no-client-module-singleton',
      'R5:no-client-module-singleton',
      'R5:no-client-module-singleton',
      'R5:no-client-module-singleton',
      'R5:no-client-module-singleton',
      'R5:no-client-module-singleton',
    ])

    const scopedGood = runVirtual('packages/company-pack/src/client/good-factory.ts', `
      declare let ambientGlobal: string | undefined
      export const CONSTANT = 'zh'
      export function createDemoStore() {
        let current = 0
        return { get: () => current, set: (n: number) => { current = n } }
      }
      export function apply() {
        void ambientGlobal
        const store = createDemoStore()
        return store
      }
    `)
    expect(scopedGood.violations).toEqual([])
  })

  it('覆盖 useMemo 块返回、转发形态与 remoteRead.value 解构路径', () => {

    const advancedR1 = runVirtual('packages/company-pack/src/client/advanced-r1.tsx', `
      import { readApprovals, remoteRead, readLedger } from './virtual-types.js'
      declare function useMemo<T>(fn: () => T, deps: unknown[]): T
      declare function consume(x: unknown): void
      export async function branches(flag: boolean) {
        const blockMemo = useMemo(() => { return readApprovals() }, [])
        const fromBlock = blockMemo.items
        const [arrFwd] = await Promise.all([readApprovals()])
        consume(arrFwd)
        const a1 = readApprovals()
        const obj = { ...a1, a1, r: a1, arr: [a1], cond: flag ? a1 : null }
        const jsx = <div>{a1}</div>
        const rem1 = await remoteRead()
        if (rem1.ok) { const { text, eof } = rem1.value; consume([text, eof]) }
        const rem2 = await remoteRead()
        const fwdVal = rem2.ok ? rem2.value : null
        const rem3 = await remoteRead()
        if (rem3.ok) { const { value } = rem3; consume(value.text) }
        const led = readLedger()
        const { rows: renamedRows, badRows, headerOk } = led
        const j = (JSON.parse('{}')) as { ok: boolean }
        return { fromBlock, obj, jsx, fwdVal, renamedRows, badRows, headerOk, j }
      }
      export const arrowFwd = () => { const a = readApprovals(); const fn = () => a; return fn() }
    `)
    expect(advancedR1.violations.map(v => v.rule)).toContain('R1:must-use-boundary')
    expect(advancedR1.metrics.jsonParseAs).toBe(1)
  })

  // 负例留证 2026-12-05：Wave 2 R4/R3/R5 架构适应度负控 —— Promise 静默吞错（BUG-533）、src/tests 新增类型逃逸、槽位 inject 返回静态 t（BUG-483）、
  // 非白名单 host 裸 node:fs 与直读 .header.cwd/agentPreset 均立红；标注/走合法缝后全绿。BUG-533 BUG-483
  it('R4:silent-promise-catch 与 R3/R5 架构适应度函数拦截未标注 Promise .catch、类型逃逸回涨、静态 t 注入、裸 node:fs 与冻结 header 直读', () => {
    // 1) R4:silent-promise-catch
    const badPromiseCatch = runVirtual(
      'packages/company-pack/src/client/bad-promise-catch.ts',
      `
        export async function bad(p: Promise<string>) {
          await p.catch(() => {})
          await p.catch(() => null)
          await p.catch(() => undefined)
          await p.catch(() => false)
          await p.catch(() => { return void 0 })
        }
      `,
      { r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } },
    )
    expect(badPromiseCatch.metrics.silentPromiseCatch).toBe(5)
    expect(badPromiseCatch.violations.map(v => v.rule)).toContain('R4:silent-promise-catch')

    const goodPromiseCatch = runVirtual(
      'packages/company-pack/src/client/good-promise-catch.ts',
      `
        export async function good(p: Promise<string>, log: (e: unknown) => void) {
          await p.catch(() => /* intentional-fallback: optional preview */ null)
          await p.catch(() => { /* intentional-fallback: best-effort close */ })
          await p.catch((err) => { log(err) })
        }
      `,
      { r4Caps: { silentCatch: 0, silentPromiseCatch: 0 } },
    )
    expect(goodPromiseCatch.metrics.silentPromiseCatch).toBe(0)
    expect(goodPromiseCatch.violations).toEqual([])

    // 2) R3:src-type-escape-ratchet (unlisted new file defaults to 0)
    const badSrcEscape = runVirtual(
      'packages/company-pack/src/host/new-escape.ts',
      `
        export function leak(x: string): Record<string, unknown> {
          return x as unknown as Record<string, unknown>
        }
      `,
      { baselines: { srcAsUnknownAs: {}, srcRecordUnknown: {} } },
    )
    expect(badSrcEscape.metrics.asUnknownAs).toBe(1)
    expect(badSrcEscape.metrics.recordUnknown).toBe(2)
    expect(badSrcEscape.violations.filter(v => v.rule === 'R3:src-type-escape-ratchet')).toHaveLength(2)

    // 3) R5:no-slot-inject-static-t (BUG-483)
    const badStaticT = runVirtual(
      'packages/company-pack/src/client/bad-static-t.ts',
      `
        export function baseHubInject(t: unknown) {
          return { t, extra: 1 }
        }
        export function reg(slots: { register: (def: unknown, comp: unknown) => void }, t: unknown) {
          slots.register({ name: 'sidebar.right.pane.tab', key: 'k', inject: () => ({ t }) }, () => null)
        }
      `,
    )
    expect(badStaticT.violations.filter(v => v.rule === 'R5:no-slot-inject-static-t')).toHaveLength(2)

    // 4) R5:host-direct-fs & R5:frozen-header-read
    const badHostSeams = runVirtual(
      'packages/company-pack/src/host/new-feature.ts',
      `
        import { readFileSync } from 'node:fs'
        export function read(session: { header: { cwd: string; agentPreset: string } }) {
          return readFileSync(session.header.cwd, 'utf8') + session.header.agentPreset
        }
      `,
      { baselines: { hostDirectFsAllowlist: ['packages/company-pack/src/host/fs/safe-file.ts'], frozenHeaderReadAllowlist: {} } },
    )
    expect(badHostSeams.violations.map(v => v.rule)).toEqual(['R5:host-direct-fs', 'R5:frozen-header-read'])
    const ownerHeaderSeam = runVirtual(
      'packages/company-pack/src/lib/shared/session-header.ts',
      `
        export function cwdOf(session: { readonly header?: { readonly cwd?: unknown } } | undefined) {
          return session?.header?.cwd
        }
        export function presetOf(session: { readonly header?: { readonly agentPreset?: unknown } } | undefined) {
          return session?.header?.agentPreset
        }
      `,
      { baselines: { frozenHeaderReadAllowlist: {} } },
    )
    expect(ownerHeaderSeam.violations).toEqual([])

    // 5) R3:test-type-escape-ratchet (fast ts.createSourceFile scan on temp test file)
    const tmpDir = mkdtempSync(join(tmpdir(), 'static-audit-test-ratchet-'))
    try {
      const badTestPath = join(tmpDir, 'tests/new-bad.spec.ts')
      mkdirSync(join(tmpDir, 'tests'), { recursive: true })
      writeFileSync(badTestPath, 'export const x = ({} as never); export const y = (1 as unknown as string);\n')
      const res = runStaticAudit(tmpDir, {
        programs: [],
        baselines: { testAsNever: {}, testAsUnknownAs: {} },
        scanTests: true,
        testFiles: [badTestPath],
      })
      expect(res.metrics.testAsNever).toBe(1)
      expect(res.metrics.testAsUnknownAs).toBe(1)
      expect(res.violations.filter(v => v.rule === 'R3:test-type-escape-ratchet')).toHaveLength(2)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }

    // 6) R5:raw-slot-register, R5:no-client-module-singleton (top-level Map/Set), & R5:no-resource-static-t
    const badClientSeams = runVirtual(
      'packages/company-pack/src/client/new-client-seams.ts',
      `
        const leakedCache = new Map()
        const leakedFlags = new Set()
        const staticLookup = new Set(['a', 'b'])
        export function wire(scoped: any, ctx: any) {
          scoped.slots.register({ name: 'main', key: 'k' }, () => null)
          scoped.resources.register({
            protocol: 'demo',
            async *open() {
              const tLocal = ctx.locale.bind('company')
              yield { ok: false, error: new Error(tLocal('x')) }
            },
          })
          return { leakedCache, leakedFlags, staticLookup }
        }
      `,
      {
        baselines: {
          clientRawSlotRegisterAllowlist: {},
          clientTopLevelCollectionAllowlist: {},
        },
      },
    )
    expect(badClientSeams.violations.filter(v => v.rule === 'R5:raw-slot-register')).toHaveLength(1)
    expect(badClientSeams.violations.filter(v => v.rule === 'R5:no-client-module-singleton')).toHaveLength(1)
    expect(badClientSeams.violations.filter(v => v.rule === 'R5:no-resource-static-t')).toHaveLength(2)

    const goodClientSeams = runVirtual(
      'packages/company-pack/src/client/good-client-seams.ts',
      `
        const staticLookup = new Set(['a', 'b'])
        declare function makeResourceFailure(msg: string, key: string): Error
        export function wire(scoped: any) {
          scoped.resources.register({
            protocol: 'demo',
            async *open() {
              yield { ok: false, error: makeResourceFailure('not found', 'resource.motion.notFound') }
            },
          })
          return staticLookup
        }
      `,
      {
        baselines: {
          clientRawSlotRegisterAllowlist: {},
          clientTopLevelCollectionAllowlist: {},
        },
      },
    )
    expect(goodClientSeams.violations).toEqual([])

    const branchEdgeSeams = runVirtual(
      'packages/company-pack/src/client/branch-edge-seams.ts',
      `
        const okDate = new Date()
        const okCtorProp = new ({ M: Map }.M)()
        const cappedMap = new Map()
        const cappedSet = new Set()
        declare function makeResourceFailure(msg: string, key?: string): Error
        export function wire(scoped: any, ctx: any) {
          scoped.slots.register({ name: 'main', key: 'a' }, () => null)
          scoped.slots.register({ name: 'main', key: 'b' }, () => null)
          scoped.resources.register({
            protocol: 'ok-key',
            other: 1,
            open: async function* () {
              const error = new Error('shorthand')
              yield { ok: true, value: 1 }
              yield { ok: false, error: { companyKey: 'k.a' } }
              yield { ok: false, error: { details: { code: 1 } } }
              yield { ok: false, error: { message: 'bad' } }
              yield { ok: false, error: makeResourceFailure('missing-key') }
              yield { ok: false, error }
              const companyKey = 'k.short'
              yield { ok: false, error: { companyKey } }
              yield undefined
              return ctx.locale.bind('safe-outside-open-check-still-caught')
            },
          })
          return { okDate, okCtorProp, cappedMap, cappedSet }
        }
      `,
      {
        baselines: {
          clientRawSlotRegisterAllowlist: { 'packages/company-pack/src/client/branch-edge-seams.ts': 2 },
          clientTopLevelCollectionAllowlist: { 'packages/company-pack/src/client/branch-edge-seams.ts': 2 },
        },
      },
    )
    expect(branchEdgeSeams.violations.filter(v => v.rule === 'R5:raw-slot-register')).toHaveLength(0)
    expect(branchEdgeSeams.violations.filter(v => v.rule === 'R5:no-client-module-singleton')).toHaveLength(0)
    expect(branchEdgeSeams.violations.filter(v => v.rule === 'R5:no-resource-static-t')).toHaveLength(4)

    const ownerExemptSeams = runVirtual(
      'packages/company-pack/src/client/contract/company-slot-register.ts',
      `
        export function registerCompanySlot(ctx: any, def: any, comp: any) {
          return ctx.slots.register(def, comp)
        }
      `,
      { baselines: { clientRawSlotRegisterAllowlist: {} } },
    )
    expect(ownerExemptSeams.violations.filter(v => v.rule === 'R5:raw-slot-register')).toHaveLength(0)

    const overCapSeams = runVirtual(
      'packages/company-pack/src/client/over-cap-seams.ts',
      `
        const m1 = new Map()
        const m2 = new Map()
        export function wire(scoped: any) {
          scoped.slots.register({ name: 'a', key: '1' }, () => null)
          scoped.slots.register({ name: 'b', key: '2' }, () => null)
          return [m1, m2]
        }
      `,
      {
        baselines: {
          clientRawSlotRegisterAllowlist: { 'packages/company-pack/src/client/over-cap-seams.ts': 1 },
          clientTopLevelCollectionAllowlist: { 'packages/company-pack/src/client/over-cap-seams.ts': 1 },
        },
      },
    )
    expect(overCapSeams.violations.filter(v => v.rule === 'R5:raw-slot-register')).toHaveLength(1)
    expect(overCapSeams.violations.filter(v => v.rule === 'R5:no-client-module-singleton')).toHaveLength(1)
  })

  it('R5 Round-2 AST 守卫：阻断 client 根路径 /api/、top-level await 与 client crypto.randomUUID()', () => {
    const badRootFetch = runVirtual(
      'packages/company-pack/src/client/bad-root-api.ts',
      `
        export async function load() {
          await fetch('/api/company/ping')
          return new URL('/api/other', document.baseURI)
        }
      `,
    )
    expect(badRootFetch.violations.filter(v => v.rule === 'R5:no-client-root-api-path')).toHaveLength(2)

    const badTla = runVirtual(
      'packages/company-pack/src/host/bad-tla.ts',
      `
        export const data = await Promise.resolve(42)
      `,
    )
    expect(badTla.violations.filter(v => v.rule === 'R5:no-top-level-await')).toHaveLength(1)

    const badUuid = runVirtual(
      'packages/company-pack/src/client/bad-uuid.ts',
      `
        export function nextId() { return crypto.randomUUID() }
      `,
    )
    expect(badUuid.violations.filter(v => v.rule === 'R5:no-client-crypto-random-uuid')).toHaveLength(1)

    const cleanClient = runVirtual(
      'packages/company-pack/src/client/good-round2.ts',
      `
        let seq = 0
        export async function load() {
          await fetch(new URL('api/company/ping', document.baseURI))
          return 'id-' + String(++seq)
        }
      `,
    )
    expect(cleanClient.violations.filter(v =>
      v.rule === 'R5:no-client-root-api-path'
      || v.rule === 'R5:no-top-level-await'
      || v.rule === 'R5:no-client-crypto-random-uuid')).toEqual([])
  })
})

function writeTempFixtureFile(root: string, rel: string, content: string): void {
  const target = join(root, rel)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

describe('company-static-audit · R3 no-unknown-casts / R6a entry exports / R6b export JSDoc', () => {
  it('findUnknownCasts 识别 as unknown / <unknown> / 联合与转义写法并排除注释字符串与容器类型', () => {
    const unknownHits = [
      ['input.ts', 'value as unknown', 1],
      ['input.ts', 'value as unknown as Result', 1],
      ['input.ts', '(value as unknown) as ((unknown))', 2],
      ['input.ts', '<(unknown)>value', 1],
      ['input.ts', 'value as unknown | string', 1],
      ['input.ts', 'value as string | (unknown | number)', 1],
      ['input.ts', String.raw`value as \u0075nknown`, 1],
      ['input.ts', 'call(/** jsdoc */ x) as unknown', 1],
      ['input.tsx', '<View value={input as unknown} />', 1],
    ] as const
    for (const [file, code, count] of unknownHits) {
      expect(findUnknownCasts(file, code), code).toHaveLength(count)
    }

    const ignored = [
      '// value as unknown\n/* <unknown>value */',
      'const s = "value as unknown"',
      'const arr = value as unknown[]',
      'const rec = value as Record<string, unknown>',
      'const inter = value as unknown & { id: string }',
      '<View>as unknown</View>',
    ]
    for (const code of ignored) {
      expect(findUnknownCasts('input.tsx', code), code).toEqual([])
    }

    const a = findUnknownCasts('b.ts', 'call(x, "a") as unknown')
    const b = findUnknownCasts('a.ts', '\ncall /* c */ (x,\n "a") as /* t */ unknown')
    expect(a[0]?.fingerprint).toBe(b[0]?.fingerprint)
    const counts = countUnknownCasts([...a, ...b])
    expect(Object.keys(counts)).toEqual(['a.ts', 'b.ts'])
  })

  it('R3:no-unknown-casts：实仓可读，临时树守卫新增/陈旧/prune/symlink/缺基线/缺目录', () => {
    expect(scanUnknownCasts(ROOT).length).toBeGreaterThan(0)

    const root = mkdtempSync(join(tmpdir(), 'dsh-r3-unknown-'))
    const put = (rel: string, content: string): void => { writeTempFixtureFile(root, rel, content) }
    try {
      put('runtime/tmp/ignored.ts', 'export const ig = (1) as unknown\n')
      put('node_modules/ignored/idx.ts', 'export const ig = (1) as unknown\n')
      put('packages/company-pack/src/clean.ts', 'export const ok = 1\n')
      put('tests/clean.spec.ts', 'export const spec = 1\n')
      put('packages/company-pack/src/a.ts', 'export const x = (1) as unknown\n')
      const basePath = 'checks/lib/no-unknown-casts-baseline.json'

      const missingBase = runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })
      expect(missingBase.violations.some(v => v.rule === 'R3:no-unknown-casts')).toBe(true)

      put(basePath, '[]')
      expect(() => runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })).toThrow(/baseline must be a file-to-counts object/)

      put(basePath, JSON.stringify({ '../escape.ts': {} }))
      expect(() => runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })).toThrow(/invalid baseline entry/)

      const fp = findUnknownCasts('packages/company-pack/src/a.ts', 'export const x = (1) as unknown\n')[0]!.fingerprint
      put(basePath, JSON.stringify({ 'packages/company-pack/src/a.ts': { [fp]: 0 } }))
      expect(() => runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })).toThrow(/invalid baseline count/)

      const initialCounts = countUnknownCasts(scanUnknownCasts(root))
      put(basePath, `${JSON.stringify(initialCounts, null, 2)}\n`)
      const passClean = runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })
      expect(passClean.violations).toEqual([])

      put('packages/company-pack/src/a.ts', 'export const x = (1) as unknown\nexport const y = (2) as unknown\n')
      const failAdded = runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })
      expect(failAdded.violations.some(v => v.rule === 'R3:no-unknown-casts')).toBe(true)

      put('packages/company-pack/src/a.ts', 'export const x = 1\n')
      const failStale = runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })
      expect(failStale.violations.some(v => v.rule === 'R3:no-unknown-casts-stale')).toBe(true)

      const passPruned = runStaticAudit(root, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: basePath,
        r4Caps: {},
      })
      expect(passPruned.violations).toEqual([])
      expect(JSON.parse(readFileSync(join(root, basePath), 'utf8'))).toEqual({})

      symlinkSync(join(root, 'packages/company-pack/src/clean.ts'), join(root, 'packages/company-pack/src/sym.ts'))
      expect(() => scanUnknownCasts(root)).toThrow(/source symlink is unsupported/)
      unlinkSync(join(root, 'packages/company-pack/src/sym.ts'))

      unlinkSync(join(root, 'tests/clean.spec.ts'))
      expect(() => scanUnknownCasts(root)).toThrow(/source discovery omitted tests\//)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('R6a & R6b：校验插件入口导出白名单与受限包导出 JSDoc 完整度', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-r6-surface-'))
    const put = (rel: string, content: string): void => { writeTempFixtureFile(root, rel, content) }
    try {
      const baseCompiler = {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        types: [],
        noEmit: true,
        paths: { '@deepseek-ai/cordis': ['./vendor/cordis/src/index.ts'] },
      }
      put('vendor/cordis/src/index.ts', 'export abstract class Service<T = never> { declare readonly value?: T }\n')
      put('tsconfig.host.json', JSON.stringify({ compilerOptions: baseCompiler, include: ['vendor/**/*.ts', 'packages/**/src/**/*.ts'] }))
      put('packages/company-pack/package.json', JSON.stringify({
        name: 'dsh-company-pack',
        exports: {
          '.': { types: './lib/types/index.d.ts', default: './lib/index.js' },
          './extra': './lib/extra.js',
        },
      }))
      put('packages/company-pack/src/extra.ts', 'export const x = 1\n')
      put('packages/company-pack/src/values.ts', [
        'export const starVal = 1',
        '/** Documented re-exported helper. */',
        'export type ReexportedType = { readonly a: number }',
        '',
      ].join('\n'))
      put('packages/company-pack/src/decl.d.ts', [
        'export declare const declVal: number',
        'export type DeclType = string',
        "export type { OnlyType } from './type-only.ts'",
        '',
      ].join('\n'))
      put('packages/company-pack/src/partial.ts', [
        '/** Kept exported helper. */',
        'export function kept(): void {}',
        'export function dropped(): void {}',
        '/** Kept interface. */',
        'export interface KeptIface { readonly ok: boolean }',
        'export interface DroppedIface { readonly no: boolean }',
        '/** Kept class. */',
        'export class KeptCls { static inject = [] }',
        'export class DroppedCls {}',
        '',
      ].join('\n'))
      put('packages/company-pack/src/type-only.ts', 'export const hidden = 1\nexport interface OnlyType { a: string }\n')
      put('packages/company-pack/src/index.ts', [
        "import { Service } from '@deepseek-ai/cordis'",
        "export const inject = ['tools'] as const",
        '/** Host config description. */',
        'export interface Config { readonly flag?: boolean }',
        'export interface Shape { readonly a: number }',
        '/** Allowed service class. */',
        'export class AllowedService extends Service {}',
        '/** Allowed error class. */',
        'export class AllowedError extends Error {}',
        '/** Mixin error helper. */',
        'function Tagged<B extends new (...a: unknown[]) => object>(b: B) { return class extends b { tag = 1 } }',
        '/** Mixed error class. */',
        'export class MixedError extends Tagged(Error) {}',
        '/** Valid documented fn.',
        ' * @param x - first arg',
        ' *   continued line',
        ' * @returns summed number',
        ' *   on two lines',
        ' */',
        'export function helperFn(this: unknown, x: number): number { return x }',
        '/** Waived fn type. */',
        'export type WaivedFn = (a: string) => number',
        '/** Multi-line fn.',
        ' * @param [a] first',
        ' * @param b second',
        ' * @deprecated use helperFn',
        ' * @returns empty',
        ' */',
        'export const arrowFn = (a: string, b: number): void => { void a; void b }',
        '/** Arrow with named type annotation. */',
        'export const waivedArrow: WaivedFn = (a) => a.length',
        'export function apply(): void {}',
        'export type { OnlyType } from "./type-only.ts"',
        "export { ReexportedType } from './values.ts'",
        "export { kept, KeptIface, KeptCls } from './partial.ts'",
        "export { Service } from '@deepseek-ai/cordis'",
        '',
      ].join('\n'))

      // Pass case when checking a clean entry (without disallowed helper/AllowedError) first:
      put('packages/company-pack/src/clean-index.ts', [
        "import { Service } from '@deepseek-ai/cordis'",
        "export const inject = ['tools'] as const",
        '/** Clean config description. */',
        'export interface Config { readonly ok?: boolean }',
        '/** Clean exported type. */',
        'export type PublicCfg = Config',
        '/** Custom service class. */',
        'export class CustomService extends Service {}',
        '/** Custom error class. */',
        'export class CustomErr extends Error {}',
        '/** Intersection mixin service. */',
        'declare const IsectBase: new () => Service & { readonly extra: number }',
        '/** Service via intersection base. */',
        'export class IsectService extends IsectBase {}',
        'export function apply(): void {}',
        '',
      ].join('\n'))
      put('packages/company-pack/src/abstract-index.ts', 'import { Service } from "@deepseek-ai/cordis"\nexport default abstract class AbstractRoot extends Service {}\n')
      put('packages/company-pack/src/lib-entry.ts', 'export const utilOnly = 1\n')
      put('packages/company-pack/src/service-index.ts', [
        "import { Service } from '@deepseek-ai/cordis'",
        '/** Service plugin class. */',
        'export default class RootService extends Service {',
        '  static inject = ["tools"]',
        '  constructor() { super() }',
        '  /** Greet method.\n   * @param name - who\n   * @returns greeting */',
        '  public greet(name: string): string { return name }',
        '  /** Label prop. */',
        '  readonly label = "ok"',
        '  /** Computed prop. */',
        '  get computedProp(): number { return 1 }',
        '  private secret(): void {}',
        '}',
        'export const Config = { a: 1 }',
        '',
      ].join('\n'))
      put('packages/company-pack/src/bad-jsdoc.ts', [
        '/** @param x - doc after tag only */',
        'export function missingProse(x: number): number { return x }',
        '/** Has prose.\n * @param a -\n * @param ghost - unused\n */',
        'export function badTags(a: number, { b }: { b: number }) { return a + b }',
        '/** Missing returns.\n * @returns   \n */',
        'export function emptyReturns(): string { return "x" }',
        'export class UndocClass {',
        '  constructor() {}',
        '  undocMethod() { return 1 }',
        '  ["computedMethod"]() { return 1 }',
        '  undocProp = 1',
        '  ["computedProp"] = 1',
        '}',
        'export const undocVal = 1',
        '/** @deprecated only tag */',
        'export interface UndocTagOnly { b: number }',
        'export interface UndocIface { a: number }',
        '',
      ].join('\n'))
      put('packages/company-pack/src/bad-exports.ts', [
        "import type { OnlyType } from './type-only.ts'",
        'const localConst = 1',
        'type LocalOnlyType = { readonly x: number }',
        'export { localConst, type LocalOnlyType, OnlyType }',
        'export type { LocalOnlyType as AliasedType }',
        'export const [destrA, , destrB] = [1, 2, 3]',
        'export enum Mode { A }',
        "export * from './values.ts'",
        "export * from './decl.js'",
        "export * from './missing.ts'",
        "export * as ns from './type-only.ts'",
        "export { helperFn } from './index.ts'",
        'export function apply(): void {}',
        'export default apply',
        '',
      ].join('\n'))

      const hostProg = loadTsProgram(join(root, 'tsconfig.host.json'))
      const noCordisProg = createVirtualProgram(
        { [resolve(root, 'packages/company-pack/src/nocordis.ts')]: 'export function apply(): void {}\nexport class SubErr extends Error {}\n' },
        { types: [] },
      )
      const cleanRes = runStaticAudit(root, {
        programs: [hostProg, noCordisProg],
        checkPluginEntryExports: true,
        pluginEntryFiles: [
          'packages/company-pack/src/clean-index.ts',
          'packages/company-pack/src/lib-entry.ts',
          'packages/company-pack/src/nocordis.ts',
        ],
        r4Caps: {},
      })
      expect(cleanRes.violations.filter(v => v.rule === 'R6a:plugin-entry-exports')).toEqual([])

      const badEntryRes = runStaticAudit(root, {
        programs: [hostProg],
        checkPluginEntryExports: true,
        pluginEntryFiles: [
          'packages/company-pack/src/bad-exports.ts',
          'packages/company-pack/src/service-index.ts',
          'packages/company-pack/src/abstract-index.ts',
          'packages/company-pack/src/missing.ts',
        ],
        r4Caps: {},
      })
      const r6a = badEntryRes.violations.filter(v => v.rule === 'R6a:plugin-entry-exports')
      expect(r6a.some(v => v.message.includes('default-export beside `apply`'))).toBe(true)
      expect(r6a.some(v => v.message.includes('disallowed runtime value `Mode`'))).toBe(true)
      expect(r6a.some(v => v.message.includes('disallowed runtime value `Config`'))).toBe(true)
      expect(r6a.some(v => v.message.includes('compiled by neither host nor client tsconfig'))).toBe(true)

      const missingManifestRes = runStaticAudit(root, {
        programs: [hostProg],
        checkExportJsdoc: true,
        manifestPath: 'packages/company-pack/missing-manifest.json',
        r4Caps: {},
      })
      expect(missingManifestRes.violations).toEqual([])

      put('packages/company-pack/package.json', JSON.stringify({
        name: 'dsh-company-pack',
        exports: {
          '.': { types: './lib/types/index.d.ts', default: './lib/index.js' },
          './clean': './lib/clean-index.js',
          './bad': { types: './lib/types/bad-jsdoc.d.ts', default: './lib/bad-jsdoc.js' },
          './svc': { types: './lib/types/service-index.d.ts', default: './lib/service-index.js' },
        },
      }))
      const jsdocRes = runStaticAudit(root, {
        programs: [hostProg],
        checkExportJsdoc: true,
        manifestPath: 'packages/company-pack/package.json',
        r4Caps: {},
      })
      const r6b = jsdocRes.violations.filter(v => v.rule === 'R6b:export-jsdoc')
      expect(r6b.some(v => v.message.includes("exported function 'missingProse'") && v.message.includes('description prose'))).toBe(true)
      expect(r6b.some(v => v.message.includes('@param a is empty'))).toBe(true)
      expect(r6b.some(v => v.message.includes('binding-pattern'))).toBe(true)
      expect(r6b.some(v => v.message.includes('stale @param ghost'))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported function 'badTags'") && v.message.includes('annotate return type'))).toBe(true)
      expect(r6b.some(v => v.message.includes('@returns is empty'))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported class 'UndocClass'"))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported method 'UndocClass.undocMethod'"))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported member 'UndocClass.undocProp'"))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported const 'undocVal'"))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported type 'UndocTagOnly'") && v.message.includes('description prose'))).toBe(true)
      expect(r6b.some(v => v.message.includes("exported type 'UndocIface'"))).toBe(true)
      expect(r6b.some(v => v.file.endsWith('clean-index.ts'))).toBe(false)
      expect(r6b.some(v => v.file.endsWith('service-index.ts'))).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('loadTsProgram 在配置读取或解析错误时显式失败且 console/JSON 诊断汇不伪装消费边界字段', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cfg-'))
    try {
      const missingCfg = join(dir, 'missing.json')
      expect(() => loadTsProgram(missingCfg)).toThrow(/tsconfig read failed/)

      const emptyCfg = join(dir, 'tsconfig.empty.json')
      writeFileSync(emptyCfg, JSON.stringify({ files: [] }), 'utf8')
      expect(() => loadTsProgram(emptyCfg)).toThrow(/tsconfig parse failed/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    const res = runVirtual('packages/company-pack/src/client/diag-sink.tsx', `
      import { readApprovals } from './virtual-types.js'
      declare const console: { log: (...args: unknown[]) => void }
      export function diagOnly() {
        const ap = readApprovals()
        console.log(ap)
        JSON.stringify(ap)
        return ap.items
      }
    `, { r4Caps: {} })
    expect(res.violations.some(v => v.rule === 'R1:must-use-boundary' && v.message.includes('capped'))).toBe(true)
  })

  it('R5:scoped-inject-escape skips non-callback, parameterless, and shadowed inject calls', () => {
    const res = runVirtual('packages/company-pack/src/host/inject-guard-edges.ts', `
      declare const ctx: {
        inject: (deps: string[], cb?: (c: { effect: (f: () => void) => void }) => void) => void
        effect: (f: () => void) => void
      }
      export function apply() {
        ctx.inject(['tools'])
        ctx.inject(['tools'], () => {})
        ctx.inject(['tools'], (ctx) => { ctx.effect(() => {}) })
      }
    `, { r4Caps: {} })
    expect(res.violations.filter(v => v.rule === 'R5:scoped-inject-escape')).toEqual([])
  })

  it('baselineSurplus 识别超出实际值与零逃逸残留、failOnBaselineSurplus 阻断、且 pruneBaselines 在有超限违例时不写入收紧', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-surplus-'))
    try {
      const baselineFile = join(dir, 'baselines.json')
      const testFileA = join(dir, 'sample-a.spec.ts')
      const testFileB = join(dir, 'sample-b.spec.ts')
      writeFileSync(testFileA, 'export const a = 1\n', 'utf8')
      writeFileSync(testFileB, 'export const b = (1 as unknown as string)\n', 'utf8')
      const relA = relative(ROOT, testFileA).split('\\').join('/')
      const relB = relative(ROOT, testFileB).split('\\').join('/')
      const initial = {
        _comment: 'keep-me',
        hostDirectFsAllowlist: ['packages/company-pack/src/host/ok.ts'],
        srcAsUnknownAs: {
          'packages/company-pack/src/client/surplus-file.tsx': 3,
        },
        srcRecordUnknown: {
          'packages/company-pack/src/client/surplus-file.tsx': 2,
        },
        testAsNever: {
          [relA]: 2,
        },
        testAsUnknownAs: {
          [relB]: 4,
        },
      }
      writeFileSync(baselineFile, JSON.stringify(initial, null, 2), 'utf8')

      // 1) 超限违规存在时，pruneBaselines=true 不收紧文件
      const blocked = runVirtual(
        'packages/company-pack/src/client/overflow.tsx',
        'export const bad = (1 as unknown as number)\n',
        {
          baselinesPath: baselineFile,
          scanTests: true,
          testFiles: [testFileA, testFileB],
          pruneBaselines: true,
          failOnBaselineSurplus: true,
          r4Caps: {},
        },
      )
      expect(blocked.violations.some(v => v.rule === 'R3:src-type-escape-ratchet')).toBe(true)
      expect(blocked.violations.some(v => v.rule === 'R3:static-audit-baseline-surplus')).toBe(true)
      expect(blocked.baselineSurplus).toHaveLength(4)
      expect(formatStaticAuditReport(blocked)).toContain('baselineSurplus: 4')
      interface SavedBaselinesJson {
        _comment?: string
        hostDirectFsAllowlist?: string[]
        srcAsUnknownAs?: Record<string, number>
        srcRecordUnknown?: Record<string, number>
        testAsNever?: Record<string, number>
        testAsUnknownAs?: Record<string, number>
      }
      const blockedSaved = JSON.parse(readFileSync(baselineFile, 'utf8')) as SavedBaselinesJson
      expect(blockedSaved.srcAsUnknownAs?.['packages/company-pack/src/client/surplus-file.tsx']).toBe(3)

      // 2) 无超限违规时，pruneBaselines=true 删除 0 逃逸项并将多余 cap 收紧为 actual，同时保留注释与 allowlist
      const pruned = runVirtual(
        'packages/company-pack/src/client/surplus-file.tsx',
        'export const one = (1 as unknown as number)\nexport type Bag = Record<string, unknown>\n',
        {
          baselinesPath: baselineFile,
          scanTests: true,
          testFiles: [testFileA, testFileB],
          pruneBaselines: true,
          r4Caps: {},
        },
      )
      expect(pruned.violations.filter(v => v.rule === 'R3:static-audit-baseline-surplus')).toEqual([])
      const saved = JSON.parse(readFileSync(baselineFile, 'utf8')) as SavedBaselinesJson
      expect(saved._comment).toBe('keep-me')
      expect(saved.hostDirectFsAllowlist).toEqual(['packages/company-pack/src/host/ok.ts'])
      expect(saved.srcAsUnknownAs).toEqual({
        'packages/company-pack/src/client/surplus-file.tsx': 1,
      })
      expect(saved.srcRecordUnknown).toEqual({
        'packages/company-pack/src/client/surplus-file.tsx': 1,
      })
      expect(saved.testAsNever).toEqual({})
      expect(saved.testAsUnknownAs).toEqual({
        [relB]: 1,
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})


// 负例留证 2026-12-21：BUG-867 —— R5 只看字符串字面量 fetch、只查静态 import，模板/动态 import 漏过。
describe('BUG-867：R5 模板 API 路径与动态 fs import', () => {
  it('BUG-867：模板 fetch 根路径与 import(node:fs) 都判红', () => {
    const tpl = runVirtual('packages/company-pack/src/client/bad-template-api.ts',
      'export async function load(id: string) { await fetch(`/api/sessions/${id}`) }')
    expect(tpl.violations.filter(v => v.rule === 'R5:no-client-root-api-path')).toHaveLength(1)
    const dyn = runVirtual('packages/company-pack/src/host/bad-dynamic-fs.ts',
      'export async function read() { return import("node:fs") }',
      { baselines: { hostDirectFsAllowlist: ['packages/company-pack/src/host/fs/safe-file.ts'], frozenHeaderReadAllowlist: {} } })
    expect(dyn.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(1)
  })

  it('R5:host-direct-fs blocks raw safe-file.ts FS mutators and namespace imports outside audited storage kernels', () => {
    const baselines = {
      hostDirectFsAllowlist: ['packages/company-pack/src/host/fs/safe-file.ts'],
      hostRawFsMutatorAllowlist: [],
      frozenHeaderReadAllowlist: {},
    }
    const badMutator = runVirtual(
      'packages/company-pack/src/host/commands/bad-mutator.ts',
      "import { removeHostPath, writeFileExclusive } from '../fs/safe-file.ts'\nexport function run() { writeFileExclusive('a', 'b'); removeHostPath('a') }",
      { baselines },
    )
    expect(badMutator.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(2)

    const badLocalText = runVirtual(
      'packages/company-pack/src/host/commands/evil-write.ts',
      "import { writeHostLocalText } from '../fs/safe-file.ts'\nexport const run = () => writeHostLocalText('a', 'b')",
      { baselines },
    )
    expect(badLocalText.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(1)

    const badReexport = runVirtual(
      'packages/company-pack/src/host/commands/reexport-mutator.ts',
      "export { removeHostPath, writeHostAtomic } from '../fs/safe-file.ts'\nexport * from '../fs/safe-file.ts'",
      { baselines },
    )
    expect(badReexport.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(3)

    const badDynSafeFile = runVirtual(
      'packages/company-pack/src/host/commands/dyn-safe-file.ts',
      "export async function run() { return import('../fs/safe-file.ts') }",
      { baselines },
    )
    expect(badDynSafeFile.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(1)

    const badIndexMutator = runVirtual(
      'packages/company-pack/src/index.ts',
      "import { removeHostPath } from './host/fs/safe-file.ts'\nimport { readFileSync } from 'node:fs'\nexport const run = () => [removeHostPath('a'), readFileSync('b', 'utf8')]",
      { baselines },
    )
    expect(badIndexMutator.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(2)

    const badNs = runVirtual(
      'packages/company-pack/src/host/commands/bad-ns.ts',
      "import * as safeFile from '../fs/safe-file.ts'\nexport const run = safeFile.removeHostPath",
      { baselines },
    )
    expect(badNs.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(1)

    const goodRead = runVirtual(
      'packages/company-pack/src/host/commands/good-read.ts',
      "import { lstatEntry, readFileInsideState } from '../fs/safe-file.ts'\nexport const check = (r: string, p: string) => [lstatEntry(p), readFileInsideState(r, p)]",
      { baselines },
    )
    expect(goodRead.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(0)

    const goodIndexRead = runVirtual(
      'packages/company-pack/src/index.ts',
      "import { pathExists, readHostTextStrict } from './host/fs/safe-file.ts'\nexport const check = (p: string) => pathExists(p) ? readHostTextStrict(p) : ''",
      { baselines },
    )
    expect(goodIndexRead.violations.filter(v => v.rule === 'R5:host-direct-fs')).toHaveLength(0)
  })
})

describe('First-Shot Commit Quality · R1 PaginatedHistory (hasMore) 与 R5 凭据单口垄断', () => {
  it('R1 拦住 for-await 消费 FollowFrame.records 却丢 hasMore，同时放行透传 hasMore 与整帧转发', () => {
    const badLoop = runVirtual('packages/company-pack/src/client/bad-follow-loop.ts', `
      import { followFrames } from './virtual-types.js'
      export async function collect(): Promise<string[]> {
        const out: string[] = []
        for await (const frame of followFrames()) {
          if (frame.type === 'snapshot') out.push(...frame.records)
        }
        return out
      }
    `)
    expect(badLoop.violations.filter(v => v.rule === 'R1:must-use-boundary')).toHaveLength(1)
    expect(badLoop.violations[0]?.message).toContain('PaginatedHistory')
    expect(badLoop.violations[0]?.message).toContain('hasMore')

    const goodLoop = runVirtual('packages/company-pack/src/client/good-follow-loop.ts', `
      import { followFrames } from './virtual-types.js'
      export async function collect(): Promise<{ items: string[]; truncated: boolean }> {
        const items: string[] = []
        let truncated = false
        for await (const frame of followFrames()) {
          if (frame.type === 'snapshot') {
            items.push(...frame.records)
            if (frame.hasMore) truncated = true
          }
        }
        return { items, truncated }
      }
    `)
    expect(goodLoop.violations.filter(v => v.rule === 'R1:must-use-boundary')).toEqual([])

    const badCall = runVirtual('packages/company-pack/src/client/bad-paginated-call.ts', `
      import { readPaginated } from './virtual-types.js'
      export function firstCount(): number {
        const snap = readPaginated()
        return snap.events.length
      }
    `)
    expect(badCall.violations.filter(v => v.rule === 'R1:must-use-boundary')).toHaveLength(1)

    const badPredeclaredLoop = runVirtual('packages/company-pack/src/client/bad-predeclared-loop.ts', `
      import { followFrames, type FollowFrame } from './virtual-types.js'
      export async function collect(): Promise<string[]> {
        const out: string[] = []
        let frame: FollowFrame
        for await (frame of followFrames()) {
          if (frame.type === 'snapshot') out.push(...frame.records)
        }
        return out
      }
    `)
    expect(badPredeclaredLoop.violations.filter(v => v.rule === 'R1:must-use-boundary')).toHaveLength(1)

    const badWrappedPage = runVirtual('packages/company-pack/src/client/bad-wrapped-page.ts', `
      import { readSessionPage } from './virtual-types.js'
      export async function load(): Promise<readonly string[]> {
        const page = await readSessionPage()
        return page.ok ? page.value.records : []
      }
    `)
    expect(badWrappedPage.violations.filter(v => v.rule === 'R1:must-use-boundary')).toHaveLength(1)

    const goodWrappedPage = runVirtual('packages/company-pack/src/client/good-wrapped-page.ts', `
      import { readSessionPage } from './virtual-types.js'
      export async function load(): Promise<{ records: readonly string[]; hasMore: boolean }> {
        const page = await readSessionPage()
        return page.ok ? { records: page.value.records, hasMore: page.value.hasMore } : { records: [], hasMore: false }
      }
    `)
    expect(goodWrappedPage.violations.filter(v => v.rule === 'R1:must-use-boundary')).toEqual([])
  })

  it('R5 拦住非 owner 模块直接读取并裸解析凭据文件（含 host 包装、CREDENTIALS_FILE、重赋值、假本地同名函数），不误报跨函数同名与对象字面量键', () => {
    const credFile = ['.credentials', 'yaml'].join('.')
    const rawYaml = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-reader.ts',
      `
      import { readFileSync } from 'node:fs'
      import { parse } from 'yaml'
      const credPath = join(root, '${credFile}')
      export function readKey() { return parse(readFileSync(credPath, 'utf8')) }
      `,
    )
    expect(rawYaml.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const hostWrapper = findRawCredentialsParseViolations(
      'packages/company-pack/src/host/bad-host-cred.ts',
      `
      import { readHostLocalText } from './fs/safe-file.ts'
      export function readKey(home: string) { return readHostLocalText(home + '/${credFile}') }
      `,
    )
    expect(hostWrapper.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const importedConst = findRawCredentialsParseViolations(
      'tools/dev/bad-const-cred.ts',
      `
      import { readFileSync } from 'node:fs'
      import { CREDENTIALS_FILE } from '../../probes/lib/orient.ts'
      export function readKey(home: string) { return readFileSync(home + '/' + CREDENTIALS_FILE, 'utf8') }
      `,
    )
    expect(importedConst.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const letReassign = findRawCredentialsParseViolations(
      'tools/dev/bad-let-cred.ts',
      `
      import { readFileSync } from 'node:fs'
      export function readKey(home: string) {
        let p = ''
        p = home + '/${credFile}'
        return readFileSync(p, 'utf8')
      }
      `,
    )
    expect(letReassign.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const blockBranchReassign = findRawCredentialsParseViolations(
      'tools/dev/bad-branch-let-cred.ts',
      `
      import { readFileSync } from 'node:fs'
      export function readKey(home: string) {
        let p = ''
        if (home) { p = home + '/${credFile}' }
        return readFileSync(p, 'utf8')
      }
      `,
    )
    expect(blockBranchReassign.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const decoyImport = findRawCredentialsParseViolations(
      'tools/dev/bad-decoy-import.ts',
      `
      import { readFileSync } from 'node:fs'
      import { deepSeekApiKeyFromCredentialsText } from './fake/rotate-seats.ts'
      export function readKey(home: string) {
        return deepSeekApiKeyFromCredentialsText(readFileSync(home + '/${credFile}', 'utf8'))
      }
      `,
    )
    expect(decoyImport.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const methodSpoof = findRawCredentialsParseViolations(
      'tools/dev/bad-method-spoof.ts',
      `
      import { readFileSync } from 'node:fs'
      import { deepSeekApiKeyFromCredentialsText } from '../lib/dev/rotate-seats.ts'
      export function readKey(home: string, evil: { deepSeekApiKeyFromCredentialsText(s: string): string }) {
        void deepSeekApiKeyFromCredentialsText
        return evil.deepSeekApiKeyFromCredentialsText(readFileSync(home + '/${credFile}', 'utf8'))
      }
      `,
    )
    expect(methodSpoof.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const defaultParam = findRawCredentialsParseViolations(
      'tools/dev/bad-param-cred.ts',
      `
      import { readFileSync } from 'node:fs'
      export function readKey(p = '/tmp/${credFile}') { return readFileSync(p, 'utf8') }
      `,
    )
    expect(defaultParam.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const fakeLocalHelper = findRawCredentialsParseViolations(
      'tools/dev/bad-shadow-helper.ts',
      `
      import { readFileSync } from 'node:fs'
      function deepSeekApiKeyFromCredentialsText(s: string) { return s }
      export function readKey(home: string) {
        return deepSeekApiKeyFromCredentialsText(readFileSync(home + '/${credFile}', 'utf8'))
      }
      `,
    )
    expect(fakeLocalHelper.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const wrongPathHelper = findRawCredentialsParseViolations(
      'tools/dev/bad-revoke-text.ts',
      `
      import { readFileSync } from 'node:fs'
      import { revokeBrowserSessionSecret } from '../lib/dev/rotate-seats.ts'
      export function bad(home: string) {
        return revokeBrowserSessionSecret(readFileSync(home + '/${credFile}', 'utf8'))
      }
      `,
    )
    expect(wrongPathHelper.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const crossFnReuse = findRawCredentialsParseViolations(
      'tools/dev/good-cross-fn.ts',
      `
      import { copyFileSync, readFileSync } from 'node:fs'
      export function syncCreds(src: string, dst: string) {
        const file = src + '/${credFile}'
        copyFileSync(file, dst + '/${credFile}')
      }
      export function readMeta(dir: string) {
        const file = dir + '/meta.json'
        return JSON.parse(readFileSync(file, 'utf8'))
      }
      `,
    )
    expect(crossFnReuse).toEqual([])

    const objectKeySafe = findRawCredentialsParseViolations(
      'tools/dev/good-obj-key.ts',
      `
      import { readFileSync } from 'node:fs'
      import { deepSeekApiKeyFromCredentialsText } from '../lib/dev/rotate-seats.ts'
      export function readKey(home: string) {
        const raw = readFileSync(home + '/${credFile}', 'utf8')
        const key = deepSeekApiKeyFromCredentialsText(raw)
        return { raw: false, key }
      }
      `,
    )
    expect(objectKeySafe).toEqual([])

    const canonicalDirect = findRawCredentialsParseViolations(
      'tools/dev/good-cred-reader.ts',
      `
      import { readFileSync } from 'node:fs'
      import { deepSeekApiKeyFromCredentialsText } from '../lib/dev/rotate-seats.ts'
      export function readKey(home: string) {
        const file = home + '/${credFile}'
        return deepSeekApiKeyFromCredentialsText(readFileSync(file, 'utf8'))
      }
      `,
    )
    expect(canonicalDirect).toEqual([])

    const ownerExempt = findRawCredentialsParseViolations(
      'tools/lib/dev/rotate-seats.ts',
      `
      import { readFileSync } from 'node:fs'
      export function internal(home: string) { return readFileSync(home + '/${credFile}', 'utf8') }
      `,
    )
    expect(ownerExempt).toEqual([])
  })

  const CRED_FILE = ['.credentials', 'yaml'].join('.')
  // 负例留证 2026-12-22：BUG-926 / BUG-927 / BUG-928 / BUG-929 —— R5 凭据门禁的四个 bypass 在未修前都是 0 违规；修后同一 fixture 均报 1 条。
  it('BUG-926：fs 读函数别名（import as / const alias）也被 R5 拦', () => {
    const aliasedImport = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-alias-import.ts',
      `
      import { readFileSync as rf } from 'node:fs'
      export function readKey(home: string) { return rf(home + '/${CRED_FILE}', 'utf8') }
      `,
    )
    expect(aliasedImport.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const constAlias = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-const-alias.ts',
      `
      import * as fs from 'node:fs'
      const read = fs.readFileSync
      export function readKey(home: string) { return read(home + '/${CRED_FILE}', 'utf8') }
      `,
    )
    expect(constAlias.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])
  })

  it('BUG-927：block 内有局部声明不再让整块凭据 taint 失效', () => {
    const blockLocal = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-block-local.ts',
      `
      import { readFileSync } from 'node:fs'
      export function readKey(home: string) {
        let p = ''
        if (home) {
          const suffix = '${CRED_FILE}'
          const full = home + '/' + suffix
          p = full
        }
        return readFileSync(p, 'utf8')
      }
      `,
    )
    expect(blockLocal.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])
  })

  it('BUG-928：无完整字面量的拼接凭据路径也被 R5 拦', () => {
    const concat = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-concat.ts',
      `
      import { readFileSync } from 'node:fs'
      const CRED = '.credentials' + '.yaml'
      export function readKey(home: string) { return readFileSync(home + '/' + CRED, 'utf8') }
      `,
    )
    expect(concat.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const helper = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-helper.ts',
      `
      import { readFileSync } from 'node:fs'
      import { credentialsPath } from './creds-path.ts'
      export function readKey(home: string) { return readFileSync(credentialsPath(home), 'utf8') }
      `,
    )
    expect(helper.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])
  })

  it('BUG-929：createReadStream / fs.promises.open 读凭据也报 R5', () => {
    const stream = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-stream.ts',
      `
      import { createReadStream } from 'node:fs'
      export function readKey(home: string) { return createReadStream(home + '/${CRED_FILE}') }
      `,
    )
    expect(stream.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])

    const opened = findRawCredentialsParseViolations(
      'tools/dev/bad-cred-open.ts',
      `
      import { promises as fsp } from 'node:fs'
      export async function readKey(home: string) { return fsp.open(home + '/${CRED_FILE}', 'r') }
      `,
    )
    expect(opened.map(v => v.rule)).toEqual(['R5:no-raw-credentials-parse'])
  })
})

describe('company-static-audit 覆盖率补钉：for..of 解构、JSX CJK、静默 promise catch、inject 逃逸与可变顶层集合', () => {
  it('命中 R1 for..of、R2 JSX CJK/join 分隔、R4 silent promise catch、R5 scoped inject 逃逸与可变集合', () => {
    const report = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/client/audit-edges.tsx')]: `
          export const cache = new Map<string, string>([['a', 'b']])
          export const badJoin = ['a', 'b'].join('、')
          export function Comp() { return <div>硬编码中文</div> }
          export function swallow(p: Promise<void>) { return p.catch(() => {}) }
          export function reg(ctx: { inject(d: string[], cb: (s: { effect(f: () => void): void }) => void): void; effect(f: () => void): void }) {
            ctx.inject(['tools'], (scope) => {
              ctx.effect(() => {})
              void scope
            })
          }
          function registerThing(_c: unknown) {}
          export function reg2(ctx: { inject(d: string[], cb: (s: object) => void): void }) {
            ctx.inject(['tools'], (scope) => {
              registerThing(ctx)
              void scope
            })
          }
        `,
        [resolve(ROOT, 'packages/company-pack/src/client/for-of-edges.ts')]: `
          import { readWorkspace } from './virtual-types.js'
          export async function f() {
            const list = [readWorkspace()]
            for (const { ok, text } of list) {
              console.log(ok, text)
            }
            for (const item of list) {
              console.log(item.text)
            }
          }
        `,
      })],
      baselines: { clientTopLevelCollectionAllowlist: {} },
    })
    const rules = new Set(report.violations.map(v => v.rule))
    expect(rules.has('R2:no-literal-cjk-or-punct')).toBe(true)
    expect(rules.has('R5:scoped-inject-escape')).toBe(true)
    expect(report.metrics.silentPromiseCatch).toBeGreaterThanOrEqual(1)
  })
})

// 负例留证 2026-12-24：R4 静默吞错破壁收口（return '' / 0、void 0、未用 _e 的 intentional-fallback、逐文件棘轮）、
// R3 `<T><unknown>x` 尖括号强转、以及 R5 allowlistMeta 到期与审批人门禁。
describe('2026-12-24：R4 静默吞错破壁收口、逐文件棘轮、尖括号强转与 allowlistMeta 治理', () => {
  it('拦截 catch { void 0 }、catch { return "" / 0 }、catch (_e) 未用变量与 <T><unknown>x', () => {
    const report = runVirtual(
      'packages/company-pack/src/host/r4-bypass-probe.ts',
      `
      export function a(): void { try { throw new Error('x') } catch { void 0 } }
      export function a2(): void { try { throw new Error('x') } catch { 'noop' } }
      export function b(): string { try { throw new Error('x') } catch { return '' } }
      export function c(): number { try { throw new Error('x') } catch { return 0 } }
      export function d(): void { try { throw new Error('x') } catch (_e) { /* intentional-fallback: swallow */ } }
      export function d2(): number {
        try { throw new Error('x') } catch ({ code }: { code: number }) {
          /* intentional-fallback: shadow property name */
          const o = { code: 1 }
          return o.code
        }
      }
      export function d3(): { code: number } {
        try { throw new Error('x') } catch ({ code }: { code: number }) {
          /* intentional-fallback: shorthand reference */
          return { code }
        }
      }
      export function e(x: { a: number }): string { return <string><unknown>x }
      export function f(x: Error): boolean {
        try { throw x } catch (err) {
          /* intentional-fallback: filtered by code */
          return err instanceof Error
        }
      }
      `,
      {
        baselines: {
          srcAsUnknownAs: {},
          srcSilentCatchReturn: {},
          srcUnfilteredFallbackCatch: {},
        },
        r4Caps: { silentCatch: 0, silentCatchReturn: 0, unfilteredFallbackCatch: 0 },
      },
    )
    expect(report.metrics.silentCatch).toBe(2)
    expect(report.metrics.silentCatchReturn).toBe(2)
    expect(report.metrics.unfilteredFallbackCatch).toBe(2)
    expect(report.metrics.asUnknownAs).toBe(1)
    const messages = report.violations.map(v => `${v.rule}:${v.message}`).join('\n')
    expect(messages).toContain('R3:src-type-escape-ratchet')
    expect(messages).toContain('Per-file silentCatchReturn count (2) exceeds ratchet cap (0')
    expect(messages).toContain('Per-file unfilteredFallbackCatch count (2) exceeds ratchet cap (0')
  })

  it('pruneBaselines 同步收缩 R4 逐文件基线，且在 R4 超标时不覆写基线', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-r4-prune-'))
    try {
      const baselinesFile = join(tmpDir, 'baselines.json')
      const rel = 'packages/company-pack/src/host/clean-r4.ts'
      writeFileSync(baselinesFile, JSON.stringify({
        srcSilentCatchReturn: { [rel]: 2 },
        srcUnfilteredFallbackCatch: { [rel]: 1 },
      }, null, 2), 'utf8')
      const cleanReport = runStaticAudit(tmpDir, {
        programs: [createVirtualProgram({ [resolve(tmpDir, rel)]: 'export const ok = 1\n' })],
        baselinesPath: baselinesFile,
        pruneBaselines: true,
        scanTests: false,
      })
      expect(cleanReport.violations).toEqual([])
      const after = JSON.parse(readFileSync(baselinesFile, 'utf8')) as Record<string, Record<string, number>>
      expect(after.srcSilentCatchReturn).toEqual({})
      expect(after.srcUnfilteredFallbackCatch).toEqual({})

      // Also verify pruneAllowlists drops stale allowlistMeta alongside unused allowlist entries.
      const allowlistFile = join(tmpDir, 'baselines-allowlist.json')
      writeFileSync(allowlistFile, JSON.stringify({
        hostDirectFsAllowlist: [rel],
        allowlistMeta: {
          [rel]: { reason: 'temporary fs helper', expiresAt: '2027-06-30', approver: 'maintainer' },
        },
      }, null, 2), 'utf8')
      const pruneAllowReport = runStaticAudit(tmpDir, {
        tsconfigs: [],
        baselinesPath: allowlistFile,
        pruneBaselines: true,
        scanTests: false,
        today: '2026-12-24',
      })
      expect(pruneAllowReport.violations).toEqual([])
      const afterAllow = JSON.parse(readFileSync(allowlistFile, 'utf8')) as {
        hostDirectFsAllowlist?: string[]
        allowlistMeta?: Record<string, unknown>
      }
      expect(afterAllow.hostDirectFsAllowlist).toEqual([])
      expect(afterAllow.allowlistMeta).toEqual({})
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('校验 static-audit allowlistMeta：缺失、过期或陈旧条目即红，合规元数据即绿', () => {
    const rel = 'packages/company-pack/src/host/meta-ok.ts'
    const bad = runVirtual(rel, 'export const ok = 1\n', {
      checkAllowlistMeta: true,
      today: '2026-12-24',
      baselines: {
        hostDirectFsAllowlist: [rel],
        frozenHeaderReadAllowlist: { 'packages/company-pack/src/host/frozen-gap.ts': 1 },
        clientRawSlotRegisterAllowlist: { 'packages/company-pack/src/client/raw-slot-gap.ts': 1 },
        allowlistMeta: {
          [rel]: { reason: 'expired item', expiresAt: '2026-12-01', approver: 'maintainer' },
          'packages/company-pack/src/host/ghost.ts': { reason: 'stale item', expiresAt: '2027-06-30', approver: 'maintainer' },
        },
      },
    })
    const badMsgs = bad.violations.filter(v => v.rule === 'R5:allowlist-metadata').map(v => v.message).join('\n')
    expect(badMsgs).toContain('已过期 expiresAt=2026-12-01')
    expect(badMsgs).toContain('frozen-gap.ts')
    expect(badMsgs).toContain('raw-slot-gap.ts')
    expect(badMsgs).toContain('Stale allowlistMeta entry')

    // Suggestion-3 regression: tests/ angle-bracket casts (<never>x / <T><unknown>x) must be caught even without `as`.
    const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-test-angle-cast-'))
    try {
      const testFile = join(tmpDir, 'angle.spec.ts')
      writeFileSync(testFile, 'export const a = <never>1\nexport const b = <string><unknown>2\n', 'utf8')
      const testReport = runStaticAudit(tmpDir, {
        programs: [],
        scanTests: true,
        testFiles: [testFile],
        baselines: { testAsNever: {}, testAsUnknownAs: {} },
      })
      expect(testReport.metrics.testAsNever).toBe(1)
      expect(testReport.metrics.testAsUnknownAs).toBe(1)
      expect(testReport.violations.filter(v => v.rule === 'R3:test-type-escape-ratchet')).toHaveLength(2)
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }

    const good = runVirtual(rel, 'export const ok = 1\n', {
      checkAllowlistMeta: true,
      today: '2026-12-24',
      baselines: {
        hostDirectFsAllowlist: [rel],
        allowlistMeta: {
          [rel]: { reason: 'low-level host fs kernel', expiresAt: 'permanent', reviewBy: '2027-06-30', approver: 'maintainer' },
        },
      },
    })
    expect(good.violations.filter(v => v.rule === 'R5:allowlist-metadata')).toEqual([])
  })
})

describe('BUG-1175 unknown-cast baseline exemption metadata governance', () => {
  // 负例留证 2026-12-24：unknown-casts 基线条目缺 reason/approver/expiresAt 或元数据过期时门禁不报红 → BUG-1175 修复前红，修复后绿。
  it('BUG-1175：no-unknown-casts 基线每个文件都必须有未过期的 unknownCastExemptionMeta', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'r8-cast-meta-'))
    try {
      const relBase = 'checks/lib/no-unknown-casts-baseline.json'
      const absBase = join(tmpDir, relBase)
      mkdirSync(dirname(absBase), { recursive: true })
      const targetRel = 'packages/company-pack/src/index.ts'
      writeFileSync(absBase, JSON.stringify({
        [targetRel]: { ['a'.repeat(64)]: 1 },
      }), 'utf8')
      void relBase
      const fpRun = (unknownCastExemptionMeta: Record<string, { reason: string; approver: string; expiresAt: string }>) =>
        runStaticAudit(ROOT, {
          programs: [],
          checkUnknownCasts: true,
          unknownCastsBaselinePath: absBase,
          unknownCastExemptionMeta,
          today: '2026-12-24',
        })
      const validMeta = { [targetRel]: { reason: '存量指纹豁免待清理', approver: 'maintainer', expiresAt: '2027-06-30' } }
      expect(fpRun(validMeta).violations.filter(v => v.rule === 'R3:no-unknown-casts-meta')).toEqual([])
      // 缺元数据
      expect(fpRun({}).violations.some(v => v.rule === 'R3:no-unknown-casts-meta')).toBe(true)
      // 过期元数据
      const expired = { [targetRel]: { reason: '存量指纹豁免待清理', approver: 'maintainer', expiresAt: '2026-01-01' } }
      expect(fpRun(expired).violations.some(v => v.rule === 'R3:no-unknown-casts-meta' && v.message.includes('过期'))).toBe(true)
      // 缺 approver / 短 reason
      const badApprover = { [targetRel]: { reason: '存量指纹豁免待清理', approver: '', expiresAt: '2027-06-30' } }
      expect(fpRun(badApprover).violations.some(v => v.rule === 'R3:no-unknown-casts-meta')).toBe(true)
      // 实仓 static-audit-baselines.json 的 unknownCastExemptionMeta 覆盖全部基线条目且未过期
      const realMeta = JSON.parse(readFileSync(join(ROOT, 'checks/lib/static-audit-baselines.json'), 'utf8')) as {
        unknownCastExemptionMeta: Record<string, { reason: string; approver: string; expiresAt: string }>
      }
      const realBase = JSON.parse(readFileSync(join(ROOT, 'checks/lib/no-unknown-casts-baseline.json'), 'utf8')) as Record<string, unknown>
      expect(Object.keys(realMeta.unknownCastExemptionMeta ?? {}).sort()).toEqual(Object.keys(realBase).sort())
      const realRun = runStaticAudit(ROOT, { programs: [], baselinesPath: 'checks/lib/static-audit-baselines.json', checkUnknownCasts: true, today: '2026-12-24' })
      expect(realMeta.unknownCastExemptionMeta !== undefined).toBe(true)
      expect(realRun.violations.filter(v => v.rule === 'R3:no-unknown-casts-meta')).toEqual([])
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  function makePruneMetaFixture(): {
    tmpDir: string
    castBaseRel: string
    staticBaseRel: string
    keptFingerprint: string
    put: (rel: string, content: string) => void
    readMetaKeys: () => string[]
    readCastKeys: () => string[]
  } {
    const tmpDir = mkdtempSync(join(tmpdir(), 'r8-cast-prune-meta-'))
    const put = (rel: string, content: string): void => {
      const abs = join(tmpDir, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, content, 'utf8')
    }
    put('tests/clean.spec.ts', 'export const ok = true\n')
    put('packages/company-pack/src/kept.ts', 'export const kept = (1) as unknown\n')
    const [keptCast] = scanUnknownCasts(tmpDir)
    expect(keptCast).toBeDefined()
    const keptFingerprint = keptCast?.fingerprint ?? ''
    const castBaseRel = 'checks/lib/no-unknown-casts-baseline.json'
    const staticBaseRel = 'checks/lib/static-audit-baselines.json'
    put(castBaseRel, `${JSON.stringify({
      'packages/company-pack/src/kept.ts': { [keptFingerprint]: 1 },
      'packages/company-pack/src/removed.ts': { ['b'.repeat(64)]: 1 },
    }, null, 2)}\n`)
    put(staticBaseRel, `${JSON.stringify({
      srcAsUnknownAs: {},
      srcRecordUnknown: {},
      testAsNever: {},
      testAsUnknownAs: {},
      hostDirectFsAllowlist: [],
      frozenHeaderReadAllowlist: [],
      clientRawSlotRegisterAllowlist: [],
      unknownCastExemptionMeta: {
        'packages/company-pack/src/kept.ts': { reason: '存活指纹豁免', approver: 'maintainer', expiresAt: '2027-06-30' },
        'packages/company-pack/src/removed.ts': { reason: '待删陈旧豁免', approver: 'maintainer', expiresAt: '2027-06-30' },
      },
    }, null, 2)}\n`)
    const readMetaKeys = (): string[] => Object.keys(
      (JSON.parse(readFileSync(join(tmpDir, staticBaseRel), 'utf8')) as {
        unknownCastExemptionMeta: Record<string, { reason: string; approver: string; expiresAt: string }>
      }).unknownCastExemptionMeta,
    )
    const readCastKeys = (): string[] => Object.keys(
      JSON.parse(readFileSync(join(tmpDir, castBaseRel), 'utf8')) as Record<string, Record<string, number>>,
    )
    return { tmpDir, castBaseRel, staticBaseRel, keptFingerprint, put, readMetaKeys, readCastKeys }
  }

  it('未开 prune 时报 stale cast 与孤立 unknownCastExemptionMeta，且有新增 cast 时拒绝清理', () => {
    const fx = makePruneMetaFixture()
    try {
      const before = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(before.violations.some(v => v.rule === 'R3:no-unknown-casts-stale')).toBe(true)

      fx.put('packages/company-pack/src/added.ts', 'export const extra = (2) as unknown\n')
      const blocked = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(blocked.violations.some(v => v.rule === 'R3:no-unknown-casts')).toBe(true)
      expect(fx.readMetaKeys()).toHaveLength(2)
    } finally {
      rmSync(fx.tmpDir, { recursive: true, force: true })
    }
  })

  it('pruneUnknownCasts 同步清理指纹与元数据陈旧键，覆盖孤立元数据与过期存活校验', () => {
    const fx = makePruneMetaFixture()
    try {
      const pruned = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(pruned.violations).toEqual([])
      expect(fx.readCastKeys()).toEqual(['packages/company-pack/src/kept.ts'])
      expect(fx.readMetaKeys()).toEqual(['packages/company-pack/src/kept.ts'])

      // stale.length === 0 但仅元数据陈旧
      fx.put(fx.staticBaseRel, `${JSON.stringify({
        srcAsUnknownAs: {},
        srcRecordUnknown: {},
        testAsNever: {},
        testAsUnknownAs: {},
        hostDirectFsAllowlist: [],
        frozenHeaderReadAllowlist: [],
        clientRawSlotRegisterAllowlist: [],
        unknownCastExemptionMeta: {
          'packages/company-pack/src/kept.ts': { reason: '存活指纹豁免', approver: 'maintainer', expiresAt: '2027-06-30' },
          'packages/company-pack/src/orphan.ts': { reason: '仅元数据陈旧', approver: 'maintainer', expiresAt: '2027-06-30' },
        },
      }, null, 2)}\n`)
      const orphanWarn = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(orphanWarn.violations.some(v => v.rule === 'R3:no-unknown-casts-meta' && v.message.includes('--prune'))).toBe(true)
      const orphanPruned = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(orphanPruned.violations).toEqual([])
      expect(fx.readMetaKeys()).toEqual(['packages/company-pack/src/kept.ts'])

      // 存活文件过期元数据即便开 prune 也照常阻断
      fx.put(fx.staticBaseRel, `${JSON.stringify({
        srcAsUnknownAs: {},
        srcRecordUnknown: {},
        testAsNever: {},
        testAsUnknownAs: {},
        hostDirectFsAllowlist: [],
        frozenHeaderReadAllowlist: [],
        clientRawSlotRegisterAllowlist: [],
        unknownCastExemptionMeta: {
          'packages/company-pack/src/kept.ts': { reason: '过期存活豁免', approver: 'maintainer', expiresAt: '2026-01-01' },
        },
      }, null, 2)}\n`)
      const stillExpired = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselinesPath: fx.staticBaseRel,
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(stillExpired.violations.some(v => v.rule === 'R3:no-unknown-casts-meta' && v.message.includes('过期'))).toBe(true)
    } finally {
      rmSync(fx.tmpDir, { recursive: true, force: true })
    }
  })

  it('传入内存态 options.baselines 且未指定 baselinesPath 时，pruneUnknownCasts 绝不覆写实仓 DEFAULT_BASELINES_PATH', () => {
    const fx = makePruneMetaFixture()
    const realBaselinesPath = join(ROOT, 'checks/lib/static-audit-baselines.json')
    const realBefore = readFileSync(realBaselinesPath, 'utf8')
    try {
      const result = runStaticAudit(fx.tmpDir, {
        programs: [],
        checkUnknownCasts: true,
        pruneUnknownCasts: true,
        unknownCastsBaselinePath: fx.castBaseRel,
        baselines: {
          srcAsUnknownAs: {},
          srcRecordUnknown: {},
          testAsNever: {},
          testAsUnknownAs: {},
          hostDirectFsAllowlist: [],
          frozenHeaderReadAllowlist: {},
          clientRawSlotRegisterAllowlist: {},
          unknownCastExemptionMeta: {
            'packages/company-pack/src/kept.ts': { reason: '内存态存活豁免', approver: 'maintainer', expiresAt: '2027-06-30' },
            'packages/company-pack/src/synthetic-orphan.ts': { reason: '内存态孤立豁免', approver: 'maintainer', expiresAt: '2027-06-30' },
          },
        },
        r4Caps: {},
        today: '2026-12-28',
      })
      expect(readFileSync(realBaselinesPath, 'utf8')).toBe(realBefore)
      expect(result.violations.some(v => v.rule === 'R3:no-unknown-casts-meta' && v.file === 'packages/company-pack/src/synthetic-orphan.ts')).toBe(true)
    } finally {
      rmSync(fx.tmpDir, { recursive: true, force: true })
    }
  })
})

type RatchetMetaMap = Record<string, Record<string, { reason: string; approver: string; expiresAt: string }>>

describe('F3 blind-review blocker: 6 numeric ratchet maps exemption governance', () => {
  // 负例留证 2026-12-25：棘轮图文件条目无 reason/approver/expiresAt 或过期 → F3-B1 修复前无 R5:ratchet-metadata 违规，修复后必报。
  // 2026-12-27：failOpenUndefined 已退役（92.3%–96.2% FP），改为 6 张棘轮图。
  it('F3-B1：6 张棘轮图每个文件条目都有未过期 ratchetExemptionMeta，缺/过期/多键均报红', () => {
    const basePath = join(ROOT, 'checks/lib/static-audit-baselines.json')
    const raw = JSON.parse(readFileSync(basePath, 'utf8')) as Record<string, unknown> & {
      ratchetExemptionMeta?: RatchetMetaMap
    }
    const sixKeys = [
      'srcAsUnknownAs', 'srcRecordUnknown', 'testAsNever', 'testAsUnknownAs',
      'srcSilentCatchReturn', 'srcUnfilteredFallbackCatch',
    ]
    const realMeta = raw.ratchetExemptionMeta ?? {}
    let totalRatchetFiles = 0
    for (const k of sixKeys) {
      const map = (raw[k] ?? {}) as Record<string, unknown>
      const keys = Object.keys(map)
      totalRatchetFiles += keys.length
      expect(Object.keys(realMeta[k] ?? {}).sort(), `${k} meta 键集须与棘轮图相等`).toEqual(keys.sort())
    }
    expect(totalRatchetFiles).toBeGreaterThan(100)

    {
      const goodEntry = { reason: '存量类型逃逸棘轮待收口', approver: 'maintainer', expiresAt: '2027-06-30' }
      const runWith = (meta: RatchetMetaMap) => runStaticAudit(ROOT, {
        programs: [],
        baselines: {
          srcAsUnknownAs: { 'packages/company-pack/src/lib/demo.ts': 2 },
          ratchetExemptionMeta: meta,
        },
        today: '2026-12-25',
      }).violations.filter(v => v.rule === 'R5:ratchet-metadata')

      expect(runWith({ srcAsUnknownAs: { 'packages/company-pack/src/lib/demo.ts': goodEntry } })).toEqual([])
      expect(runWith({}).length).toBeGreaterThan(0)
      const expired: RatchetMetaMap = { srcAsUnknownAs: { 'packages/company-pack/src/lib/demo.ts': { ...goodEntry, expiresAt: '2026-01-01' } } }
      expect(runWith(expired).some(v => v.message.includes('过期'))).toBe(true)
      const extra: RatchetMetaMap = {
        srcAsUnknownAs: {
          'packages/company-pack/src/lib/demo.ts': goodEntry,
          'packages/company-pack/src/lib/stale.ts': goodEntry,
        },
      }
      expect(runWith(extra).some(v => v.message.includes('陈旧') || v.message.includes('stale'))).toBe(true)
    }
  })
})

describe('W1-S3：索引签名绕过纳入 srcRecordUnknown 且裸 JSON.parse as T 零容忍阻断', () => {
  it('拦截 { [key: string]: unknown }、{ readonly [key: string]: unknown }、interface 索引签名与多层括号 JSON.parse as T，放行 as unknown / as (unknown)', () => {
    const indexSig = runVirtual('packages/company-pack/src/host/new-index-sig.ts', `
      export type Loose1 = { [key: string]: unknown }
      export type Loose2 = { readonly [key: string]: unknown }
      export interface Loose3 { [k: string]: unknown }
    `, { baselines: { srcRecordUnknown: {} } })
    expect(indexSig.metrics.recordUnknown).toBe(3)
    expect(indexSig.violations.some(v => v.rule === 'R3:src-type-escape-ratchet')).toBe(true)

    const badJsonParse = runVirtual('packages/company-pack/src/host/new-json-parse-as.ts', `
      interface Foo { a: number }
      export function bad(raw: string): Foo {
        return JSON.parse(raw) as Foo
      }
      export function badParens(raw: string): Foo {
        return ((JSON.parse(raw))) as Foo
      }
    `)
    expect(badJsonParse.violations.filter(v => v.rule === 'R3:no-json-parse-as')).toHaveLength(2)

    const goodJsonParse = runVirtual('packages/company-pack/src/host/good-json-parse-unknown.ts', `
      export function good(raw: string): unknown {
        return JSON.parse(raw) as unknown
      }
      export function goodParens(raw: string): unknown {
        return JSON.parse(raw) as (unknown)
      }
    `)
    expect(goodJsonParse.violations.filter(v => v.rule === 'R3:no-json-parse-as')).toEqual([])
    expect(goodJsonParse.metrics.jsonParseAs).toBe(0)
  })

  it('CJK 盈余检测仅在 fullRepoMode 下触发，合成 program 单测不误报 libCjkRatchet/hostCjkRatchet', () => {
    const report = runStaticAudit(ROOT, {
      programs: [createVirtualProgram({
        [resolve(ROOT, 'packages/company-pack/src/lib/demo.ts')]: 'export const ok = 1\n',
      })],
      failOnBaselineSurplus: true,
      scanTests: false,
    })
    expect(report.baselineSurplus.filter(s => s.metric === 'libCjkRatchet' || s.metric === 'hostCjkRatchet')).toEqual([])
    expect(report.violations.filter(v => v.rule === 'R3:static-audit-baseline-surplus')).toEqual([])

    const tmpRoot = mkdtempSync(join(tmpdir(), 'dsh-cjk-surplus-'))
    try {
      const pkgDir = join(tmpRoot, 'packages/company-pack')
      const srcDir = join(pkgDir, 'src/lib')
      mkdirSync(srcDir, { recursive: true })
      writeFileSync(join(srcDir, 'placeholder.ts'), 'export const ok = 1\n', 'utf8')
      const minTsConfig = JSON.stringify({
        compilerOptions: { target: 'ES2022', module: 'ESNext', noEmit: true, strict: true },
        include: ['src/**/*.ts'],
      })
      writeFileSync(join(pkgDir, 'tsconfig.client.json'), minTsConfig, 'utf8')
      writeFileSync(join(pkgDir, 'tsconfig.host.json'), minTsConfig, 'utf8')
      const fullReport = runStaticAudit(tmpRoot, {
        failOnBaselineSurplus: true,
        scanTests: false,
        checkUnknownCasts: false,
        checkRawCredentialsParse: false,
        checkPluginEntryExports: false,
        checkExportJsdoc: false,
      })
      expect(fullReport.baselineSurplus.some(s => s.metric === 'libCjkRatchet')).toBe(true)
      expect(fullReport.baselineSurplus.some(s => s.metric === 'hostCjkRatchet')).toBe(true)
      expect(fullReport.violations.some(v => v.message.includes('tighten LIB_CJK_RATCHET'))).toBe(true)
      expect(fullReport.violations.some(v => v.message.includes('tighten HOST_CJK_RATCHET'))).toBe(true)
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true })
    }
  })
})

describe('R4:no-runtime-bug-id-string & R4:no-meaningless-comment', () => {
  it('拦截 src/ 运行时字符串里的 BUG-NNN（普通串与模板头/中/尾）', () => {
    const bad = runVirtual('packages/company-pack/src/host/bug-str-bad.ts', `
      export function render(x: string, y: string): string[] {
        return [
          'bad (BUG-802)',
          \`err BUG-169\`,
          \`head BUG-168 \${x} mid (BUG-169) \${y} tail BUG-170\`,
        ]
      }
    `)
    const hits = bad.violations.filter(v => v.rule === 'R4:no-runtime-bug-id-string')
    expect(hits).toHaveLength(5)
    expect(hits.every(v => v.file === 'packages/company-pack/src/host/bug-str-bad.ts')).toBe(true)
  })

  it('拦截空块注释、死代码注释、未跟踪 TODO/FIXME、轮次流水与裸 BUG-NNN 护身符（含模板字面量之后）', () => {
    const bad = runVirtual('packages/company-pack/src/host/comment-bad.ts', [
      '/*   */',
      '/** */',
      '// const oldVal = 1',
      "// import { x } from './y'",
      '// return false;',
      '// TODO: later',
      '/* FIXME: hack */',
      '// Round-3: cleanup',
      '/*',
      ' * 第4轮：修改',
      ' */',
      'export const tpl = (v: string): string => `prefix ${v} suffix`',
      '// BUG-999',
      '// fix BUG-999',
      'export const val = 1',
    ].join('\n'))
    const hits = bad.violations.filter(v => v.rule === 'R4:no-meaningless-comment')
    expect(hits.filter(v => v.message.includes('Empty block comment'))).toHaveLength(2)
    expect(hits.filter(v => v.message.includes('Commented-out dead code'))).toHaveLength(3)
    expect(hits.filter(v => v.message.includes('Untracked TODO/FIXME'))).toHaveLength(2)
    expect(hits.filter(v => v.message.includes('Review-round changelog'))).toHaveLength(2)
    expect(hits.filter(v => v.message.includes('Bare BUG-NNN'))).toHaveLength(2)
    expect(hits).toHaveLength(11)
  })

  it('放行带不变量说明的 BUG-NNN、段落空 // 行、散文内代码例、含 // 的字符串与模块说明符', () => {
    const good = runVirtual('packages/company-pack/src/host/comment-good.ts', [
      "import { readFileSync } from 'node:fs'",
      "export { readFileSync } from 'node:fs'",
      '// BUG-802: reject deliverable file used as directory prefix',
      '//',
      '// e.g. `const x = 1` in caller',
      "export const s1 = '// TODO: not a comment'",
      "export const s2 = '// const x = 1'",
      'export const ok = Boolean(readFileSync)',
    ].join('\n'))
    expect(good.violations.filter(v => v.rule === 'R4:no-runtime-bug-id-string')).toEqual([])
    expect(good.violations.filter(v => v.rule === 'R4:no-meaningless-comment')).toEqual([])
  })
})
