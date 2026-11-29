import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { consumerCount } from '../../tools/lib/repo/asset-consumers.mjs'

describe('consumerCount（census v2 消费者图：自动 lane + 显式文件引用）', () => {
  it('合并计入自动调度 lane 数与显式引用，且不把资产自身/README/generated 算作消费者', () => {
    const root = mkdtempSync(join(tmpdir(), 'asset-consumers-'))
    try {
      mkdirSync(join(root, 'tests/lib'), { recursive: true })
      mkdirSync(join(root, 'tests/node_modules'), { recursive: true })
      mkdirSync(join(root, 'checks/gates/lib'), { recursive: true })
      mkdirSync(join(root, 'tools/lib'), { recursive: true })
      mkdirSync(join(root, 'probes'), { recursive: true })
      writeFileSync(join(root, 'tests/a.spec.ts'), 'alpha.e2e.mjs\n')
      writeFileSync(join(root, 'tests/lib/helper.spec.ts'), "'beta'\n")
      writeFileSync(join(root, 'checks/gates/lib/sub.mjs'), '"beta"\n')
      writeFileSync(join(root, 'tools/lib/internal.mjs'), "'beta'\n")
      writeFileSync(join(root, 'tests/node_modules/pkg.js'), "'beta'\n")
      writeFileSync(join(root, 'checks/alpha.e2e.mjs'), 'alpha\n')
      writeFileSync(join(root, 'checks/INDEX.generated.md'), 'alpha beta gamma\n')
      writeFileSync(join(root, 'checks/README.md'), 'alpha beta gamma\n')
      writeFileSync(join(root, 'probes/alpha.mjs'), 'alpha\n')
      expect(
        consumerCount(root, [
          { name: 'alpha', lanes: ['fast', 'weekly'] },
          { name: 'beta', lanes: [] },
          { name: 'gamma', lanes: ['weekly'] },
        ]),
      ).toEqual({
        alpha: 3, // 2 自动 lane + 1 显式文件引用
        beta: 2, // tests/lib 与 checks/gates/lib 计入，tools/lib 与 node_modules 跳过
        gamma: 1, // 动态 lane 调度不再被误判为 0 消费者
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('计入 package.json#scripts 与 docs 显式 .mjs 路径，但排除 docs/README、generated 与纯反引号词', () => {
    const root = mkdtempSync(join(tmpdir(), 'asset-consumers-cli-docs-'))
    try {
      mkdirSync(join(root, 'docs/guides'), { recursive: true })
      mkdirSync(join(root, 'docs/contracts'), { recursive: true })
      mkdirSync(join(root, 'tests/session'), { recursive: true })
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
          scripts: {
            diag: 'node probes/analyze/delta-probe.mjs',
            other: 'node probes/analyze/team-delta-probe.mjs',
          },
        }),
      )
      writeFileSync(join(root, 'docs/guides/run.md'), 'Run `checks/lanes/delta-probe.mjs` and `checks/lanes/epsilon.entry.mjs`.\n')
      writeFileSync(join(root, 'docs/contracts/overview.md'), 'Do not count `epsilon` prose token without extension.\n')
      writeFileSync(join(root, 'tests/session/epsilon.spec.ts'), 'checks/lanes/epsilon.entry.mjs\n')
      writeFileSync(join(root, 'docs/README.md'), 'delta-probe.mjs epsilon.entry.mjs\n')
      writeFileSync(join(root, 'docs/STATUS.generated.md'), 'delta-probe.mjs epsilon.entry.mjs\n')
      expect(
        consumerCount(root, [
          { name: 'delta-probe', lanes: [] },
          { name: 'epsilon', lanes: [] },
        ]),
      ).toEqual({
        'delta-probe': 2, // package.json#scripts + docs/guides/run.md
        epsilon: 2, // docs/guides/run.md + tests/session/epsilon.spec.ts (同名 spec 不得被误跳)
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('package.json 损坏、无 scripts 或空目录/悬空符号链接安全降级（不抛错）', () => {
    const root = mkdtempSync(join(tmpdir(), 'asset-consumers-bad-pkg-'))
    try {
      writeFileSync(join(root, 'package.json'), '{not-valid-json')
      expect(consumerCount(root, [{ name: 'missing-asset', lanes: [] }])).toEqual({
        'missing-asset': 0,
      })
      mkdirSync(join(root, 'docs'), { recursive: true })
      symlinkSync(join(root, 'docs/does-not-exist.md'), join(root, 'docs/broken.md'))
      writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x' }))
      expect(consumerCount(root, [{ name: 'missing-asset', lanes: [] }])).toEqual({
        'missing-asset': 0,
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
