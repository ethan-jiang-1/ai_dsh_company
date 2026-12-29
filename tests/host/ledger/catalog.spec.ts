// 负例留证 2026-12-14：BUG-707 —— 恢复 slugs[metaSlug] 的 true 回退 ⇒ decoy 给 victim 盖章断言红。
// 负例留证 2026-11-13：presented 写回 temp+rename 不捕获目录 ⇒ 原 setPresentedAudit（现已迁至 auditLedger）抛 EISDIR（BUG-138）；safe 写 + 捕获即绿。
// 负例留证 2026-11-18：deliverables 子目录 symlink 被静默跳过、warnings 为空（BUG-231）；加 symlink warning 后绿。
// 负例留证 2026-11-18：`slug:` 空值被当已声明（entry.slug=''）（BUG-232）；回退目录名 + warning 后绿。
// 负例留证 2026-11-18：meta/ledger chmod 000 直接抛 EACCES（BUG-238）；catch 成 warning 后绿。
// 负例留证 2026-11-18：final chmod 000 仍 final:true、warnings 空（BUG-239）；按不可读降级后绿。
// 负例留证 2026-11-18：零字节 final 仍 present（BUG-259）；按空文件降级后绿。
// 负例留证 2026-11-18：catalog.json symlink 被静默替换（BUG-260）；拒绝写后绿。
/**
 * 成品目录 host 生成器（2026-10-25；2026-11-01 v3 路径）的 keyless 判据。
 *
 * 判据：①空盘也生成 schema 1 的空目录；②条目未变时二次生成不写；
 * ③present 事件按 `.dsh-company/deliverables.../final.md` 投影；④meta/台账解析与仓库口径一致；
 * ⑤一个 workspace 的扫描不读另一个。
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  auditRelPath,
  catalogPath,
  emptyPresentedLedger,
  ensureSecondaryWorkspaceCatalog,
  mergePresented,
  presentedFromEvent,
  presentedOf,
  presentedFromSessions,
  readCatalog,
  readCatalogState,
  regenerateCatalog,
  scanCatalogEntries,
} from '../../../packages/company-pack/src/host/ledger/catalog.ts'
import {
  auditLedger,
  createPresentedLedgerStore,
  ledgerFilePath,
  type PresentedLedgerStore,
} from '../../../packages/company-pack/src/host/ledger/presented-domain.ts'
import {
  ledgerSlugsFromText,
  parseMeta,
  slugFromDirName,
} from '../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { parseMotionLedger } from '../../../packages/company-pack/src/lib/accounting/ledger.ts'
import { parseCatalog } from '../../../packages/company-pack/src/client/contract/deliverables-index.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { makeTempDir } from '../../support/temp-env.ts'

const roots: string[] = []
const ctxDisposers: Array<() => Promise<void>> = []

async function ledgerStoreFor(
  workspaceRoot: string,
  dshHome = makeTempDir('catalog-dsh-'),
): Promise<{ store: PresentedLedgerStore; dshHome: string }> {
  if (!roots.includes(dshHome)) roots.push(dshHome)
  const ctx = new Context()
  ctxDisposers.push(() => ctx.fiber.dispose())
  const store = await createPresentedLedgerStore(ctx, dshHome, workspaceRoot)
  return { store, dshHome }
}
/**
 * 与 {@link workspace} 相同，但**先把 kb 目录准备好**（BUG-651 用例要在它上面 chmod）。
 * @returns 临时公司根（已含 `.dsh-company/kb`）。
 */
function workspaceKeepingKb(): string {
  const root = workspace()
  mkdirSync(join(root, RUN_BUNDLE_PATHS.kb), { recursive: true })
  return root
}

function workspace(): string {
  const dir = makeTempDir('catalog-')
  roots.push(dir)
  mkdirSync(join(dir, RUN_BUNDLE_PATHS.kb), { recursive: true })
  writeFileSync(join(dir, RUN_BUNDLE_PATHS.ledger), '| slug | 日期 | 一句话结论 | 参与 |\n|---|---|---|---|\n')
  return dir
}
function deliverable(root: string, dir = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha`): string {
  const path = join(root, dir)
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'final.md'), '# final\n')
  writeFileSync(join(path, 'meta.md'), 'slug: alpha\nkickoff: 2026-10-25\ntype: decision\nresult: completed\nsummary: 做完了\n')
  return path
}

afterEach(async () => {
  while (ctxDisposers.length > 0) await ctxDisposers.pop()!()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('meta/catalog 纯逻辑', () => {
  it('解析中文字段与首现值，剥日期前缀', () => {
    const meta = parseMeta('slug: alpha\ntype: decision\nresult: completed\nevents: 第一版\n')
    expect(meta.fields.get('type')).toBe('decision')
    expect(meta.fields.get('result')).toBe('completed')
    expect(slugFromDirName('2026-10-25-alpha')).toBe('alpha')
  })

  it('台账解析只认表行首列', () => {
    const header = '| slug | date | type | participants | wallClock | deliverable | summary |\n|---|---|---|---|---|---|---|\n'
    const slugs = ledgerSlugsFromText(`${header}| alpha | 2026-10-25 | decision | ceo | 1m | ✅ | s |\n| beta | 2026-10-26 | decision | ceo | 1m | ✅ | s |\n`)
    expect([...slugs]).toEqual(['alpha', 'beta'])
  })
})

describe('host catalog', () => {
  it('空盘生成空目录，二次生成不写（字节稳定）', () => {
    const root = workspace()
    const first = regenerateCatalog(root)
    expect(first.written).toBe(true)
    expect(first.catalog?.counts.total).toBe(0)
    const before = readFileSync(catalogPath(root), 'utf8')
    const second = regenerateCatalog(root)
    expect(second.written).toBe(false)
    expect(readFileSync(catalogPath(root), 'utf8')).toBe(before)
  })

  it('present 事件投影 path/slug，归档后仍保留', () => {
    const root = workspace()
    deliverable(root)
    regenerateCatalog(root)
    const catalog = readCatalog(root)
    expect(catalog?.entries).toHaveLength(1)
    expect(catalog?.entries[0]?.presented).toBeNull()

    const event = { data: { files: [{ path: join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha/final.md') }] } }
    const observed = presentedFromEvent(event, root)
    const expected = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`
    expect([...observed.paths]).toEqual([expected])
    expect([...observed.slugs]).toEqual(['alpha'])

    const ledger = mergePresented(emptyPresentedLedger(), observed)
    const afterPresent = regenerateCatalog(root, ledger)
    expect(afterPresent.catalog?.entries[0]?.presented).toBe(true)
    expect(afterPresent.catalog?.counts.presented).toBe(1)

    mkdirSync(join(root, RUN_BUNDLE_PATHS.archive), { recursive: true })
    renameSync(join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha'), join(root, RUN_BUNDLE_PATHS.archive, '2026-10-25-alpha'))
    const archived = regenerateCatalog(root, ledger)
    expect(archived.catalog?.entries[0]?.root).toBe(RUN_BUNDLE_PATHS.archive)
    expect(archived.catalog?.entries[0]?.presented).toBe(true)
  })

  it('账本里的 presented=false 是权威：索引重生成不会把它冲成未核', () => {
    const root = workspace()
    deliverable(root)
    const ledger = {
      schema: 1 as const,
      updatedAt: '2026-10-27T00:00:00.000Z',
      paths: { [`${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`]: false },
      slugs: {},
    }
    expect(regenerateCatalog(root, ledger).catalog?.entries[0]?.presented).toBe(false)
  })

  it('false 只按精确 path 生效；同 slug 新件不继承未 present', () => {
    const root = workspace()
    deliverable(root)
    const ledger = {
      schema: 1 as const,
      updatedAt: '2026-10-27T00:00:00.000Z',
      paths: { [`${RUN_BUNDLE_PATHS.deliverables}/2026-10-24-alpha/final.md`]: false },
      slugs: { alpha: false },
    }
    expect(regenerateCatalog(root, ledger).catalog?.entries[0]?.presented).toBeNull()

    const exact = {
      ...ledger,
      paths: { [`${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`]: false },
    }
    expect(regenerateCatalog(root, exact).catalog?.entries[0]?.presented).toBe(false)
  })

  it('catalog schema 2 → unsupported（host 可告警），坏 JSON → corrupt', () => {
    const root = workspace()
    writeFileSync(catalogPath(root), JSON.stringify({ schema: 2, entries: [] }))
    expect(readCatalogState(root)).toMatchObject({ status: 'unsupported', schema: 2 })
    writeFileSync(catalogPath(root), '{ bad json')
    expect(readCatalogState(root).status).toBe('corrupt')
  })

  it('坏 catalog JSON：readCatalog 返回 null，regenerate 重建且不留 .tmp', () => {
    const root = workspace()
    deliverable(root)
    writeFileSync(catalogPath(root), '{ definitely not json')
    expect(readCatalog(root)).toBeNull()
    const result = regenerateCatalog(root)
    expect(result.catalog?.entries).toHaveLength(1)
    expect(readdirSync(join(root, RUN_BUNDLE_PATHS.kb)).some(name => name.endsWith('.tmp'))).toBe(false)
  })

  // 负例留证 2026-11-19：坏索引被静默覆盖，无 warning、旧字节丢失（BUG-276）；备份 + warning 后绿。
  it('旧 catalog JSON 损坏 → warning 且旧字节备份到 .bak（BUG-276）', () => {
    const root = workspace()
    deliverable(root)
    const path = catalogPath(root)
    const oldBytes = '{ definitely not json'
    writeFileSync(path, oldBytes)
    const result = regenerateCatalog(root)
    expect(result.warnings.some(warning => warning.includes('旧索引') && warning.includes('重建'))).toBe(true)
    expect(existsSync(`${path}.bak`)).toBe(true)
    expect(readFileSync(`${path}.bak`, 'utf8')).toBe(oldBytes)
  })

  it('kb 目录不可写：备份与写入各降级成 warning，不抛（BUG-276 边界）', () => {
    const root = workspace()
    deliverable(root)
    const path = catalogPath(root)
    writeFileSync(path, '{ definitely not json')
    const kb = join(root, RUN_BUNDLE_PATHS.kb)
    chmodSync(kb, 0o500)
    try {
      const result = regenerateCatalog(root)
      expect(result.written).toBe(false)
      expect(result.warnings.some(warning => warning.includes('备份失败'))).toBe(true)
      expect(result.warnings.some(warning => warning.includes('写入失败'))).toBe(true)
    } finally {
      chmodSync(kb, 0o755)
    }
  })

  it('旧索引的备份目标被目录占用：跳过备份 + warning，仍重建（BUG-276 边界）', () => {
    const root = workspace()
    deliverable(root)
    const path = catalogPath(root)
    writeFileSync(path, '{ definitely not json')
    mkdirSync(`${path}.bak`)
    const result = regenerateCatalog(root)
    expect(result.warnings.some(warning => warning.includes('跳过旧索引备份'))).toBe(true)
    expect(result.written).toBe(true)
  })

  it('台账命中与未命中都写进目录', () => {
    const root = workspace()
    deliverable(root)
    writeFileSync(join(root, RUN_BUNDLE_PATHS.ledger), '| slug | date | type | participants | wallClock | deliverable | summary |\n|---|---|---|---|---|---|---|\n| alpha | 2026-10-25 | decision | ceo | 1m | ✅ | s |\n')
    const catalog = regenerateCatalog(root).catalog
    expect(catalog?.entries[0]?.ledgered).toBe(true)
    expect(catalog?.counts.unledgered).toBe(0)
  })

  it('deliverables 子目录 symlink → warning 且不纳入（BUG-231）', () => {
    const root = workspace()
    const base = join(root, RUN_BUNDLE_PATHS.deliverables)
    mkdirSync(join(base, '2026-10-25-real'), { recursive: true })
    writeFileSync(join(base, '2026-10-25-real', 'meta.md'), 'slug: real\n')
    writeFileSync(join(base, '2026-10-25-real', 'final.md'), '# final\n')
    symlinkSync(join(base, '2026-10-25-real'), join(base, '2026-10-25-linked'))
    const result = regenerateCatalog(root)
    expect(result.catalog?.entries.map(entry => entry.dir)).toEqual(['2026-10-25-real'])
    expect(result.warnings.some(warning => warning.includes('2026-10-25-linked') && warning.includes('symlink'))).toBe(true)
  })

  it('meta.md / ledger 不可读 → warning 降级，不抛（BUG-238）', () => {
    const root = workspace()
    const dir = deliverable(root)
    const meta = join(dir, 'meta.md')
    const ledger = join(root, RUN_BUNDLE_PATHS.ledger)
    try {
      chmodSync(meta, 0o000)
      const metaResult = regenerateCatalog(root)
      expect(metaResult.warnings.some(warning => warning.includes('不可读'))).toBe(true)
      chmodSync(meta, 0o644)
      chmodSync(ledger, 0o000)
      const ledgerResult = regenerateCatalog(root)
      expect(ledgerResult.warnings.some(warning => warning.includes('不可读'))).toBe(true)
    } finally {
      chmodSync(meta, 0o644)
      chmodSync(ledger, 0o644)
    }
  })

  it('零字节 final → 不算 present，出 warning（BUG-259）', () => {
    const root = workspace()
    const dir = deliverable(root)
    writeFileSync(join(dir, 'final.md'), '')
    const result = regenerateCatalog(root)
    expect(result.catalog?.entries).toEqual([])
    expect(result.warnings.some(warning => warning.includes('为空'))).toBe(true)
  })

  // 负例留证 2026-11-19：纯空白 final.md（'   \n'）仍 final:true、warnings 空（BUG-275）；按 trim 判空后绿。
  it('纯空白 final.md → final:false 且 warning 点名路径（BUG-275）', () => {
    const root = workspace()
    const dir = deliverable(root)
    const final = join(dir, 'final.md')
    writeFileSync(final, '   \n')
    const scan = scanCatalogEntries(root, emptyPresentedLedger())
    expect(scan.entries[0]?.final).toBe(false)
    expect(scan.warnings.some(warning => warning.includes(final))).toBe(true)
  })

  it('catalog.json 是 symlink → 拒绝写并 warning（BUG-260）', () => {
    const root = workspace()
    deliverable(root)
    const target = join(root, 'elsewhere.json')
    symlinkSync(target, catalogPath(root))
    const result = regenerateCatalog(root)
    expect(result.written).toBe(false)
    expect(result.warnings.some(warning => warning.includes('symlink'))).toBe(true)
    expect(existsSync(target)).toBe(false)
  })

  it('final.md 不可读 → 不算 present，出 warning（BUG-239）', () => {
    const root = workspace()
    const dir = deliverable(root)
    const final = join(dir, 'final.md')
    try {
      chmodSync(final, 0o000)
      const result = regenerateCatalog(root)
      expect(result.catalog?.entries).toEqual([])
      expect(result.warnings.some(warning => warning.includes('不可读'))).toBe(true)
    } finally {
      chmodSync(final, 0o644)
    }
  })

  it('meta.md 的空 slug 回退目录名并 warning（BUG-232）', () => {
    const root = workspace()
    const dir = join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-empty')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'meta.md'), 'slug:\n')
    writeFileSync(join(dir, 'final.md'), '# final\n')
    const result = regenerateCatalog(root)
    expect(result.catalog?.entries[0]?.slug).toBe('empty')
    expect(result.warnings.some(warning => warning.includes('slug 为空'))).toBe(true)
  })

  it('两个 workspace 的扫描不互相串', () => {
    const a = workspace()
    const b = workspace()
    deliverable(a)
    deliverable(b)
    expect(regenerateCatalog(a).catalog?.entries[0]?.slug).toBe('alpha')
    expect(regenerateCatalog(b).catalog?.entries[0]?.slug).toBe('alpha')
    expect(readCatalog(a)?.entries[0]?.presented).toBeNull()
    expect(readCatalog(b)?.entries[0]?.presented).toBeNull()
  })

  it('presentedFromSessions：只扫 workspace 内会话，收集事件并释放 observation', async () => {
    const root = workspace()
    deliverable(root)
    mkdirSync(join(root, 'sub'), { recursive: true })
    const disposed: string[] = []
    const expected = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`
    const events = new Map<string, unknown[]>([
      ['s-in', [{ type: 'deliverables/presented', data: { files: [{ path: join(root, expected) }] } }]],
      ['s-sub', [{ type: 'deliverables/presented', data: { files: [{ path: join(root, expected) }] } }]],
      ['s-out', [{ type: 'deliverables/presented', data: { files: [{ path: '/tmp/elsewhere/final.md' }] } }]],
    ])
    const query = {
      listSessions: async () => [
        { header: { id: 's-in', cwd: root } },
        { header: { id: 's-sub', cwd: join(root, 'sub') } },
        { header: { id: 's-out', cwd: '/tmp/elsewhere' } },
      ],
      observeSession: async (id: string) => ({
        events: (events.get(id) ?? []) as { type?: string; data?: unknown }[],
        [Symbol.dispose]: () => { disposed.push(id) },
      }),
    }
    const result = await presentedFromSessions(query, root)
    expect(result.scanned).toBe(2)
    expect([...(result.paths ?? [])]).toEqual([expected])
    expect([...(result.slugs ?? [])]).toEqual(['alpha'])
    expect(disposed.sort()).toEqual(['s-in', 's-sub'])
  })

  it('auditRelPath 只认交付物根下的 final.md（拒绝 meta / 穿越 / 外部绝对路径）', () => {
    const root = workspace()
    deliverable(root)
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`
    expect(auditRelPath(root, rel)).toEqual({ rel })
    expect(auditRelPath(root, join(root, rel))).toEqual({ rel })
    expect(auditRelPath(root, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/meta.md`).warning).toContain('final.md')
    expect(auditRelPath(root, '../escape/final.md').warning).toBeDefined()
    expect(auditRelPath(root, '/tmp/elsewhere/final.md').warning).toBeDefined()
  })

  // 负例留证 2026-12-05：BUG-530 —— auditRelPath 对 companyHome 与 rawPath 未做盘根 canonicalPath 对账 ⇒ 工作区路径含 symlink 别名（如 macOS /tmp vs
  // /private/tmp）时双向误拒，本用例红；仅对盘根前缀 canonicalPath 对账后绿。BUG-530
  it('BUG-530：auditRelPath 在 symlink 别名工作区根（如 /tmp vs /private/tmp）下双向接受合法 final.md', async () => {
    const { symlinkSync, realpathSync } = await import('node:fs')
    const realWs = workspace()
    deliverable(realWs)
    const canonWs = realpathSync(realWs)
    const aliasParent = workspace()
    const aliasWs = join(aliasParent, 'ws-alias')
    symlinkSync(canonWs, aliasWs)
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`

    expect(auditRelPath(aliasWs, join(canonWs, rel))).toEqual({ rel })
    expect(auditRelPath(canonWs, join(aliasWs, rel))).toEqual({ rel })
    // 盘外路径即使含相同后缀仍被拒绝
    expect(auditRelPath(canonWs, join(aliasParent, 'other', rel)).warning).toBeDefined()
  })

  it('auditLedger：true 同时写 path+slug；false 只认精确 path；账本可回读', async () => {
    const root = workspace()
    deliverable(root)
    const { store, dshHome } = await ledgerStoreFor(root)
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`
    const yes = await auditLedger(root, store, rel, true, new Date('2026-11-03T00:00:00Z'))
    expect(yes.path).toBe(rel)
    expect(yes.ledger?.paths[rel]).toBe(true)
    expect(yes.ledger?.slugs.alpha).toBe(true)
    const read = store.read()
    expect(read.status).toBe('ok')
    const no = await auditLedger(root, store, rel, false)
    expect(no.ledger?.paths[rel]).toBe(false)
    // 坏账本不被覆盖，返回可读 warning
    const ledgerPath = ledgerFilePath(dshHome, root)
    mkdirSync(dirname(ledgerPath), { recursive: true })
    writeFileSync(ledgerPath, '{not-json')
    const bad = await auditLedger(root, store, rel, true)
    expect(bad.warning).toContain('损坏')
  })

  it('meta 缺行/枚举外标出 metaProblem，不冒充形状通过', () => {
    const root = workspace()
    const dir = deliverable(root)
    writeFileSync(join(dir, 'meta.md'), 'slug: alpha\nkickoff: 2026-10-25\ntype: decision\nresult: complete\n')
    const catalog = regenerateCatalog(root).catalog
    expect(catalog?.entries[0]?.metaProblem).toContain('result 不在词表')
  })

  it('host 生成物可被页签 parser 解析（schema 边界）', () => {
    const root = workspace()
    deliverable(root)
    regenerateCatalog(root)
    const parsed = parseCatalog(readFileSync(catalogPath(root), 'utf8'))
    expect(parsed?.entries[0]?.slug).toBe('alpha')
    expect(parsed?.entries[0]?.metaProblem).toBeNull()
    expect(parsed?.entries[0]?.root).toBe(RUN_BUNDLE_PATHS.deliverables)
  })
})

describe('坏形状：存在 ≠ 可读普通文件', () => {
  it('final.md / meta.md 是目录：不抛、不产生假 final、warnings 点名', () => {
    const root = workspace()
    const dir = join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-baddir')
    mkdirSync(join(dir, 'final.md'), { recursive: true })
    mkdirSync(join(dir, 'meta.md'), { recursive: true })
    const result = regenerateCatalog(root)
    expect(result.warnings.some(warning => warning.includes('final.md'))).toBe(true)
    expect(result.warnings.some(warning => warning.includes('meta.md'))).toBe(true)
    expect(result.catalog?.entries.some(item => item.dir === '2026-10-25-baddir')).toBe(false)
  })

  it('kb/motion-ledger.md 是目录：不抛 EISDIR，按空账本处理', () => {
    const root = workspace()
    deliverable(root)
    rmSync(join(root, RUN_BUNDLE_PATHS.ledger), { force: true })
    mkdirSync(join(root, RUN_BUNDLE_PATHS.ledger), { recursive: true })
    const result = regenerateCatalog(root)
    expect(result.warnings.some(warning => warning.includes('motion-ledger.md'))).toBe(true)
    expect(result.catalog?.entries.length).toBe(1)
  })

  it('审计不存在的 final.md → 可操作错误，账本不预写 slug', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/nope/final.md`
    const result = await auditLedger(root, store, rel, true)
    expect(result.ledger).toBeUndefined()
    expect(result.warning).toContain('不存在')
    expect(store.read().status).not.toBe('ok')
  })

  it('审计 final.md 是目录 → 拒绝（不是普通文件）', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    const dir = join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-dirfinal')
    mkdirSync(join(dir, 'final.md'), { recursive: true })
    const result = await auditLedger(root, store, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-dirfinal/final.md`, true)
    expect(result.ledger).toBeUndefined()
    expect(result.warning).toContain('不是普通文件')
  })

  it('final.md / meta.md 是 symlink（指向 workspace 外）→ warning 且不纳入成品', () => {
    const root = workspace()
    const outside = mkdtempSync(join(tmpdir(), 'catalog-outside-'))
    const dir = join(root, RUN_BUNDLE_PATHS.deliverables, '2026-11-13-link')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(outside, 'final.md'), '# outside final\n')
    writeFileSync(join(outside, 'meta.md'), 'slug: linked\n')
    symlinkSync(join(outside, 'final.md'), join(dir, 'final.md'))
    symlinkSync(join(outside, 'meta.md'), join(dir, 'meta.md'))
    const result = regenerateCatalog(root)
    expect(result.catalog?.entries.some(entry => entry.dir === '2026-11-13-link')).toBe(false)
    expect(result.warnings.some(warning => warning.includes('symlink'))).toBe(true)
    rmSync(outside, { recursive: true, force: true })
  })

  it('扫描根是文件/symlink → warning 不抛；catalog 输出是目录 → written:false', () => {
    const root = workspace()
    const deliverables = join(root, RUN_BUNDLE_PATHS.deliverables)
    rmSync(deliverables, { recursive: true, force: true })
    writeFileSync(deliverables, 'not a dir')
    const first = regenerateCatalog(root)
    expect(first.warnings.some(warning => warning.includes('不是目录'))).toBe(true)
    // 输出路径被目录占用
    rmSync(deliverables, { force: true })
    rmSync(join(root, RUN_BUNDLE_PATHS.catalog), { force: true })
    mkdirSync(join(root, RUN_BUNDLE_PATHS.catalog), { recursive: true })
    const second = regenerateCatalog(root)
    expect(second.written).toBe(false)
    expect(second.warnings.some(warning => warning.includes('目录占用'))).toBe(true)
  })

  it('kb 是 symlink → 拒绝写 catalog，外部目录字节不动', () => {
    const root = workspace()
    const outside = mkdtempSync(join(tmpdir(), 'catalog-outside-kb-'))
    rmSync(join(root, RUN_BUNDLE_PATHS.kb), { recursive: true, force: true })
    symlinkSync(outside, join(root, RUN_BUNDLE_PATHS.kb))
    const result = regenerateCatalog(root)
    expect(result.written).toBe(false)
    expect(result.warnings.some(warning => warning.includes('symlink'))).toBe(true)
    expect(existsSync(join(outside, 'deliverables-index.json'))).toBe(false)
    rmSync(outside, { recursive: true, force: true })
  })

  it('catalog 索引是 symlink → 读面 corrupt，不返回外部条目', () => {
    const root = workspace()
    const outside = mkdtempSync(join(tmpdir(), 'catalog-outside-index-'))
    writeFileSync(join(outside, 'index.json'), JSON.stringify({ schema: 1, generatedAt: 'x', entries: [{ slug: 'fake' }], counts: {} }))
    mkdirSync(join(root, RUN_BUNDLE_PATHS.kb), { recursive: true })
    symlinkSync(join(outside, 'index.json'), join(root, RUN_BUNDLE_PATHS.catalog))
    expect(readCatalogState(root).status).toBe('corrupt')
    rmSync(outside, { recursive: true, force: true })
  })

  it('presented 账本损坏 → corrupt；审计 symlink final → 拒绝且不写账本', async () => {
    const root = workspace()
    const { store, dshHome } = await ledgerStoreFor(root)
    const y = deliverable(root, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-y`)
    const xDir = join(root, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-x')
    mkdirSync(xDir, { recursive: true })
    symlinkSync(join(y, 'final.md'), join(xDir, 'final.md'))
    const audit = await auditLedger(root, store, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-x/final.md`, true)
    expect(audit.ledger).toBeUndefined()
    expect(audit.warning).toContain('symlink')
    expect(store.read().status).not.toBe('ok')

    const ledgerPath = ledgerFilePath(dshHome, root)
    mkdirSync(dirname(ledgerPath), { recursive: true })
    writeFileSync(ledgerPath, '{corrupt')
    expect(store.read().status).toBe('corrupt')
  })

  it('presented 输出被目录占用 → 审计可读失败，不抛 EISDIR（BUG-138）', async () => {
    const root = workspace()
    const { store, dshHome } = await ledgerStoreFor(root)
    deliverable(root, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-a`)
    mkdirSync(ledgerFilePath(dshHome, root), { recursive: true })
    const result = await auditLedger(root, store, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-a/final.md`, true)
    expect(result.ledger).toBeUndefined()
    expect(result.warning).toBeTruthy()
  })
})

// 负例留证 2026-11-24：present 写入退回 slugFromDirName、或 presentedOf 去掉目录名回退 ⇒ 本组红。BUG-357
describe('presented 身份与归档延续（BUG-357）', () => {
  it('meta 自定义 slug：present 写 custom slug，归档后仍 presented: true', () => {
    const root = workspace()
    const dir = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-20-dir-name`
    mkdirSync(join(root, dir), { recursive: true })
    writeFileSync(join(root, dir, 'final.md'), '# final\n')
    writeFileSync(join(root, dir, 'meta.md'), 'slug: custom-name\nkickoff: 2026-11-20\ntype: decision\nresult: completed\nsummary: done\n')
    const rel = `${dir}/final.md`

    const event = { data: { files: [{ path: join(root, rel) }] } }
    const observed = presentedFromEvent(event, root)
    expect([...observed.slugs]).toEqual(['custom-name'])
    const ledger = mergePresented(emptyPresentedLedger(), observed)
    expect(regenerateCatalog(root, ledger).catalog?.entries[0]?.presented).toBe(true)

    mkdirSync(join(root, RUN_BUNDLE_PATHS.archive), { recursive: true })
    renameSync(join(root, dir), join(root, RUN_BUNDLE_PATHS.archive, '2026-11-20-dir-name'))
    expect(regenerateCatalog(root, ledger).catalog?.entries[0]?.presented).toBe(true)
  })

  it('presentedFromEvent：meta 缺失退回目录名 slug', () => {
    const root = workspace()
    const dir = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-20-no-meta`
    mkdirSync(join(root, dir), { recursive: true })
    writeFileSync(join(root, dir, 'final.md'), '# final\n')
    const observed = presentedFromEvent({ data: { files: [{ path: join(root, dir, 'final.md') }] } }, root)
    expect([...observed.slugs]).toEqual(['no-meta'])
  })

  it('自定义 meta slug 不会拿别处的目录名 slug 冒领（BUG-357 复审 finding 3）', () => {
    const other = mergePresented(emptyPresentedLedger(), { paths: [], slugs: ['demo'] })
    expect(presentedOf(other, `${RUN_BUNDLE_PATHS.deliverables}/2026-11-21-demo/final.md`, 'my-custom')).toBe(true) // 旧语义：无 dirSlugs 时 slugs 视作目录名集
    const upgraded = { ...other, dirSlugs: {} }
    expect(presentedOf(upgraded, `${RUN_BUNDLE_PATHS.deliverables}/2026-11-21-demo/final.md`, 'my-custom')).toBeNull()
  })

  it('presentedOf：旧账本只有目录名 slug 时，归档路径也能回退命中', () => {
    const legacy = mergePresented(emptyPresentedLedger(), { paths: [], slugs: ['dir-name'] })
    expect(presentedOf(legacy, `${RUN_BUNDLE_PATHS.archive}/2026-11-20-dir-name/final.md`, 'custom-name')).toBe(true)
  })

  it('升级前账本只有目录名 slug：presentedOf 回退比对，不丢背书', () => {
    const root = workspace()
    const dir = `${RUN_BUNDLE_PATHS.deliverables}/2026-11-20-dir-name`
    mkdirSync(join(root, dir), { recursive: true })
    writeFileSync(join(root, dir, 'final.md'), '# final\n')
    writeFileSync(join(root, dir, 'meta.md'), 'slug: custom-name\nkickoff: 2026-11-20\ntype: decision\nresult: completed\n')
    // 故意只给 slug（不给精确 path），逼 presentedOf 走 dirSlugs 回退（BUG-357 复审 finding 2）。
    const legacy = mergePresented(emptyPresentedLedger(), { paths: [], slugs: ['dir-name'] })
    expect(regenerateCatalog(root, legacy).catalog?.entries[0]?.presented).toBe(true)
  })
})

// 负例留证 2026-11-24：让 slug 集合继续接受非权威表头/重复表头 ⇒ 本组红（与台账面板结论相反）。BUG-362
describe('台账 slug 集合与权威解析同判据（BUG-362 复审）', () => {
  it('非权威表头 ⇒ 空集合（与权威解析一致）', () => {
    const text = '| slug | 日期 |\n|---|---|\n| alpha | 2026-10-25 |\n'
    expect([...ledgerSlugsFromText(text)]).toEqual([])
    expect(parseMotionLedger(text).rows).toEqual([])
  })

  it('重复表头不产出字面量 slug', () => {
    const header = '| slug | date | type | participants | wallClock | deliverable | summary |'
    const text = [header, '|---|---|---|---|---|---|---|', '| a | 2026-10-25 | decision | ceo | 1m | ✅ | s |', header].join('\n')
    expect([...ledgerSlugsFromText(text)]).toEqual(['a'])
  })
})

// 负例留证 2026-11-24：false 审计不写 slug ⇒ 归档后被旧 true 覆盖，本用例红。BUG-383
describe('presented 结论反转随归档延续（BUG-383）', () => {
  it('true → false → 归档：呈现 false，不是旧 true', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    const dir = '2026-11-20-foo'
    const live = join(root, RUN_BUNDLE_PATHS.deliverables, dir, 'final.md')
    mkdirSync(join(root, RUN_BUNDLE_PATHS.deliverables, dir), { recursive: true })
    writeFileSync(join(root, RUN_BUNDLE_PATHS.deliverables, dir, 'meta.md'), 'slug: foo\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n')
    writeFileSync(live, 'body\n')
    const rel = `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
    expect((await auditLedger(root, store, rel, true)).ledger).toBeDefined()
    const after = (await auditLedger(root, store, rel, false)).ledger
    expect(after).toBeDefined()
    expect((after as { dirVeto?: Record<string, boolean> }).dirVeto?.['2026-11-20-foo']).toBe(false)
    expect(presentedOf(after!, rel, 'foo')).toBe(false)
    expect(presentedOf(after!, `${RUN_BUNDLE_PATHS.archive}/${dir}/final.md`, 'foo')).toBe(false)
  })

  it('两次 false 写入不互相覆盖；归档后各自保留否决', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    const makeOne = (dir: string, slug: string): string => {
      const abs = join(root, RUN_BUNDLE_PATHS.deliverables, dir)
      mkdirSync(abs, { recursive: true })
      writeFileSync(join(abs, 'meta.md'), `slug: ${slug}\nkickoff: 2026-11-20\ntype: decision\nresult: accepted\n`)
      writeFileSync(join(abs, 'final.md'), 'body\n')
      return `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
    }
    const a = makeOne('2026-11-20-a', 'a')
    const b = makeOne('2026-11-21-b', 'b')
    await auditLedger(root, store, a, false)
    const ledger = (await auditLedger(root, store, b, false)).ledger!
    expect(presentedOf(ledger, `${RUN_BUNDLE_PATHS.archive}/2026-11-20-a/final.md`, 'a')).toBe(false)
    expect(presentedOf(ledger, `${RUN_BUNDLE_PATHS.archive}/2026-11-21-b/final.md`, 'b')).toBe(false)
  })
})

// 负例留证 2026-12-09：BUG-651。`setPresentedAudit` 原来把 `(error as Error).message` 直接拼进 warning，
// kb 只读时回执是 `审计未写账本：EACCES: permission denied, open '<home>/…/deliverables-presented.json.<uuid>.tmp'`
// （主机绝对路径 + 临时文件名）；改走共享 `writeFailureClause` 后只留 errno 码。
describe('BUG-651：presented 账本写失败原因不含内部路径', () => {
  it('BUG-651：账本目录不可写时 warning 只给 errno 码，不泄漏路径与临时文件名', async () => {
    const root = workspaceKeepingKb()
    deliverable(root)
    const { store, dshHome } = await ledgerStoreFor(root)
    const ledgerDir = dirname(ledgerFilePath(dshHome, root))
    mkdirSync(ledgerDir, { recursive: true })
    chmodSync(ledgerDir, 0o500)
    try {
      const out = await auditLedger(root, store, `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`, true)
      const warning = out.warning ?? ''
      expect(warning).toContain('presented 账本文件写入失败')
      expect(warning).toContain('EACCES')
      expect(warning).not.toContain(dshHome)
      expect(warning).not.toContain(root)
      expect(warning).not.toContain('.tmp')
    } finally {
      chmodSync(ledgerDir, 0o755)
    }
  })
})

// 负例留证 2026-12-09：BUG-654。旧索引不可读/备份失败的告警会被 push 进同一个 warnings 数组；
// 若调用方拿 `warnings.length` 当坏形状条数，审计回执会把它们误报成「N 条坏形状被跳过」。
describe('BUG-654：坏形状条数与其它告警分开计', () => {
  it('BUG-654：旧索引不可读时 badShapeCount 只数扫描阶段的坏形状', () => {
    const root = workspaceKeepingKb()
    deliverable(root)
    // 旧索引损坏 + 备份目标被目录占用（不是坏形状，是"旧字节留不下来"的告警）
    const path = catalogPath(root)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, '{ definitely not json')
    mkdirSync(`${path}.bak`)
    const result = regenerateCatalog(root)
    expect(result.warnings.length).toBeGreaterThan(0)
    expect(result.badShapeCount).toBe(0)
  })

  it('BUG-654：扫描到坏形状时 badShapeCount 与坏形状告警数一致', () => {
    const root = workspaceKeepingKb()
    const dir = deliverable(root)
    // meta.md 换成目录 ⇒ 扫描阶段判为坏形状
    rmSync(join(dir, 'meta.md'), { force: true })
    mkdirSync(join(dir, 'meta.md'))
    const result = regenerateCatalog(root)
    expect(result.badShapeCount).toBeGreaterThan(0)
  })
})

// 负例留证 2026-12-14：BUG-687 —— 去掉 `ensureSecondaryWorkspaceCatalog` 的停写检查 ⇒ v99 次盘被补建
// `kb/deliverables-index.json`，本用例红；接回后绿。
describe('派生索引不写只读/高版本次盘', () => {
  it('BUG-687：v99 次盘不补建索引；健康次盘照常补建', () => {
    const root = mkdtempSync(join(tmpdir(), 'catalog-687-'))
    const primary = join(root, 'primary')
    const v99 = join(root, 'v99')
    const healthy = join(root, 'healthy')
    for (const ws of [primary, v99, healthy]) mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(v99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    try {
      ensureSecondaryWorkspaceCatalog(undefined, v99, primary)
      expect(existsSync(catalogPath(v99))).toBe(false)
      ensureSecondaryWorkspaceCatalog(undefined, healthy, primary)
      expect(existsSync(catalogPath(healthy))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-14：BUG-698 —— 去掉 `readCatalogState` 的 presented 磁盘对账 ⇒ 伪造条目即使
// final.md 不存在也被当作已呈递，本用例红；接回后绿。
describe('成品索引是派生面：presented 必须与盘上 final.md 对账', () => {
  it('伪造 presented=true 但 final.md 不存在 → 读面规范化为 null；存在则保留', () => {
    const root = mkdtempSync(join(tmpdir(), 'catalog-698-'))
    const realRel = '.dsh-company/deliverables/real/final.md'
    try {
      mkdirSync(join(root, '.dsh-company', 'deliverables', 'real'), { recursive: true })
      mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
      writeFileSync(join(root, realRel), '# real final\n')
      writeFileSync(catalogPath(root), JSON.stringify({
        schema: 1,
        generatedAt: '2026-12-14T00:00:00.000Z',
        skipped: 0,
        entries: [
          { slug: 'forged', path: '.dsh-company/deliverables/forged/final.md', presented: true, title: 'forged' },
          { slug: 'real', path: realRel, presented: true, title: 'real' },
        ],
      }))
      const state = readCatalogState(root)
      expect(state.status).toBe('ok')
      if (state.status !== 'ok') return
      const bySlug = new Map(state.catalog.entries.map(entry => [entry.slug, entry.presented]))
      expect(bySlug.get('forged')).toBeNull()
      expect(bySlug.get('real')).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-20：BUG-801 —— `presentedFromEvent` 收录 archive 且 `dirSlugs` 剥日期前缀
  //   ⇒ 归档或不同日期诱饵给未呈交活交付物盖 `presented: true`（红）。
  it('BUG-801：deliverables-archive 与不同日期同后缀目录不得点亮未呈交活交付物', () => {
    const root = workspace()
    try {
      const archDir = `${RUN_BUNDLE_PATHS.archive}/2026-12-20-deal`
      mkdirSync(join(root, archDir), { recursive: true })
      writeFileSync(join(root, archDir, 'final.md'), '# final\n')
      const archObs = presentedFromEvent({ data: { files: [{ path: join(root, archDir, 'final.md') }] } }, root)
      expect([...archObs.paths]).toEqual([])
      expect([...archObs.slugs]).toEqual([])

      const decoyRel = `${RUN_BUNDLE_PATHS.deliverables}/2026-01-01-deal/final.md`
      const victimRel = `${RUN_BUNDLE_PATHS.deliverables}/2026-12-20-deal/final.md`
      const ledger = mergePresented(emptyPresentedLedger(), { paths: [decoyRel], slugs: ['deal'] })
      expect(presentedOf(ledger, decoyRel, 'deal')).toBe(true)
      expect(presentedOf(ledger, victimRel, 'deal')).toBeNull()
      // 同一完整目录名归档迁出仍延续 true
      expect(presentedOf(ledger, `${RUN_BUNDLE_PATHS.archive}/2026-01-01-deal/final.md`, 'deal')).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-14：BUG-704/707 —— mergePresented 把 false 翻 true、byPath 优先于 dirVeto、
// `slugs[metaSlug]` 给同 slug 的另一目录盖 true ⇒ 下列用例红；收紧后绿。
describe('人工否决与 slug 背书的目录域', () => {
  const rel = (dir: string): string => `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`

  it('BUG-704：audit false 后模型 present 不得把路径翻回 true；true+dirVeto 冲突取 false', () => {
    const item = rel('2026-12-01-demo')
    const vetoed = {
      schema: 1 as const,
      updatedAt: '2026-12-14T00:00:00.000Z',
      paths: { [item]: false },
      slugs: {},
      dirVeto: { '2026-12-01-demo': false },
    }
    const after = mergePresented(vetoed, { paths: [item], slugs: [] })
    expect(after.paths[item]).toBe(false)
    expect(presentedOf(after, item, 'demo')).toBe(false)
    const conflict = { ...vetoed, paths: { [item]: true } }
    expect(presentedOf(conflict, item, 'demo')).toBe(false)
  })

  it('BUG-707：同 meta slug 的新目录（decoy）不给未呈递的真成品盖 true；同目录仍正常', () => {
    const decoy = rel('2026-12-14-decoy')
    const victim = rel('2026-12-01-motion')
    const ledger = mergePresented(emptyPresentedLedger(), { paths: [decoy], slugs: ['motion-x'] })
    expect(presentedOf(ledger, decoy, 'motion-x')).toBe(true)
    expect(presentedOf(ledger, victim, 'motion-x')).toBeNull()
    const sameDir = mergePresented(emptyPresentedLedger(), { paths: [victim], slugs: [] })
    expect(presentedOf(sameDir, victim, 'motion-x')).toBe(true)
  })
})

// 负例留证 2026-12-21：BUG-887 —— applyAuditToLedger 对 archive 的 presented=true 仍写 dirSlugs[完整目录名]，把同名 live 交付物点成 presented。
describe('BUG-887：archive 审计不得反向点亮 live', () => {
  it('BUG-887：audit archive final.md 不把同名 live 交付物标为 presented', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    try {
      const dir = '2026-12-20-deal'
      mkdirSync(join(root, '.dsh-company/deliverables', dir, 'drafts'), { recursive: true })
      mkdirSync(join(root, '.dsh-company/deliverables-archive', dir), { recursive: true })
      writeFileSync(join(root, '.dsh-company/deliverables', dir, 'meta.md'), 'slug: deal\nnumbering: identity\n')
      writeFileSync(join(root, '.dsh-company/deliverables', dir, 'final.md'), '# live never presented\n')
      writeFileSync(join(root, '.dsh-company/deliverables-archive', dir, 'final.md'), '# archive\n')
      writeFileSync(join(root, '.dsh-company/deliverables-archive', dir, 'meta.md'), 'slug: deal\n')
      const r = await auditLedger(root, store, `.dsh-company/deliverables-archive/${dir}/final.md`, true)
      expect(r.ledger).toBeDefined()
      if (r.ledger === undefined) return
      expect(presentedOf(r.ledger, `.dsh-company/deliverables/${dir}/final.md`, 'deal')).not.toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-21：BUG-897 —— archive 审计 true 被遗留 dirVeto 吞掉（精确 path=true 被目录 veto 压掉）。
describe('BUG-897：archive 的 audit true 清同名 dirVeto', () => {
  it('BUG-897：live false → archive true → presentedOf(archive) 为 true', async () => {
    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    const dir = '2026-12-20-deal'
    deliverable(root, `${RUN_BUNDLE_PATHS.deliverables}/${dir}`)
    deliverable(root, `${RUN_BUNDLE_PATHS.archive}/${dir}`)
    const live = `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
    const arch = `${RUN_BUNDLE_PATHS.archive}/${dir}/final.md`
    await auditLedger(root, store, live, false)
    const r2 = await auditLedger(root, store, arch, true)
    expect(r2.ledger).toBeDefined()
    expect(presentedOf(r2.ledger!, arch, 'alpha')).toBe(true)
  })
})

// 负例留证 2026-12-22：BUG-996 —— 旧账本升级清 legacy slugs；veto 路径误写 dirSlugs；archive true 删共享 dirVeto 反转 BUG-887。
describe('BUG-996：presented-ledger 兼容旧 slugs、不污染 dirSlugs 且保留 live dirVeto', () => {
  it('BUG-996：旧 slugs 归档延续保持 true；已否决路径不置 dirSlugs=true；archive true 不反转 live veto', async () => {
    const legacy = {
      schema: 1 as const,
      updatedAt: '2026-12-01T00:00:00.000Z',
      paths: { '.dsh-company/deliverables/2026-12-01-bad/final.md': false },
      slugs: { oldproj: true },
      dirVeto: { '2026-12-01-bad': false },
    }
    const merged = mergePresented(legacy, {
      paths: ['.dsh-company/deliverables/2026-12-01-bad/final.md', '.dsh-company/deliverables/2026-12-22-new/final.md'],
      slugs: [],
    })
    expect(presentedOf(merged, '.dsh-company/deliverables-archive/2026-11-01-oldproj/final.md', 'oldproj')).toBe(true)
    expect(presentedOf(merged, '.dsh-company/deliverables/2026-12-22-oldproj/final.md', 'oldproj')).toBeNull()
    expect(merged.dirSlugs?.['2026-12-01-bad']).toBeUndefined()

    const root = workspace()
    const { store } = await ledgerStoreFor(root)
    try {
      const dir = '2026-12-22-shared'
      deliverable(root, `${RUN_BUNDLE_PATHS.deliverables}/${dir}`)
      deliverable(root, `${RUN_BUNDLE_PATHS.archive}/${dir}`)
      const live = `${RUN_BUNDLE_PATHS.deliverables}/${dir}/final.md`
      const arch = `${RUN_BUNDLE_PATHS.archive}/${dir}/final.md`
      await auditLedger(root, store, live, false)
      const r2 = await auditLedger(root, store, arch, true)
      expect(presentedOf(r2.ledger!, arch, 'alpha')).toBe(true)
      expect(presentedOf(r2.ledger!, live, 'alpha')).toBe(false)
      expect(r2.ledger?.dirVeto?.[dir]).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-22：BUG-941 —— counts 是 entries 派生面却没校验；篡改后 entries 未变就永久保留假数。
describe('BUG-941：catalog counts 按 entries 重算', () => {
  it('BUG-941：篡改 counts 后 regenerate 返回与 entries 一致的真 counts', () => {
    const root = workspace()
    deliverable(root)
    regenerateCatalog(root)
    const path = catalogPath(root)
    const tampered = JSON.parse(readFileSync(path, 'utf8')) as { counts: Record<string, number> }
    tampered.counts = { total: 99, active: 99, archive: 99, unledgered: 99, presented: 99, notPresented: 99, presentUnknown: 99 }
    writeFileSync(path, JSON.stringify(tampered, null, 2) + '\n')
    const after = regenerateCatalog(root)
    expect(after.catalog?.counts.total).toBe(1)
    expect(after.catalog?.counts.active).toBe(1)
    expect(after.catalog?.counts.total).not.toBe(99)
    const state = readCatalogState(root)
    expect(state.status).toBe('ok')
    if (state.status === 'ok') expect(state.catalog.counts.total).toBe(1)
  })
})

// 负例留证 2026-12-23：BUG-1037 —— normalizeMetaType/Result 返回原型函数；parseMeta 拒引号/注释且放行 2026-02-31。
describe('BUG-1037：meta 原型键防护、yamlScalar 引号/注释与真实日历日期校验', () => {
  it('BUG-1037：原型键原样返回字符串；引号/注释正常解析；2026-02-31 被拒', async () => {
    const { metaProblemsOf, normalizeMetaResult, normalizeMetaType, parseMeta } = await import('../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts')
    expect(normalizeMetaType('constructor')).toBe('constructor')
    expect(normalizeMetaResult('toString')).toBe('toString')
    const parsed = parseMeta('type: "decision" # 决策\nkickoff: "2026-02-31"\nresult: "completed"')
    expect(parsed.fields.get('type')).toBe('decision')
    expect(parsed.fields.get('result')).toBe('completed')
    const probs = metaProblemsOf(parsed.fields)
    expect(probs.some(p => p.includes('2026-02-31'))).toBe(true)
    expect(probs.some(p => p.includes('type'))).toBe(false)
  })
})

describe('readCatalogState 复用权威 parseCatalog 校验全字段（W1-S1）', () => {
  it('拒绝非字符串 generatedAt、kickoff、dir、metaProblem 等畸形 catalog 字段', () => {
    const root = workspace()
    const badPayloads = [
      { schema: 1, generatedAt: 123, entries: [] },
      { schema: 1, generatedAt: '2026-12-26T00:00:00Z', entries: [{ path: '.dsh-company/deliverables/a/final.md', slug: 'a', kickoff: 999, presented: null }] },
      { schema: 1, generatedAt: '2026-12-26T00:00:00Z', entries: [{ path: '.dsh-company/deliverables/a/final.md', slug: 'a', dir: ['bad'], presented: null }] },
      { schema: 1, generatedAt: '2026-12-26T00:00:00Z', entries: [{ path: '.dsh-company/deliverables/a/final.md', slug: 'a', metaProblem: 42, presented: null }] },
    ]
    for (const payload of badPayloads) {
      writeFileSync(catalogPath(root), JSON.stringify(payload), 'utf8')
      expect(readCatalogState(root).status, JSON.stringify(payload)).toBe('corrupt')
    }
  })
})

describe('catalog 扫描与停写边界补钉', () => {
  it('deliverables 根目录不可读降级 warning；meta.md 坏 YAML 标量报 scalar format problem；高版本 bundle 停写不备份旧损坏索引', () => {
    const root = workspace()
    const delivDir = join(root, RUN_BUNDLE_PATHS.deliverables)
    mkdirSync(delivDir, { recursive: true })
    const item = deliverable(root)
    writeFileSync(join(item, 'meta.md'), 'slug: alpha\nkickoff: "2026-12-28\nresult: completed\n', 'utf8')

    const scalarWarn = regenerateCatalog(root)
    expect(scalarWarn.warnings.some(w => w.includes('scalar format problem'))).toBe(true)

    chmodSync(delivDir, 0o000)
    try {
      const unreadable = scanCatalogEntries(root, emptyPresentedLedger())
      expect(unreadable.warnings.some(w => w.includes('无法扫描'))).toBe(true)
    } finally {
      chmodSync(delivDir, 0o755)
    }

    // BUG-1030：v99 bundle 阻塞写盘时，即使旧索引损坏也不生成 .bak 备份
    writeFileSync(join(root, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    writeFileSync(catalogPath(root), '{corrupt-v99')
    const blocked = regenerateCatalog(root)
    expect(blocked.written).toBe(false)
    expect(blocked.catalog).toBeNull()
    expect(existsSync(`${catalogPath(root)}.bak`)).toBe(false)
  })

  it('UX-04：scanCatalogEntries 从 final.md 提取 H1 title，并保持 schema: 1 兼容', () => {
    const root = workspace()
    const item = deliverable(root)
    writeFileSync(join(item, 'final.md'), '---\nname: x\n---\n# 渠道定价策略方案\n\n正文\n', 'utf8')
    const result = regenerateCatalog(root)
    expect(result.catalog?.schema).toBe(1)
    expect(result.catalog?.entries[0]?.title).toBe('渠道定价策略方案')
    expect(result.catalog?.entries[0]?.slug).toBe('alpha')
  })
})
