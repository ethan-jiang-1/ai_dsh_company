// 负例留证 2026-12-21：既有守卫 BUG-170（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 负例留证 2026-11-13（P0 矩阵落地时补）：把 `companyFileProblemAt` 的根 symlink 检查去掉 ⇒
// root-symlink-out 用例里 fileProblemAt 说 ok / 其它载体说 not-ok，Agreement 红；还原即绿。
// 负例留证 2026-11-14：把 prd-gate 的 unsafe 分支改回 continue（折成旧动议）⇒ BUG-156 的 symlink 用例红；还原即绿。
// 负例留证 2026-11-14：BUG-156 实地造红→还原→绿——把 `readCompanyFileAt` 的
// `if (problem !== null) return { kind: 'unsafe' … }` 折成 `return { kind: 'missing' }`
// ⇒ 「leaf symlink → unsafe」用例红（1 failed / 20 passed）；还原即 21/21 绿。
/**
 * 公司盘文件形状的 Agreement 矩阵（P0，2026-11-13）。
 *
 * 判据：同一形状下，所有读载体归一后必须一致——要么都说 ok，要么都说 not-ok；
 * 只有 `readCompanyText` 把 missing/unsafe 折成 undefined 是**声明过**的更粗视图。
 * 子类（missing vs unsafe）允许分歧，但 primary 载体必须等于形状的预期类。
 *
 * 本文件新增的五个状态读取场景只验证各公开消费者对有限字面JSON样本的稳定映射；不替代各自schema全集或版本矩阵。
 * 文件读取观察器只拦精确目标的 node:fs.readFileSync；不能证明其他I/O API、跨进程行为、写路径或原子快照。
 * 解析器与owner仍是真实实现；该窄module mock例外登记于 docs/testing.md。
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readStartupOptionsState, readStartupSettingsState } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { readBundleManifestState } from '../../../packages/company-pack/src/host/run-bundle/bundle-manifest.ts'
import { readCatalogState } from '../../../packages/company-pack/src/host/ledger/catalog-state.ts'
import { readPresentedLedger } from '../../../packages/company-pack/src/host/ledger/presented-ledger.ts'

// 观察精确目标路径的文件系统边界；非目标读及成功目标读都保留真实实现。
const fileRead = vi.hoisted(() => ({
  target: undefined as string | undefined,
  attempts: 0,
  fail: false,
  afterRead: undefined as (() => void) | undefined,
}))
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    readFileSync: vi.fn(actual.readFileSync).mockImplementation((...args) => {
      if (args[0] !== fileRead.target) return actual.readFileSync(...args)
      fileRead.attempts++
      if (fileRead.fail) {
        fileRead.fail = false
        throw Object.assign(new Error('target open refused'), { code: 'EACCES' })
      }
      const text = actual.readFileSync(...args)
      fileRead.afterRead?.()
      return text
    }),
  }
})
import { deliverableOf, gateToolCall } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import {
  UnsafeCompanyPathError,
  companyFileProblem,
  companyFileProblemAt,
  createCompanyDir,
  ensureCompanyDir,
  ensureCompanyDirAt,
  readCompanyFile,
  readCompanyFileAt,
  readCompanyText,
  readCompanyTextAt,
  verifyCompanySubpathAt,
  writeCompanyAtomic,
  writeCompanyAtomicAt,
} from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import { plainFileProblem } from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { validateProductDocs } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'
import { ALL_SHAPES, makeWorld, outsideSnapshot, type World } from '../../support/world-shapes.ts'

const TARGET = 'kb/company.md'
const actualFs = await vi.importActual<typeof import('node:fs')>('node:fs')

function resetFileRead(): void {
  fileRead.target = undefined
  fileRead.attempts = 0
  fileRead.fail = false
  fileRead.afterRead = undefined
}

const DEFAULT_SETTINGS = { v: 1, productType: null, deliveryMode: null, wiki: null, updatedAt: null }
const EMPTY_OPTIONS = {
  productTypes: [], deliveryModes: [], wikiTemplate: null,
  wikiCheck: { value: null, ok: true, problem: null, location: null, checkedAt: null },
}

// 五个消费域独立固定输入与最低业务输出；不是未来消费者的注册框架。
const STATE_READERS = [
  {
    id: 'startup settings', rel: 'startup.json', run: readStartupSettingsState,
    missing: { problem: null, settings: DEFAULT_SETTINGS },
    unsafe: { problem: 'unsafe', settings: DEFAULT_SETTINGS },
    corrupt: { problem: 'corrupt', settings: DEFAULT_SETTINGS },
    empty: { problem: null, settings: DEFAULT_SETTINGS },
    badShape: { problem: 'corrupt', settings: DEFAULT_SETTINGS },
    text: '{"v":1,"productType":"business-software","deliveryMode":"consulting","wiki":"kb/wiki","updatedAt":null}\n',
    badShapeText: '[]',
    expected: { problem: null, settings: { v: 1, productType: 'business-software', deliveryMode: 'consulting', wiki: 'kb/wiki', updatedAt: null } },
  },
  {
    id: 'startup options', rel: 'startup-options.json', run: readStartupOptionsState,
    missing: { problem: null, options: EMPTY_OPTIONS },
    unsafe: { problem: 'unsafe', options: EMPTY_OPTIONS },
    corrupt: { problem: 'corrupt', options: EMPTY_OPTIONS },
    empty: { problem: null, options: EMPTY_OPTIONS },
    badShape: { problem: 'corrupt', options: EMPTY_OPTIONS },
    badShapeText: '[]',
    text: '{"productTypes":["business-software","research"],"deliveryModes":["consulting","productized"]}\n',
    expected: { problem: null, options: { productTypes: ['business-software', 'research'], deliveryModes: ['consulting', 'productized'] } },
  },
  {
    id: 'bundle manifest', rel: 'bundle.json', run: readBundleManifestState,
    missing: { status: 'missing' },
    unsafe: { status: 'corrupt', error: 'bundle.json 路径不安全（symlink/目录/越界）' },
    corrupt: { status: 'corrupt' }, empty: { status: 'corrupt' },
    badShape: { status: 'corrupt' }, badShapeText: '{"v":3,"id":7}',
    text: '{"v":3,"id":"bundle-read-once","createdAt":"2026-11-20T00:00:00.000Z","pack":{"name":"read-contract-pack","version":"1.2.3"},"runBundle":{"schema":1}}\n',
    expected: { status: 'ok', manifest: { v: 3, id: 'bundle-read-once', createdAt: '2026-11-20T00:00:00.000Z', pack: { name: 'read-contract-pack', version: '1.2.3' }, runBundle: { schema: 1 } } },
  },
  {
    id: 'catalog', rel: 'kb/deliverables-index.json', run: readCatalogState,
    missing: { status: 'missing' },
    unsafe: { status: 'corrupt', error: 'catalog 路径不安全（symlink/目录/越界），拒绝读取' },
    corrupt: { status: 'corrupt' }, empty: { status: 'corrupt' },
    badShape: { status: 'corrupt', error: 'entries 含坏形状（缺 path/slug）' },
    badShapeText: '{"schema":1,"entries":[{"path":"deliverables/alpha/final.md","slug":7,"presented":false}]}\n',
    text: '{"schema":1,"entries":[{"path":"deliverables/alpha/final.md","slug":"alpha","presented":false}]}\n',
    expected: { status: 'ok', catalog: { schema: 1, entries: [{ path: 'deliverables/alpha/final.md', slug: 'alpha', presented: false }] } },
  },
  {
    id: 'presented ledger', rel: 'kb/deliverables-presented.json', run: readPresentedLedger,
    missing: { status: 'missing' },
    unsafe: { status: 'corrupt', error: '账本路径不安全（symlink/目录/越界），拒绝读取' },
    corrupt: { status: 'corrupt' }, empty: { status: 'corrupt' },
    badShape: { status: 'corrupt', error: 'paths: expected boolean map' },
    badShapeText: '{"schema":1,"updatedAt":"2026-11-20T00:00:00.000Z","paths":{"deliverables/alpha/final.md":"false"},"slugs":{"beta":true}}\n',
    text: '{"schema":1,"updatedAt":"2026-11-20T00:00:00.000Z","paths":{"deliverables/alpha/final.md":false},"slugs":{"beta":true}}\n',
    expected: { status: 'ok', ledger: { schema: 1, updatedAt: '2026-11-20T00:00:00.000Z', paths: { 'deliverables/alpha/final.md': false }, slugs: { beta: true } } },
  },
] as const

describe('五个状态读取入口只消费一次目标文件文本', () => {
  for (const reader of STATE_READERS) {
    it.each(['valid', 'missing', 'directory', 'symlink', 'open-failure', 'changed-after-read', 'deleted-after-read', 'empty', 'bad-json', 'bad-shape'] as const)(`${reader.id}：%s，保留分类/首次文本，下一次可恢复`, (mode) => {
      const world = makeWorld('shape-state-read-')
      const target = join(world.ws, '.dsh-company', reader.rel)
      const removeTarget = () => {
        expect(target).toBe(join(world.ws, '.dsh-company', reader.rel))
        rmSync(target, { force: true, recursive: true })
      }
      try {
        mkdirSync(dirname(target), { recursive: true })
        if (mode === 'directory') mkdirSync(target)
        else if (mode === 'symlink') {
          writeFileSync(join(world.outside, 'state.json'), reader.text)
          symlinkSync(join(world.outside, 'state.json'), target)
        } else if (mode !== 'missing') writeFileSync(target, mode === 'empty' ? ' \n\t' : mode === 'bad-json' ? '{invalid json\n' : mode === 'bad-shape' ? reader.badShapeText : reader.text)
        fileRead.target = target
        fileRead.attempts = 0
        fileRead.fail = mode === 'open-failure'
        if (mode === 'changed-after-read' || mode === 'deleted-after-read') {
          fileRead.afterRead = () => {
            fileRead.afterRead = undefined
            if (mode === 'changed-after-read') writeFileSync(target, '{changed after first read\n')
            else removeTarget()
          }
        }

        const state = reader.run(world.ws)
        const expected = mode === 'missing' ? reader.missing
          : mode === 'directory' || mode === 'symlink' || mode === 'open-failure' ? reader.unsafe
            : mode === 'empty' ? reader.empty
              : mode === 'bad-json' ? reader.corrupt
                : mode === 'bad-shape' ? reader.badShape : reader.expected
        expect(state).toMatchObject(expected)
        if ('path' in state) expect(state.path).toBe(target)
        const refused = mode === 'missing' || mode === 'directory' || mode === 'symlink'
        if (mode === 'open-failure') {
          expect(fileRead.attempts).toBeGreaterThan(0)
          expect(fileRead.attempts).toBeLessThanOrEqual(1)
        } else expect(fileRead.attempts, `${reader.id} 的目标内容读取次数`).toBe(refused ? 0 : 1)

        // 原始 fs 检查夹具不计数：失败不修盘；首次读取后变化也不被状态读取器写回。
        if (mode === 'missing' || mode === 'deleted-after-read') expect(actualFs.existsSync(target)).toBe(false)
        else if (mode === 'directory') expect(actualFs.lstatSync(target).isDirectory()).toBe(true)
        else if (mode === 'symlink') {
          expect(actualFs.lstatSync(target).isSymbolicLink()).toBe(true)
          expect(actualFs.readFileSync(join(world.outside, 'state.json'), 'utf8')).toBe(reader.text)
        } else expect(actualFs.readFileSync(target, 'utf8')).toBe(mode === 'empty' ? ' \n\t' : mode === 'bad-json' ? '{invalid json\n' : mode === 'bad-shape' ? reader.badShapeText : mode === 'changed-after-read' ? '{changed after first read\n' : reader.text)

        if (mode === 'directory' || mode === 'symlink') removeTarget()
        writeFileSync(target, reader.text)
        fileRead.fail = false
        fileRead.afterRead = undefined
        fileRead.attempts = 0
        expect(reader.run(world.ws)).toMatchObject(reader.expected)
        expect(fileRead.attempts, '下次调用重新读取，不能缓存失败或首次文本').toBe(1)
      } finally {
        resetFileRead()
        world.cleanup()
      }
    })
  }
})

interface Reader {
  readonly id: string
  run(world: World): unknown
}

const READERS: readonly Reader[] = [
  { id: 'company.fileProblem', run: world => companyFileProblem(world.ws, TARGET) },
  { id: 'company.fileProblemAt', run: world => companyFileProblemAt(join(world.ws, '.dsh-company'), TARGET) },
  {
    id: 'safe.plainFileProblem',
    run: world => plainFileProblem(join(world.ws, '.dsh-company'), join(world.ws, '.dsh-company', TARGET)),
  },
  { id: 'company.readText', run: world => readCompanyText(world.ws, TARGET) },
  { id: 'company.readFile', run: world => readCompanyFile(world.ws, TARGET) },
  { id: 'company.readFileAt', run: world => readCompanyFileAt(join(world.ws, '.dsh-company'), TARGET) },
]

/** 归一：ok / not-ok。`readCompanyText` 的 undefined 与 `readCompanyFileAt` 的 missing/unsafe 都是声明过的「更粗」视图。 */
function isOk(id: string, value: unknown): boolean {
  if (id === 'company.readText') return typeof value === 'string'
  if (id === 'company.readFile' || id === 'company.readFileAt') return (value as { readonly kind?: string } | null)?.kind === 'text'
  return value === null
}

function describeViews(views: readonly { readonly id: string; readonly ok: boolean }[]): string {
  return views.map(view => `${view.id}=${view.ok ? 'ok' : 'not-ok'}`).join(' / ')
}

describe('公司盘文件形状的 Agreement 矩阵', () => {
  for (const shape of ALL_SHAPES) {
    it(`${shape.id}：所有读载体归一后一致`, () => {
      const world = makeWorld()
      try {
        shape.build(world, TARGET)
        const views = READERS.map(reader => ({ id: reader.id, ok: isOk(reader.id, reader.run(world)) }))
        expect(new Set(views.map(view => view.ok)).size, `载体不一致：${describeViews(views)}`).toBe(1)
        expect(views[0]?.ok, `primary 预期 ${shape.expected}，实得 ${describeViews(views)}`).toBe(shape.expected === 'ok')
        const primary = companyFileProblem(world.ws, TARGET)
        expect(primary, `primary 子类不等于预期 ${shape.expected}`).toBe(shape.expected === 'ok' ? null : shape.expected)
        expect(readCompanyFile(world.ws, TARGET).kind, 'workspace 完整结果保留 missing/unsafe 子类').toBe(shape.expected === 'ok' ? 'text' : shape.expected)
      } finally { world.cleanup() }
    })
  }
})

describe('workspace 完整读取与既有有损视图的合同', () => {
  it('新合法子路径支持公司盘前缀；At 使用确切根且不剥前缀', () => {
    const world = makeWorld('shape-workspace-read-')
    try {
      const home = join(world.ws, '.dsh-company')
      const rel = 'fresh-members/another-record.txt'
      const members: readonly (readonly [string, string])[] = [
        [join(home, rel), 'company member\n'],
        [join(world.ws, rel), 'workspace member\n'],
        [join(home, '.dsh-company', rel), 'nested member\n'],
      ]
      for (const [path, text] of members) {
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, text)
      }
      for (const rawRel of [rel, `.dsh-company/${rel}`, `./.dsh-company/${rel}`, '.dsh-company\\fresh-members\\another-record.txt']) {
        expect(readCompanyFile(world.ws, rawRel), rawRel).toEqual({ kind: 'text', text: 'company member\n' })
        expect(readCompanyText(world.ws, rawRel), rawRel).toBe('company member\n')
        expect(companyFileProblem(world.ws, rawRel), rawRel).toBeNull()
      }
      expect(readCompanyFileAt(home, rel)).toEqual({ kind: 'text', text: 'company member\n' })
      expect(readCompanyFileAt(world.ws, rel)).toEqual({ kind: 'text', text: 'workspace member\n' })
      expect(readCompanyFileAt(home, `.dsh-company/${rel}`)).toEqual({ kind: 'text', text: 'nested member\n' })
      expect(readCompanyFile(home, rel)).toEqual({ kind: 'text', text: 'nested member\n' })
    } finally { world.cleanup() }
  })

  it.each(['text', 'missing', 'unsafe'] as const)('%s：完整结果及原便捷视图保持字面量，内容各至多读一次', (kind) => {
    const world = makeWorld('shape-read-views-')
    const target = join(world.ws, '.dsh-company/kb/fresh-view.txt')
    try {
      mkdirSync(dirname(target), { recursive: true })
      if (kind === 'text') writeFileSync(target, 'fresh view\n')
      if (kind === 'unsafe') mkdirSync(target)
      fileRead.target = target
      const result = readCompanyFile(world.ws, 'kb/fresh-view.txt')
      expect(result.kind).toBe(kind)
      if (kind === 'text') expect(result).toEqual({ kind: 'text', text: 'fresh view\n' })
      if (kind === 'missing') expect(result).toEqual({ kind: 'missing' })
      if (kind === 'unsafe' && result.kind === 'unsafe') expect(result.reason).toContain('不是可读普通文件')
      expect(fileRead.attempts).toBe(kind === 'text' ? 1 : 0)
      fileRead.attempts = 0
      expect(companyFileProblem(world.ws, 'kb/fresh-view.txt')).toBe(kind === 'text' ? null : kind)
      expect(fileRead.attempts).toBe(kind === 'text' ? 1 : 0)
      fileRead.attempts = 0
      expect(readCompanyText(world.ws, 'kb/fresh-view.txt')).toBe(kind === 'text' ? 'fresh view\n' : undefined)
      expect(fileRead.attempts).toBe(kind === 'text' ? 1 : 0)
    } finally {
      resetFileRead()
      world.cleanup()
    }
  })
})

/**
 * `readCompanyFileAt` 自己的三态契约（BUG-156）：matrix 只判 ok/not-ok，这里判 missing 与 unsafe 不混。
 *
 * 为什么要单独一组：矩阵把 missing/unsafe 归一到同一个 not-ok，所以「把 unsafe 折成 missing」
 * 在矩阵里看不出来——而那正是 BUG-156 的错法（旧动议豁免会误吞 symlink）。
 */
describe('readCompanyFileAt 三态（missing 与 unsafe 不可互折）', () => {
  const readAt = (world: World, rel = TARGET) => readCompanyFileAt(join(world.ws, '.dsh-company'), rel)

  it('正常文件 → text；内容原样读回', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(world.ws, '.dsh-company', TARGET), 'hello\n')
      expect(readAt(world)).toEqual({ kind: 'text', text: 'hello\n' })
    } finally { world.cleanup() }
  })

  it('真没有 → missing（唯一可当旧动议豁免的一态）', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company/kb'), { recursive: true })
      expect(readAt(world)).toEqual({ kind: 'missing' })
    } finally { world.cleanup() }
  })

  it('leaf symlink → unsafe（不是 missing；折成 missing 就是 BUG-156 复发）', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(world.outside, 'secret.md'), 'secret\n')
      symlinkSync(join(world.outside, 'secret.md'), join(world.ws, '.dsh-company', TARGET))
      const result = readAt(world)
      expect(result.kind).toBe('unsafe')
      expect(result).not.toEqual({ kind: 'missing' })
    } finally { world.cleanup() }
  })

  it('公司盘根不是可读目录（根是文件）→ unsafe，不抛', () => {
    const world = makeWorld()
    try {
      writeFileSync(join(world.ws, '.dsh-company'), 'not a dir\n')
      const result = readAt(world)
      expect(result.kind).toBe('unsafe')
      if (result.kind === 'unsafe') expect(result.reason).toContain('公司盘根不是可读目录')
    } finally { world.cleanup() }
  })

  it('父目录越出公司盘 → unsafe（不吐内容）', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(world.outside, 'secret.md'), 'TOP SECRET\n')
      const result = readAt(world, '../outside/secret.md')
      // 越界一律 unsafe（BUG-170）：`../` / `../../` / `a/../../` 与混合分隔符同判据，不折成 missing。
      expect(result.kind).toBe('unsafe')
    } finally { world.cleanup() }
  })

  it('越界路径零泄漏：任意 ../ 形状都不返回 text', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(world.outside, 'secret.md'), 'TOP SECRET\n')
      for (const rel of ['../outside/secret.md', '../../outside/secret.md', '../outside/../outside/secret.md', 'kb/../../outside/secret.md']) {
        const result = readAt(world, rel)
        expect(result.kind, `${rel} 不能是可读 text`).not.toBe('text')
      }
    } finally { world.cleanup() }
  })

  it('根是 symlink → unsafe（不跟进去读外面）', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.outside, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(world.outside, '.dsh-company', TARGET), 'outside\n')
      symlinkSync(join(world.outside, '.dsh-company'), join(world.ws, '.dsh-company'))
      const result = readAt(world)
      expect(result.kind).toBe('unsafe')
      expect(result).not.toEqual({ kind: 'text', text: 'outside\n' })
    } finally { world.cleanup() }
  })

  it('readCompanyTextAt 对同一形状给「折成 undefined」的有损视图（与 readCompanyFileAt 同源）', () => {
    const world = makeWorld()
    try {
      mkdirSync(join(world.ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(world.ws, '.dsh-company', TARGET), 'hello\n')
      expect(readCompanyTextAt(join(world.ws, '.dsh-company'), TARGET)).toBe('hello\n')
      // 坏形状 → undefined（有损：拿不到 text 就是 undefined，分不出 missing/unsafe）
      writeFileSync(join(world.outside, 'secret.md'), 'secret\n')
      symlinkSync(join(world.outside, 'secret.md'), join(world.ws, '.dsh-company', 'kb/link.md'))
      expect(readCompanyTextAt(join(world.ws, '.dsh-company'), 'kb/link.md')).toBeUndefined()
    } finally { world.cleanup() }
  })
})

describe('越界 `..` 路径的三态子类（BUG-170）', () => {
  it('../ / ../../ / a/../../ 一律 unsafe，不折成 missing', () => {
    const ws = mkdtempSync(join(tmpdir(), 'shape-dotdot-'))
    try {
      mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/kb/company.md'), '# ok\n')
      const home = join(ws, '.dsh-company')
      for (const rel of [
        '../outside/secret.md',
        '../../outside/secret.md',
        'a/../../outside/secret.md',
        '..\\outside\\secret.md',
        'kb\\..\\..\\outside\\secret.md',
      ]) {
        expect(readCompanyFileAt(home, rel).kind, rel).toBe('unsafe')
        expect(companyFileProblemAt(home, rel), rel).toBe('unsafe')
      }
      // 内部 `..` 消解后仍在根内 → 照常读（BUG-179）；等价规范路径结果一致。
      expect(readCompanyFileAt(home, 'kb/../kb/company.md')).toEqual({ kind: 'text', text: '# ok\n' })
      expect(readCompanyFileAt(home, 'kb/company.md')).toEqual({ kind: 'text', text: '# ok\n' })
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})

describe('路径等价类与读写目录闸门全通道同判据矩阵（W3.3，2026-11-14）', () => {
  const cases: Array<[string, 'text' | 'missing' | 'unsafe']> = [
    ['kb/company.md', 'text'],
    ['./kb/company.md', 'text'],
    ['kb/./company.md', 'text'],
    ['kb/../kb/company.md', 'text'],
    ['kb//company.md', 'text'],
    ['kb\\company.md', 'text'],
    ['.../company.md', 'missing'],
    ['.', 'unsafe'],
    ['..', 'unsafe'],
    ['kb/..', 'unsafe'],
    ['kb/../..', 'unsafe'],
    ['kb/symlink/../company.md', 'unsafe'],
    ['kb/not-a-dir/../company.md', 'unsafe'],
    ['..\\outside\\secret.md', 'unsafe'],
    ['kb\\..\\..\\outside\\secret.md', 'unsafe'],
    ['a/../../outside/secret.md', 'unsafe'],
  ]

  it.each(cases)('读 + problem + 原子写 + createCompanyDir 同判：%s → %s', (rel, expected) => {
    const world = makeWorld('shape-paths-')
    try {
      const home = join(world.ws, '.dsh-company')
      mkdirSync(join(home, 'kb'), { recursive: true })
      writeFileSync(join(home, 'kb/company.md'), '# ok\n')
      writeFileSync(join(home, 'kb/not-a-dir'), 'plain file\n')
      mkdirSync(join(world.outside, 'target-dir'), { recursive: true })
      writeFileSync(join(world.outside, 'secret.md'), 'secret\n')
      symlinkSync(join(world.outside, 'target-dir'), join(home, 'kb/symlink'))
      const before = outsideSnapshot(world)

      const result = readCompanyFile(world.ws, rel)
      expect(result.kind, `readCompanyFile(${rel})`).toBe(expected)
      if (expected === 'text') expect(result).toEqual({ kind: 'text', text: '# ok\n' })
      const resultAt = readCompanyFileAt(home, rel)
      expect(resultAt.kind, `readCompanyFileAt(${rel})`).toBe(expected)
      if (expected === 'text') expect(resultAt).toEqual({ kind: 'text', text: '# ok\n' })
      expect(companyFileProblemAt(home, rel), `companyFileProblemAt(${rel})`).toBe(expected === 'text' ? null : expected)
      expect(companyFileProblem(world.ws, rel), `companyFileProblem(${rel})`).toBe(expected === 'text' ? null : expected)

      if (expected === 'unsafe') {
        expect(() =>{  writeCompanyAtomic(world.ws, rel, 'bad\n') }, `writeCompanyAtomic(${rel})`).toThrow(UnsafeCompanyPathError)
        expect(() =>{  writeCompanyAtomicAt(home, rel, 'bad\n') }, `writeCompanyAtomicAt(${rel})`).toThrow(UnsafeCompanyPathError)
        expect(() =>{  createCompanyDir(world.ws, rel) }, `createCompanyDir(${rel})`).toThrow(UnsafeCompanyPathError)
        expect(outsideSnapshot(world), `outside 被污染：${rel}`).toEqual(before)
      }
    } finally {
      world.cleanup()
    }
  })

  it('prd-gate 对混合分隔符、尾部 `..` 与中间段 symlink 目录回退一律拦截而非静默放行', () => {
    const world = makeWorld('shape-prd-gate-')
    try {
      const mrd = [
        '---',
        'layer: MRD',
        'definition: json-ledger',
        '---',
        '',
        '```json',
        '{"mrd":{"version":"0.1","status":"draft","opportunities":[{"id":"MR-001","title":"机会","segment":"财务","pain":"慢","evidence":[{"kind":"fact","source":"访谈"}],"recommendation":"go"}]}}',
        '```',
      ].join('\n')
      const badPrd = [
        '---',
        'layer: PRD',
        'definition: headings',
        '---',
        '',
        '## Slices',
        '| slice | Goal | Requirements (explicit ids) | Exit condition |',
        '|---|---|---|---|',
        '| S1 | 端到端 | REQ-001 | ok |',
        '',
        '### REQ-001 需求',
        '- userStory: 作为用户我要它',
        '- acceptance:',
        '  - AC-001-1',
        '    - given: g',
        '    - when: w',
        '    - then: t',
        '- source: [MR-999]',
        '- slice: S1',
        '- type: functional',
        '- priority: P0',
        '- status: draft',
        '- verification: test',
      ].join('\n')
      const goodPrd = badPrd.replace('[MR-999]', '[MR-001]')

      const badDir = join(world.ws, '.dsh-company/deliverables/bad')
      mkdirSync(join(badDir, 'drafts'), { recursive: true })
      writeFileSync(join(badDir, 'meta.md'), 'slug: bad\nnumbering: identity\n')
      writeFileSync(join(badDir, 'drafts/mrd.md'), mrd)
      writeFileSync(join(badDir, 'drafts/prd.md'), badPrd)

      const goodDir = join(world.ws, '.dsh-company/deliverables/good')
      mkdirSync(join(goodDir, 'drafts'), { recursive: true })
      writeFileSync(join(goodDir, 'meta.md'), 'slug: good\nnumbering: identity\n')
      writeFileSync(join(goodDir, 'drafts/mrd.md'), mrd)
      writeFileSync(join(goodDir, 'drafts/prd.md'), goodPrd)
      writeFileSync(join(goodDir, 'final.md'), '# ok\n')

      symlinkSync(world.outside, join(world.ws, '.dsh-company/deliverables/symlink-slug'))
      symlinkSync(world.outside, join(world.ws, 'symlink-dir'))
      mkdirSync(join(world.ws, 'real-sub'), { recursive: true })
      writeFileSync(join(world.ws, 'plain-file'), 'not a dir\n')
      const realDeps = { check: validateProductDocs, readFile: readCompanyFileAt }

      // 1) 混合分隔符、真实子目录 `..` 与不存在前缀目录 `..` 都必须命中 bad 动议并被拦截
      const mixedAbs = `${world.ws}/.dsh-company\\deliverables\\bad\\prd.md`
      expect(deliverableOf(mixedAbs, undefined)?.slug).toBe('bad')
      for (const badPath of [
        mixedAbs,
        '.dsh-company\\deliverables\\bad\\prd.md',
        'real-sub/../.dsh-company/deliverables/bad/prd.md',
        'missing-sub/../.dsh-company/deliverables/bad/prd.md',
      ]) {
        const verdict = gateToolCall(
          { name: 'present', arguments: { files: [{ path: badPath }] }, cwd: world.ws },
          realDeps,
        )
        expect(verdict?.kind, badPath).toBe('deny')
        if (verdict?.kind === 'deny') expect(verdict.reason).toContain('MR-999')
      }

      // 2) 中间段（公司盘内或 `.dsh-company` 前缀段）经由 symlink 目录 / 非目录 / ENOTDIR 再 `..` 回退到合法动议 good → 必须按不安全形状拒绝
      for (const hopPath of [
        '.dsh-company/deliverables/symlink-slug/../good/final.md',
        `${world.ws}/symlink-dir/../.dsh-company/deliverables/good/final.md`,
        'symlink-dir/../.dsh-company/deliverables/good/final.md',
        'plain-file/../.dsh-company/deliverables/good/final.md',
        'plain-file/sub/../../.dsh-company/deliverables/good/final.md',
      ]) {
        const hopVerdict = gateToolCall(
          {
            name: 'present',
            arguments: { files: [{ path: hopPath }] },
            cwd: world.ws,
          },
          realDeps,
        )
        expect(hopVerdict?.kind, hopPath).toBe('deny')
        if (hopVerdict?.kind === 'deny') expect(hopVerdict.reason).toContain('文件形状挡住')
      }

      // 非 deliverables（如 kb）即便前缀含 symlink / ENOTDIR，也不误触 PRD 闸门（由写读基座自行拦）
      for (const kbPath of [
        'symlink-dir/../.dsh-company/kb/company.md',
        'plain-file/sub/../../.dsh-company/kb/company.md',
      ]) {
        expect(
          gateToolCall({ name: 'present', arguments: { files: [{ path: kbPath }] }, cwd: world.ws }, realDeps),
          kbPath,
        ).toBeUndefined()
      }

      // 3) 尾部 `..` 与越出 deliverables / .dsh-company 的路径一律按形状拒绝
      for (const unsafeDeliverablePath of [
        '.dsh-company/deliverables/..',
        '.dsh-company/deliverables/good/..',
        '.dsh-company/deliverables/../../outside/secret.md',
        '.dsh-company\\deliverables\\..\\..\\outside\\secret.md',
      ]) {
        const verdict = gateToolCall(
          { name: 'present', arguments: { files: [{ path: unsafeDeliverablePath }] }, cwd: world.ws },
          realDeps,
        )
        expect(verdict?.kind, unsafeDeliverablePath).toBe('deny')
        if (verdict?.kind === 'deny') expect(verdict.reason).toContain('文件形状挡住')
      }
    } finally {
      world.cleanup()
    }
  })

  it('空字节、盘符/绝对路径、不存在中间段回退、根级原子写 TOCTOU 与 verifyCompanySubpathAt 叶子 symlink', () => {
    const world = makeWorld('shape-edges-')
    try {
      const home = join(world.ws, '.dsh-company')
      mkdirSync(join(home, 'kb'), { recursive: true })
      writeFileSync(join(home, 'kb/company.md'), '# ok\n')
      writeFileSync(join(world.outside, 'secret.md'), 'secret\n')
      symlinkSync(join(world.outside, 'secret.md'), join(home, 'kb/leaf-link.md'))

      // 不存在中间目录再 `..` 回退（盘上无 symlink 可跟随）→ 允许按消解路径读到合法文件
      expect(readCompanyFileAt(home, 'kb/missing-hop/../company.md')).toEqual({ kind: 'text', text: '# ok\n' })
      expect(readCompanyText(world.ws, './.dsh-company/kb/company.md')).toBe('# ok\n')
      expect(ensureCompanyDir(world.ws, '.dsh-company')).toBe(home)
      expect(ensureCompanyDirAt(home, '.')).toBe(home)

      // 空字节、绝对路径、Windows 盘符路径一律 unsafe
      for (const badRel of ['kb/a\0b.md', '/etc/passwd', 'C:/evil.md', 'C:\\evil.md']) {
        expect(readCompanyFile(world.ws, badRel).kind, badRel).toBe('unsafe')
        expect(readCompanyFileAt(home, badRel).kind, badRel).toBe('unsafe')
        expect(() =>{  writeCompanyAtomicAt(home, badRel, 'x') }, badRel).toThrow(UnsafeCompanyPathError)
      }

      // verifyCompanySubpathAt：未落盘路径放行；叶子自身是 symlink 则抛
      expect(verifyCompanySubpathAt(home, 'deliverables/m1/prd.md')).toEqual(['deliverables', 'm1', 'prd.md'])
      expect(() => verifyCompanySubpathAt(home, 'kb/leaf-link.md')).toThrow(UnsafeCompanyPathError)

      // 根级文件（parentSegments.length === 0）原子写期间根真实路径或根形状被替换 → 拒绝 rename
      expect(() =>{
        writeCompanyAtomicAt(home, 'bundle.json', '{}', {
          realpath: (() => {
            let calls = 0
            return (p: string) => (++calls === 1 ? p : `${p}-swapped`)
          })(),
        }) },
      ).toThrow(UnsafeCompanyPathError)

      const worldSwap = makeWorld('shape-root-swap-')
      try {
        const swapHome = join(worldSwap.ws, '.dsh-company')
        mkdirSync(swapHome, { recursive: true })
        expect(() =>{
          writeCompanyAtomicAt(swapHome, 'bundle.json', '{}', {
            writeFile: () => {
              rmSync(swapHome, { recursive: true, force: true })
              symlinkSync(worldSwap.outside, swapHome)
            },
          }) },
        ).toThrow(UnsafeCompanyPathError)
      } finally {
        worldSwap.cleanup()
      }
    } finally {
      world.cleanup()
    }
  })
})
