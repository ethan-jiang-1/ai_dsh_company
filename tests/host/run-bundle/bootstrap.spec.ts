// 负例留证 2026-11-13：replace 直接 writeFileSync flag:w ⇒ 跟随 symlink 写外部（BUG-128）；lstat + temp/rename 即绿。
// 负例留证 2026-11-13：dir 条目直接 mkdirSync ⇒ 文件占根时 EEXIST 抛出（BUG-143）；lstat + warning 即绿。
/**
 * run bundle 初始化 v3 的 keyless 完成定义（2026-11-01）。
 *
 * 判据：
 * ① 只建 `<workspace>/.dsh-company/`，不写根目录 `AGENTS.md`/`COMPANY.md`/`kb/`/`templates/`；
 * ② 状态实例（company/org/owners/ledger/charter）只补缺；
 * ③ 手册/模板不进 run bundle（只读内容住 pack `content/`）；
 * ④ 可重入：第二次全 skip，已有文件字节不变；
 * ⑤ content 缺失/落点不安全时不抛，返回可诊断错误；
 * ⑥ 类型相关 seed（`{productType}`）按运行盘 company.md 的 productType 解析；缺/未知不猜
 *    （跳过该条 + warning，其余 seed 照常）。
 */
import assert from 'node:assert/strict'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { describe, expect, it, vi } from 'vitest'
import * as safeFile from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'
import { loadCompanyFixture } from '../../support/company-fixture.ts'
import {
  applyBootstrap,
  bootstrapCompanyWorkspace,
  type BootstrapEntry,
  listRunBundleFiles,
  planBootstrap,
  planRoleBackfill,
  readSeeds,
  resolveCompanyProductType,
  resolveContentDir,
  validateCompanyHome,
} from '../../../packages/company-pack/src/host/run-bundle/bootstrap.ts'

// 编译期合同，由 pnpm typecheck 执行；Vitest 不负责判断 @ts-expect-error。
// 负控：缺省 payload / 混入另一来源 / dir 或 skip 携带 payload、mode，放宽类型会报 TS2578。
function assertBootstrapEntryTypeContract(): void {
  const directory: BootstrapEntry = { rel: 'kb', kind: 'dir', action: 'create' }
  const sourceFile: BootstrapEntry = { rel: 'company.md', kind: 'file', action: 'create', payload: { kind: 'source', sourceRel: 'state/company.md' } }
  const inlineFile: BootstrapEntry = { rel: 'org.md', kind: 'file', action: 'create', payload: { kind: 'content', text: '' }, mode: 'replace' }
  const skippedFile: BootstrapEntry = { rel: 'company.md', kind: 'file', action: 'skip' }
  void [directory, sourceFile, inlineFile, skippedFile]

  // @ts-expect-error a created file requires payload
  const missingPayload: BootstrapEntry = { rel: 'company.md', kind: 'file', action: 'create' }
  const mixedSource = { rel: 'company.md', kind: 'file' as const, action: 'create' as const, payload: { kind: 'source' as const, sourceRel: 'state/company.md', text: 'ignored' } }
  // @ts-expect-error a source payload cannot also supply inline text, even via a variable
  const doublePayload: BootstrapEntry = mixedSource
  const withDirectoryPayload = { rel: 'kb', kind: 'dir' as const, action: 'create' as const, payload: { kind: 'content' as const, text: 'ignored' } }
  // @ts-expect-error a directory cannot carry payload, even via a variable
  const directoryContent: BootstrapEntry = withDirectoryPayload
  // @ts-expect-error a directory cannot request file replacement
  const directoryMode: BootstrapEntry = { rel: 'kb', kind: 'dir', action: 'create', mode: 'replace' }
  // @ts-expect-error skip never reads payload
  const skippedContent: BootstrapEntry = { rel: 'company.md', kind: 'file', action: 'skip', payload: { kind: 'content', text: 'ignored' } }
  void [missingPayload, doublePayload, directoryContent, directoryMode, skippedContent]
}
void assertBootstrapEntryTypeContract

/** 最小 pack content：手册 + 模板 + 默认章程 + 状态默认值。 */
function content(): string {
  const dir = mkdtempSync(join(tmpdir(), 'company-content-'))
  mkdirSync(join(dir, 'templates'), { recursive: true })
  mkdirSync(join(dir, 'charters'), { recursive: true })
  mkdirSync(join(dir, 'state'), { recursive: true })
  writeFileSync(join(dir, 'AGENTS.md'), '# 公司手册\n')
  writeFileSync(join(dir, 'templates/meta.md'), '# meta 模板\n')
  const roles = ['ceo', 'cfo', 'coo', 'cmo', 'vp-eng', 'vp-sales']
  for (const role of roles) writeFileSync(join(dir, `charters/${role}.md`), `# ${role} 默认章程\n`)
  writeFileSync(join(dir, 'state/company.md'), '---\nproductType: business-software\n---\n# 公司身份\n')
  writeFileSync(join(dir, 'state/org.md'), '# 组织\n')
  writeFileSync(join(dir, 'state/owners.md'), '# owners\n')
  writeFileSync(join(dir, 'state/motion-ledger.md'), '# 台账\n')
  mkdirSync(join(dir, 'company'), { recursive: true })
  const margin = loadCompanyFixture('acme-hardware-software').policy['毛利底线'] ?? '样例'
  writeFileSync(join(dir, 'company/policy-lines.md'), `# 政策线\n\n- 毛利底线: ${margin}\n`)
  writeFileSync(join(dir, 'company/review-protocol.md'), '# 复核协议\n')
  for (const [id, text] of Object.entries({ 'hardware-software': '# 五层合同\n', 'business-software': '# 三层合同\n' })) {
    mkdirSync(join(dir, 'product-types', id), { recursive: true })
    writeFileSync(join(dir, 'product-types', id, 'requirements-model.md'), text)
  }
  mkdirSync(join(dir, 'kb-setup'), { recursive: true })
  writeFileSync(join(dir, 'kb-setup/guide.md'), '# kb 地图\n')
  writeFileSync(join(dir, 'kb-setup/run-bundle.md'), '# run bundle\n')
  const seeds = [
    ...roles.map(role => ({ source: `charters/${role}.md`, target: `.dsh-company/kb/${role}/CHARTER.md` })),
    { source: 'state/company.md', target: '.dsh-company/kb/company.md' },
    { source: 'state/org.md', target: '.dsh-company/kb/org.md' },
    { source: 'state/owners.md', target: '.dsh-company/kb/owners.md' },
    { source: 'state/motion-ledger.md', target: '.dsh-company/kb/motion-ledger.md' },
    { source: 'company/policy-lines.md', target: '.dsh-company/kb/policy-lines.md' },
    { source: 'company/review-protocol.md', target: '.dsh-company/kb/review-protocol.md' },
    { source: 'product-types/{productType}/requirements-model.md', target: '.dsh-company/kb/process-docs.md' },
    { source: 'kb-setup/guide.md', target: '.dsh-company/kb/AGENTS.md' },
    { source: 'kb-setup/run-bundle.md', target: '.dsh-company/README.md' },
  ]
  writeFileSync(join(dir, 'kb-setup/seed.json'), JSON.stringify({ seeds }))
  return dir
}

const PRODUCTION_CONTENT = join(ROOT, 'packages/company-pack/content')
const CEO_TARGET = '.dsh-company/kb/ceo/CHARTER.md'
const PROCESS_TARGET = '.dsh-company/kb/process-docs.md'
const PRODUCT_TYPES = readdirSync(join(PRODUCTION_CONTENT, 'product-types'), { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()

/** 独立业务锚点：不从 seed.json 或 bootstrap 返回的 source/target 计算期望。 */
function assertBusinessSeeds(boot: ReturnType<typeof bootstrapCompanyWorkspace>, productType: string): void {
  assert.equal(boot.plan.error, undefined)
  assert.deepEqual(boot.plan.warnings, [])
  assert.deepEqual(boot.result.warnings, [])
  for (const [target, source] of [
    [CEO_TARGET, 'charters/ceo.md'],
    [PROCESS_TARGET, `product-types/${productType}/requirements-model.md`],
  ] as const) {
    const entry = boot.plan.entries.find((item): item is Extract<BootstrapEntry, { kind: 'file'; action: 'create' }> => item.rel === target && item.kind === 'file' && item.action === 'create')
    assert.equal(entry?.payload.kind === 'source' ? entry.payload.sourceRel : undefined, source, `business seed mapping: ${target}`)
    assert.ok(boot.result.created.includes(target), `business seed created: ${target}`)
    const sourceBytes = readFileSync(join(PRODUCTION_CONTENT, source))
    assert.ok(sourceBytes.length > 0, `business source nonempty: ${source}`)
    assert.deepEqual(readFileSync(join(boot.plan.workspace, target)), sourceBytes, `business seed bytes: ${target}`)
  }
}

function productionWorld(): { root: string; pack: string; workspace: (name: string, productType: string) => string; cleanup: () => void } {
  const parent = resolve(ROOT, 'runtime/tmp')
  mkdirSync(parent, { recursive: true })
  const root = mkdtempSync(join(parent, 'bootstrap-business-'))
  const pack = join(root, 'content')
  cpSync(PRODUCTION_CONTENT, pack, { recursive: true })
  return {
    root, pack,
    workspace(name, productType) {
      const workspace = join(root, name)
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), `---\nproductType: ${productType}\n---\n`)
      return workspace
    },
    cleanup() {
      assert.equal(dirname(resolve(root)), parent)
      assert.equal(realpathSync(root), resolve(root))
      assert.ok(root.startsWith(join(parent, 'bootstrap-business-')))
      rmSync(root, { recursive: true, force: true })
    },
  }
}

describe('tracked 出厂 content 的独立业务锚点', () => {
  it('产品类型枚举非空，并保留两种已承诺编号合同', () => {
    expect(PRODUCT_TYPES).toEqual(expect.arrayContaining(['business-software', 'hardware-software']))
    expect(PRODUCT_TYPES.length).toBeGreaterThan(0)
  })

  it.each(PRODUCT_TYPES)('%s：真实 bootstrap 的 CEO 章程、process-docs 映射及字节', (productType) => {
    const world = productionWorld()
    try {
      const workspace = world.workspace('workspace', productType)
      assertBusinessSeeds(bootstrapCompanyWorkspace(PRODUCTION_CONTENT, workspace), productType)
    } finally { world.cleanup() }
  })

  it('真实 CEO 源缺失：空计划、明确错误、不落任何 seed', () => {
    const world = productionWorld()
    try {
      // 仅删除本 fixture 内、已核实绝对落点的复制件。
      const source = resolve(world.pack, 'charters/ceo.md')
      assert.equal(source, join(world.root, 'content/charters/ceo.md'))
      rmSync(source)
      const workspace = join(world.root, 'fresh-workspace')
      const plan = planBootstrap(world.pack, workspace)
      expect(plan.error).toContain('kb 装配缺源：charters/ceo.md')
      expect(plan.entries).toEqual([])
      expect(applyBootstrap(plan).created).toEqual([])
      expect(existsSync(workspace)).toBe(false)
    } finally { world.cleanup() }
  })

  it.each(PRODUCT_TYPES)('%s：真实编号合同缺源时拒绝该 seed、warning 点名来源', (productType) => {
    const world = productionWorld()
    try {
      const sourceRel = `product-types/${productType}/requirements-model.md`
      const source = resolve(world.pack, sourceRel)
      assert.equal(source, join(world.root, 'content', sourceRel))
      rmSync(source)
      const workspace = world.workspace('workspace', productType)
      const boot = bootstrapCompanyWorkspace(world.pack, workspace)
      expect(boot.plan.error).toBeUndefined()
      expect(boot.plan.warnings.some(warning => warning.includes(PROCESS_TARGET) && warning.includes(sourceRel))).toBe(true)
      expect(boot.plan.entries.some(entry => entry.rel === PROCESS_TARGET)).toBe(false)
      expect(boot.result.created).not.toContain(PROCESS_TARGET)
      expect(existsSync(join(workspace, PROCESS_TARGET))).toBe(false)
      expect(boot.result.created).toContain(CEO_TARGET)
    } finally { world.cleanup() }
  })

  it.each([CEO_TARGET, PROCESS_TARGET])('负控：生产 seed 清单同步缩小 %s，独立业务断言必须红', (target) => {
    const world = productionWorld()
    try {
      const productType = 'business-software'
      assertBusinessSeeds(bootstrapCompanyWorkspace(world.pack, world.workspace('control', productType)), productType)
      const manifest = join(world.pack, 'kb-setup/seed.json')
      const seeds = JSON.parse(readFileSync(manifest, 'utf8')) as { seeds: { source: string; target: string }[] }
      expect(seeds.seeds.filter(seed => seed.target === target)).toHaveLength(1)
      seeds.seeds = seeds.seeds.filter(seed => seed.target !== target)
      writeFileSync(manifest, JSON.stringify(seeds))
      const boot = bootstrapCompanyWorkspace(world.pack, world.workspace('mutant', productType))
      expect(boot.plan.error).toBeUndefined()
      expect(boot.result.warnings).toEqual([])
      assert.throws(() =>{  assertBusinessSeeds(boot, productType) }, (error: unknown) =>
        error instanceof assert.AssertionError
        && error.message.startsWith(`business seed mapping: ${target}\n`)
        && error.operator === 'strictEqual')
    } finally { world.cleanup() }
  })
})

describe('run bundle v3：planBootstrap', () => {
  it('只计划 .dsh-company/ 内的目录与状态；不计划根 AGENTS.md/kb/templates', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      const plan = planBootstrap(pack, workspace)
      expect(plan.error).toBeUndefined()
      const rels = plan.entries.map(entry => entry.rel)
      expect(rels).toContain('.dsh-company')
      expect(rels).toContain('.dsh-company/kb/company.md')
      expect(rels, 'fresh 盘要 seed 编号合同（A7）').toContain('.dsh-company/kb/process-docs.md')
      expect(rels, 'fresh 盘要 seed 政策线（唯一事实家）').toContain('.dsh-company/kb/policy-lines.md')
      expect(rels, 'fresh 盘要 seed 复核协议').toContain('.dsh-company/kb/review-protocol.md')
      expect(rels, 'kb 地图要 seed 成 AGENTS.md（碰 kb 后自动加载）').toContain('.dsh-company/kb/AGENTS.md')
      expect(rels).toContain('.dsh-company/kb/ceo/CHARTER.md')
      expect(rels).toContain('.dsh-company/kb/cmo/CHARTER.md')
      expect(rels).toContain('.dsh-company/deliverables')
      expect(rels).toContain('.dsh-company/cultivation/records')
      expect(rels).toContain('.dsh-company/README.md')
      expect(rels).not.toContain('AGENTS.md')
      expect(rels).not.toContain('kb/company.md')
      expect(rels).not.toContain('templates/meta.md')
      expect(rels.some(rel => rel.startsWith('templates/'))).toBe(false)
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('seed 清单缺源 ⇒ 带 error 的空计划（fail-loud，不静默跳过）', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      rmSync(join(pack, 'state/owners.md'))
      const plan = planBootstrap(pack, workspace)
      expect(plan.entries).toEqual([])
      expect(plan.error).toContain('kb 装配缺源')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('content 缺失 ⇒ 带 error 的空计划（不抛）', () => {
    const plan = planBootstrap('/nonexistent/content', '/tmp/whatever-workspace')
    expect(plan.entries).toEqual([])
    expect(plan.error).toContain('content 目录不存在')
  })
})

describe('run bundle v3：applyBootstrap（只补缺 / 绝不覆盖 / 可重入）', () => {
  it('skip 无需载荷；计划后源消失仍 warning + skip，其他种子照常创建', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      const plan = planBootstrap(pack, workspace)
      rmSync(join(pack, 'state/owners.md'))
      const result = applyBootstrap({
        ...plan,
        entries: [{ rel: '.dsh-company/kb/ignored.md', kind: 'file', action: 'skip' }, ...plan.entries],
        skips: plan.skips + 1,
      })
      expect(result.skipped).toContain('.dsh-company/kb/ignored.md')
      expect(result.skipped).toContain('.dsh-company/kb/owners.md')
      expect(result.warnings).toHaveLength(1)
      expect(result.warnings[0]).toContain('.dsh-company/kb/owners.md：写入失败')
      expect(existsSync(join(workspace, '.dsh-company/kb/ignored.md'))).toBe(false)
      expect(existsSync(join(workspace, '.dsh-company/kb/owners.md'))).toBe(false)
      expect(readFileSync(join(workspace, '.dsh-company/kb/company.md'), 'utf8')).toBe('---\nproductType: business-software\n---\n# 公司身份\n')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('第一次落盘、第二次全 skip；已有状态内容一个字节不改；手册/模板不落盘', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      const first = bootstrapCompanyWorkspace(pack, workspace)
      expect(first.plan.error).toBeUndefined()
      expect(first.result.created).toContain('.dsh-company/kb/company.md')
      expect(first.result.created, 'fresh 盘 seed 编号合同').toContain('.dsh-company/kb/process-docs.md')
      expect(readFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), 'utf8')).toBe('# 三层合同\n')
      expect(first.result.created).toContain('.dsh-company/kb/cmo/CHARTER.md')
      expect(readFileSync(join(workspace, '.dsh-company/kb/cmo/CHARTER.md'), 'utf8')).toBe('# cmo 默认章程\n')
      expect(readFileSync(join(workspace, '.dsh-company/kb/org.md'), 'utf8')).toBe('# 组织\n')
      expect(existsSync(join(workspace, '.dsh-company/deliverables'))).toBe(true)
      expect(existsSync(join(workspace, 'AGENTS.md'))).toBe(false)
      expect(existsSync(join(workspace, 'templates'))).toBe(false)

      writeFileSync(join(workspace, '.dsh-company/kb/owners.md'), '# 我们的人\n')
      writeFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), '# 我们迁移过的合同\n')
      const second = bootstrapCompanyWorkspace(pack, workspace)
      expect(second.result.created).toEqual([])
      expect(readFileSync(join(workspace, '.dsh-company/kb/owners.md'), 'utf8')).toBe('# 我们的人\n')
      expect(readFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), 'utf8'), '既有合同不得被覆盖').toBe('# 我们迁移过的合同\n')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('部分缺件 ⇒ 只补缺的', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/org.md'), '# 我们的 org\n')
      const { result } = bootstrapCompanyWorkspace(pack, workspace)
      expect(result.created).toContain('.dsh-company/kb/company.md')
      expect(result.created, '既有盘升级：缺的新角色章程要补种').toContain('.dsh-company/kb/cmo/CHARTER.md')
      expect(result.skipped).toContain('.dsh-company/kb/org.md')
      expect(readFileSync(join(workspace, '.dsh-company/kb/org.md'), 'utf8')).toBe('# 我们的 org\n')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('计划带 error 时 apply 是纯 no-op（不建 workspace）', () => {
    const workspace = join(mkdtempSync(join(tmpdir(), 'company-ws-')), 'nested')
    try {
      const plan = planBootstrap('/nonexistent/content', workspace)
      const result = applyBootstrap(plan)
      expect(result.created).toEqual([])
      expect(existsSync(workspace)).toBe(false)
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})

describe('类型相关播种：按 company.md 的 productType 选合同', () => {
  it('workspace 的 company.md 指定 hardware-software ⇒ 五层合同', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: "hardware-software" # 默认\n---\n')
      const { plan, result } = bootstrapCompanyWorkspace(pack, workspace)
      expect(plan.error).toBeUndefined()
      const entry = plan.entries.find((item): item is Extract<BootstrapEntry, { kind: 'file'; action: 'create' }> => item.rel === '.dsh-company/kb/process-docs.md' && item.kind === 'file' && item.action === 'create')
      expect(entry?.payload.kind === 'source' ? entry.payload.sourceRel : undefined, '播种源要随类型解析').toBe('product-types/hardware-software/requirements-model.md')
      expect(result.created).toContain('.dsh-company/kb/process-docs.md')
      expect(readFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), 'utf8')).toBe('# 五层合同\n')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('company.md 缺 productType ⇒ 不播 process-docs，warning 点名缺什么，其余照常', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '# 公司身份（没写类型）\n')
      const { plan, result } = bootstrapCompanyWorkspace(pack, workspace)
      expect(plan.entries.some(entry => entry.rel === '.dsh-company/kb/process-docs.md')).toBe(false)
      expect(plan.warnings.join('\n')).toContain('productType')
      expect(existsSync(join(workspace, '.dsh-company/kb/process-docs.md'))).toBe(false)
      expect(result.skipped).toContain('.dsh-company/kb/company.md')
      expect(result.created, '其余 seed 不能被一个坏类型连坐').toContain('.dsh-company/kb/org.md')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('未知 productType ⇒ 不播 process-docs，warning 点名类型', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: mystery\n---\n')
      const { plan } = bootstrapCompanyWorkspace(pack, workspace)
      expect(plan.entries.some(entry => entry.rel === '.dsh-company/kb/process-docs.md')).toBe(false)
      expect(plan.warnings.join('\n')).toContain('mystery')
      expect(existsSync(join(workspace, '.dsh-company/kb/process-docs.md'))).toBe(false)
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('既有 process-docs 不被覆盖（only-fill）', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      writeFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), '# 用户迁移过的三层合同\n')
      const { result } = bootstrapCompanyWorkspace(pack, workspace)
      expect(result.skipped).toContain('.dsh-company/kb/process-docs.md')
      expect(readFileSync(join(workspace, '.dsh-company/kb/process-docs.md'), 'utf8')).toBe('# 用户迁移过的三层合同\n')
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })
})

describe('content 目录路径算术', () => {
  it('`<pack>/lib/index.js` ⇒ `<pack>/content`（只一层）', () => {
    const strip = (value: string): string => value.replace(/\/+$/, '')
    expect(strip(resolveContentDir('file:///pack/lib/index.js'))).toBe('/pack/content')
    expect(resolveContentDir('file:///pack/lib/index.js')).not.toContain('/content/content')
  })
})

describe('workspace 落点校验', () => {
  it('普通子目录合法；等于/包含 DSH_HOME 或 OS home、普通文件、symlink 到文件都拒绝', () => {
    const root = mkdtempSync(join(tmpdir(), 'company-home-check-'))
    const home = join(root, 'dsh-home')
    const file = join(root, 'not-a-dir')
    try {
      mkdirSync(home, { recursive: true })
      writeFileSync(file, 'x')
      expect(validateCompanyHome(home, join(home, 'company-workspace'))).toEqual({ ok: true })
      expect(validateCompanyHome(home, home).ok).toBe(false)
      expect(validateCompanyHome(home, root).ok).toBe(false)
      expect(validateCompanyHome(home, homedir()).ok).toBe(false)
      expect(validateCompanyHome(home, file).ok).toBe(false)
      const link = join(root, 'file-link')
      symlinkSync(file, link)
      expect(validateCompanyHome(home, link).ok).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('listRunBundleFiles', () => {
  it('只列 run bundle 内文件', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'company-ws-'))
    try {
      bootstrapCompanyWorkspace(pack, workspace)
      const files = listRunBundleFiles(workspace)
      expect(files).toContain('.dsh-company/kb/company.md')
      expect(files.every(file => file.startsWith('.dsh-company/'))).toBe(true)
    } finally {
      rmSync(pack, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('replace 目标 symlink/目录 → warning + 不写；外部字节不动（BUG-128/142）', () => {
    const ws = mkdtempSync(join(tmpdir(), 'bootstrap-shape-'))
    const contentDir = content()
    const outside = join(ws, 'outside.txt')
    writeFileSync(outside, 'ORIGINAL')
    mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
    symlinkSync(outside, join(ws, '.dsh-company/kb/org.md'))
    const link = applyBootstrap({
      workspace: ws, contentDir, entries: [{ rel: '.dsh-company/kb/org.md', kind: 'file', action: 'create', mode: 'replace', payload: { kind: 'content', text: 'REPLACED' } }],
      creates: 1, skips: 0, warnings: [],
    })
    expect(link.created).toEqual([])
    expect(link.warnings.some(warning => warning.includes('symlink'))).toBe(true)
    expect(readFileSync(outside, 'utf8')).toBe('ORIGINAL')

    rmSync(join(ws, '.dsh-company/kb/org.md'), { force: true })
    mkdirSync(join(ws, '.dsh-company/kb/org.md'), { recursive: true })
    const dir = applyBootstrap({
      workspace: ws, contentDir, entries: [{ rel: '.dsh-company/kb/org.md', kind: 'file', action: 'create', mode: 'replace', payload: { kind: 'content', text: 'x' } }],
      creates: 1, skips: 0, warnings: [],
    })
    expect(dir.warnings.some(warning => warning.includes('目录'))).toBe(true)
    rmSync(ws, { recursive: true, force: true })
    rmSync(contentDir, { recursive: true, force: true })
  })

  it('.dsh-company 被文件占用 → dir 条目 warning，不抛 EEXIST（BUG-143）', () => {
    const ws = mkdtempSync(join(tmpdir(), 'bootstrap-file-root-'))
    writeFileSync(join(ws, '.dsh-company'), 'file')
    const result = applyBootstrap({
      workspace: ws, contentDir: content(), entries: [{ rel: '.dsh-company', kind: 'dir', action: 'create' }],
      creates: 1, skips: 0, warnings: [],
    })
    expect(result.created).toEqual([])
    expect(result.warnings.some(warning => warning.includes('不是目录'))).toBe(true)
    rmSync(ws, { recursive: true, force: true })
  })
})

describe('host apply() 权限/缺骨架/坏索引恢复（下沉自 permissions-recovery.entry.mjs）', () => {
  const waitUntil = async (predicate: () => boolean, timeoutMs = 2_000): Promise<void> => {
    const deadline = Date.now() + timeoutMs
    while (!predicate()) {
      if (Date.now() >= deadline) throw new Error('waitUntil timeout')
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }

  const runApply = async (dshHome: string, workspace: string): Promise<void> => {
    const saved = {
      DSH_HOME: process.env.DSH_HOME,
      DSH_COMPANY_HOME: process.env.DSH_COMPANY_HOME,
      DSH_COMPANY_BOOTSTRAP: process.env.DSH_COMPANY_BOOTSTRAP,
    }
    const ctx = new Context()
    provideTypedService(ctx, 'tools', { register: () => () => {} })
    provideTypedService(ctx, 'commands', { register: () => () => {} })
    provideTypedService(ctx, 'approval', { request: async () => 'denied' })
    provideTypedService(ctx, 'workspaceRegistry', {
      list: () => [],
      getDefaultWorkspaceId: () => undefined,
      create: async (path: string) => ({ id: 'ws-1', path }),
    })
    process.env.DSH_HOME = dshHome
    process.env.DSH_COMPANY_HOME = workspace
    process.env.DSH_COMPANY_BOOTSTRAP = 'if-missing'
    try {
      await apply(ctx, {})
      await new Promise(resolve => setTimeout(resolve, 30))
    } finally {
      await ctx.fiber.dispose()
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) Reflect.deleteProperty(process.env, k)
        else process.env[k] = v
      }
    }
  }

  it('只读 workspace 不崩且不破坏 company.md；缺 kb/ceo 补建；坏 catalog 重建 schema 1', async () => {
    const base = mkdtempSync(join(tmpdir(), 'perm-recovery-'))
    const dshHome = join(base, 'home')
    const ws = join(base, 'ws')
    const catalogFile = join(ws, '.dsh-company/kb/deliverables-index.json')
    const companyMd = join(ws, '.dsh-company/kb/company.md')
    const chmodTree = (dir: string, mode: number): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name)
        if (entry.isDirectory()) {
          chmodTree(p, mode)
          chmodSync(p, mode)
        } else {
          chmodSync(p, mode)
        }
      }
      chmodSync(dir, mode)
    }
    try {
      mkdirSync(dshHome, { recursive: true })
      mkdirSync(ws, { recursive: true })
      await runApply(dshHome, ws)
      await waitUntil(() => existsSync(companyMd) && existsSync(catalogFile))
      writeFileSync(companyMd, '公司名: Acme\n')

      // ① 只读 workspace（删 catalog 后整树只读）：boot/apply 继续且不破坏 company.md
      rmSync(catalogFile, { force: true })
      chmodTree(ws, 0o555)
      try {
        await expect(runApply(dshHome, ws)).resolves.toBeUndefined()
      } finally {
        chmodTree(ws, 0o755)
      }
      expect(readFileSync(companyMd, 'utf8')).toContain('Acme')

      // ② 缺骨架目录（删 .dsh-company/kb/ceo）：下一 apply 补建 CHARTER.md 且不覆盖 company.md
      rmSync(join(ws, '.dsh-company/kb/ceo'), { recursive: true, force: true })
      await runApply(dshHome, ws)
      expect(existsSync(join(ws, '.dsh-company/kb/ceo/CHARTER.md'))).toBe(true)
      expect(readFileSync(companyMd, 'utf8')).toContain('Acme')

      // ③ 坏 catalog JSON：下一 apply 重建为合法 schema 1
      writeFileSync(catalogFile, '{ definitely not json')
      await runApply(dshHome, ws)
      await waitUntil(() => {
        try {
          const parsed = JSON.parse(readFileSync(catalogFile, 'utf8')) as { schema?: number; entries?: unknown[] }
          return parsed.schema === 1 && Array.isArray(parsed.entries)
        } catch {
          return false
        }
      })
      const rebuilt = JSON.parse(readFileSync(catalogFile, 'utf8')) as { schema: number; entries: unknown[] }
      expect(rebuilt.schema).toBe(1)
      expect(Array.isArray(rebuilt.entries)).toBe(true)
    } finally {
      try { chmodTree(ws, 0o755) } catch { /* ignore */ }
      rmSync(base, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-04：BUG-507 —— planBootstrap 用 existsSync 把 symlink/文件占坑标为 skip 绕过 applyBootstrap lstatSync、
  // readProductType 随 symlink 读出盘外、planRoleBackfill 遇 org.md/owners.md 为目录抛 EISDIR ⇒ 以下两用例红；改用 lstat 安全检查后绿。
  it('BUG-507：planBootstrap 与 readProductType 不跟随 symlink 也不跳过占坑类型冲突', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'bug507-plan-'))
    const outside = mkdtempSync(join(tmpdir(), 'bug507-outside-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      const outsideCompany = join(outside, 'company.md')
      writeFileSync(outsideCompany, '---\nproductType: custom-outside\n---\n')
      symlinkSync(outsideCompany, join(workspace, '.dsh-company/kb/company.md'))
      symlinkSync(outside, join(workspace, '.dsh-company/deliverables'))

      const plan = planBootstrap(pack, workspace)
      const delivEntry = plan.entries.find(entry => entry.rel === '.dsh-company/deliverables')
      const companyEntry = plan.entries.find(entry => entry.rel === '.dsh-company/kb/company.md')
      expect(delivEntry?.action).not.toBe('skip')
      expect(companyEntry?.action).not.toBe('skip')
      expect(plan.warnings.some(warning => warning.includes('custom-outside'))).toBe(false)

      const applied = applyBootstrap(plan)
      expect(applied.warnings.some(warning => warning.includes('.dsh-company/deliverables'))).toBe(true)
      expect(applied.warnings.some(warning => warning.includes('.dsh-company/kb/company.md'))).toBe(true)
    } finally {
      rmSync(pack, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('BUG-507：planRoleBackfill 遇到 org.md / owners.md 被目录占用或 symlink 不抛 EISDIR 也不读入外部内容', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'bug507-backfill-'))
    const outside = mkdtempSync(join(tmpdir(), 'bug507-backfill-out-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb/org.md'), { recursive: true })
      writeFileSync(join(outside, 'owners.md'), '| x | y |\n')
      symlinkSync(join(outside, 'owners.md'), join(workspace, '.dsh-company/kb/owners.md'))

      const plan = planRoleBackfill(pack, workspace)
      expect(plan.drift.missingOrg).toEqual([])
      expect(plan.drift.missingOwners).toEqual([])
      expect(plan.warnings.length).toBeGreaterThanOrEqual(2)
    } finally {
      rmSync(pack, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('planBootstrap 把 company.md 占位 productType (<placeholder>) 视为未声明', () => {
    const pack = content()
    const workspace = mkdtempSync(join(tmpdir(), 'placeholder-pt-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: <placeholder>\n---\n')
      const plan = planBootstrap(pack, workspace)
      expect(plan.entries.length).toBeGreaterThan(0)
      const emptyContent = join(workspace, 'empty-content')
      mkdirSync(emptyContent, { recursive: true })
      expect(planBootstrap(emptyContent, workspace).error).toContain('缺')
    } finally {
      rmSync(pack, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-21：BUG-918 —— validateCompanyHome 未拒 workspace 位于 DSH_HOME 之内（围栏放行写 host 权威 methods/identity）。
describe('BUG-918：workspace 不得位于 DSH_HOME 之内', () => {
  it('BUG-918：DSH_HOME/company 被拒（host 权威 methods/identity 在锚点内）', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug918-'))
    try {
      const home = join(root, 'dsh')
      mkdirSync(join(home, 'company'), { recursive: true })
      expect(validateCompanyHome(home, join(home, 'company')).ok).toBe(false)
      expect(validateCompanyHome(home, join(root, 'workspace')).ok).toBe(true)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-22：BUG-991 —— validateCompanyHome 遗漏 profiles/skills/attachments/duty-workspace 等 DSH_HOME 权威子目录。
describe('BUG-991：validateCompanyHome 封禁全部 DSH_HOME 权威子目录', () => {
  it('BUG-991：profiles / skills / attachments / duty-workspace / logs / cache 均被拒，普通 workspace 仍放行', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug991-'))
    try {
      const home = join(root, 'dsh')
      for (const sub of ['company', 'storages', 'sessions', 'profiles', 'skills', 'attachments', 'duty-workspace', 'llm-deepseek', 'liveshare', 'logs', 'cache']) {
        mkdirSync(join(home, sub), { recursive: true })
        expect(validateCompanyHome(home, join(home, sub)).ok, `should reject DSH_HOME/${sub}`).toBe(false)
        expect(validateCompanyHome(home, join(home, sub, 'nested')).ok, `should reject DSH_HOME/${sub}/nested`).toBe(false)
      }
      expect(validateCompanyHome(home, join(home, 'workspace')).ok).toBe(true)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-23：BUG-1028 —— applyBootstrap 在写闸断言前先 mkdirSync(plan.workspace)。
describe('BUG-1028：applyBootstrap 写闸前不得创建工作区目录', () => {
  it('BUG-1028：写闸开启时 applyBootstrap 不创建不存在的 plan.workspace 目录', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bug1028-'))
    const ws = join(root, 'new-ws')
    const { blockCompanyWrites, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    blockCompanyWrites('readonly')
    try {
      const plan = { workspace: ws, contentDir: root, entries: [], creates: 0, skips: 0, warnings: [] }
      applyBootstrap(plan)
      expect(existsSync(ws)).toBe(false)
    } finally {
      unblockCompanyWrites()
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1072 —— applyBootstrap replace 模式未前置校验父目录 containment，软链父目录可写入并回滚删除盘外文件（红）。
  it('BUG-1072：applyBootstrap replace 模式在父目录为外部软链时不写入也不删除盘外目标', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug1072-'))
    const ws = join(root, 'ws')
    const outside = join(root, 'outside')
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      mkdirSync(outside, { recursive: true })
      writeFileSync(join(outside, 'target.md'), 'KEEP')
      symlinkSync(outside, join(ws, '.dsh-company/sub'))
      // 使用 sub/../target.md 绕过词法 parentSegments 检查，直击 replace 模式前置 containment 校验。
      const res = applyBootstrap({
        workspace: ws,
        contentDir: root,
        creates: 1,
        skips: 0,
        warnings: [],
        entries: [{ rel: '.dsh-company/sub/../target.md', kind: 'file', action: 'create', mode: 'replace', payload: { kind: 'content', text: 'NEW' } }],
      })
      expect(readFileSync(join(outside, 'target.md'), 'utf8')).toBe('KEEP')
      expect(res.created).toEqual([])
      expect(res.warnings.length).toBeGreaterThan(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('applyBootstrap replace 失败且父目录复检抛 ENOENT 保持静默、抛非 ENOENT 时记录告警且不误删 tmp', () => {
    const root = mkdtempSync(join(tmpdir(), 'bootstrap-recheck-'))
    const ws = join(root, 'ws')
    const subDir = join(ws, '.dsh-company/kb')
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const renameSpy = vi.spyOn(safeFile, 'renameHostPath').mockImplementationOnce(() => {
      rmSync(subDir, { recursive: true, force: true })
      throw new Error('simulated rename failure')
    })
    try {
      mkdirSync(subDir, { recursive: true })
      const enoentRes = applyBootstrap({
        workspace: ws,
        contentDir: root,
        creates: 1,
        skips: 0,
        warnings: [],
        entries: [{ rel: '.dsh-company/kb/a.md', kind: 'file', action: 'create', mode: 'replace', payload: { kind: 'content', text: 'NEW' } }],
      })
      expect(enoentRes.created).toEqual([])
      expect(enoentRes.warnings.some(w => w.includes('simulated rename failure'))).toBe(true)
      expect(renameSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy).not.toHaveBeenCalled()

      mkdirSync(subDir, { recursive: true })
      const origRealpath = safeFile.realpathStrict
      let throwNextRealpath = false
      const realpathSpy = vi.spyOn(safeFile, 'realpathStrict').mockImplementation((p: string) => {
        if (throwNextRealpath) {
          throwNextRealpath = false
          throw Object.assign(new Error('permission denied'), { code: 'EACCES' })
        }
        return origRealpath(p)
      })
      const renameSpy2 = vi.spyOn(safeFile, 'renameHostPath').mockImplementationOnce(() => {
        throwNextRealpath = true
        throw new Error('simulated rename failure 2')
      })
      try {
        const eaccesRes = applyBootstrap({
          workspace: ws,
          contentDir: root,
          creates: 1,
          skips: 0,
          warnings: [],
          entries: [{ rel: '.dsh-company/kb/b.md', kind: 'file', action: 'create', mode: 'replace', payload: { kind: 'content', text: 'NEW2' } }],
        })
        expect(eaccesRes.created).toEqual([])
        expect(eaccesRes.warnings.some(w => w.includes('simulated rename failure 2'))).toBe(true)
        expect(warnSpy.mock.calls.some(call =>
          String(call[0]).includes('company-pack:bootstrap recheck parent'),
        )).toBe(true)
      } finally {
        renameSpy2.mockRestore()
        realpathSpy.mockRestore()
      }
    } finally {
      renameSpy.mockRestore()
      warnSpy.mockRestore()
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：L1 终局盲审 Blocker 2 —— parseProductTypeFromText 回落裸正则会误收未闭合 frontmatter、block scalar 与围栏代码样例。
  it('resolveCompanyProductType 统一拒收未闭合 frontmatter、block scalar 与围栏内 productType，并保留顶层 legacy 键值对', () => {
    const root = mkdtempSync(join(tmpdir(), 'bootstrap-fm-'))
    const ws = join(root, 'ws')
    const content = join(root, 'content')
    const companyPath = join(ws, '.dsh-company/kb/company.md')
    try {
      mkdirSync(dirname(companyPath), { recursive: true })
      mkdirSync(content, { recursive: true })

      writeFileSync(companyPath, '---\nproductType: b2b-saas\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '---\nproductType: |\n  b2b-saas\n---\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '---\nproductType: >-\n  b2b-saas\n---\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '---\nproductType: |2-\n  b2b-saas\n---\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '---\ncompany: Acme\n---\n```yaml\nproductType: spoof-in-fence\n```\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '# Legacy\n```yaml\nproductType: fence-spoof\n```\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: null, source: 'workspace' })

      writeFileSync(companyPath, '# Legacy\nproductType: hardware-software\n')
      expect(resolveCompanyProductType(content, ws)).toEqual({ type: 'hardware-software', source: 'workspace' })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-24：frontmatter 存在但无空格/空格前冒号/缺 productType/空块时 productType 变 null 跳过装配种子 → BUG-1151 修复前红，修复后绿。
describe('BUG-1151 bootstrap productType resolution fallback', () => {
  it('BUG-1151：frontmatter 存在时缺键/键形状漂移回退 legacy 正文解析，不再把 productType 读成 null', async () => {
    const { resolveCompanyProductType } = await import('../../../packages/company-pack/src/host/run-bundle/bootstrap.ts')
    const root = mkdtempSync(join(tmpdir(), 'r8-1151-boot-'))
    try {
      const contentDir = join(root, 'content')
      const ws = join(root, 'ws')
      mkdirSync(join(contentDir, 'state'), { recursive: true })
      mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
      const cases: Array<[string, string | null]> = [
        ['---\ncompany: Acme\nproductType: business-software\n---\n', 'business-software'],
        ['---\ncompany: Acme\nproductType:business-software\n---\n', 'business-software'],
        ['---\ncompany: Acme\nproductType : business-software\n---\n', 'business-software'],
        ['---\ncompany: Acme\n---\nproductType: business-software\n', 'business-software'],
        ['---\n---\nproductType: business-software\n', 'business-software'],
        ['---\nproductType: <product-type>\n---\n', null],
      ]
      for (const [text, expected] of cases) {
        writeFileSync(join(ws, '.dsh-company/kb/company.md'), text, 'utf8')
        expect(resolveCompanyProductType(contentDir, ws).type, text).toBe(expected)
      }
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

// 2026-12-25 覆盖率补齐：validateCompanyHome 空白 workspace 分支。
describe('validateCompanyHome 空白 workspace', () => {
  it('空白 workspace 直接拒绝并给出可读错误', () => {
    expect(validateCompanyHome('/tmp/dsh-home', '   ')).toEqual({ ok: false, error: '未指定 workspace' })
  })
})

describe('readSeeds 遇合法 JSON null 不抛未捕获 TypeError（W1-S1）', () => {
  it('kb-setup/seed.json 为 null 或数组条目为 null 时返回带 error 的空结果', () => {
    for (const badJson of ['null', '{"seeds":[null]}']) {
      const pack = mkdtempSync(join(tmpdir(), 'company-seeds-null-'))
      try {
        mkdirSync(join(pack, 'kb-setup'), { recursive: true })
        writeFileSync(join(pack, 'kb-setup', 'seed.json'), badJson, 'utf8')
        const result = readSeeds(pack)
        expect(result.seeds, badJson).toEqual([])
        expect(result.error, badJson).toBeTruthy()
        expect(result.error, badJson).not.toContain('缺 kb 装配清单')
      } finally {
        rmSync(pack, { recursive: true, force: true })
      }
    }
  })

  it('company.md 不可读（chmod 0o000）时记录告警并按未设 productType 处理', () => {
    if (process.getuid?.() === 0) return
    const root = mkdtempSync(join(tmpdir(), 'company-bootstrap-eacces-'))
    const contentDir = join(root, 'content')
    const ws = join(root, 'ws')
    const packCompanyMd = join(contentDir, 'state/company.md')
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      mkdirSync(join(contentDir, 'state'), { recursive: true })
      mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(packCompanyMd, '---\nproductType: business-software\n---\n', 'utf8')
      chmodSync(packCompanyMd, 0o000)
      expect(resolveCompanyProductType(contentDir, ws).type).toBeNull()
      expect(warnings.some(msg => msg.includes('bootstrap productType read'))).toBe(true)
    } finally {
      console.warn = origWarn
      chmodSync(packCompanyMd, 0o644)
      rmSync(root, { recursive: true, force: true })
    }
  })
})
