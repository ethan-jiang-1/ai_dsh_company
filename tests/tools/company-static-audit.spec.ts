/**
 * Domain static audit tests (`checks/lib/company-static-audit.mjs`):
 * proves R1 (TypeChecker boundary consumption), R2 (CJK/punct AST guard + lib ratchet),
 * R3 (`undefined/null as never` ban + baseline metrics), R4 (read-only hygiene counts),
 * and R5 (Cordis lifecycle guards) on real tsconfig loading + injected negative controls.
 * Full-repo 178-file scan is enforced by `pnpm lint` (`checks/audit/company-static-audit.mjs --strict`)
 * and `pre-push`, keeping this Vitest spec sub-second.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createVirtualProgram,
  formatStaticAuditReport,
  LIB_CJK_RATCHET,
  loadTsProgram,
  runStaticAudit,
} from '../../checks/lib/company-static-audit.mjs'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'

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
export function readAcross(): PendingAcrossSessions { return { items: [], asksCapped: 0, scanned: 0, failed: 0, window: 'none' } }
export function pickCandidates(): HistoryCandidates { return { ok: true, ids: [], total: 0, capped: 0 } }
export function listContext(): ContextSourceResult { return { ok: true, value: [], skipped: 0, capped: 0 } }
export function readPanel(): CultivationPanelData { return { journalRows: null, records: null, recordsProblem: null, brokenRecords: [], unexpandedRecords: 0, refresh: () => {} } }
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

  it('undefined as never / null as never 被 R3 阻断；R4 只读计数准确', () => {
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
        return <input defaultValue="hi" />
      }
    `)
    const r3 = report.violations.filter(v => v.rule === 'R3:no-type-escape')
    expect(r3).toHaveLength(2)
    expect(report.metrics.asNever).toBe(1)
    expect(report.metrics.jsonParseAs).toBe(1)
    expect(report.metrics.silentCatch).toBe(1)
    expect(report.metrics.jsxDefaultValue).toBe(1)
    expect(report.metrics.failOpenUndefined).toBe(1)
    expect(formatStaticAuditReport(report)).toContain('FAIL [R3:no-type-escape]')

    const abs = resolve(ROOT, 'packages/company-pack/src/client/bad-r4-ratchet.ts')
    const r4Prog = createVirtualProgram({
      [abs]: `
        export function f(a?: string) {
          try { if (a === undefined || a === 'ok') return 1 } catch {}
          return 0
        }
      `,
    })
    const r4Fail = runStaticAudit(ROOT, { programs: [r4Prog], r4Caps: { silentCatch: 0, failOpenUndefined: 0 } })
    expect(r4Fail.violations.filter(v => v.rule === 'R4:hygiene-ratchet')).toHaveLength(2)
    const r4Pass = runStaticAudit(ROOT, { programs: [r4Prog], r4Caps: { silentCatch: 1, failOpenUndefined: 1 } })
    expect(r4Pass.violations.filter(v => v.rule === 'R4:hygiene-ratchet')).toEqual([])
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
    const logic = runVirtual('packages/company-pack/src/client/cultivation/cultivation-actions.ts', `
      export const bad = '逻辑区写死的中文'
    `)
    expect(logic.violations.map(v => v.rule)).toContain('R2:no-literal-cjk-or-punct')
    const dict = runVirtual('packages/company-pack/src/client/cultivation/cultivation-copy.ts', `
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

  it('覆盖 styles.ts CSS 注释、useMemo 块返回、转发形态与 remoteRead.value 解构路径', () => {
    const stylesOk = runVirtual('packages/company-pack/src/client/ui/styles.ts', `
      export const CSS = \`/* 中文注释在 CSS 模板里不报 */ .box { color: red; }\`
    `)
    expect(stylesOk.violations).toEqual([])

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

  // 负例留证 2026-12-05：Wave 2 R4/R3/R5 架构适应度负控 —— Promise 静默吞错（BUG-533）、src/tests 新增类型逃逸、槽位 inject 返回静态 t（BUG-483）、非白名单 host 裸 node:fs 与直读 .header.cwd/agentPreset 均立红；标注/走合法缝后全绿。BUG-533 BUG-483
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
      { r4Caps: { silentCatch: 0, silentPromiseCatch: 0, failOpenUndefined: 0 } },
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
      { r4Caps: { silentCatch: 0, silentPromiseCatch: 0, failOpenUndefined: 0 } },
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
      'packages/company-pack/src/client/wiring/company-slot-register.ts',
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
