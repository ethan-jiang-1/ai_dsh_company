/**
 * presented 账本 v3（per-workspace，host-only）：
 * - domain `company_run_bundle_ledger` v1，按 workspace key 分区；
 * - storageDomain 缺席/打开失败 → `<DSH_HOME>/company/ledger/<hash>.json`（仍不在 workspace）；
 * - `record`/`audit` 只写 store；模型写 workspace 文件不会改账本；
 * - 两个 workspace 的账本不串。
 */
// 负例留证 2026-11-23：去掉 presented-domain.ts 的 store 串行队列或 fileStore 临时文件 randomUUID() ⇒ BUG-346 并发写入丢更与 EEXIST 用例红；还原即绿。BUG-346
// 负例留证 2026-12-04：若每次 createPresentedLedgerStore 重复 open(presentedDomain) 而不使用单次打开的 createPresentedLedgerOpener ⇒ 第二 workspace 抛
// already-open，BUG-466 红；共享句柄按 workspace 分仓后绿。BUG-466
// 负例留证 2026-12-04：若 presented-domain 的 ledgerRecordSchema/stateFromRecord/auditLedger/mergePresented 丢弃 dirVeto/dirSlugs/meta 自定义
// slug ⇒ 人工审计 false 归档翻案与 mergePresented 抹除旧否决，BUG-457 红；统一透传后绿。BUG-457
import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { emptyPresentedLedger } from '../../../packages/company-pack/src/host/ledger/presented-ledger.ts'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { regenerateCatalog } from '../../../packages/company-pack/src/host/ledger/catalog.ts'
import {
  auditLedger,
  auditLedgerAndSync,
  createPresentedLedgerOpener,
  createPresentedLedgerStore,
  ensureLedger,
  ensureLedgerAndSync,
  ledgerFilePath,
  ledgerKey,
  presentedDomain,
  recordLedger,
  recordLedgerAndSync,
  type PresentedLedgerStore,
} from '../../../packages/company-pack/src/host/ledger/presented-domain.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { canonicalOf } from '../../../packages/company-pack/src/host/workspace/dangerous-roots.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

// 负例留证 2026-12-04：BUG-477/478/479 —— write-gate blocked 下 domain/fileStore 仍写盘、applyAuditToLedger(true) 不清 dirVeto 导致归档翻案、
// openPresentedDomainHandle 异步挂 effect 抛 INACTIVE_EFFECT 且漏关 handle ⇒ 以下三组用例红；修复后绿。
let env: TempEnv
const disposers: Array<() => Promise<void>> = []
beforeEach(() => { unblockCompanyWrites(); env = createTempEnv('presented-domain-') })
afterEach(async () => {
  unblockCompanyWrites()
  while (disposers.length > 0) await disposers.pop()!()
  env.cleanup()
})

const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-28-alpha/final.md`

function fakeDomain(): { records: Map<string, unknown>; handle: unknown } {
  const records = new Map<string, unknown>()
  const table = {
    get: (key: string) => records.get(key),
    put: async (key: string, value: unknown) => { records.set(key, value) },
  }
  return {
    records,
    handle: {
      name: presentedDomain.name,
      table: () => table,
      close: async () => {},
    },
  }
}

function ctxWith(facility: unknown): { ctx: Context; warns: string[] } {
  const warns: string[] = []
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  if (facility !== undefined) ctx.provide('storageDomain', facility as never)
  const warn = (message: string) => { warns.push(message) }
  Object.defineProperty(ctx, 'logger', {
    configurable: true,
    value: Object.assign(() => ({ warn, info: () => {}, error: () => {} }), { warn, info: () => {}, error: () => {} }),
  })
  return { warns, ctx }
}

async function domainStoreWith(facility: unknown, workspace = env.workspace): Promise<PresentedLedgerStore> {
  const { ctx } = ctxWith(facility)
  return await createPresentedLedgerStore(ctx, env.home, workspace)
}

describe('presented domain v3', () => {
  it('domain 名/版本/按 workspace 的表是稳定契约', () => {
    expect(presentedDomain.name).toBe('company_run_bundle_ledger')
    expect(presentedDomain.version).toBe(1)
    expect(Object.keys(presentedDomain.tables)).toEqual(['ledgers'])
  })

  it('missing → 空账本 + needsScan；domain 记录按 workspace key 写入', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    expect(store.kind).toBe('domain')
    const bootstrap = await ensureLedger(store)
    expect(bootstrap.needsScan).toBe(true)
    expect(domain.records.get(ledgerKey(env.workspace))).toMatchObject({ workspace: env.workspace, paths: {} })
  })

  it('record 后 domain 是权威；模型写 workspace 旧文件不影响 store', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    await ensureLedger(store)
    await recordLedger(store, { paths: [rel] })
    expect((store.read() as { ledger: { paths: Record<string, boolean> } }).ledger.paths[rel]).toBe(true)
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.kb), { recursive: true })
    writeFileSync(join(env.workspace, RUN_BUNDLE_PATHS.presented), JSON.stringify({ schema: 1, updatedAt: 'x', paths: { [rel]: false }, slugs: {} }))
    expect((store.read() as { ledger: { paths: Record<string, boolean> } }).ledger.paths[rel]).toBe(true)
  })

  it('人侧 audit 写 store；true 带 slug、false 只认 path；非法路径拒绝', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    await ensureLedger(store)
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-28-alpha'), { recursive: true })
    writeFileSync(join(env.workspace, rel), '# final\n')
    const audited = await auditLedger(env.workspace, store, rel, false)
    expect(audited.path).toBe(rel)
    const state = store.read() as { ledger: { paths: Record<string, boolean>; slugs: Record<string, boolean> } }
    expect(state.ledger.paths[rel]).toBe(false)
    expect(state.ledger.slugs).toEqual({})
    const flipped = await auditLedger(env.workspace, store, rel, true)
    expect(flipped.ledger?.slugs.alpha).toBe(true)
    expect((await auditLedger(env.workspace, store, 'notes/not-final.md', false)).warning).toContain('deliverables')
  })

  it('storageDomain 缺席 → host-only 文件 store + 告警', async () => {
    const { ctx, warns } = ctxWith(undefined)
    const store = await createPresentedLedgerStore(ctx, env.home, env.workspace)
    expect(store.kind).toBe('file')
    expect(store.workspace).toBe(env.workspace)
    expect(warns.some(message => message.includes('storageDomain'))).toBe(true)
    expect(ledgerFilePath(env.home, env.workspace)).toContain(join(env.home, 'company/ledger'))
    expect(existsSync(ledgerFilePath(env.home, env.workspace))).toBe(false)
  })

  it('domain 打开失败 → host-only 文件 store + 告警（降级不静默）', async () => {
    const { ctx, warns } = ctxWith({ open: async () => { throw new Error('backend down') } })
    const store = await createPresentedLedgerStore(ctx, env.home, env.workspace)
    expect(store.kind).toBe('file')
    expect(warns.some(message => message.includes('domain 打开失败'))).toBe(true)
  })

  it('文件 fallback 可读写，且两个 workspace 的账本不串', async () => {
    const other = join(env.dir, 'other-workspace')
    mkdirSync(other, { recursive: true })
    const { ctx } = ctxWith(undefined)
    const a = await createPresentedLedgerStore(ctx, env.home, env.workspace)
    const b = await createPresentedLedgerStore(ctx, env.home, other)
    await ensureLedger(a)
    await ensureLedger(b)
    await recordLedger(a, { paths: [rel] })
    expect((a.read() as { ledger: { paths: Record<string, boolean> } }).ledger.paths[rel]).toBe(true)
    expect((b.read() as { ledger: { paths: Record<string, boolean> } }).ledger.paths[rel]).toBeUndefined()
  })

  it('BUG-346：异步 domainStore 下并发 recordLedger/auditLedger 串行落盘不丢更，fileStore 同毫秒并发不撞 EEXIST', async () => {
    const records = new Map<string, unknown>()
    const slowTable = {
      get: (key: string) => records.get(key),
      put: async (key: string, value: unknown) => {
        await Promise.resolve()
        await new Promise(resolve => setTimeout(resolve, 10))
        records.set(key, value)
      },
    }
    const { ctx } = ctxWith({ open: async () => ({ name: presentedDomain.name, table: () => slowTable, close: async () => {} }) })
    const dStore = await createPresentedLedgerStore(ctx, env.home, env.workspace)
    const relA = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-23-a/final.md`
    const relB = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-23-b/final.md`
    const relC = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-23-c/final.md`
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, '2026-11-23-c'), { recursive: true })
    writeFileSync(join(env.workspace, relC), '# final c\n')

    await Promise.all([
      recordLedger(dStore, { paths: [relA] }),
      recordLedger(dStore, { paths: [relB] }),
      auditLedger(env.workspace, dStore, relC, true),
    ])
    const dState = dStore.read()
    expect(dState.status).toBe('ok')
    if (dState.status === 'ok') {
      expect(dState.ledger.paths[relA]).toBe(true)
      expect(dState.ledger.paths[relB]).toBe(true)
      expect(dState.ledger.paths[relC]).toBe(true)
    }

    const fCtx = ctxWith(undefined)
    const fStore = await createPresentedLedgerStore(fCtx.ctx, env.home, env.workspace)
    const fStorePeer = await createPresentedLedgerStore(fCtx.ctx, env.home, env.workspace)
    const writes = await Promise.all([
      recordLedger(fStore, { paths: [relA] }),
      recordLedger(fStore, { paths: [relB] }),
    ])
    expect(writes.every(w => w.warning === undefined)).toBe(true)
    const directWrites = await Promise.all([
      fStore.write({ schema: 1, updatedAt: '2026-11-23T00:00:00.000Z', paths: { [relA]: true, [relB]: true }, slugs: {} }),
      fStorePeer.write({ schema: 1, updatedAt: '2026-11-23T00:00:00.000Z', paths: { [relA]: true, [relB]: true }, slugs: {} }),
    ])
    expect(directWrites.every(w => w.warning === undefined)).toBe(true)
    const fState = fStore.read()
    expect(fState.status).toBe('ok')
    if (fState.status === 'ok') {
      expect(fState.ledger.paths[relA]).toBe(true)
      expect(fState.ledger.paths[relB]).toBe(true)
    }
  })

  // 负例留证 2026-12-04：若多 workspace 每次分别 open(presentedDomain) ⇒ 第二次触发 already-open 崩溃并退回文件；
  // 单次 open 共享 domain handle + 按 canonical workspace 分仓后绿。BUG-466
  it('BUG-466：createPresentedLedgerOpener 单次 open(presentedDomain) 服务多 workspace 且按工作区隔离账本', async () => {
    const other = join(env.dir, 'other-ws-domain')
    mkdirSync(other, { recursive: true })
    const records = new Map<string, unknown>()
    const open = vi.fn(async () => ({
      name: presentedDomain.name,
      table: () => ({
        get: (key: string) => records.get(key),
        put: async (key: string, value: unknown) => { records.set(key, value) },
      }),
      close: async () => {},
    }))
    const { ctx } = ctxWith({ open })
    const openFor = createPresentedLedgerOpener(ctx, env.home)
    const [storeA, storeB] = await Promise.all([openFor(env.workspace), openFor(other)])
    expect(open).toHaveBeenCalledTimes(1)
    expect(storeA.kind).toBe('domain')
    expect(storeB.kind).toBe('domain')
    await recordLedger(storeB, { paths: [rel] })
    expect(storeA.read().status).toBe('missing')
    expect((storeB.read() as { status: 'ok'; ledger: { paths: Record<string, boolean> } }).ledger.paths[rel]).toBe(true)
  })

  it('BUG-457：domain ledger 保留 dirVeto / dirSlugs / meta 自定义 slug，且 recordLedger 不抹除已有 dirVeto', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    await ensureLedger(store)
    const dir = '2026-12-04-alpha'
    const alphaFinal = `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
    const betaDir = '2026-12-04-beta'
    const betaFinal = `${RUN_BUNDLE_PATHS.deliverables}/${betaDir}/final.md`
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dir), { recursive: true })
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, betaDir), { recursive: true })
    writeFileSync(join(env.workspace, alphaFinal), '# alpha\n')
    writeFileSync(join(env.workspace, betaFinal), '# beta\n')
    writeFileSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dir, 'meta.md'), 'slug: custom-alpha\nkickoff: 2026-12-04\ntype: decision\nresult: accepted\n')

    const t1 = await auditLedger(env.workspace, store, alphaFinal, true)
    expect(t1.ledger?.slugs['custom-alpha']).toBe(true)
    // BUG-801：dirSlugs 改存完整目录名以防止不同日期同后缀诱饵相互污染。
    expect(t1.ledger?.dirSlugs?.[dir]).toBe(true)

    const f1 = await auditLedger(env.workspace, store, alphaFinal, false)
    expect(f1.ledger?.dirVeto?.[dir]).toBe(false)

    // 再触发另一个交付物 recordLedger，不得抹除 alpha 的 dirVeto 与 dirSlugs
    const r2 = await recordLedger(store, { paths: [betaFinal], slugs: ['beta'] })
    expect(r2.ledger?.dirVeto?.[dir]).toBe(false)
    expect(r2.ledger?.dirSlugs?.[dir]).toBe(true)

    const persisted = store.read()
    expect(persisted.status).toBe('ok')
    if (persisted.status === 'ok') {
      expect(persisted.ledger.dirVeto?.[dir]).toBe(false)
      expect(persisted.ledger.dirSlugs?.[dir]).toBe(true)
    }
  })

  // 负例留证 2026-12-04：在 applyAuditToLedger 移除 approved===true 时删除 next.dirVeto[dir] 后，
  // 归档后 regenerateCatalog 被旧 dirVeto=false 否决使 presented 不为 true 红（BUG-478）
  it('BUG-478：audit false 后经返工再次 audit true 必须清除 dirVeto，归档后仍保持 presented=true', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    await ensureLedger(store)
    const dir = '2026-12-04-gamma'
    const liveFinal = `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dir), { recursive: true })
    writeFileSync(join(env.workspace, liveFinal), '# gamma\n')
    writeFileSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dir, 'meta.md'), 'slug: gamma\nkickoff: 2026-12-04\ntype: decision\nresult: accepted\n')

    await auditLedger(env.workspace, store, liveFinal, false)
    const reAudited = await auditLedger(env.workspace, store, liveFinal, true)
    expect(reAudited.ledger?.dirVeto?.[dir]).toBeUndefined()

    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.archive), { recursive: true })
    renameSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dir), join(env.workspace, RUN_BUNDLE_PATHS.archive, dir))
    const catalogRes = regenerateCatalog(env.workspace, reAudited.ledger)
    expect(catalogRes.catalog?.entries.find(entry => entry.slug === 'gamma')?.presented).toBe(true)
  })

  it('BUG-477：write-gate 被封锁时 domainStore 与 fileStore 均拒绝写账本', async () => {
    const domain = fakeDomain()
    const dStore = await domainStoreWith({ open: async () => domain.handle })
    const fStore = await domainStoreWith(undefined)
    blockCompanyWrites('writer lease lost', 'Writer lease lost')
    const empty = { schema: 1 as const, updatedAt: '2026-12-04T00:00:00.000Z', paths: {}, slugs: {} }
    const dWrite = await dStore.write(empty)
    const fWrite = await fStore.write(empty)
    expect(dWrite.warning).toBeDefined()
    expect(dWrite.ledger).toBeUndefined()
    expect(fWrite.warning).toBeDefined()
    expect(fWrite.ledger).toBeUndefined()
    expect(domain.records.size).toBe(0)
    expect(existsSync(ledgerFilePath(env.home, env.workspace))).toBe(false)
  })

  // 负例留证 2026-12-04：把 createPresentedLedgerStore 的释放回调改回 await open() 之后再调 ctx.effect 注册，fiber 卸载期间抛 INACTIVE_EFFECT 且 close 未被调用红（BUG-479）
  it('BUG-479：facility.open 尚未 resolve 时卸载 fiber，resolve 后立即 close handle 不泄漏也不触发 already-open', async () => {
    let openCount = 0
    let closed = false
    let releaseOpen!: () => void
    const openedBarrier = new Promise<void>((resolve) => { releaseOpen = resolve })
    const close = vi.fn(async () => { closed = true })
    const facility = {
      open: vi.fn(async () => {
        if (openCount > 0 && !closed) throw new Error('already-open')
        openCount += 1
        await openedBarrier
        return {
          name: presentedDomain.name,
          table: () => ({ get: () => undefined, put: async () => {} }),
          close,
        }
      }),
    }
    const { ctx } = ctxWith(facility)
    const pendingStore = createPresentedLedgerStore(ctx, env.home, env.workspace)
    const disposeTask = ctx.fiber.dispose()
    releaseOpen()
    const [store] = await Promise.all([pendingStore, disposeTask])
    expect(close).toHaveBeenCalledTimes(1)
    expect(store.kind).toBe('file')

    closed = true
    openCount = 1
    // 若上一步真关了 handle，新上下文再 open 不应遇到 already-open
    const nextCtx = ctxWith({
      open: vi.fn(async () => {
        if (!closed) throw new Error('already-open')
        return { name: presentedDomain.name, table: () => ({ get: () => undefined, put: async () => {} }), close: async () => {} }
      }),
    })
    const reopen = await createPresentedLedgerStore(nextCtx.ctx, env.home, env.workspace)
    expect(reopen.kind).toBe('domain')
  })

  // 负例留证 2026-12-07：BUG-576 —— isFiberDisposingOrDead 把 Cordis 4.1 async apply() LOADING 期的 fiber.inertia 当成卸载态 ⇒ 每次真实启动都关掉
  // storageDomain 并静默回退本地文件，红；按 FiberState 判定后绿。
  it('BUG-576：Cordis async apply() LOADING 期（fiber.inertia 非空）打开 storageDomain 不误判卸载，正常落盘 domain', async () => {
    const domain = fakeDomain()
    const { ctx: root } = ctxWith({ open: async () => domain.handle })

    let storeKind: string | undefined
    let holdApply!: () => void
    const applyHold = new Promise<void>((resolve) => { holdApply = resolve })
    let openDone!: () => void
    const openReady = new Promise<void>((resolve) => { openDone = resolve })

    root.plugin({
      name: 'async-host-probe',
      inject: ['storageDomain'],
      async apply(subCtx) {
        const opener = createPresentedLedgerOpener(subCtx, env.home)
        const store = await opener(env.workspace)
        storeKind = store.kind
        await ensureLedger(store)
        openDone()
        await applyHold
      },
    })

    await openReady
    holdApply()
    expect(storeKind).toBe('domain')
    expect(domain.records.has(ledgerKey(canonicalOf(env.workspace)))).toBe(true)
  })
})

// 负例留证 2026-12-09：BUG-652。presented 账本的写入/读取失败若不归一，回执里会出现
// `presented 账本文件写入失败（EACCES: permission denied, open '<abs>.tmp'）` 或
// `presented 审计账本损坏（<dshHome 绝对路径>：<原始 errno>）`——主机路径 + 临时文件名泄漏。

// 负例留证 2026-12-09：BUG-652。presented 账本的写入/读取失败若不归一，回执里会出现
// `presented 账本文件写入失败（EACCES: permission denied, open '<abs>.tmp'）` 或
// `presented 审计账本损坏（<dshHome 绝对路径>：<原始 errno>）`——主机路径 + 临时文件名泄漏。
describe('BUG-652：presented 账本失败文案不含主机路径', () => {
  it('BUG-652：写入失败 warning 只给 errno 码；损坏 warning 不回显绝对路径', async () => {
    const ledgerPath = ledgerFilePath(env.home, env.workspace)
    const ledgerDir = dirname(ledgerPath)
    mkdirSync(ledgerDir, { recursive: true })
    chmodSync(ledgerDir, 0o500)
    try {
      const store = await createPresentedLedgerStore(ctxWith(undefined).ctx, env.home, env.workspace)
      const written = await store.write(emptyPresentedLedger(new Date('2026-12-09T00:00:00Z')))
      const warning = written.warning ?? ''
      expect(warning).toContain('presented 账本文件写入失败')
      expect(warning).toContain('EACCES')
      expect(warning).not.toContain(env.home)
      expect(warning).not.toContain('.tmp')
      expect(written.warningEn ?? '').not.toContain(env.home)
    } finally {
      chmodSync(ledgerDir, 0o755)
    }
    writeFileSync(ledgerPath, '{not-json')
    const boot = await ensureLedger(await createPresentedLedgerStore(ctxWith(undefined).ctx, env.home, env.workspace))
    const warnText = boot.warning ?? ''
    expect(warnText).toContain('presented 审计账本损坏')
    expect(warnText).not.toContain(env.home)
  })
})

// 负例留证 2026-12-23：BUG-1032 —— applyAuditToLedger 丢弃 __proto__ dirVeto、auditRelPath 用 indexOf；opener 永久缓存已关 handle。
describe('BUG-1032：__proto__ 否决持久化、auditRelPath lastIndexOf 与 dispose 清缓存', () => {
  it('BUG-1032：__proto__ dirVeto 作为自有属性保留且 auditRelPath 匹配最内层 .dsh-company/', async () => {
    const { applyAuditToLedger, auditRelPath, emptyPresentedLedger } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const base = emptyPresentedLedger()
    const next = applyAuditToLedger('/ws', base, '.dsh-company/deliverables/__proto__/final.md', false)
    expect(next.dirVeto !== undefined && Object.hasOwn(next.dirVeto, '__proto__')).toBe(true)
    const root = mkdtempSync(join(tmpdir(), 'audit-1032-'))
    const nestedWs = join(root, '.dsh-company', 'outer', 'ws')
    mkdirSync(nestedWs, { recursive: true })
    try {
      const res = auditRelPath(nestedWs, join(nestedWs, '.dsh-company', 'deliverables', 'd1', 'final.md'))
      expect(res.rel).toBe('.dsh-company/deliverables/d1/final.md')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-23：BUG-1065 —— Zod z.record 静默剥离 __proto__ 且 mergePresented 普通对象写入丢失 __proto__。
// 负例留证 2026-12-23：BUG-1093 —— presentedOf 正则缺少 ^ 锚点致嵌套前缀路径串染，且读 JSON 对象缺 Object.hasOwn。
describe('BUG-1065 / BUG-1093：__proto__ 账本往返、mergePresented 安全字典与 presentedOf 锚定', () => {
  it('BUG-1065：__proto__ 经 applyAuditToLedger → presentedDomain schema → mergePresented 往返不丢失', async () => {
    const { applyAuditToLedger, emptyPresentedLedger, mergePresented } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    const audited = applyAuditToLedger('/ws', emptyPresentedLedger(), '.dsh-company/deliverables/__proto__/final.md', false)
    const parsed = presentedDomain.tables.ledgers.valueSchema.safeParse({ workspace: '/ws', ...audited })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(Object.hasOwn(parsed.data.dirVeto ?? {}, '__proto__')).toBe(true)
      expect(parsed.data.dirVeto?.['__proto__']).toBe(false)
    }
    await store.write(audited)
    const back = store.read()
    expect(back.status).toBe('ok')
    if (back.status === 'ok') {
      expect(Object.hasOwn(back.ledger.dirVeto ?? {}, '__proto__')).toBe(true)
      expect(back.ledger.dirVeto?.['__proto__']).toBe(false)
    }
    const merged = mergePresented(emptyPresentedLedger(), {
      paths: ['.dsh-company/deliverables/__proto__/final.md'],
      slugs: ['__proto__'],
    })
    expect(Object.hasOwn(merged.dirSlugs ?? {}, '__proto__')).toBe(true)
    expect(Object.hasOwn(merged.slugs, '__proto__')).toBe(true)
    const jsonRoundTrip = presentedDomain.tables.ledgers.valueSchema.safeParse(JSON.parse(JSON.stringify({ workspace: '/ws', ...audited })))
    expect(jsonRoundTrip.success).toBe(true)
    if (jsonRoundTrip.success) {
      expect(Object.hasOwn(jsonRoundTrip.data.dirVeto ?? {}, '__proto__')).toBe(true)
      expect(jsonRoundTrip.data.dirVeto?.['__proto__']).toBe(false)
    }
  })

  it('BUG-1093：presentedOf 拒绝带前缀的嵌套路径且不命中 Object.prototype 键', async () => {
    const { applyAuditToLedger, emptyPresentedLedger, presentedOf } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const lTrue = applyAuditToLedger('/ws', emptyPresentedLedger(), '.dsh-company/deliverables/real-deal/final.md', true)
    expect(presentedOf(lTrue, 'foo/bar/.dsh-company/deliverables/real-deal/final.md', 'real-deal')).toBeNull()
    const protoLedger = {
      ...emptyPresentedLedger(),
      paths: Object.assign(Object.create({ 'toString': true }), {}) as Record<string, boolean>,
      dirVeto: Object.assign(Object.create({ 'constructor': false }), {}) as Record<string, boolean>,
    }
    expect(presentedOf(protoLedger, 'toString', 'toString')).toBeNull()
    expect(presentedOf(protoLedger, '.dsh-company/deliverables/constructor/final.md', 'constructor')).toBeNull()
  })
})

describe('presented-domain 边界与 presented-ledger-legacy 适配单测', () => {
  it('覆盖 isBoolMap 拒非对象/非布尔、effect 抛错回退 fileStore、late-open 卸载与 en 语言 corrupt/unsupported', async () => {
    const {
      legacyArchivePresentedOf,
      presentedFromLegacyCatalogAdapter,
      preserveLegacySlugsOnUpgrade,
    } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger-legacy.ts')
    const { cloneOwnBoolMap } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const defineOwnBool = (target: Record<string, boolean>, key: string, value: boolean): void => {
      Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
    }
    const ownBool = (map: Readonly<Record<string, boolean>> | undefined, key: string): boolean | undefined => (
      map !== undefined && Object.hasOwn(map, key) ? map[key] : undefined
    )

    // Direct legacy adapter coverage
    const makeEntry = (slug: string, presented: boolean | null) => ({
      slug,
      kickoff: '2026-12-23',
      type: 'product-def',
      result: 'accepted',
      summary: slug,
      root: '.dsh-company/deliverables' as const,
      dir: slug,
      path: `.dsh-company/deliverables/${slug}/final.md`,
      ledgered: true,
      presented,
      metaProblem: null,
    })
    const migrated = presentedFromLegacyCatalogAdapter(
      {
        schema: 1,
        generatedAt: '2026-12-23T00:00:00.000Z',
        counts: { total: 3, active: 3, archive: 0, unledgered: 0, presented: 1, notPresented: 1, presentUnknown: 1 },
        entries: [
          makeEntry('alpha', true),
          makeEntry('beta', false),
          makeEntry('gamma', null),
        ],
      },
      { defineOwnBool },
      new Date('2026-12-23T00:00:00.000Z'),
    )
    expect(migrated.paths['.dsh-company/deliverables/alpha/final.md']).toBe(true)
    expect(migrated.paths['.dsh-company/deliverables/beta/final.md']).toBe(false)
    expect(migrated.slugs.alpha).toBe(true)
    expect(migrated.slugs.beta).toBeUndefined()
    expect(presentedFromLegacyCatalogAdapter(null, { defineOwnBool }).paths).toEqual({})

    expect(preserveLegacySlugsOnUpgrade({ a: true }, undefined, { old: true }, cloneOwnBoolMap)).toEqual({ old: true })
    expect(preserveLegacySlugsOnUpgrade({ a: true }, undefined, undefined, cloneOwnBoolMap)).toEqual({ a: true })
    expect(preserveLegacySlugsOnUpgrade({}, undefined, undefined, cloneOwnBoolMap)).toBeUndefined()
    expect(preserveLegacySlugsOnUpgrade({ a: true }, { b: true }, undefined, cloneOwnBoolMap)).toBeUndefined()

    expect(legacyArchivePresentedOf({ paths: {}, slugs: { alpha: true } }, '.dsh-company/deliverables/2026-12-23-alpha/final.md', '2026-12-23-alpha', ownBool)).toBe(true)
    expect(legacyArchivePresentedOf({ paths: {}, slugs: {}, dirSlugs: { x: true }, legacySlugs: { alpha: true } }, `${RUN_BUNDLE_PATHS.archive}/2026-12-23-alpha/final.md`, '2026-12-23-alpha', ownBool)).toBe(true)
    expect(legacyArchivePresentedOf({ paths: {}, slugs: {}, dirSlugs: { x: true }, legacySlugs: { alpha: true } }, '.dsh-company/deliverables/2026-12-23-alpha/final.md', '2026-12-23-alpha', ownBool)).toBeNull()

    // presentedDomain rejects non-plain object / non-boolean values in boolMapSchema
    expect(presentedDomain.tables.ledgers.valueSchema.safeParse({
      workspace: '/ws', schema: 1, updatedAt: 'x', paths: 'not-map', slugs: {},
    }).success).toBe(false)
    expect(presentedDomain.tables.ledgers.valueSchema.safeParse({
      workspace: '/ws', schema: 1, updatedAt: 'x', paths: { a: 'yes' }, slugs: {},
    }).success).toBe(false)
    expect(presentedDomain.tables.ledgers.valueSchema.safeParse({
      workspace: '/ws', schema: 1, updatedAt: 'x', paths: new Date(), slugs: {},
    }).success).toBe(false)
    // storageDomainOf when ctx.get throws -> returns undefined safely
    const { storageDomainOf } = await import('../../../packages/company-pack/src/host/ledger/presented-domain.ts')
    const throwingGetCtx = new Context()
    vi.spyOn(throwingGetCtx, 'get').mockImplementation(() => { throw new Error('get boom') })
    expect(storageDomainOf(throwingGetCtx)).toBeUndefined()
    await throwingGetCtx.fiber.dispose()
    // fileStore.read with corrupt JSON -> corrupt state
    const badFileStore = await createPresentedLedgerStore(throwingGetCtx, env.home, `${env.workspace}-corrupt`)
    mkdirSync(dirname(ledgerFilePath(env.home, `${env.workspace}-corrupt`)), { recursive: true })
    writeFileSync(ledgerFilePath(env.home, `${env.workspace}-corrupt`), '{not-json')
    expect(badFileStore.read().status).toBe('corrupt')

    // openPresentedDomainHandle falls back to fileStore when ctx.effect throws
    const { ctx: badEffectCtx, warns } = ctxWith({ open: async () => fakeDomain().handle })
    vi.spyOn(badEffectCtx, 'effect').mockImplementation(() => { throw new Error('inactive effect') })
    const fallbackStore = await createPresentedLedgerStore(badEffectCtx, env.home, env.workspace)
    expect(fallbackStore.kind).toBe('file')
    expect(warns.some(w => w.includes('lifecycle hook failed'))).toBe(true)

    // Late-resolved open closes handle and returns fileStore when ctx disposed during open()
    let resolveOpen: ((h: unknown) => void) | undefined
    let closed = false
    const { ctx: lateCtx } = ctxWith({
      open: () => new Promise((res) => { resolveOpen = res }),
    })
    const opening = createPresentedLedgerStore(lateCtx, env.home, env.workspace)
    await lateCtx.fiber.dispose()
    resolveOpen?.({
      name: presentedDomain.name,
      table: () => ({ get: () => undefined, put: async () => {} }),
      close: async () => { closed = true },
    })
    const lateStore = await opening
    expect(lateStore.kind).toBe('file')
    expect(closed).toBe(true)

    // auditLedger in en language with corrupt & unsupported ledger states
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, '2026-12-23-en'), { recursive: true })
    const enRel = `${RUN_BUNDLE_PATHS.deliverables}/2026-12-23-en/final.md`
    writeFileSync(join(env.workspace, enRel), '# final\n')
    const corruptStore: PresentedLedgerStore = {
      kind: 'file',
      workspace: env.workspace,
      read: () => ({ status: 'corrupt', path: '/x', error: '坏' }),
      write: async () => ({ warning: '中文错', warningEn: 'EN write fail' }),
      close: () => {},
    }
    const enCorrupt = await auditLedger(env.workspace, corruptStore, enRel, true, new Date(), 'en')
    expect(enCorrupt.warning).toContain('corrupt record')
    const unsupportedStore: PresentedLedgerStore = {
      ...corruptStore,
      read: () => ({ status: 'unsupported', path: '/x', schema: 99, error: 'too new' }),
    }
    const enUnsup = await auditLedger(env.workspace, unsupportedStore, enRel, true, new Date(), 'en')
    expect(enUnsup.warning).toContain('unsupported schema')
    const failWriteStore: PresentedLedgerStore = {
      ...corruptStore,
      read: () => ({ status: 'ok', path: '/x', ledger: emptyPresentedLedger() }),
    }
    const enFailWrite = await auditLedger(env.workspace, failWriteStore, enRel, true, new Date(), 'en')
    expect(enFailWrite.warning).toBe('EN write fail')
  })
})

// 负例留证 2026-12-25：slug: "alpha 坏引号时 presented 账本写入带引号键 "\"alpha" → BUG-1159 修复前红，修复后绿。
describe('R8-F7 BUG-1159 presented ledger bad-quote slug fallback', () => {
  it('BUG-1159：坏引号 slug 的 presented 账本与路径索引不写带引号键，回落目录名 alpha', async () => {
    const { presentedFromEvent } =
      await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const { RUN_BUNDLE_PATHS } = await import('../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts')
    const dir = join(env.workspace, RUN_BUNDLE_PATHS.deliverables, 'alpha')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'meta.md'), 'slug: "alpha\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n', 'utf8')
    writeFileSync(join(dir, 'final.md'), '# final\n', 'utf8')
    const fromEvent = presentedFromEvent({ data: { files: [{ path: join(dir, 'final.md') }] } }, env.workspace)
    expect([...fromEvent.slugs]).toEqual(['alpha'])
    const store = await createPresentedLedgerStore(ctxWith(undefined).ctx, env.home, env.workspace)
    await recordLedger(store, fromEvent, new Date('2026-12-25T00:00:00Z'))
    const state = store.read()
    expect(state.status).toBe('ok')
    if (state.status !== 'ok') return
    expect(Object.keys(state.ledger.slugs)).toContain('alpha')
    expect(Object.keys(state.ledger.slugs)).not.toContain('"alpha')
    expect(Object.keys(state.ledger.dirSlugs ?? {})).toContain('alpha')
  })
})

describe('presented-schema 单源解析：高版本 unsupported 与 __proto__ 零污染（W1-S1）', () => {
  it('fileStore 与 parsePresentedLedgerRecord 对 schema:2 均返回 unsupported，且对 __proto__ 保持 null 原型', async () => {
    const { parsePresentedLedgerRecord } =
      await import('../../../packages/company-pack/src/host/ledger/presented-schema.ts')
    const v2 = JSON.stringify({
      schema: 2,
      workspace: env.workspace,
      updatedAt: '2026-12-26T00:00:00.000Z',
      paths: {},
      slugs: {},
    })
    expect(parsePresentedLedgerRecord(JSON.parse(v2), 'ledger.json')).toMatchObject({ status: 'unsupported', schema: 2 })

    const fallbackFile = ledgerFilePath(env.home, env.workspace)
    mkdirSync(dirname(fallbackFile), { recursive: true })
    writeFileSync(fallbackFile, v2, 'utf8')
    const store = await createPresentedLedgerStore(ctxWith(undefined).ctx, env.home, env.workspace)
    expect(store.read()).toMatchObject({ status: 'unsupported', schema: 2 })

    const protoRaw = '{"schema":1,"updatedAt":"2026-12-26T00:00:00.000Z","paths":{"__proto__":true},"slugs":{}}'
    writeFileSync(fallbackFile, protoRaw, 'utf8')
    const protoState = store.read()
    expect(protoState.status).toBe('ok')
    if (protoState.status !== 'ok') return
    expect(Object.getPrototypeOf(protoState.ledger.paths)).toBeNull()
    expect(Object.hasOwn(protoState.ledger.paths, '__proto__')).toBe(true)

    const parsedProto = parsePresentedLedgerRecord(JSON.parse(protoRaw), fallbackFile)
    expect(parsedProto.status).toBe('ok')
    if (parsedProto.status !== 'ok') return
    expect(Object.getPrototypeOf(parsedProto.ledger.paths)).toBeNull()
    expect(Object.hasOwn(parsedProto.ledger.paths, '__proto__')).toBe(true)
  })
})

describe('W3-S1：presented-ledger 可选 finalSha256 绑定与向后兼容', () => {
  it('呈交记录落盘 finalSha256 并检出呈交后篡改；旧账本无该字段不报 corrupt 且判 untracked', async () => {
    const {
      presentedFromEvent,
      presentedFinalDrift,
      sha256Text,
    } = await import('../../../packages/company-pack/src/host/ledger/presented-ledger.ts')
    const { parsePresentedLedgerRecord } =
      await import('../../../packages/company-pack/src/host/ledger/presented-schema.ts')

    const dir = join(env.workspace, RUN_BUNDLE_PATHS.deliverables, '2026-12-26-hash-deal')
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-12-26-hash-deal/final.md`
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'final.md'), '# Original Final v1\n', 'utf8')

    // 1. 旧账本缺少 finalSha256 视为合法并返 untracked
    const fallbackFile = ledgerFilePath(env.home, env.workspace)
    const legacyRaw = JSON.stringify({
      schema: 1,
      workspace: env.workspace,
      updatedAt: '2026-12-25T00:00:00.000Z',
      paths: { [rel]: true },
      slugs: { 'hash-deal': true },
    })
    mkdirSync(dirname(fallbackFile), { recursive: true })
    writeFileSync(fallbackFile, legacyRaw, 'utf8')
    const store = await createPresentedLedgerStore(ctxWith(undefined).ctx, env.home, env.workspace)
    const legacyState = store.read()
    expect(legacyState.status).toBe('ok')
    if (legacyState.status !== 'ok') return
    expect(presentedFinalDrift(legacyState.ledger, rel, '# Modified\n')).toEqual({ status: 'untracked' })

    // 2. 新呈交事件写入 finalSha256 并穿透 domain/file store，修改 final.md 后检出 drift
    const obs = presentedFromEvent({ data: { files: [{ path: join(dir, 'final.md') }] } }, env.workspace)
    expect(obs.finalSha256?.[rel]).toBe(sha256Text('# Original Final v1\n'))
    const recorded = await recordLedger(store, obs, new Date('2026-12-26T00:00:00.000Z'))
    expect(recorded.warning).toBeUndefined()
    const reread = store.read()
    expect(reread.status).toBe('ok')
    if (reread.status !== 'ok') return
    expect(Object.getPrototypeOf(reread.ledger.finalSha256)).toBeNull()
    expect(presentedFinalDrift(reread.ledger, rel, '# Original Final v1\n').status).toBe('match')
    expect(presentedFinalDrift(reread.ledger, rel, '# Tampered After Present\n')).toMatchObject({
      status: 'drift',
      recorded: sha256Text('# Original Final v1\n'),
      actual: sha256Text('# Tampered After Present\n'),
    })

    // 3. 人工 audit true 同步刷新 finalSha256；audit false 清除陈旧摘要；__proto__ 键安全往返
    writeFileSync(join(dir, 'final.md'), '# Audited Final v2\n', 'utf8')
    const audited = await auditLedger(env.workspace, store, rel, true, new Date('2026-12-26T01:00:00.000Z'))
    expect(audited.warning).toBeUndefined()
    expect(audited.ledger?.finalSha256?.[rel]).toBe(sha256Text('# Audited Final v2\n'))

    const vetoed = await auditLedger(env.workspace, store, rel, false, new Date('2026-12-26T02:00:00.000Z'))
    expect(vetoed.warning).toBeUndefined()
    expect(vetoed.ledger?.finalSha256).toBeUndefined()

    const protoHex = sha256Text('# proto\n')
    const protoHashRaw = `{"schema":1,"updatedAt":"2026-12-26T00:00:00.000Z","paths":{},"slugs":{},"finalSha256":{"__proto__":"${protoHex}"}}`
    writeFileSync(fallbackFile, protoHashRaw, 'utf8')
    const protoHashState = store.read()
    expect(protoHashState.status).toBe('ok')
    if (protoHashState.status === 'ok') {
      expect(Object.getPrototypeOf(protoHashState.ledger.finalSha256)).toBeNull()
      expect(Object.hasOwn(protoHashState.ledger.finalSha256 ?? {}, '__proto__')).toBe(true)
    }
    const parsedProtoHash = parsePresentedLedgerRecord(JSON.parse(protoHashRaw), fallbackFile)
    expect(parsedProtoHash.status).toBe('ok')
    if (parsedProtoHash.status === 'ok') {
      expect(Object.getPrototypeOf(parsedProtoHash.ledger.finalSha256)).toBeNull()
      expect(Object.hasOwn(parsedProtoHash.ledger.finalSha256 ?? {}, '__proto__')).toBe(true)
    }
  })

  it('H3: *AndSync serializes ledger write + derived sync and isolates failures', async () => {
    const domain = fakeDomain()
    const store = await domainStoreWith({ open: async () => domain.handle })
    const dirA = '2026-12-28-h3-a'
    const dirB = '2026-12-28-h3-b'
    const relA = `${RUN_BUNDLE_PATHS.deliverables}/${dirA}/final.md`
    const relB = `${RUN_BUNDLE_PATHS.deliverables}/${dirB}/final.md`
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dirA), { recursive: true })
    mkdirSync(join(env.workspace, RUN_BUNDLE_PATHS.deliverables, dirB), { recursive: true })
    writeFileSync(join(env.workspace, relA), '# h3 a\n')
    writeFileSync(join(env.workspace, relB), '# h3 b\n')

    const boot = await ensureLedgerAndSync(store, ledger => Object.keys(ledger.ledger.paths).length)
    expect(boot.bootstrap.needsScan).toBe(true)
    expect(boot.synced).toBe(0)

    // Interleaved recordLedgerAndSync (paused inside onCommitted) + auditLedgerAndSync must never overlap.
    const order: string[] = []
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })
    let notifyFirstEntered!: () => void
    const firstEntered = new Promise<void>((resolve) => { notifyFirstEntered = resolve })

    const p1 = recordLedgerAndSync(store, { paths: [relA] }, async (ledger) => {
      order.push('sync-a:start')
      notifyFirstEntered()
      await firstGate
      expect(ledger.paths[relA]).toBe(true)
      expect(ledger.paths[relB]).toBeUndefined()
      order.push('sync-a:end')
      return 'synced-a'
    })
    await firstEntered
    const p2 = auditLedgerAndSync(env.workspace, store, relB, true, (ledger, auditedPath) => {
      order.push(`sync-b:${auditedPath}`)
      expect(ledger.paths[relA]).toBe(true)
      expect(ledger.paths[relB]).toBe(true)
      return 'synced-b'
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(order).toEqual(['sync-a:start'])
    releaseFirst()
    const [r1, r2] = await Promise.all([p1, p2])
    expect(order).toEqual(['sync-a:start', 'sync-a:end', `sync-b:${relB}`])
    expect(r1.synced).toBe('synced-a')
    expect(r2.synced).toBe('synced-b')

    // Throwing onCommitted rejects caller without poisoning subsequent queued operations.
    await expect(
      recordLedgerAndSync(store, { paths: [relA] }, () => { throw new Error('catalog boom') }),
    ).rejects.toThrow('catalog boom')
    const afterThrow = await recordLedgerAndSync(store, { paths: [relA] }, () => 'recovered')
    expect(afterThrow.synced).toBe('recovered')

    // Invalid audit path / corrupt ledger skip onCommitted.
    const invalidSpy = vi.fn(() => 'should-not-run')
    const invalidRes = await auditLedgerAndSync(env.workspace, store, 'notes/not-final.md', true, invalidSpy)
    expect(invalidRes.warning).toBeDefined()
    expect(invalidRes.synced).toBeUndefined()
    expect(invalidSpy).not.toHaveBeenCalled()

    const corruptStore: PresentedLedgerStore = {
      kind: 'file',
      workspace: env.workspace,
      read: () => ({ status: 'corrupt', path: 'ledger.json', error: 'bad json' }),
      write: async ledger => ({ ledger }),
      close: () => {},
    }
    const corruptRecordSpy = vi.fn(() => 'nope')
    const corruptAuditSpy = vi.fn(() => 'nope')
    expect((await recordLedgerAndSync(corruptStore, { paths: [relA] }, corruptRecordSpy)).warning).toBeDefined()
    expect((await auditLedgerAndSync(env.workspace, corruptStore, relB, true, corruptAuditSpy)).warning).toBeDefined()
    expect(corruptRecordSpy).not.toHaveBeenCalled()
    expect(corruptAuditSpy).not.toHaveBeenCalled()
  })
})
