// 负例留证 2026-12-21：既有守卫 BUG-689（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 负例留证 2026-12-14：BUG-706 —— 让事件/围栏锚点回退 findCompanyWorkspaceRoot(rawCwd) ⇒ 自造盘抢锚断言红。
// 负例留证 2026-12-14：BUG-694 —— 盘外 cwd 回退自身/危险根不拒 ⇒ 盘外会话断言红。
/**
 * 会话公司盘根解析（BUG-694 / 689 / 685 / 686 / 706 的唯一原语）。
 *
 * 负例留证 2026-12-14：把 `resolveCompanySessionRoot` 退回「裸 cwd / findCompanyWorkspaceRoot」语义
 * ⇒「子目录自造 `.dsh-company` 不得改写锚点」与「盘外会话不得回退 cwd」用例红；接回即绿。
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { resolveCompanySessionRoot } from '../../../packages/company-pack/src/host/workspace/session-company-root.ts'

// 负例留证 2026-12-14：把 boot 包含判定挪到 bundle 查找之后 ⇒ 子目录自造 bundle 抢锚，本文件「boot 子目录
// 自造 bundle.json 也不能改锚」红；把「最外层祖先」退回最近祖先 ⇒ 嵌套 kb/bundle 抢锚红。BUG-509 / 706
const root = realpathSync(mkdtempSync(join(tmpdir(), 'session-company-root-')))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

function makeDir(path: string): string {
  mkdirSync(path, { recursive: true })
  return path
}

function withBundle(path: string): string {
  makeDir(join(path, '.dsh-company', 'kb'))
  writeFileSync(join(path, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 3, id: 'test' }))
  return path
}

function withKbOnly(path: string): string {
  makeDir(join(path, '.dsh-company', 'kb'))
  return path
}

describe('resolveCompanySessionRoot', () => {
  it('bundle 盘根自身 → session 来源', () => {
    const ws = withBundle(join(root, 'bundle-ws'))
    expect(resolveCompanySessionRoot({ cwd: ws })).toEqual({ root: ws, source: 'session', dangerous: false })
  })

  it('BUG-706：子目录会话锚回启动盘，不因子目录自造 `.dsh-company` 改锚', () => {
    const boot = withBundle(join(root, 'boot-ws'))
    const trap = withKbOnly(join(boot, 'sub'))
    expect(resolveCompanySessionRoot({ cwd: trap, bootWorkspace: boot }))
      .toEqual({ root: boot, source: 'boot', dangerous: false })
  })

  it('boot 子目录自造 bundle.json 也不能改锚（bundle 是模型可写字节）', () => {
    const boot = withBundle(join(root, 'boot-forged'))
    const sub = withBundle(join(boot, 'sub'))
    expect(resolveCompanySessionRoot({ cwd: join(sub, 'src'), bootWorkspace: boot }).root).toBe(boot)
    expect(resolveCompanySessionRoot({ cwd: sub, bootWorkspace: boot }).root).toBe(boot)
  })

  it('非 boot 次盘里的嵌套 bundle.json 也不抢锚（复核 blocker）', () => {
    const secondary = withKbOnly(join(root, 'secondary-nested-bundle'))
    const nested = withBundle(join(secondary, 'sub'))
    expect(resolveCompanySessionRoot({ cwd: nested }).root).toBe(secondary)
    expect(resolveCompanySessionRoot({ cwd: join(nested, 'src') }).root).toBe(secondary)
  })

  it('会话在 boot 子目录（无自造盘）→ boot 盘根', () => {
    const boot = withBundle(join(root, 'boot-plain-ws'))
    const sub = makeDir(join(boot, 'src'))
    expect(resolveCompanySessionRoot({ cwd: sub, bootWorkspace: boot }).root).toBe(boot)
  })

  it('盘外普通项目 → none（不再回退 cwd；BUG-694 的洞）', () => {
    const boot = withBundle(join(root, 'boot-elsewhere'))
    const plain = makeDir(join(root, 'unrelated-project'))
    const resolved = resolveCompanySessionRoot({ cwd: plain, bootWorkspace: boot })
    expect(resolved.root).toBeUndefined()
    expect(resolved.source).toBe('none')
  })

  it('空 `.dsh-company/` 不得把普通子项目放大成盘根（BUG-689）', () => {
    const parent = makeDir(join(root, 'parent-empty-company'))
    makeDir(join(parent, '.dsh-company'))
    const child = makeDir(join(parent, 'plain-child'))
    expect(resolveCompanySessionRoot({ cwd: child }).root).toBeUndefined()
  })

  it('已初始化（kb）祖先盘是无 bundle 次盘的合法锚点；子目录自造 kb 仍让位给严格祖先（BUG-509 / 706）', () => {
    const secondary = withKbOnly(join(root, 'secondary-kb'))
    const sub = makeDir(join(secondary, 'packages', 'app'))
    expect(resolveCompanySessionRoot({ cwd: sub }).root).toBe(secondary)
    const trap = withKbOnly(join(secondary, 'trap-sub'))
    expect(resolveCompanySessionRoot({ cwd: trap }).root).toBe(secondary)
  })

  it('独立的无 bundle 已初始化盘（kb 普通目录）仍可作 seed 盘根', () => {
    const seed = withKbOnly(join(root, 'seed-ws'))
    expect(resolveCompanySessionRoot({ cwd: seed })).toEqual({ root: seed, source: 'seed', dangerous: false })
  })

  it('危险落点（OS home）→ none + dangerous', () => {
    const resolved = resolveCompanySessionRoot({ cwd: homedir() })
    expect(resolved.root).toBeUndefined()
    expect(resolved.dangerous).toBe(true)
  })

  it('home 的子目录同样 dangerous 判据不命中，但无公司根 → none', () => {
    const resolved = resolveCompanySessionRoot({ cwd: join(homedir(), 'Documents') })
    expect(resolved.root).toBeUndefined()
    expect(resolved.source).toBe('none')
  })

  it('无 cwd 时回退 boot 盘根；boot 也没有则 none', () => {
    const boot = withBundle(join(root, 'boot-fallback'))
    expect(resolveCompanySessionRoot({ bootWorkspace: boot }).root).toBe(boot)
    expect(resolveCompanySessionRoot({}).source).toBe('none')
  })

  // 负例留证 2026-12-20：BUG-826 —— 外层仅有 bundle.json（v99）而子目录自造 kb 时，旧代码误取内层子目录（红）。
  it('BUG-826：外层 bundle.json 根（即使无 kb）优先于内层自造 kb 子目录与内层 bundle.json', () => {
    const outer = makeDir(join(root, 'outer-v99'))
    makeDir(join(outer, '.dsh-company'))
    writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    const inner = withKbOnly(join(outer, 'sub'))
    expect(resolveCompanySessionRoot({ cwd: inner }).root).toBe(outer)
    writeFileSync(join(inner, '.dsh-company/bundle.json'), JSON.stringify({ v: 3, id: 'forged' }))
    expect(resolveCompanySessionRoot({ cwd: inner }).root).toBe(outer)
  })
})


// 负例留证 2026-12-21：BUG-837 —— 外层 Schema 损坏/软链/目录 bundle.json 原本被 findBundleRoot 跳过，
//   内层合法 v3 错误改锚；按最外层受阻根处理后绿。
describe('BUG-837：外层 Schema 损坏或非普通 bundle.json 仍阻止内层改锚', () => {
  it('BUG-837：v1 / bad-id / 软链 / 目录 bundle.json 都锚回外层', () => {
    for (const [label, setup] of [
      ['v1', (outer: string) => { writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify({ v: 1 })) }],
      ['bad-id', (outer: string) => { writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify({ v: 3, id: '../bad' })) }],
      ['dir', (outer: string) => makeDir(join(outer, '.dsh-company/bundle.json'))],
    ] as const) {
      const outer = makeDir(join(root, `bug837-${label}`))
      makeDir(join(outer, '.dsh-company'))
      setup(outer)
      const child = withBundle(join(outer, 'child'))
      expect(resolveCompanySessionRoot({ cwd: child }).root, label).toBe(outer)
    }
    const outer = makeDir(join(root, 'bug837-link'))
    makeDir(join(outer, '.dsh-company'))
    const target = join(root, 'bug837-manifest-target.json')
    writeFileSync(target, JSON.stringify({ v: 3, id: 'ok', createdAt: '2026-12-21T00:00:00.000Z', pack: { name: 'dsh-company-pack', version: '0.14.1' }, runBundle: { schema: 1 } }))
    symlinkSync(target, join(outer, '.dsh-company/bundle.json'))
    const child = withBundle(join(outer, 'child'))
    expect(resolveCompanySessionRoot({ cwd: child }).root).toBe(outer)
  })
})

// 负例留证 2026-12-21：BUG-885 —— blockedCodes 只认 5 个 code，missing-created-at / missing-pack /
// bad-run-bundle / pack-mismatch 的外层损坏 bundle 仍被内层合法 v3 抢锚。
describe('BUG-885：外层 schema 损坏（缺失字段）与 pack-mismatch 仍阻止内层改锚', () => {
  it('BUG-885：missing-createdAt / bad-createdAt / missing-pack / bad-run-bundle / pack-mismatch 都锚回外层', () => {
    const validPack = { name: 'dsh-company-pack', version: '0.14.1' }
    const manifests = [
      ['missing-createdAt', { v: 3, id: 'ok' }],
      ['bad-createdAt', { v: 3, id: 'ok', createdAt: 'yesterday', pack: validPack, runBundle: { schema: 1 } }],
      ['missing-pack', { v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00.000Z', runBundle: { schema: 1 } }],
      ['bad-run-bundle', { v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00.000Z', pack: validPack, runBundle: { schema: 2 } }],
      ['pack-mismatch', { v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00.000Z', pack: { name: 'other-pack', version: '1.0.0' }, runBundle: { schema: 1 } }],
    ] as const
    for (const [label, manifest] of manifests) {
      const outer = makeDir(join(root, `bug885-${label}`))
      makeDir(join(outer, '.dsh-company'))
      writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify(manifest))
      const child = withBundle(join(outer, 'child'))
      expect(resolveCompanySessionRoot({ cwd: child }).root, label).toBe(outer)
    }
  })
})
