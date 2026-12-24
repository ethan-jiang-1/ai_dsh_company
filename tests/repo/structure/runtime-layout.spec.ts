import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RUNTIME_TOP_DIRS, repositoryRoot } from '../../../tools/lib/core/repository-layout.ts'

// 条目 A 布局守卫（RFC driver-surface-package，2026-10-06；2026-11-30 启动配置并入 tools/；
// 2026-12-03 runtime/ 整树忽略 + 合同上收 docs/contracts/runtime.md + 封闭七槽防漂移扫描）：
// 启动配置只收 tracked 件（入口 tools/dev/env.sh + overlay tools/dev/overlays/），运行残留家 = 顶层 runtime/。
// 断言全部落在 tracked 文件上——fresh clone 与开发机同判。
const LAUNCH_OVERLAYS = ['company.overlay.yml', 'debug.overlay.yml', 'dev-diag.overlay.yml', 'entry-probe.patch.yml']
const RETIRED_RUNTIME_DOCS = ['standalone/', 'human-exits-evidence/', 'harness-home-b/', 'harness-home/b/', 'harness-home/bundle.json', 'runtime/ops']
const FIXTURE_ALLOW = new Map<string, Set<string>>([
  // gitignore-shape 必须用未登记名证明「新残留目录默认 ignored」
  ['checks/gates/gitignore-shape.ts', new Set(['ops', 'e2e', 'probe-drill.mjs', 'README.md'])],
  // bare-path 的历史前缀白名单保留 harness-home-b 兼容历史文档
  ['checks/gates/bare-path.ts', new Set(['harness-home-b'])],
  // retired-path 登记旧 runtime README 退役条目
  ['checks/gates/retired-path.ts', new Set(['README.md'])],
  // 单测纯字符串夹具（不触盘，只测路径解析/归一化/清扫判据）
  ['tests/tools/behavior-eval-cases.spec.ts', new Set(['base.json', 'out.json'])],
  ['tests/tools/session-store-key.spec.ts', new Set(['ws'])],
  ['tests/tools/converge-rules.spec.ts', new Set(['probe-ws'])],
  ['tests/repo/structure/prune-policy.spec.ts', new Set(['README.md', 'backups', 'backups-old', 'foo'])],
  ['tests/repo/structure/runtime-layout.spec.ts', new Set(['zz-wild-smoke', 'zz-join-smoke', 'ops'])],
])

function collectFiles(root: string, dirRel: string, exts: readonly string[]): string[] {
  const abs = join(root, dirRel)
  if (!existsSync(abs)) return []
  const out: string[] = []
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'lib' || entry.name.startsWith('.')) continue
    const rel = `${dirRel}/${entry.name}`
    if (entry.isDirectory()) out.push(...collectFiles(root, rel, exts))
    else if (entry.isFile() && exts.some(ext => entry.name.endsWith(ext))) out.push(rel)
  }
  return out
}

function findUnregisteredRuntimeLiterals(
  entries: ReadonlyArray<{ file: string; text: string }>,
  allowedTopDirs: readonly string[],
  allowlist: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): string[] {
  const allowed = new Set(allowedTopDirs)
  const offenders: string[] = []
  for (const { file, text } of entries) {
    const fileAllow = allowlist.get(file)
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      const trimmed = line.trimStart()
      if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue
      for (const match of line.matchAll(/(?<![A-Za-z0-9_.-])runtime\/([A-Za-z0-9_.-]+)/g)) {
        const slot = match[1]
        if (slot === undefined || allowed.has(slot) || fileAllow?.has(slot)) continue
        offenders.push(`${file}:${String(i + 1)} → runtime/${slot}`)
      }
      for (const match of line.matchAll(/\b(?:join|resolve)\s*\([^)\n]*['"]runtime['"]\s*,\s*['"]([A-Za-z0-9_.-]+)['"]/g)) {
        const slot = match[1]
        if (slot === undefined || allowed.has(slot) || fileAllow?.has(slot)) continue
        offenders.push(`${file}:${String(i + 1)} → join('runtime', '${slot}')`)
      }
    }
  }
  return offenders
}

describe('launch config and runtime residue separation (item A)', () => {
  it('tools/dev/overlays/ holds only tracked launch overlays — residue reappearing there is a regression', () => {
    const entries = readdirSync(join(repositoryRoot, 'tools/dev/overlays')).sort()
    expect(entries).toEqual([...LAUNCH_OVERLAYS].sort())
  })

  it('the launch entry is tools/dev/env.sh (no second launch-config directory in the repo tree)', () => {
    expect(existsSync(join(repositoryRoot, 'tools/dev/env.sh'))).toBe(true)
    expect(existsSync(join(repositoryRoot, 'run'))).toBe(false)
  })

  it('docs/contracts/runtime.md exists, documents every closed slot, and drops retired ghost rows', () => {
    const contract = join(repositoryRoot, 'docs/contracts/runtime.md')
    expect(existsSync(contract)).toBe(true)
    const text = readFileSync(contract, 'utf8')
    for (const slot of RUNTIME_TOP_DIRS) expect(text).toContain(slot)
    for (const ghost of RETIRED_RUNTIME_DOCS) expect(text).not.toContain(ghost)
  })

  it('runtime/ is 100% gitignored with no .gitignore whitelist holes (index-level check = run-bundle-clean)', () => {
    const gitignore = readFileSync(join(repositoryRoot, '.gitignore'), 'utf8')
    expect(gitignore).toMatch(/^runtime\/$/m)
    expect(gitignore).not.toMatch(/^!runtime\//m)
  })

  it('tools/dev/env.sh pairs with runtime/harness-home — the two homes stay disjoint', () => {
    const env = readFileSync(join(repositoryRoot, 'tools/dev/env.sh'), 'utf8')
    expect(env).toContain('/runtime/harness-home')
    expect(env).toContain('DSH_DEV_HOME')
    expect(env).toContain('DSH_COMPANY_HOME=')
    expect(env).not.toContain("'harness-home'")
  })
})

describe('runtime 封闭槽位防漂移守卫', () => {
  it('拒绝未登记的 runtime/<slot> 与多参 join("runtime", <slot>) 写入字面量（负控）', () => {
    const hits = findUnregisteredRuntimeLiterals(
      [
        { file: 'checks/lanes/zz-probe.mjs', text: "const BASE = join(ROOT, 'runtime/zz-wild-smoke')" },
        { file: 'tests/zz-probe.spec.ts', text: "const BASE = join(ROOT, 'runtime', 'zz-join-smoke')" },
      ],
      RUNTIME_TOP_DIRS,
    )
    expect(hits).toEqual([
      'checks/lanes/zz-probe.mjs:1 → runtime/zz-wild-smoke',
      "tests/zz-probe.spec.ts:1 → join('runtime', 'zz-join-smoke')",
    ])
  })

  it('代码、测试、检查、探针、tsconfig 与 CI 工作流禁止出现未登记的 runtime/<slot>', () => {
    // 维护脚本层已全迁 .ts（2026-12-08 TS 对齐阶段 3）：每个面各自断言非空——
    // 只查总数会让某一面后缀漏写后静默空转（.mjs-only 时 tools/checks/probes 三面曾同时为空集而总数仍 >20）。
    const byArea = {
      tools: collectFiles(repositoryRoot, 'tools', ['.ts', '.mjs', '.sh']),
      checks: collectFiles(repositoryRoot, 'checks', ['.ts', '.mjs']),
      probes: collectFiles(repositoryRoot, 'probes', ['.ts', '.mjs']),
      tests: collectFiles(repositoryRoot, 'tests', ['.ts', '.tsx', '.mjs']),
      packages: collectFiles(repositoryRoot, 'packages', ['.ts', '.tsx', '.mjs', '.js']),
      workflows: collectFiles(repositoryRoot, '.github/workflows', ['.yml']),
    }
    for (const [area, list] of Object.entries(byArea)) {
      expect(list.length, `${area} 面扫到 0 个文件——后缀与目录脱节，守卫在空转`).toBeGreaterThan(0)
    }
    const files = [
      ...Object.values(byArea).flat(),
      ...readdirSync(repositoryRoot).filter(name => /^tsconfig.*\.json$/.test(name) || name === 'package.json'),
    ]
    expect(files.length).toBeGreaterThan(20)
    const entries = files.map(file => ({ file, text: readFileSync(join(repositoryRoot, file), 'utf8') }))
    const offenders = findUnregisteredRuntimeLiterals(entries, RUNTIME_TOP_DIRS, FIXTURE_ALLOW)
    expect(offenders, '新 runtime 落点必须先归入 RUNTIME_TOP_DIRS 既有槽位或显式登记').toEqual([])
  })
})

describe('rehearsal seam adoption (observation-hardening item A)', () => {
  // 递归扫（probes 的脚本全在 analyze/ browser-visual/ lib/ 子目录，只读顶层 = 对 probes 空转）。
  const consumeScriptLines = (rel: string) =>
    collectFiles(repositoryRoot, rel, ['.ts', '.mjs'])
      .filter(file => !file.endsWith('.d.ts'))
      .flatMap(file =>
        readFileSync(join(repositoryRoot, file), 'utf8').split('\n')
          .map((text, i) => ({ file, no: i + 1, text })))

  it('lanes/probes 不硬编码排练盘路径——一律走 lib/core/rehearsal.ts 的 REHEARSAL_REL seam', () => {
    const laneLines = consumeScriptLines('checks/lanes')
    const probeLines = consumeScriptLines('probes')
    expect(laneLines.length, 'checks/lanes 扫到 0 行——守卫在空转').toBeGreaterThan(0)
    expect(probeLines.length, 'probes 扫到 0 行——守卫在空转').toBeGreaterThan(0)
    const offenders = [...laneLines, ...probeLines]
      .filter(({ text }) => !text.trimStart().startsWith('//') && text.includes('runtime/rehearsal-workspace'))
      .map(({ file, no }) => `${file}:${no}`)
    expect(offenders, '排练盘路径集中在 REHEARSAL_REL seam——再搬家时只改一处，不做全量 grep').toEqual([])
  })
})

describe('E2E runtime isolation seam', () => {
  const laneFiles = readdirSync(join(repositoryRoot, 'checks/lanes'))
    .filter(name => /\.(?:entry|e2e)\.ts$/.test(name))
    .sort()
  const laneText = (name: string): string => readFileSync(join(repositoryRoot, 'checks/lanes', name), 'utf8')

  it('持久 E2E 车道不再直接向 dev home 写 session（唯一例外是自带隔离盘的 release/behavior-eval）', () => {
    expect(laneFiles.length, 'checks/lanes 扫到 0 个入口——守卫在空转').toBeGreaterThan(0)
    const devHomeUsers = laneFiles.filter(name => laneText(name).includes('requireDevHome('))
    expect(devHomeUsers).toEqual(['behavior-eval.entry.ts', 'release.entry.ts'])
  })

  it('会建会话/起真实页面的 E2E 车道经 activateE2eRuntime，而不是直接拿 dev home 当 home', () => {
    const persistentE2eLanes = [
      'attention-e2e.entry.ts',
      'client-load.entry.ts',
      'delegation.entry.ts',
      'entry-probe.entry.ts',
      'human-loop-e2e.entry.ts',
      'preset.entry.ts',
      'probe.entry.ts',
      'ui-scene.entry.ts',
    ]
    for (const name of persistentE2eLanes) {
      expect(laneFiles, `${name} 不在 checks/lanes`).toContain(name)
      expect(laneText(name), `${name} 必须走 E2E 专用运行时`).toContain('activateE2eRuntime')
      expect(laneText(name), `${name} 不得重新直接写 dev home`).not.toContain('requireDevHome')
    }
  })

  it('explore-evidence --drive 默认走 E2E runtime，只有显式 --home 才在给定 home 上现场复现', () => {
    const probe = readFileSync(join(repositoryRoot, 'probes/analyze/explore-evidence-probe.ts'), 'utf8')
    expect(probe).toContain('activateE2eRuntime')
    expect(probe).toContain("valueOf('home') !== undefined")
    expect(probe).toContain('显式 --home 是现场复现入口')
  })
})
