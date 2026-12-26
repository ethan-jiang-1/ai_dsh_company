import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { inspectKeylessGraph } from '../../support/keyless-imports.ts'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 测试分层纪律的**机械门禁**（tests/README §验证分层与预算，R3 立）。
 *
 * 起因（用户当轮反馈）："这种测试如果是 regression 的话，跑得这样慢是完全受不了的。"
 * 结论：`pnpm test` 是秒级 keyless 单元/纯逻辑层；需要子进程的 CLI 集成检查放独立 smoke，
 * 真模型/真浏览器才进认证档，均按改动面与验收要求运行。
 *
 * 散文会被忘掉，所以这里把它变成断言：**Vitest spec 里出现 child_process import / playwright / 密钥文本，
 * 直接红**（fetch/spawn 调用点不机械扫——raw-text 误伤夹具，见 FORBIDDEN 注）。有副作用的 CLI 或真实入口检查 → 写 `checks/lanes/*.entry.ts` / `*.e2e.ts`，别塞进 tests/。
 */

const TESTS = join(ROOT, 'tests')
/** 本文件必然"点名"这些禁物，扫描时跳过它自己。 */
const SELF = fileURLToPath(import.meta.url)

/** 回归层不许出现的东西 + 为什么。 */
const FORBIDDEN: readonly { readonly pattern: RegExp; readonly why: string }[] = [
  { pattern: /from ['"]node:child_process['"]/, why: '起进程 = 起真服务/真浏览器 → 属于认证档' },
  { pattern: /\bplaywright\b/i, why: '真浏览器 → 认证档（client-load-smoke）' },
  { pattern: /DEEPSEEK_API_KEY|credentials\.yaml/, why: '回归必须 keyless' },
  // fetch/spawn/exec call sites are NOT mechanically scanned here: a raw-text scan would
  // false-positive on fixture strings. The import ban above catches node:child_process;
  // any other driver/network use belongs in checks/ or probes/, not tests/.

]

/** 递归收集 tests/ 下的 spec 文件。 */
function specFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...specFiles(path))
    else if (/\.spec\.tsx?$/.test(entry.name)) found.push(path)
  }
  return found
}

/** 收集 tests/checks/*.test.ts（与 spec 一并受仓库根 _dist 禁读约束）。 */
function checkTestFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map(entry => join(dir, entry.name))
}

const ROOT_DIST_PATTERNS: readonly RegExp[] = [
  // 禁止测试读取仓库根 gitignored _dist/（tarball/manifest）；唯一允许例外是 tracked 的 `_dist/安装手册.md`。
  new RegExp([
    '(?:join|resolve)\\(\\s*(?:ROOT|repoRoot|repositoryRoot|REPO_ROOT)\\s*,\\s*[\'"]_dist',
    '(?:[\'"]\\s*(?!,\\s*[\'"]安装手册\\.md[\'"])|/(?!安装手册\\.md[\'"])[^\'"]*[\'"])',
  ].join('')),
  /\$\{(?:ROOT|repoRoot|repositoryRoot|REPO_ROOT)\}\/_dist\/(?!安装手册\.md)/,
  /(?:\.\.\/)+_dist\/(?!安装手册\.md)/,
]

export function gitignoredDistReadProblems(entries: readonly { readonly file: string; readonly text: string }[]): string[] {
  const offenders: string[] = []
  for (const { file, text } of entries) {
    const code = text.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n')
    if (ROOT_DIST_PATTERNS.some(pattern => pattern.test(code))) {
      offenders.push(`${file} → 禁止读取仓库根 gitignored _dist/ 产物（请用 mkdtempSync 自建夹具，或仅读 tracked _dist/安装手册.md）`)
    }
  }
  return offenders
}

describe('测试分层纪律（真模型/真浏览器不进回归）', () => {
  it('回归层不许出现子进程 / 浏览器 / 网络 / 密钥', () => {
    const offenders: string[] = []
    for (const file of specFiles(TESTS)) {
      if (file === SELF) continue
      const text = readFileSync(file, 'utf8')
      for (const { pattern, why } of FORBIDDEN) {
        if (pattern.test(text)) offenders.push(`${relative(ROOT, file)} → ${why}`)
      }
    }
    expect(offenders, '回归层要秒级：把真入口的检查写成 checks/probes/tools 下的入口脚本，别塞进 tests/').toEqual([])
  })

  it('`pnpm test` 只跑 tests/ 下的 keyless 单测，认证档脚本不进 vitest', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
    expect(pkg.scripts?.test, 'pnpm test 必须只是 vitest run').toBe('vitest run')
    const config = readFileSync(join(ROOT, 'vitest.config.ts'), 'utf8')
    expect(config, 'vitest include 只认 tests/**').toContain("include: ['tests/**/*.spec.{ts,tsx}']")
    // coverage 统计面可含 tools/lib（与下方 import 守卫的纯逻辑库例外同款，2026-10-21 C5 起）——
    // 守的是**测试发现**不进驱动/认证档，不是统计面。
    expect(config, '认证档脚本不得进 vitest include').not.toMatch(/include:.*['"](?:\.\/)?(?:checks|probes|tools)\/(?!lib\/)/)
  })

  it('replay lane 是第三档：只由 checks/lanes/replay.e2e.ts 驱动，不进 pnpm test', () => {
    // ① 回归层不得 import checks|probes|tools 下的**驱动脚本**——上面的 FORBIDDEN 只扫 spec 自己的
    //    文本，import 进来会把 spawn/fetch/浏览器整条带进回归层（文本扫描看不见传递引入）。
    //    `tools/lib/`（纯逻辑库）除外：deliverables.mjs 这类无副作用模块本来就是 keyless
    //    单测的对象（R4 设计），禁它会误伤。
    const importers: string[] = []
    for (const file of specFiles(TESTS)) {
      if (file === SELF) continue
      const text = readFileSync(file, 'utf8')
      // 只认**仓库根驱动目录**（相对路径从本文件向根走：`./tools/…` / `../../tools/…`）；
      // 旧正则 `[^'"]*tools/` 会把 `vendor/dsh/packages/core/tools/...` 这类同名目录误判
      // （2026-11-08 合同钉子直引 vendor 源时实测假红）——它们不在本仓驱动面上。
      if (/(?:from|import)\s*\(?['"](?:\.\/|(?:\.\.\/)+)(?:checks|probes|tools)\/(?!lib\/)/.test(text)) importers.push(relative(ROOT, file))
    }
    expect(importers, '驱动脚本（*-smoke / replay-smoke）不得被 tests/ import（checks|probes|tools 的 lib/ 纯逻辑库除外）').toEqual([])

    // `tools/lib/` is the keyless seam. Follow the local graph, including
    // re-exports and literal dynamic imports; do not execute anything while scanning.
    //
    // 2026-11-17：共享实现从平铺改成 core/probe/session/company/repo/release 六组后，
    // 这里仍只读顶层文件 ⇒ entries 恒为空，整条守卫静默空转（Note 里的“绿”其实是空集的绿）。
    // 现在递归收集，并显式断言扫描面非空——空集必须红，不能再靠“没有违规”冒充通过。
    // 负例留证 2026-11-17：往 tools/lib/core 放一条 `import { spawn } from 'node:child_process'`
    //   → 本条红（forbidden builtin: node:child_process）；删除 → 绿。
    const libRoot = join(ROOT, 'tools/lib')
    const libFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.name === 'node_modules') return []
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return libFiles(path)
      return entry.name.endsWith('.ts') ? [path] : []
    })
    const entries = libFiles(libRoot)
    expect(entries.length, 'tools/lib 的 keyless 守卫没有扫描对象（目录空或收集规则失效）——空集不是通过').toBeGreaterThan(0)
    const report = inspectKeylessGraph(entries, {
      libRoot,
      extraAllowedRoots: [join(ROOT, 'packages/company-pack/src/lib')],
    })
    expect(report.files.length, 'keyless 守卫必须沿依赖图走到实际文件；零文件 = 守卫空转').toBeGreaterThanOrEqual(entries.length)
    const libOffenders = report.violations.map(({ file, reason, chain }) =>
      `${relative(ROOT, file)} → ${reason} [${chain.map((path: string) => relative(ROOT, path)).join(' → ')}]`)
    const allowedUnresolved = new Set([
      "pathToFileURL(resolveParser('mdast-util-from-markdown')).href",
      "pathToFileURL(resolveParser('mdast-util-gfm')).href",
      "pathToFileURL(resolveParser('micromark-extension-gfm')).href",
    ])
    expect(report.unresolvedImports.every(({ file, expression }) =>
      file.endsWith('/markdown-links.ts') && allowedUnresolved.has(expression)),
    '非字面量动态 import 只允许已审阅的 vendor parser loader；其他表达式不得伪装成已证明安全').toBe(true)
    expect(libOffenders, 'tools/lib（含子目录）只能保持 keyless 纯逻辑；本地驱动、危险 builtin 和运行调用必须隔离').toEqual([])

    // ② 任何 vitest 配置都不得把检查/工具目录编进测试发现——vitest.checks.config.ts 只认 tests/checks/**/*.test.ts。
    const configFiles = readdirSync(ROOT).filter(name => /^vitest.*\.config\./.test(name))
    expect(configFiles.length, '主 vitest.config.ts 应在场').toBeGreaterThan(0)
    expect(configFiles, '门禁自测隔离配置 vitest.checks.config.ts 应在场').toContain('vitest.checks.config.ts')
    for (const name of configFiles) {
      const text = readFileSync(join(ROOT, name), 'utf8')
      expect(text, `${name} 不得把 checks/probes/tools 驱动编进测试发现（tools/lib 纯逻辑库例外同上）`)
        .not.toMatch(/include:.*['"](?:\.\/)?(?:checks|probes|tools)\/(?!lib\/)/)
      if (name === 'vitest.checks.config.ts') {
        expect(text, 'vitest.checks.config.ts 只能发现 tests/checks/**/*.test.ts').toContain("include: ['tests/checks/**/*.test.ts']")
      } else {
        expect(text, `${name} 不得混入含 child_process 的 tests/checks/`).not.toMatch(/include:.*tests\/checks\//)
      }
    }

    // ③ 纪律有家：replay-smoke 自己的头注声明分层（guides/dev-loop §9.1）。
    const replay = readFileSync(join(ROOT, 'checks/lanes/replay.e2e.ts'), 'utf8')
    expect(replay, 'replay-smoke 头注必须声明"不进 pnpm test"').toContain('不进 pnpm test')
  })

  it('分层预算写在 tests/README 的命令与预算节（dev-loop 不再保留 §9.1 空壳）', () => {
    const home = readFileSync(join(ROOT, 'tests/README.md'), 'utf8')
    expect(home, 'tests/README 缺「验证分层与预算」节').toContain('验证分层与预算')
    expect(home, '该节必须写明"真模型 / 真浏览器不进迭代环"').toContain('真模型 / 真浏览器不进迭代环')
    const guide = readFileSync(join(ROOT, 'docs/guides/dev-loop.md'), 'utf8')
    expect(guide, 'dev-loop 应指到 tests/README 的预算节').toContain('tests/README §验证分层与预算')
    expect(guide, 'dev-loop 不再保留 §9.1 空壳节').not.toContain('9.1 测试分层与预算')
  })

  it('回归与门禁自测一律不得读取仓库根 gitignored _dist/ 温床产物', () => {
    const checkFiles = checkTestFiles(join(TESTS, 'checks'))
    expect(checkFiles.length, 'tests/checks/*.test.ts 应非空，禁空集假绿').toBeGreaterThan(0)
    const targets = [...specFiles(TESTS), ...checkFiles]
      .filter(file => file !== SELF)
      .map(file => ({ file: relative(ROOT, file), text: readFileSync(file, 'utf8') }))
    expect(gitignoredDistReadProblems(targets)).toEqual([])

    // 正负自证：temp 夹具与 tracked _dist/安装手册.md 允许；读仓库根 manifest / tgz / _dist 目录红。
    expect(gitignoredDistReadProblems([
      { file: 'ok-temp.ts', text: "readFileSync(join(staleRoot, '_dist/release-manifest.json'), 'utf8')" },
      { file: 'ok-manual.ts', text: "cpSync(join(ROOT, '_dist/安装手册.md'), join(tmp, '_dist/安装手册.md'))" },
      { file: 'ok-manual-3arg.ts', text: "readFileSync(join(ROOT, '_dist', '安装手册.md'), 'utf8')" },
    ])).toEqual([])
    expect(gitignoredDistReadProblems([
      { file: 'bad-manifest.ts', text: "readFileSync(join(ROOT, '_dist/release-manifest.json'), 'utf8')" },
      { file: 'bad-dir.ts', text: "readdirSync(join(repoRoot, '_dist'))" },
      { file: 'bad-root-alias.ts', text: "readFileSync(join(repositoryRoot, '_dist/release-manifest.json'), 'utf8')" },
      { file: 'bad-tmpl.mjs', text: 'readFileSync(`${ROOT}/_dist/foo.tgz`)' },
      { file: 'bad-rel.mjs', text: "readFileSync('../../_dist/release-manifest.json', 'utf8')" },
    ])).toHaveLength(5)
  })
})
