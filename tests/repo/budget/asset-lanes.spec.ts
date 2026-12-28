// 负例留证 2026-11-16：删掉 SURFACE_RULES 的 `src/lib/** → replay` 规则 → 「每个改动面都有证据（BUG-186）」与「src/lib 搬移会触发 replay」红，dry-run 退回「未分类」；还原 → 绿。
// 负例留证 2026-11-16（二轮）：删掉 `packages/company-pack/locale/**` 规则 → 「全 tracked 代表路径都有证据（BUG-192）」红，verify 的 surface-coverage 也红；还原 → 绿。
// 负例留证 2026-11-16（二轮）：把 SCOPED_STEPS 某项改成不存在的脚本名 → 「每个无条件与按面步骤都是可直接复跑的 pnpm 脚本（BUG-200）」红；还原 → 绿。
// 负例留证 2026-11-27（BUG-406）：把 probes/** 在 planPrePush 的 entry-import-graph.spec.ts 去掉 → 「probes 面由真解析入口图的步骤覆盖」红；还原 → 绿。
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import {
  ASSETS, FAST, KINDS, LANES, SCOPED_STEPS, SURFACE_LANE_ASSETS, SURFACE_RULES, UNCONDITIONAL_STEPS,
  assetByName, planPrePush, selectSurfaces, selectWeeklyAssets, suffixOf,
} from '../../../tools/lib/core/asset-lanes.ts'

/**
 * 「空间完备」的机械门（DSH M1 的本仓形状）。
 *
 * 判据：`checks/lanes/*.e2e.ts|*.entry.ts` 与 `tools/lib/core/asset-lanes.ts` 的 ASSETS **双向一致**：
 *   盘上有文件 → 必须登记；登记了 → 盘上必须有文件；手动条目必须写明理由。
 * 这个 spec 是唯一能挡住"新资产生下来就没人跑"的地方；runner 只消费注册表，不复判。
 *
 * 2026-11-16（BUG-186）：surface 规则的**覆盖面**也在这里判——每个改动面要么命中 surface
 * asset，要么用 `coveredBy` 显式申报由哪条无条件步骤覆盖；两者都没有 = 静默空集，判红。
 * 为什么：选择器对未命中返回空，三批搬移后 src/lib / tools 零命中而没人发现（replay 的坏
 * import 因此活到手工跑）。词表 = UNCONDITIONAL_STEPS；spec 读 hook 原文核对，防止申报
 * 一条 hook 根本不跑的步骤。
 */

function smokeNames() {
  return readdirSync(join(ROOT, 'checks/lanes'), { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(e2e|entry)\.ts$/.test(entry.name))
    .map(entry => entry.name.replace(/\.(e2e|entry)\.ts$/, ''))
}

/** 每个改动面的代表路径（真实存在的路径；覆盖 = 规则命中或 coveredBy 申报）。 */
const SURFACE_SAMPLES = [
  'AGENTS.md',
  'README.md',
  '.agents/skills/close-out-definition/SKILL.md',
  '_backlog/bugs/README.md',
  'checks/pre-push-surfaces.ts',
  'checks/README.md',
  'checks/lib/coverage-baseline.json',
  'docs/testing.md',
  'notes/implemented/README.md',
  'packages/company-pack/README.md',
  'packages/company-pack/cordis.patch.yml',
  'packages/company-pack/content/AGENTS.md',
  'packages/company-pack/presets/ceo/persona.md',
  'packages/company-pack/src/client/index.ts',
  'packages/company-pack/src/host/README.md',
  'packages/company-pack/src/host/run-bundle/runtime-guard.ts',
  'packages/company-pack/src/index.ts',
  'packages/company-pack/src/lib/presence/presence.ts',
  'probes/browser-visual/cdp-probe.ts',
  'tools/dev/env.sh',
  'snapshots/README.md',
  'tests/checks/fix-evidence.test.ts',
  'tests/fixtures/companies/acme-hardware-software/identity.md',
  'tests/fixtures/catalog.contract.json',
  'tests/repo/budget/asset-lanes.spec.ts',
  'tools/lib/core/asset-lanes.ts',
  'vitest.config.ts',
  'vitest.checks.config.ts',
  '.github/workflows/ci.yml',
  '.gitignore',
  '_dist/安装手册.md',
  'market-index.staged.json',
  'packages/company-pack/package.json',
  'packages/company-pack/locale/zh.json',
  'packages/company-pack/icon.svg',
]

describe('资产 lane 注册表（空间完备）', () => {
  it('每个冒烟都登记，且只登记一次', () => {
    const files = smokeNames().sort()
    const registered = ASSETS.map(asset => asset.name).sort()
    const unregistered = files.filter(name => !registered.includes(name))
    const ghosts = registered.filter(name => !files.includes(name))
    expect(unregistered, '这些 checks/lanes/*.e2e|entry.ts 没进 tools/lib/core/asset-lanes.ts——新资产必须选 lane（或写 manualReason）').toEqual([])
    expect(ghosts, '注册表里有名字但盘上没有文件——删资产要同 diff 退登记').toEqual([])
    expect(new Set(registered).size, '同一个资产只能登记一次').toBe(registered.length)
  })

  it('kind / lane 只用封闭词表；手动条目必须写理由', () => {
    for (const asset of ASSETS) {
      expect(KINDS, `${asset.name} 的 kind 非法`).toContain(asset.kind)
      for (const lane of asset.lanes) expect(LANES, `${asset.name} 的 lane 非法`).toContain(lane)
      if (asset.lanes.length === 0) {
        expect(asset.manualReason, `${asset.name} 没有 lane 就必须写 manualReason`).toBeTruthy()
      }
      if (asset.kind === 'classic') expect(typeof asset.ciSafe, `${asset.name} 缺 ciSafe`).toBe('boolean')
    }
  })

  it('fast lane 保持 4 条且都在注册表里（变长要走评审，不许悄悄膨胀；门禁自测走 test:checks）', () => {
    expect(FAST.length, 'fast lane 是 push 的成本预算：新增先量成本并改本断言').toBe(4)
    for (const name of FAST) expect(assetByName(name), `fast 指向未登记资产 ${name}`).toBeTruthy()
  })

  // 负例留证 2026-12-20：BUG-831 —— tools/deploy 与 checks/ 改动未调度 typecheck 与属主单测（红）。
  it('BUG-831：tools/ 与 checks/ TS 改动调度 typecheck，且部署/开发入口命中属主单测', () => {
    const hubEntry = planPrePush(['tools/deploy/hub-entry.ts'])
    expect(hubEntry.steps).toContain('typecheck')
    expect(hubEntry.targetedSpecs).toContain('tests/tools/deploy-assets.spec.ts')
    expect(hubEntry.targetedSpecs).toContain('tests/tools/hub-backup.spec.ts')
    const compose = planPrePush(['tools/deploy/compose.yaml'])
    expect(compose.targetedSpecs).toContain('tests/tools/deploy-assets.spec.ts')
    const gateFile = planPrePush(['checks/gates/presets.ts'])
    expect(gateFile.steps).toContain('typecheck')
    const teamFile = planPrePush(['tools/dev/team.ts'])
    expect(teamFile.steps).toContain('typecheck')
    expect(teamFile.targetedSpecs).toContain('tests/tools/team.spec.ts')
    const dockerignore = planPrePush(['.dockerignore'])
    expect(dockerignore.steps).toContain('test:spec')
    expect(dockerignore.targetedSpecs).toContain('tests/tools/deploy-assets.spec.ts')
  })

  it('每个资产的文件名 = <name>.<suffix>.ts，且后缀在注册表里', () => {
    for (const asset of ASSETS) {
      expect(['e2e', 'entry'], `${asset.name} 的 suffix 非法`).toContain(suffixOf(asset.name))
    }
  })

  it('后缀映射是封闭的：未登记名字必须报错，不猜', () => {
    expect(() => suffixOf('zz-unknown')).toThrow(/没有登记后缀/)
  })

  it('surface 规则只引用已登记资产，并且每条都写清为什么', () => {
    for (const rule of SURFACE_RULES) {
      expect(rule.globs.length, 'surface 规则要有 globs').toBeGreaterThan(0)
      const assets = rule.assets ?? []
      const coveredBy = rule.coveredBy ?? []
      expect(assets.length + coveredBy.length, `${rule.globs.join(',')} 既没有 assets 也没有 coveredBy（空规则 = 静默）`).toBeGreaterThan(0)
      expect(rule.why, `${rule.globs.join(',')} 缺 why`).toBeTruthy()
      for (const name of assets) expect(assetByName(name), `surface 规则引用未登记资产 ${name}`).toBeTruthy()
    }
  })

  it('每个改动面都有证据：surface lane 或显式无条件覆盖（选择器不再静默返回空，BUG-186）', () => {
    const unclassified = SURFACE_SAMPLES.filter((sample) => {
      const { assets, covered } = selectSurfaces([sample])
      return assets.length === 0 && covered.length === 0
    })
    expect(unclassified, '这些面既没有 surface 规则也没有 coveredBy：改到它们时 pre-push 静默无动作——登记规则或写清由哪条无条件步骤覆盖').toEqual([])
  })

  it('src/lib 搬移会触发 replay（读模型构建产物由 replay import；2026-11-15 的真实缺失面）', () => {
    expect(selectSurfaces(['packages/company-pack/src/lib/presence/presence.ts']).assets).toEqual(['replay'])
  })

  it('probes 面由真解析入口图的步骤覆盖，不是只写 verify', () => {
    const sample = 'probes/analyze/orient-probe.ts'
    const { covered } = selectSurfaces([sample])
    expect(covered, 'probes/** 没有 coveredBy 申报').toHaveLength(1)
    expect(covered[0]?.coveredBy, 'probes/** 须由按面 test:spec 跑 entry-import-graph.spec；verify 不加载探针').toContain('test:spec')
    const plan = planPrePush([sample])
    expect(plan.steps).toContain('test:spec')
    expect(plan.targetedSpecs).toContain('tests/repo/structure/entry-import-graph.spec.ts')
  })

  it('全 tracked 代表路径都有证据（全集判据 = verify 的 surface-coverage 门禁，BUG-192）', () => {
    // 全集由 checks/gates/surface-coverage.ts 用 git ls-files 判；这里守它依赖的代表路径不退登记
    //（第二轮实证：19 条 tracked 路径 unseen 时，样本判据仍绿）。
    const trackedSamples = [
      '.gitignore', '_dist/安装手册.md', 'market-index.staged.json', 'LICENSE', 'CODING_STANDARDS.md', 'GLOSSARY.md',
      'packages/company-pack/LICENSE', 'packages/company-pack/icon.svg', 'packages/company-pack/package.json',
      'packages/company-pack/locale/en.json', 'packages/company-pack/locale/zh.json',
      'packages/company-pack/scripts/prepack-check.mjs', 'packages/company-pack/tsconfig.json',
      'packages/company-pack/tsdown.config.ts', 'docs/contracts/runtime.md',
    ]
    const unclassified = trackedSamples.filter((sample) => {
      const { assets, covered } = selectSurfaces([sample])
      return assets.length === 0 && covered.length === 0
    })
    expect(unclassified, '这些 tracked 路径没有证据映射——surface-coverage 门禁会红，样本也不许先绿').toEqual([])
  })

  it('仓库顶层目录与 src 分组都在登记面内（新目录不许静默出界）', () => {
    const notSurfaces = new Set(['vendor', 'node_modules', 'runtime', '_dist', 'company-workspace', 'coverage'])
    const rootSamples = readdirSync(ROOT, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !notSurfaces.has(entry.name))
      .map(entry => (entry.name === 'packages' ? 'packages/company-pack/src/index.ts' : `${entry.name}/README.md`))
    const srcSamples = readdirSync(join(ROOT, 'packages/company-pack/src'), { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => `packages/company-pack/src/${entry.name}/index.ts`)
    const unclassified = [...rootSamples, ...srcSamples].filter((sample) => {
      const { assets, covered } = selectSurfaces([sample])
      return assets.length === 0 && covered.length === 0
    })
    expect(unclassified, '新顶层目录 / src 分组没有证据映射——先登记 SURFACE_RULES（assets 或 coveredBy+why）').toEqual([])
  })

  it('coveredBy 只引用 hook 无条件步骤或 planPrePush 真实触发的按面步骤（申报不存在或未触发的步骤 = 假豁免）', () => {
    const hook = readFileSync(join(ROOT, '.githooks/pre-push'), 'utf8')
    const executed = hook.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')
    const unconditionalCommands: Record<string, string> = {
      verify: 'node --import tsx/esm checks/run-gates.ts',
    }
    for (const step of UNCONDITIONAL_STEPS) {
      const expected = unconditionalCommands[step]
      expect(expected, `UNCONDITIONAL_STEPS 里的「${step}」缺 hook 命令映射`).toBeTruthy()
      expect(executed, `「${step}」在 .githooks/pre-push 的可执行行里找不到——词表与 hook 已漂`).toContain(expected)
    }
    expect(executed, '.githooks/pre-push 必须调用 pre-push-surfaces --exec-plan 执行按面计划').toContain('node --import tsx/esm checks/pre-push-surfaces.ts --stdin "$refs_file" --exec-plan')
    expect(executed, 'pre-push 热路径不再无条件全量跑 coverage-ratchet（BUG-406）').not.toContain('checks/audit/coverage-ratchet.ts')
    // 真入口面（SURFACE_LANE_ASSETS 动态派生）从 push 热路径解耦后，必须全部由 release --verify 强制兜底。
    const releaseScript = readFileSync(join(ROOT, 'tools/release/release.ts'), 'utf8')
    for (const name of SURFACE_LANE_ASSETS) {
      const file = `checks/lanes/${name}.${suffixOf(name)}.ts`
      expect(releaseScript, `tools/release/release.ts --verify 必须覆盖 ${file}`).toContain(file)
    }

    const validSteps = [...UNCONDITIONAL_STEPS, ...SCOPED_STEPS]
    for (const rule of SURFACE_RULES) {
      for (const step of rule.coveredBy ?? []) {
        expect(validSteps, `${rule.globs.join(',')} 的 coveredBy「${step}」不在合法词表`).toContain(step)
      }
    }
    // 真实触发核对：每个 SURFACE_SAMPLES 的 coveredBy 中的 SCOPED_STEPS 必须真被 planPrePush([sample]) 勾选。
    for (const sample of SURFACE_SAMPLES) {
      const { covered } = selectSurfaces([sample])
      const planned = new Set(planPrePush([sample]).steps)
      for (const entry of covered) {
        for (const step of entry.coveredBy) {
          if (UNCONDITIONAL_STEPS.includes(step)) continue
          expect(planned.has(step), `${sample} 申报 coveredBy=${step}，但 planPrePush 未触发它`).toBe(true)
        }
      }
    }
  })

  it('每个无条件与按面步骤都是可直接复跑的 pnpm 脚本（证据标签可执行，2026-11-16 二轮，BUG-200）', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { readonly scripts?: Readonly<Record<string, unknown>> }
    const scripts = pkg.scripts ?? {}
    const allSteps = [...UNCONDITIONAL_STEPS, ...SCOPED_STEPS]
    const missing = allSteps.filter(step => typeof scripts[step] !== 'string')
    expect(missing, 'pre-push 把 coveredBy 标签打印成「证据」；标签必须能直接跑（pnpm <label>），否则是假证据').toEqual([])
  })

  it('未知路径落 unseen（选择器不静默吞掉未登记面）', () => {
    expect(selectSurfaces(['zz-new-surface/file.txt']).unseen).toEqual(['zz-new-surface/file.txt'])
  })

  it('fast 的每条都真的在 fast lane 里（注册表与派生列表一致）', () => {
    const derived = ASSETS.filter(asset => asset.lanes.includes('fast')).map(asset => asset.name)
    expect(derived).toEqual(FAST)
  })

  it('weekly 筛选：正常命中 classic weekly 资产，支持浏览器/后缀过滤，不存在的 filter 返回空集供 runner 判非零', () => {
    const defaults = selectWeeklyAssets()
    expect(defaults.length).toBeGreaterThan(0)
    const normal = selectWeeklyAssets(ASSETS, { ci: true })
    expect(normal.length).toBeGreaterThan(0)
    const withBrowser = selectWeeklyAssets(ASSETS, { withBrowser: true, suffix: 'entry' })
    expect(withBrowser.some(asset => asset.kind === 'browser')).toBe(true)
    expect(selectWeeklyAssets(ASSETS, { filter: 'zz-none' })).toEqual([])
  })

  it('static-audit 与 unknown-casts baseline JSON 改动直接路由到 debt-ceiling.spec.ts', () => {
    const routed = planPrePush([
      'checks/lib/static-audit-baselines.json',
      'checks/lib/no-unknown-casts-baseline.json',
    ])
    expect(routed.targetedSpecs).toContain('tests/repo/budget/debt-ceiling.spec.ts')
  })
})


// 负例留证 2026-12-21：BUG-867 —— probes/tests:checks 漏 typecheck/lint，.spec.tsx 被当普通文件。
describe('BUG-867：pre-push 计划补齐 typecheck/lint 与 .spec.tsx', () => {
  it('BUG-867：probes 与 tests/checks 都含 typecheck/lint，spec.tsx 走 spec 路径', () => {
    expect(planPrePush(['probes/analyze/diagnose-probe.ts']).steps).toContain('typecheck')
    const checkSteps = planPrePush(['tests/checks/fix-evidence.test.ts']).steps
    expect(checkSteps).toContain('typecheck')
    expect(checkSteps).toContain('lint')
    const tsxSteps = planPrePush(['tests/client/ui/sample.spec.tsx']).steps
    expect(tsxSteps).toContain('typecheck')
    expect(tsxSteps).toContain('test:spec')
  })
})

// 2026-12-25 覆盖率补齐：snapshots/visual 路径要路由到 ui-expected.spec（此前未覆盖的 else-if 分支）。
describe('snapshots/visual 路由到 UI 金样 spec', () => {
  it('snapshots/visual 改动触发 tests/ui/ui-expected.spec.ts', () => {
    const plan = planPrePush(['snapshots/visual/company-shell/ui.expected.json'])
    expect(plan.steps).toContain('test:spec')
    expect(plan.targetedSpecs).toContain('tests/ui/ui-expected.spec.ts')
  })
})

// 2026-12-25 覆盖率补齐：未匹配子类的 snapshots/ 路径走 docs-only 兜底（if 链的隐式 else）。
describe('snapshots 其它子路径 docs-only 兜底', () => {
  it('未匹配 corpora/replay/visual 的 snapshots/ 路径不触发测试步骤', () => {
    const plan = planPrePush(['snapshots/probes/entry-probe/sample.json'])
    expect(plan.steps).toEqual([])
    expect(plan.docsOnly).toBe(true)
  })
})
