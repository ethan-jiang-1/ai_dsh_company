import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RUNTIME_TOP_DIRS, repositoryRoot } from '../../../tools/lib/core/repository-layout.mjs'

// 条目 A 布局守卫（RFC driver-surface-package，2026-10-06；2026-11-30 启动配置并入 tools/；
// 2026-12-03 runtime/ 整树忽略 + 合同上收 docs/contracts/runtime.md + 封闭七槽防漂移扫描）：
// 启动配置只收 tracked 件（入口 tools/dev/env.sh + overlay tools/dev/overlays/），运行残留家 = 顶层 runtime/。
// 断言全部落在 tracked 文件上——fresh clone 与开发机同判。
const LAUNCH_OVERLAYS = ['company.overlay.yml', 'debug.overlay.yml', 'dev-diag.overlay.yml', 'entry-probe.patch.yml']
const RETIRED_RUNTIME_DOCS = ['standalone/', 'human-exits-evidence/', 'harness-home-b/', 'harness-home/b/', 'harness-home/bundle.json', 'runtime/ops']
const FIXTURE_ALLOW = new Map<string, Set<string>>([
  // gitignore-shape 必须用未登记名证明「新残留目录默认 ignored」
  ['checks/gates/gitignore-shape.mjs', new Set(['ops', 'e2e', 'probe-drill.mjs', 'README.md'])],
  // bare-path 的历史前缀白名单保留 harness-home-b 兼容历史文档
  ['checks/gates/bare-path.mjs', new Set(['harness-home-b'])],
  // retired-path 登记旧 runtime README 退役条目
  ['checks/gates/retired-path.mjs', new Set(['README.md'])],
  // 单测纯字符串夹具（不触盘，只测路径解析/归一化/清扫判据）
  ['tests/tools/behavior-eval-cases.spec.ts', new Set(['base.json', 'out.json'])],
  ['tests/tools/session-store-key.spec.ts', new Set(['ws'])],
  ['tests/tools/converge-rules.spec.ts', new Set(['probe-ws'])],
  ['tests/repo/structure/prune-policy.spec.ts', new Set(['README.md'])],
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
    const files = [
      ...collectFiles(repositoryRoot, 'tools', ['.mjs', '.sh']),
      ...collectFiles(repositoryRoot, 'checks', ['.mjs']),
      ...collectFiles(repositoryRoot, 'probes', ['.mjs']),
      ...collectFiles(repositoryRoot, 'tests', ['.ts', '.tsx', '.mjs']),
      ...collectFiles(repositoryRoot, 'packages', ['.ts', '.tsx', '.mjs', '.js']),
      ...collectFiles(repositoryRoot, '.github/workflows', ['.yml']),
      ...readdirSync(repositoryRoot).filter(name => /^tsconfig.*\.json$/.test(name) || name === 'package.json'),
    ]
    expect(files.length).toBeGreaterThan(20)
    const entries = files.map(file => ({ file, text: readFileSync(join(repositoryRoot, file), 'utf8') }))
    const offenders = findUnregisteredRuntimeLiterals(entries, RUNTIME_TOP_DIRS, FIXTURE_ALLOW)
    expect(offenders, '新 runtime 落点必须先归入 RUNTIME_TOP_DIRS 既有槽位或显式登记').toEqual([])
  })
})

describe('rehearsal seam adoption (observation-hardening item A)', () => {
  const consumeScriptLines = (rel: string) =>
    readdirSync(join(repositoryRoot, rel), { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.mjs'))
      .flatMap(entry =>
        readFileSync(join(repositoryRoot, rel, entry.name), 'utf8').split('\n')
          .map((text, i) => ({ file: `${rel}/${entry.name}`, no: i + 1, text })))

  it('lanes/probes 不硬编码排练盘路径——一律走 lib/rehearsal.mjs 的 REHEARSAL_REL seam', () => {
    const offenders = [...consumeScriptLines('checks/lanes'), ...consumeScriptLines('probes')]
      .filter(({ text }) => !text.trimStart().startsWith('//') && text.includes('runtime/rehearsal-workspace'))
      .map(({ file, no }) => `${file}:${no}`)
    expect(offenders, '排练盘路径集中在 REHEARSAL_REL seam——再搬家时只改一处，不做全量 grep').toEqual([])
  })
})
