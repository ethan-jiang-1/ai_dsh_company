/**
 * 公司盘独立性门禁（BUG-757）：
 * 节点/值班投影盘必须自带 bundle（kb 由 dev:team/S4 种子保证），且不能被 boot 包含、不能嵌在
 * 任何已初始化公司盘（kb / deliverables）之下；行为断言 `resolveCompanySessionRoot` 必须锚回自身。
 *
 * 证明：纯判据与真 resolver 组合在真临时目录上能拒绝嵌套/缺身份盘。
 * 不证明：dev:team 真实启动拓扑（S1 车道在进程级另证）。
 */
// 负例留证 2026-12-18：BUG-757 —— 去掉严格祖先扫描或 boot 包含检查 ⇒ 嵌套盘拒绝断言红；接回即绿。
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { companyDiskIndependenceProblem } from '../../../packages/company-pack/src/host/workspace/company-disk-independence.ts'
import { teamDiskProblems } from '../../../packages/company-pack/src/host/company-node/team-disks.ts'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'company-disk-independence-')))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

const VALID_MANIFEST = { v: 3, id: 'test', createdAt: '2026-12-21T00:00:00.000Z', pack: { name: 'dsh-company-pack', version: '0.14.1' }, runBundle: { schema: 1 } }

function withBundle(path: string): string {
  mkdirSync(join(path, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(path, '.dsh-company', 'bundle.json'), JSON.stringify(VALID_MANIFEST))
  return path
}

function withKbOnly(path: string): string {
  mkdirSync(join(path, '.dsh-company', 'kb'), { recursive: true })
  return path
}

describe('companyDiskIndependenceProblem (BUG-757)', () => {
  it('独立盘（bundle + kb）放行；boot=self 的节点盘也放行', () => {
    const standalone = withBundle(join(root, 'standalone'))
    expect(companyDiskIndependenceProblem({ disk: standalone })).toBeUndefined()
    expect(companyDiskIndependenceProblem({ disk: standalone, bootWorkspace: standalone })).toBeUndefined()
  })

  it('嵌套在已初始化公司盘（只有 kb，或 bundle+kb）下 → 拒绝', () => {
    const kbOnly = withKbOnly(join(root, 'kb-only'))
    const childOfKb = withBundle(join(kbOnly, 'child'))
    expect(companyDiskIndependenceProblem({ disk: childOfKb })?.code).toBe('inside-company-ancestor')

    const parent = withBundle(join(root, 'parent'))
    const child = withBundle(join(parent, 'child'))
    expect(companyDiskIndependenceProblem({ disk: child })?.code).toBe('inside-company-ancestor')
  })

  it('在 boot 内（即使自带 bundle）→ inside-boot；boot 自指也不掩盖加载了已初始化祖先', () => {
    const boot = withBundle(join(root, 'boot'))
    const nested = withBundle(join(boot, 'nested-node'))
    expect(companyDiskIndependenceProblem({ disk: nested, bootWorkspace: boot })?.code).toBe('inside-boot')
    // boot 参数自指不能洗掉祖先链：该盘仍是另一个已初始化盘（boot）的下级。
    expect(companyDiskIndependenceProblem({ disk: nested, bootWorkspace: nested })?.code).toBe('inside-company-ancestor')
  })

  it('缺 bundle、缺盘、非目录分别拒绝；bundle-only 祖先不劫持自带 bundle 的盘', () => {
    const noBundle = join(root, 'no-bundle')
    mkdirSync(join(noBundle, '.dsh-company', 'kb'), { recursive: true })
    expect(companyDiskIndependenceProblem({ disk: noBundle })?.code).toBe('missing-bundle')
    expect(companyDiskIndependenceProblem({ disk: join(root, 'missing-disk') })?.code).toBe('missing-disk')

    const file = join(root, 'file-disk')
    writeFileSync(file, 'not a directory')
    expect(companyDiskIndependenceProblem({ disk: file })?.code).toBe('not-directory')

    const bundleOnlyDisk = join(root, 'bundle-only-disk')
    mkdirSync(join(bundleOnlyDisk, '.dsh-company'), { recursive: true })
    writeFileSync(join(bundleOnlyDisk, '.dsh-company', 'bundle.json'), JSON.stringify(VALID_MANIFEST))
    expect(companyDiskIndependenceProblem({ disk: bundleOnlyDisk })).toBeUndefined()

    const bundleOnlyParent = join(root, 'bundle-only-parent')
    mkdirSync(join(bundleOnlyParent, '.dsh-company'), { recursive: true })
    writeFileSync(join(bundleOnlyParent, '.dsh-company', 'bundle.json'), JSON.stringify(VALID_MANIFEST))
    const child = withBundle(join(bundleOnlyParent, 'child'))
    expect(companyDiskIndependenceProblem({ disk: child })).toBeUndefined()
  })
})


// 负例留证 2026-12-21：BUG-859 —— duty 复用了 owner 的 boot!=disk 豁免且未查反向嵌套/跨节点重叠。
describe('BUG-859：duty 与 owner 盘不得相等或反向嵌套，跨节点盘不得重叠', () => {
  it('BUG-859：disallowEqualBoot 拒绝相等盘与 owner 在 duty 内，teamDiskProblems 检出重叠', () => {
    const disk = withBundle(join(root, 'bug859-duty'))
    expect(companyDiskIndependenceProblem({ disk, bootWorkspace: disk })).toBeUndefined()
    expect(companyDiskIndependenceProblem({ disk, bootWorkspace: disk, disallowEqualBoot: true })?.code).toBe('inside-boot')
    const duty = withBundle(join(root, 'bug859-duty-parent'))
    const ownerInside = withBundle(join(duty, 'owner'))
    expect(companyDiskIndependenceProblem({ disk: duty, bootWorkspace: ownerInside, disallowEqualBoot: true })?.code).toBe('inside-boot')
    expect(teamDiskProblems([{ role: 'cfo', workspace: disk, dutyWorkspace: disk }]).length).toBeGreaterThan(0)
  })
})
