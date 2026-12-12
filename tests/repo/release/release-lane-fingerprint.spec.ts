// 状态：常驻
// 何时跑：改 checks/lanes/release.entry.ts 的本地构建分支或 client 构建指纹时；`pnpm test`。
//
// 证明什么：release lane 的本地构建分支在 tsdown 之后写回 `.build-fingerprint`，并用
//   `clientBundleProblem(ROOT)` 自检；删掉任意一步，本 spec 红。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'checks/lanes/release.entry.ts'), 'utf8')

describe('release lane 本地构建指纹', () => {
  it('tsdown 之后写指纹，并用 clientBundleProblem 自检', () => {
    const tsdown = SOURCE.indexOf('tsdownRun')
    const write = SOURCE.indexOf('writeClientBuildFingerprint(ROOT)')
    const selfCheck = SOURCE.indexOf('clientBundleProblem(ROOT)')
    expect(tsdown).toBeGreaterThan(-1)
    expect(write).toBeGreaterThan(tsdown)
    expect(selfCheck).toBeGreaterThan(write)
  })
})
