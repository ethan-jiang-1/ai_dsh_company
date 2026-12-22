/**
 * `ensureSecondaryWorkspaceCatalog` 的早退判据（覆盖率补测）。
 *
 * 次工作区补建只允许「已初始化、kb 就位、索引缺失」的公司盘；其余形状一律不写。
 * 这些早退分支此前没有行为用例，但每一条都对应一次真实的风险：
 * 主盘自补、未初始化目录造 `.dsh-company/`、只带 `.dsh-company` 而无 kb、已有索引被重写。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  catalogPath,
  ensureSecondaryWorkspaceCatalog,
  readCatalogState,
  regenerateCatalog,
} from '../../../packages/company-pack/src/host/ledger/catalog.ts'

const made: string[] = []
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-secondary-'))
  made.push(dir)
  return dir
}
afterEach(() => {
  while (made.length > 0) rmSync(made.pop()!, { recursive: true, force: true })
})

function companyWorkspace(root: string, withKb: boolean): string {
  mkdirSync(join(root, '.dsh-company', ...(withKb ? ['kb'] : [])), { recursive: true })
  return root
}

describe('ensureSecondaryWorkspaceCatalog 的早退与补建边界', () => {
  it('主工作区自身、未初始化目录、无 kb 的目录都不补建', () => {
    const root = temp()
    const primary = companyWorkspace(join(root, 'primary'), true)
    const logs: string[] = []
    const logger = { info: (msg: string) => logs.push(msg), warn: (msg: string) => logs.push(msg) }

    ensureSecondaryWorkspaceCatalog(logger, primary, realpathSync(primary))
    expect(existsSync(catalogPath(primary))).toBe(false)

    const noCompany = join(root, 'no-company')
    mkdirSync(noCompany)
    ensureSecondaryWorkspaceCatalog(logger, noCompany, realpathSync(primary))
    expect(existsSync(join(noCompany, '.dsh-company'))).toBe(false)

    const noKb = companyWorkspace(join(root, 'no-kb'), false)
    ensureSecondaryWorkspaceCatalog(logger, noKb, realpathSync(primary))
    expect(existsSync(catalogPath(noKb))).toBe(false)

    const missing = join(root, 'does-not-exist')
    ensureSecondaryWorkspaceCatalog(logger, missing, realpathSync(primary))
    expect(existsSync(missing)).toBe(false)
    expect(logs).toEqual([])
  })

  it('已有索引的次工作区原样保留（不重写、不告警）', () => {
    const root = temp()
    const primary = companyWorkspace(join(root, 'primary'), true)
    const secondary = companyWorkspace(join(root, 'secondary'), true)
    expect(regenerateCatalog(secondary).written).toBe(true)
    const before = readFileSync(catalogPath(secondary), 'utf8')
    const logs: string[] = []
    ensureSecondaryWorkspaceCatalog(
      { info: (msg: string) => logs.push(msg), warn: (msg: string) => logs.push(msg) },
      secondary,
      realpathSync(primary),
    )
    expect(logs).toEqual([])
    expect(readFileSync(catalogPath(secondary), 'utf8')).toBe(before)
  })

  it('索引缺失的已初始化次工作区会补建，并把索引告警交给 logger', () => {
    const root = temp()
    const primary = companyWorkspace(join(root, 'primary'), true)
    const secondary = companyWorkspace(join(root, 'secondary'), true)
    // 一个坏形状（meta 是目录）让补建路径产生 warning，logger 必须收到而不是静默。
    const deliverable = join(secondary, '.dsh-company', 'deliverables', '2026-12-20-demo')
    mkdirSync(join(deliverable, 'meta.md'), { recursive: true })
    writeFileSync(join(deliverable, 'final.md'), '# final\n')
    const warnings: string[] = []
    ensureSecondaryWorkspaceCatalog(
      { warn: (msg: string) => warnings.push(msg) },
      secondary,
      realpathSync(primary),
    )
    expect(existsSync(catalogPath(secondary))).toBe(true)
    expect(warnings.some(msg => msg.includes('meta.md'))).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1030 & BUG-1031 —— regenerateCatalog 冻结/v99 盘仍备份损坏索引；
  //   readCatalogState 放行指向 bundle.json 或空白 final.md 的 presented:true。
  it('BUG-1030：v99 目标盘上 regenerateCatalog 不创建 deliverables-index.json.bak', () => {
    const root = temp()
    const ws = companyWorkspace(join(root, 'v99-ws'), true)
    writeFileSync(join(ws, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    writeFileSync(catalogPath(ws), '{not-json')
    const result = regenerateCatalog(ws)
    expect(result.written).toBe(false)
    expect(existsSync(`${catalogPath(ws)}.bak`)).toBe(false)
  })

  it('BUG-1031：readCatalogState 将指向 bundle.json 或空白 final.md 的 presented:true 归一为 null', () => {
    const root = temp()
    const ws = companyWorkspace(join(root, 'ws-1031'), true)
    writeFileSync(join(ws, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00Z', pack: { name: 'p', version: '1.0.0' }, runBundle: { schema: 1 } }))
    const blankDir = join(ws, '.dsh-company', 'deliverables', 'blank')
    mkdirSync(blankDir, { recursive: true })
    writeFileSync(join(blankDir, 'final.md'), '   \n\t')
    writeFileSync(catalogPath(ws), JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-23T00:00:00Z',
      entries: [
        { path: '.dsh-company/bundle.json', slug: 'spoof', kickoff: '2026-12-23', type: 'decision', result: 'completed', presented: true },
        { path: '.dsh-company/deliverables/blank/final.md', slug: 'blank', kickoff: '2026-12-23', type: 'decision', result: 'completed', presented: true },
      ],
    }))
    const state = readCatalogState(ws)
    expect(state.status).toBe('ok')
    if (state.status !== 'ok') return
    expect(state.catalog.entries.find(e => e.slug === 'spoof')?.presented).toBeNull()
    expect(state.catalog.entries.find(e => e.slug === 'blank')?.presented).toBeNull()
  })
})
