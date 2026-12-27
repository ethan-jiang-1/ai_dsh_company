/**
 * engines.dsh 窗口语义（T6 的最小可证部分）：当前 pin 在窗口内，窗口下界外/上界外拒绝。
 * 真实多 DSH 版本安装矩阵不可得（需要第二份 built CLI），这里不冒充；真装拒绝由 lifecycle-smoke 的坏 engines 覆盖。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expectedTag } from '../../../tools/lib/core/pin.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { findDshPeerRangeProblems } from '../../../checks/lib/pack-peer-range.ts'

const requireFromVendor = createRequire(join(ROOT, 'vendor/dsh/packages/boot/app-boot/package.json'))
const semver = requireFromVendor('semver') as {
  satisfies: (version: string, range: string, options?: { includePrerelease?: boolean }) => boolean
  subset: (range: string, other: string, options?: { includePrerelease?: boolean }) => boolean
  minVersion: (range: string) => { readonly version: string } | null
  lt: (left: string, right: string) => boolean
}

describe('engines.dsh 窗口（语义）', () => {
  const pack = JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as {
    engines: { dsh: string }
    peerDependencies: Record<string, string>
    repository?: { url?: string }
  }
  const range = pack.engines.dsh
  it('当前 pin 在窗口内；下一 minor 与窗口下界外不在', () => {
    expect(semver.satisfies('0.3.0-rc.2', range, { includePrerelease: true })).toBe(false)
    expect(semver.satisfies('0.3.0-rc.3', range, { includePrerelease: true })).toBe(false)
    expect(semver.satisfies('0.3.0-rc.4', range, { includePrerelease: true })).toBe(true)
    expect(semver.satisfies('0.4.0-0', range, { includePrerelease: true })).toBe(false)
    expect(semver.satisfies('0.3.0', range, { includePrerelease: true })).toBe(true)
    expect(semver.satisfies('0.4.0', range, { includePrerelease: true })).toBe(false)
    expect(semver.satisfies('0.2.2-rc.5', range, { includePrerelease: true })).toBe(false)
    expect(semver.satisfies('0.2.0', range, { includePrerelease: true })).toBe(false)
  })

  it('engines.dsh 必须与全部 DSH peer 范围双向对齐（安装器只按 engines 放行）', () => {
    expect(findDshPeerRangeProblems(pack.peerDependencies, semver, range)).toEqual([])
    expect(findDshPeerRangeProblems(pack.peerDependencies, semver, '>=0.3.0-rc.2 <0.4.0').join('\n')).toMatch(
      /下界 0\.3\.0-rc\.4 高于 engines\.dsh 下界 0\.3\.0-rc\.2/,
    )
    expect(findDshPeerRangeProblems(pack.peerDependencies, semver, '>=0.3.0-rc.4 <0.4.0').join('\n')).toMatch(
      /窗口上界\/形状未对齐/,
    )
    expect(findDshPeerRangeProblems(pack.peerDependencies, semver, 'not-a-range').join('\n')).toMatch(
      /不是合法 semver range/,
    )
  })

  // 负例留证 2026-12-07：BUG-577 —— fresh-clone.yml install-channel 若残留旧 @deepseek-ai/dsh@0.2.1-rc.5 则拒装 0.12.0，红；对齐 expectedTag 后绿。
  it('BUG-577：fresh-clone.yml install-channel 安装的全局 @deepseek-ai/dsh 版本与 expectedTag 同源对齐', () => {
    const workflow = readFileSync(join(ROOT, '.github/workflows/fresh-clone.yml'), 'utf8')
    const expectedVersion = expectedTag.replace(/^dsh-v/, '')
    const match = /npm install -g @deepseek-ai\/dsh@([^\s]+)/.exec(workflow)
    expect(match?.[1]).toBe(expectedVersion)
  })

  // 负例留证 2026-12-07：BUG-578 —— package.json cordis peer 滞后 4.0.4 或 repository.url 缺 git+ 前缀时红；对齐 vendor 0.2.2 与 publint 后绿。
  it('BUG-578：package.json 的 @deepseek-ai/cordis peer 对齐 vendor 4.1.x 且 repository.url 符合 publint git+ 规范', () => {
    const vendorCordis = (JSON.parse(readFileSync(join(ROOT, 'vendor/dsh/vendor/cordis/package.json'), 'utf8')) as { version: string }).version
    const cordisPeer = pack.peerDependencies['@deepseek-ai/cordis'] ?? ''
    expect(cordisPeer).toBe(`^${vendorCordis}`)
    expect(pack.repository?.url ?? '').toMatch(/^git\+https:\/\//)
  })
})
