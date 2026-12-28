// 状态：常驻
// 何时跑：改七个高风险门禁（naming-contract / company-root-carriers / fix-evidence / notes-tree / notes-format /
//         backlog-liveness / vendor-pin）及 notes-supersession、retired-path、doc-budget、guard-red-record 判据后；
//         `pnpm test:checks` 与 `tsx checks/lanes/generative.e2e.ts`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gate-mutation.test.ts`
// 这是**分支级定向 mutation**：逐条阉割门禁的核心拒绝分支（或浅克隆跳过分支），坏夹具必须当场漏过（或浅克隆分支翻转）；
// 证明夹具真正踩在该条规则上，而不是靠别的分支顺带变红。
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as naming from '../../checks/gates/naming-contract.ts'
import * as docBudget from '../../checks/gates/doc-budget.ts'
import * as guardRedRecord from '../../checks/gates/guard-red-record.ts'
import * as barePath from '../../checks/gates/bare-path.ts'
import * as carrier from '../../checks/gates/company-root-carriers.ts'
import * as fixEvidence from '../../checks/gates/fix-evidence.ts'
import * as notesTree from '../../checks/gates/notes-tree.ts'
import * as notesFormat from '../../checks/gates/notes-format.ts'
import * as notesArchiveSeal from '../../checks/gates/notes-archive-seal.ts'
import * as notesSupersession from '../../checks/gates/notes-supersession.ts'
import * as layoutBlock from '../../checks/gates/layout-block.ts'
import * as vendorPin from '../../checks/gates/vendor-pin.ts'
import * as retiredPath from '../../checks/gates/retired-path.ts'
import { backlogLivenessProblems } from '../../checks/lib/backlog-liveness.ts'

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../..')
const GATES = join(ROOT_DIR, 'checks/gates')
const CHECKS_LIB = join(ROOT_DIR, 'checks/lib')

interface GateContext {
  readonly root: string
  readonly ok: (line: string) => void
  readonly fail: (name: string, detail: string) => void
  readonly [key: string]: unknown
}

interface GateModule {
  readonly run: (ctx: GateContext) => void
  readonly backlogLivenessProblems?: (backlogRoot: string) => string[]
}

function rewriteMutantSource(source: string, dir: string, baseName: string): string {
  const originalUrl = JSON.stringify(pathToFileURL(join(dir, `${baseName}.ts`)).href)
  return source
    .replace(
      /((?:import|export)\s+(?:[^'"]*?\s+from\s+|type\s+[^'"]*?\s+from\s+)?|import\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2/g,
      (_full, prefix: string, quote: string, relSpec: string) =>
        `${prefix}${quote}${pathToFileURL(resolve(dir, relSpec)).href}${quote}`,
    )
    .replaceAll('import.meta.url', originalUrl)
}

const MUTANT_CACHE = join(ROOT_DIR, 'runtime/tmp/gate-mutations')

async function mutantInDir(
  dir: string,
  baseName: string,
  from: string,
  to: string,
): Promise<{ readonly mod: GateModule; readonly cleanup: () => void }> {
  const source = readFileSync(join(dir, `${baseName}.ts`), 'utf8')
  assert.ok(source.includes(from), `${baseName} 的 mutation 锚点不在了——先同步本测试`)
  mkdirSync(MUTANT_CACHE, { recursive: true })
  const tempDir = mkdtempSync(join(MUTANT_CACHE, `${baseName}-`))
  const path = join(tempDir, `${baseName}.ts`)
  writeFileSync(path, rewriteMutantSource(source.replace(from, to), dir, baseName))
  const mod = await import(/* @vite-ignore */ `${pathToFileURL(path).href}?v=${String(Date.now())}`) as GateModule
  return { mod, cleanup: () => { rmSync(tempDir, { recursive: true, force: true }) } }
}

const mutant = (gate: string, from: string, to: string): Promise<{ readonly mod: GateModule; readonly cleanup: () => void }> =>
  mutantInDir(GATES, gate, from, to)
const libMutant = (name: string, from: string, to: string): Promise<{ readonly mod: GateModule; readonly cleanup: () => void }> =>
  mutantInDir(CHECKS_LIB, name, from, to)

function fixture(files: Record<string, string>, dirs: readonly string[] = []): string {
  const root = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  for (const dir of dirs) mkdirSync(join(root, dir), { recursive: true })
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), body)
  }
  return root
}

function invoke(
  mod: GateModule,
  root: string,
  extra: Record<string, unknown> = {},
): { readonly problems: string[]; readonly okLine: string; readonly warns: string[] } {
  const problems: string[] = []
  const warns: string[] = []
  let okLine = ''
  const hasWarnOverride = Object.prototype.hasOwnProperty.call(extra, 'warn')
  mod.run({
    root,
    warn: (name: string, detail: string) => warns.push(`${name}: ${detail}`),
    ...extra,
    ...(hasWarnOverride && extra.warn === undefined ? { warn: undefined } : {}),
    ok: (line: string) => { okLine = line },
    fail: (_name: string, detail: string) => problems.push(detail),
  })
  return { problems, okLine, warns }
}

function initGitRepo(
  root: string,
  files: Record<string, string>,
  commitDate = '2026-11-14T10:00:00Z',
): { readonly sha: string; readonly runGit: (args: readonly string[], env?: Record<string, string>) => string } {
  const runGit = (args: readonly string[], env: Record<string, string> = {}): string => {
    const res = spawnSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 't',
        GIT_AUTHOR_EMAIL: 't@example.com',
        GIT_COMMITTER_NAME: 't',
        GIT_COMMITTER_EMAIL: 't@example.com',
        GIT_AUTHOR_DATE: commitDate,
        GIT_COMMITTER_DATE: commitDate,
        ...env,
      },
    })
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`)
    return res.stdout.trim()
  }
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), body)
  }
  runGit(['init', '-q'])
  runGit(['add', '.'])
  runGit(['commit', '-q', '-m', 'init'])
  const sha = runGit(['rev-parse', '--short=8', 'HEAD'])
  return { sha, runGit }
}

function minimalBacklogFiles(extraFiles: Record<string, string> = {}): Record<string, string> {
  const pools = [
    '', '_archive', 'issues', 'bugs', 'research', 'methods',
    '_archive/settled_issues', '_archive/suspended_issues',
    '_archive/fixed_bugs', '_archive/suspended_bugs', '_archive/research', '_archive/legacy',
  ]
  const files: Record<string, string> = {}
  for (const p of pools) {
    files[p ? `_backlog/${p}/README.md` : '_backlog/README.md'] = '# idx\n'
  }
  return { ...files, ...extraFiles }
}

// ── 1. naming-contract（3 分支）──────────────────────────────────────────────

test('naming-contract：删「tests/checks 必须 .test.ts」→ 坏夹具漏过', async () => {
  const root = fixture({
    'checks/lanes/ok.e2e.mjs': '',
    'tests/checks/bad.mjs': '',
    'checks/audit/ok-audit.mjs': '',
    'checks/gates/ok.mjs': '',
    'probes/team/ok-probe.mjs': '',
  }, ['checks/lanes', 'checks/audit', 'checks/gates', 'tests/checks', 'probes'])
  const mutated = await mutant(
    'naming-contract',
    "if (!entry.name.endsWith('.test.ts')) failWith(join(checksDir, entry.name), '期望 .test.ts（门禁自身）')",
    "if (false) failWith(join(checksDir, entry.name), '期望 .test.ts（门禁自身）')",
  )
  try {
    assert.match(invoke(naming, root).problems.join(), /bad\.mjs/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('naming-contract：删「probes 必须 -probe.{mjs,ts}」与「禁词表」与「零新增 .mjs 白名单」→ 各自坏夹具漏过', async () => {
  const rootProbe = fixture({
    'checks/lanes/ok.e2e.mjs': '',
    'checks/audit/ok-audit.mjs': '',
    'checks/gates/ok.mjs': '',
    'probes/team/bad-e2e.mjs': '',
  }, ['checks/lanes', 'checks/audit', 'checks/gates', 'probes'])
  const mutProbe = await mutant(
    'naming-contract',
    "if (!/-probe\\.(?:mjs|ts)$/.test(path)) failWith(path, '期望 -probe.{mjs,ts}（fixture 入口只允许 <域>/<fixture>/index.{mjs,ts}）')",
    'if (false) failWith(path, "")',
  )
  try {
    assert.match(invoke(naming, rootProbe).problems.join(), /bad-e2e\.mjs/)
    assert.deepEqual(invoke(mutProbe.mod, rootProbe).problems, [])
  } finally {
    mutProbe.cleanup()
    rmSync(rootProbe, { recursive: true, force: true })
  }

  const rootBanned = fixture({
    'checks/lanes/golden-case.e2e.mjs': '',
    'checks/audit/ok-audit.mjs': '',
    'checks/gates/ok.mjs': '',
  }, ['checks/lanes', 'checks/audit', 'checks/gates', 'probes'])
  const mutBanned = await mutant(
    'naming-contract',
    'if (hit) failWith(path, `文件名含禁用词 ${hit}（改用准确的词，如 expected）`)',
    'if (false) failWith(path, "")',
  )
  try {
    assert.match(invoke(naming, rootBanned).problems.join(), /含禁用词 golden/)
    assert.deepEqual(invoke(mutBanned.mod, rootBanned).problems, [])
  } finally {
    mutBanned.cleanup()
    rmSync(rootBanned, { recursive: true, force: true })
  }

  const rootJs = fixture({
    'checks/lanes/ok.e2e.ts': '',
    'checks/audit/ok-audit.ts': '',
    'checks/gates/ok.ts': '',
    'tools/new-bad.mjs': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({ permanent: [], transitional: [] }),
  }, ['checks/lanes', 'checks/audit', 'checks/gates', 'probes'])
  const mutJs = await mutant(
    'naming-contract',
    'problems.push(`${rel} → 禁止新增未登记 .mjs/.js（请改用 .ts/.tsx）`)',
    '',
  )
  try {
    assert.match(invoke(naming, rootJs).problems.join(), /禁止新增未登记 \.mjs\/\.js/)
    assert.deepEqual(invoke(mutJs.mod, rootJs).problems, [])
  } finally {
    mutJs.cleanup()
    rmSync(rootJs, { recursive: true, force: true })
  }
})

// ── 2. company-root-carriers（3 分支）────────────────────────────────────────

test('company-root-carriers：删「未登记写入口」→ 未登记 writer 漏过', async () => {
  const root = fixture({
    'packages/company-pack/src/host/writer.ts': ["const p = '.dsh-company/x'", "writeFileSync(p, 'x')"].join('\n'),
  })
  const mutated = await mutant('company-root-carriers', 'if (!registered.has(rel)) {', 'if (false) {')
  try {
    const extra = { carriers: [], exempt: [], knownGap: [], markdownPrimitives: [], tooling: [] }
    assert.match(invoke(carrier, root, extra).problems.join(), /未登记的公司盘写入口/)
    assert.deepEqual(invoke(mutated.mod, root, extra).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('company-root-carriers：删「禁裸节切分正则」与「SKILL.md YAML 头校验」→ 坏门禁与坏技能漏过', async () => {
  const rootRaw = fixture({
    'packages/company-pack/src/host/noop.ts': 'export const x = 1\n',
    'checks/gates/raw-split.mjs': 'export const h = /^##\\s+(.+)$/m\n',
  })
  const mutRaw = await mutant(
    'company-root-carriers',
    'else if (!frontmatterOnly && (RAW_HEADING_SPLIT_RE.test(pattern) || RAW_HEADING_ANYWHERE_RE.test(pattern))) {',
    'else if (false) {',
  )
  try {
    const extra = { carriers: [], exempt: [], knownGap: [], markdownPrimitives: [], tooling: [] }
    assert.match(invoke(carrier, rootRaw, extra).problems.join(), /禁止手写裸 Markdown 节切分正则/)
    assert.deepEqual(invoke(mutRaw.mod, rootRaw, extra).problems, [])
  } finally {
    mutRaw.cleanup()
    rmSync(rootRaw, { recursive: true, force: true })
  }

  const rootStr = fixture({
    'packages/company-pack/src/host/noop.ts': 'export const x = 1\n',
    'checks/gates/str-split.mjs': "export const f = line => line.startsWith('## 节') || line.split('\\n## 尾')\n",
  })
  const mutStr = await mutant(
    'company-root-carriers',
    'else if (!frontmatterOnly && prefix !== undefined && RAW_HEADING_STRING_RE.test(prefix)) {',
    'else if (false) {',
  )
  try {
    const extra = { carriers: [], exempt: [], knownGap: [], markdownPrimitives: [], tooling: [] }
    assert.match(invoke(carrier, rootStr, extra).problems.join(), /禁止手写裸 Markdown 节判据/)
    assert.deepEqual(invoke(mutStr.mod, rootStr, extra).problems, [])
  } finally {
    mutStr.cleanup()
    rmSync(rootStr, { recursive: true, force: true })
  }

  const rootSkill = fixture({
    'packages/company-pack/src/host/noop.ts': 'export const x = 1\n',
    '.agents/skills/broken/SKILL.md': '---\nname: broken\ndescription: unquoted: colon: error\n---\n# broken\n',
  })
  const mutSkill = await mutant(
    'company-root-carriers',
    'if (!parsed.present || parsed.error !== undefined) {',
    'if (false) {',
  )
  try {
    const extra = { carriers: [], exempt: [], knownGap: [], markdownPrimitives: [], tooling: [] }
    assert.match(invoke(carrier, rootSkill, extra).problems.join(), /SKILL\.md YAML frontmatter 不可解析/)
    assert.deepEqual(invoke(mutSkill.mod, rootSkill, extra).problems, [])
  } finally {
    mutSkill.cleanup()
    rmSync(rootSkill, { recursive: true, force: true })
  }
})

test('company-root-carriers：删「工具盘 .dsh-company 未登记」→ 未登记 tooling 漏过（B2）', async () => {
  const root = fixture({
    'packages/company-pack/src/host/noop.ts': 'export const x = 1\n',
    'tools/lib/scaffold.mjs': ["mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })", ''].join('\n'),
  }, ['tools/lib'])
  const mutTooling = await mutant(
    'company-root-carriers',
    'if (pos === undefined) continue',
    'if (pos !== undefined) continue',
  )
  try {
    const extra = { carriers: [], exempt: [], knownGap: [], markdownPrimitives: [], tooling: [] }
    assert.match(invoke(carrier, root, extra).problems.join(), /tools\/lib\/scaffold\.mjs:1 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.deepEqual(invoke(mutTooling.mod, root, extra).problems, [])
  } finally {
    mutTooling.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 3. fix-evidence（5 分支：缺节 / 空操作命令 / 围栏假字段 / 提交改动面对账 / 浅克隆跳过）──

test('fix-evidence：删「缺修复证据」→ 缺节卡漏过', async () => {
  const root = fixture({
    '_backlog/_archive/fixed_bugs/BUG-900-fixture.md': ['---', 'status: 已修', 'opened: 2026-11-14', '---', '', '# BUG-900'].join('\n'),
  })
  const mutated = await mutant(
    'fix-evidence',
    'state.problems.push(`${rel} 缺「## 修复证据」（已修卡必须给改动面/红/绿/提交——翻状态 + git mv 不算修复）`)\n    return',
    'return',
  )
  try {
    assert.match(invoke(fixEvidence, root).problems.join(), /缺「## 修复证据」/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('fix-evidence：删「sh -c 内联脚本拒绝」与「围栏假字段隔离」→ 伪命令与围栏假字段漏过', async () => {
  const rootCmd = mkdtempSync(join(tmpdir(), 'gate-mut-fix-cmd-'))
  const { sha } = initGitRepo(rootCmd, {
    'package.json': JSON.stringify({ scripts: { test: 'echo ok' } }),
    'packages/company-pack/src/a.ts': 'export const a = 1\n',
  })
  mkdirSync(join(rootCmd, '_backlog/_archive/fixed_bugs'), { recursive: true })
  writeFileSync(join(rootCmd, '_backlog/_archive/fixed_bugs/BUG-901-cmd.md'), [
    '---', 'status: 已修', 'opened: 2026-11-14', '---', '',
    '## 修复证据',
    '- 改动面：`packages/company-pack/src/a.ts`',
    '- 红：`sh -c false`',
    '- 绿：`sh -c false`',
    `- 提交：commit ${sha}`,
  ].join('\n'))
  const mutCmd = await mutant(
    'fix-evidence',
    'if (badFlag !== undefined) return `sh ${badFlag} 是内联脚本或帮助参数，不算可复跑证据（写成脚本文件）`',
    'if (badFlag !== undefined) return undefined',
  )
  try {
    assert.match(invoke(fixEvidence, rootCmd).problems.join(), /sh -c 是内联脚本/)
    assert.deepEqual(invoke(mutCmd.mod, rootCmd).problems, [])
  } finally {
    mutCmd.cleanup()
    rmSync(rootCmd, { recursive: true, force: true })
  }

  // 围栏假字段：真节正文为空，四行证据全躲在代码块示例里
  const rootFence = mkdtempSync(join(tmpdir(), 'gate-mut-fix-fence-'))
  const repoFence = initGitRepo(rootFence, {
    'package.json': JSON.stringify({ scripts: { test: 'echo ok' } }),
    'packages/company-pack/src/a.ts': 'export const a = 1\n',
  })
  mkdirSync(join(rootFence, '_backlog/_archive/fixed_bugs'), { recursive: true })
  writeFileSync(join(rootFence, '_backlog/_archive/fixed_bugs/BUG-902-fence.md'), [
    '---', 'status: 已修', 'opened: 2026-11-14', '---', '',
    '## 修复证据',
    '```md',
    '- 改动面：`packages/company-pack/src/a.ts`',
    '- 红：`pnpm test`',
    '- 绿：`pnpm test`',
    `- 提交：commit ${repoFence.sha}`,
    '```',
  ].join('\n'))
  const mutFence = await mutant(
    'fix-evidence',
    'return sectionStructuralText(text, heading)',
    'return text',
  )
  try {
    assert.match(invoke(fixEvidence, rootFence).problems.join(), /缺反引号路径/)
    assert.deepEqual(invoke(mutFence.mod, rootFence).problems, [])
  } finally {
    mutFence.cleanup()
    rmSync(rootFence, { recursive: true, force: true })
  }
})

test('fix-evidence：删「提交改动面交集对账」与「浅克隆跳过分支」→ 假改动面漏过 / 浅克隆误判不存在', async () => {
  const rootDiff = mkdtempSync(join(tmpdir(), 'gate-mut-fix-diff-'))
  const { sha } = initGitRepo(rootDiff, {
    'package.json': JSON.stringify({ scripts: { test: 'echo ok' } }),
    'packages/company-pack/src/touched.ts': 'export const t = 1\n',
  })
  mkdirSync(join(rootDiff, '_backlog/_archive/fixed_bugs'), { recursive: true })
  writeFileSync(join(rootDiff, '_backlog/_archive/fixed_bugs/BUG-903-diff.md'), [
    '---', 'status: 已修', 'opened: 2026-11-14', '---', '',
    '## 修复证据',
    '- 改动面：`packages/company-pack/src/untouched.ts`',
    '- 红：`pnpm test`',
    '- 绿：`pnpm test`',
    `- 提交：commit ${sha}`,
  ].join('\n'))
  const mutDiff = await mutant(
    'fix-evidence',
    'if (surfaces.length > 0 && !hit) {',
    'if (false) {',
  )
  try {
    assert.match(invoke(fixEvidence, rootDiff).problems.join(), /没有改到改动面里的任何路径/)
    assert.deepEqual(invoke(mutDiff.mod, rootDiff).problems, [])
  } finally {
    mutDiff.cleanup()
    rmSync(rootDiff, { recursive: true, force: true })
  }

  // 浅克隆分支：写入 .git/shallow 使 `git rev-parse --is-shallow-repository` 为 true，且卡引用不可达的古老提交
  const rootShallow = mkdtempSync(join(tmpdir(), 'gate-mut-fix-shallow-'))
  const shallowRepo = initGitRepo(rootShallow, {
    'package.json': JSON.stringify({ scripts: { test: 'echo ok' } }),
    'packages/company-pack/src/a.ts': 'export const a = 1\n',
  })
  const fullHead = shallowRepo.runGit(['rev-parse', 'HEAD'])
  writeFileSync(join(rootShallow, '.git/shallow'), `${fullHead}\n`)
  mkdirSync(join(rootShallow, '_backlog/_archive/fixed_bugs'), { recursive: true })
  writeFileSync(join(rootShallow, '_backlog/_archive/fixed_bugs/BUG-904-shallow.md'), [
    '---', 'status: 已修', 'opened: 2026-11-14', '---', '',
    '## 修复证据',
    '- 改动面：`packages/company-pack/src/a.ts`',
    '- 红：`pnpm test`',
    '- 绿：`pnpm test`',
    '- 提交：commit 11111111',
  ].join('\n'))
  const mutShallow = await mutant(
    'fix-evidence',
    "if (git(root, ['rev-parse', '--is-shallow-repository']) === 'true') { state.shallowSkipped += 1; return }",
    'if (false) { state.shallowSkipped += 1; return }',
  )
  try {
    const origRes = invoke(fixEvidence, rootShallow)
    assert.deepEqual(origRes.problems, [])
    assert.match(origRes.okLine, /1 张跳过提交解析/)
    assert.match(origRes.warns.join(), /^fix-evidence-shallow: 浅克隆\/无 git 跳过 1 张已修卡的提交解析/)
    assert.match(invoke(fixEvidence, rootShallow, { warn: undefined }).problems.join(), /无 warn 通道，拒当通过/)
    assert.match(invoke(mutShallow.mod, rootShallow).problems.join(), /提交 11111111 不存在/)
  } finally {
    mutShallow.cleanup()
    rmSync(rootShallow, { recursive: true, force: true })
  }
})

// ── 4. notes-tree / notes-format（各 1 分支：闭集漏过 / 备选必载漏过）─────────────

/** 一棵满足 notes-tree 门牌要求的最小树。 */
const NOTES_CARRIER_FILES: Record<string, string> = {
  'notes/README.md': '# notes\n',
  'notes/AGENTS.md': '# gate\n',
  'notes/proposed/AGENTS.md': '# gate\n',
  'notes/implemented/AGENTS.md': '# gate\n',
  'notes/rejected/AGENTS.md': '# gate\n',
  'notes/archived/AGENTS.md': '# gate\n',
}

test('notes-tree：删「未知 lifecycle 目录」判据 → zz 目录漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'notes/implemented/process/2026-11-30-x.md': '# Agent Note: x\n\nStatus: implemented\n\n## 问题\n\nx\n',
  }, ['notes/zz-lifecycle'])
  const mutated = await mutant(
    'notes-tree',
    'problems.push(...errors)',
    '/* mutated: structure errors dropped */',
  )
  try {
    assert.match(invoke(notesTree, root).problems.join(), /未知 lifecycle 目录/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes-format：删「备选必载」判据 → 无备选 Note 漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'notes/implemented/process/2026-12-01-no-alternatives.md':
      '# Agent Note: x\n\nStatus: implemented\n\n> Owns: `notes/README.md`\n> Pin: 无 — 测试\n> Supersedes: 无\n\n'
      + '## 问题\n\nx\n\n## 决定\n\nx\n\n## 后果\n\nx\n',
  })
  const mutated = await mutant(
    'notes-format',
    'if (!hasAlternatives && !hasGrandfather) push(',
    'if (false) push(',
  )
  try {
    assert.match(invoke(notesFormat, root).problems.join(), /缺 `## 备选方案`/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes-format：删「Status 与目录同轴」判据 → 状态错位漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'notes/implemented/process/2026-12-01-wrong-status.md':
      '# Agent Note: x\n\nStatus: proposed\n\n## 问题\n\nx\n\n## 决定\n\nx\n\n## 备选方案\n\nx\n\n## 后果\n\nx\n',
  })
  const mutated = await mutant(
    'notes-format',
    "if (grammar !== undefined && !grammar.test(lines[2] ?? '')) {",
    'if (false) {',
  )
  try {
    assert.match(invoke(notesFormat, root).problems.join(), /第 3 行必须匹配 implemented/)
    assert.ok(!invoke(mutated.mod, root).problems.join().includes('第 3 行必须匹配 implemented'))
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes-format：删「活跃 Note 禁引可剪枝归档路径」→ 物理归档单卡引用漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'docs/a.md': '# a\n',
    'tests/p.spec.ts': '// p\n',
    'notes/implemented/process/2026-12-13-archive-ref.md':
      '# Agent Note: x\n\nStatus: implemented\n\n> Owns: `docs/a.md`\n> Pin: `tests/p.spec.ts`\n> Supersedes: 无\n\n'
      + '## 问题\n\n[BUG-001](../../../_backlog/_archive/fixed_bugs/BUG-001-x.md)\n\n'
      + '## 决定\n\nx\n\n## 备选方案\n\nx\n\n## 后果\n\nx\n',
  })
  const mutated = await mutant(
    'notes-format',
    'const archiveRefs = findPrunableArchiveRefsInMarkdown(note.file, note.text)',
    'const archiveRefs: readonly { line: number; target: string }[] = []',
  )
  try {
    assert.match(invoke(notesFormat, root).problems.join(), /可剪枝归档物理路径/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 5. notes-archive-seal（1 分支：状态行与目录同轴漏过）─────────────────────────

test('notes-archive-seal：删「Status 必须是 implemented」→ 状态错位归档件漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'notes/archived/process/2026-11-30-x.md':
      '# Agent Note: x\n\nStatus: archived\nArchived: 2026-11-30\n\n## 问题\n\nx\n',
  })
  const sealed = invoke(notesArchiveSeal, root).problems.join()
  assert.match(sealed, /第 3 行必须是/)
  const mutated = await mutant(
    'notes-archive-seal',
    "if (lines[2] !== 'Status: implemented') {",
    'if (false) {',
  )
  try {
    const after = invoke(mutated.mod, root).problems.join()
    assert.ok(!after.includes('第 3 行必须是'), after)
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 6. backlog-liveness（2 分支：验收标准可执行标记 / 归档 note 去向真实文件锚点）──

test('backlog-liveness：删「待落地可执行标记」与「归档去向=note 实盘校验」→ 空泛门票与自链漏过', async () => {
  const cardNoExec = [
    '---', 'status: 待落地', 'opened: 2026-11-14', '---', '',
    '# 卡',
    '> 立卡：2026-11-14 ｜ 状态：待落地 ｜ 毕业：做 ｜ 可关闭：否',
    '> **结论/去向**：note — `计划:notes/implemented/2026-11-14-x.md`',
    '',
    '## 验收标准',
    '全部测试通过即可。',
    '',
    '## 落地证据',
    '计划跑 `pnpm verify`。',
  ].join('\n')
  const rootExec = fixture(minimalBacklogFiles({
    '_backlog/issues/README.md': '# issues\n- [x](2026-11-14-no-exec.md)\n',
    '_backlog/issues/2026-11-14-no-exec.md': cardNoExec,
  }))
  const mutExec = await libMutant(
    'backlog-liveness',
    'else if (unknownText(data.opened) >= \'2026-11-14\' && !EXECUTABLE.test(acceptance))',
    'else if (false)',
  )
  try {
    assert.match(backlogLivenessProblems(join(rootExec, '_backlog')).join(), /没有可执行标记/)
    assert.ok(mutExec.mod.backlogLivenessProblems)
    assert.deepEqual(mutExec.mod.backlogLivenessProblems(join(rootExec, '_backlog')), [])
  } finally {
    mutExec.cleanup()
    rmSync(rootExec, { recursive: true, force: true })
  }

  const cardSelfLink = [
    '---', 'status: 已结', 'opened: 2026-11-14', '---', '',
    '# 已结卡',
    '> 立卡：2026-11-14 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — ok',
    '> **结论/去向**：note — [自链](2026-11-14-self.md)',
  ].join('\n')
  const rootSelf = fixture(minimalBacklogFiles({
    '_backlog/_archive/README.md': '# archive\n- [settled_issues](settled_issues/README.md)\n',
    '_backlog/_archive/settled_issues/README.md': '# settled\n- [s](2026-11-14-self.md)\n',
    '_backlog/_archive/settled_issues/2026-11-14-self.md': cardSelfLink,
  }), ['notes/implemented'])
  const mutSelf = await libMutant(
    'backlog-liveness',
    'if (noteTargets.length === 0)',
    'if (false)',
  )
  try {
    assert.match(backlogLivenessProblems(join(rootSelf, '_backlog')).join(), /未解析到 notes\/ 下的真实文件/)
    assert.ok(mutSelf.mod.backlogLivenessProblems)
    assert.deepEqual(mutSelf.mod.backlogLivenessProblems(join(rootSelf, '_backlog')), [])
  } finally {
    mutSelf.cleanup()
    rmSync(rootSelf, { recursive: true, force: true })
  }

  // 2026-11-22：fixed_bugs 收 `已结`（撤回/非缺陷卡）必须与卡头结论词同时在场。
  //   阉割这道锚 → 没有撤回结论的已结卡也能住已修区（= 逃 fix-evidence）且本门不报。
  const cardNoVerdict = [
    '---', 'status: 已结', 'severity: P2', 'opened: 2026-11-20', '---', '',
    '# Bug',
    '> 严重级别：P2（次要）｜发现：2026-11-20｜状态：已结（原主张待查）',
  ].join('\n')
  const rootNoVerdict = fixture(minimalBacklogFiles({
    '_backlog/_archive/README.md': '# archive\n- [fixed_bugs](fixed_bugs/README.md)\n',
    '_backlog/_archive/fixed_bugs/README.md': '# fixed\n- [r](BUG-900-retracted.md)\n',
    '_backlog/_archive/fixed_bugs/BUG-900-retracted.md': cardNoVerdict,
  }))
  const mutVerdict = await libMutant(
    'backlog-liveness',
    "if (pool === '_archive/fixed_bugs' && data.status === '已结' && !/撤回|非缺陷/.test(headText(text)))",
    'if (false)',
  )
  try {
    assert.match(backlogLivenessProblems(join(rootNoVerdict, '_backlog')).join(), /必须在卡头写明「撤回」或「非缺陷」/)
    assert.ok(mutVerdict.mod.backlogLivenessProblems)
    assert.deepEqual(mutVerdict.mod.backlogLivenessProblems(join(rootNoVerdict, '_backlog')), [])
  } finally {
    mutVerdict.cleanup()
    rmSync(rootNoVerdict, { recursive: true, force: true })
  }

  const cardBadRejected = [
    '---', 'status: 已结', 'opened: 2026-12-04', '---', '',
    '# 否决卡',
    '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是 ｜ 审查：agent — ok',
    '> **结论/去向**：rejected — `notes/rejected/architecture/2026-12-04-ghost.md`',
  ].join('\n')
  const rootBadRejected = fixture(minimalBacklogFiles({
    '_backlog/_archive/README.md': '# archive\n- [settled_issues](settled_issues/README.md)\n',
    '_backlog/_archive/settled_issues/README.md': '# settled\n- [r](2026-12-04-bad-rejected.md)\n',
    '_backlog/_archive/settled_issues/2026-12-04-bad-rejected.md': cardBadRejected,
  }), ['notes/rejected/architecture'])
  const mutRejected = await libMutant(
    'backlog-liveness',
    'if (rejectedTargets.length === 0) {',
    'if (false) {',
  )
  try {
    assert.match(
      backlogLivenessProblems(join(rootBadRejected, '_backlog')).join(),
      /未解析到 notes\/rejected\/<class>\/YYYY-MM-DD-<slug>\.md 真实文件/,
    )
    assert.ok(mutRejected.mod.backlogLivenessProblems)
    assert.deepEqual(mutRejected.mod.backlogLivenessProblems(join(rootBadRejected, '_backlog')), [])
  } finally {
    mutRejected.cleanup()
    rmSync(rootBadRejected, { recursive: true, force: true })
  }

  const rootStaleWatermark = fixture(minimalBacklogFiles({
    '_backlog/bugs/README.md': '# bugs\n\nNext BUG ID = 10\n',
    '_backlog/_archive/ledger.json': JSON.stringify({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 10, maxPrunedIssueDate: '' },
      epochs: [{
        id: 'epoch-001',
        gcAt: '2026-12-13T00:00:00Z',
        parentSha: 'a'.repeat(40),
        settledIssues: [],
        bugIntervals: [[1, 10]],
        nonFixedBugIds: [],
        postRatchetBugIntervals: [],
        research: [],
        prunedCount: 10,
        prunedBytes: 1024,
      }],
    }),
    '_backlog/_archive/escape-stats.json': JSON.stringify({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      windowDays: 90,
      asOf: '2026-12-13',
      olderFixedCount: 10,
      daily: [],
    }),
  }))
  const mutWatermark = await libMutant(
    'backlog-liveness',
    'if (nextId <= maxBugId) {',
    'if (false) {',
  )
  try {
    assert.match(backlogLivenessProblems(join(rootStaleWatermark, '_backlog')).join(), /Next BUG ID = 10 必须大于/)
    assert.ok(mutWatermark.mod.backlogLivenessProblems)
    assert.deepEqual(mutWatermark.mod.backlogLivenessProblems(join(rootStaleWatermark, '_backlog')), [])
  } finally {
    mutWatermark.cleanup()
    rmSync(rootStaleWatermark, { recursive: true, force: true })
  }

  const rootMissingEscapeStats = fixture(minimalBacklogFiles({
    '_backlog/bugs/README.md': '# bugs\n\nNext BUG ID = 20\n',
    '_backlog/_archive/ledger.json': JSON.stringify({
      version: 1,
      updatedAt: '2026-12-13T00:00:00Z',
      watermark: { maxPrunedBugId: 10, maxPrunedIssueDate: '' },
      epochs: [{
        id: 'epoch-001',
        gcAt: '2026-12-13T00:00:00Z',
        parentSha: 'a'.repeat(40),
        settledIssues: [],
        bugIntervals: [[1, 10]],
        nonFixedBugIds: [],
        postRatchetBugIntervals: [],
        research: [],
        prunedCount: 10,
        prunedBytes: 1024,
      }],
    }),
  }))
  const mutEscapeStats = await libMutant(
    'backlog-liveness',
    'problems.push(...backlogEscapeStatsProblems(backlogRoot))',
    '/* mutated: escape-stats check dropped */',
  )
  try {
    assert.match(backlogLivenessProblems(join(rootMissingEscapeStats, '_backlog')).join(), /缺少 _backlog\/_archive\/escape-stats\.json/)
    assert.ok(mutEscapeStats.mod.backlogLivenessProblems)
    assert.deepEqual(mutEscapeStats.mod.backlogLivenessProblems(join(rootMissingEscapeStats, '_backlog')), [])
  } finally {
    mutEscapeStats.cleanup()
    rmSync(rootMissingEscapeStats, { recursive: true, force: true })
  }
})

test('backlog-liveness：删「活跃 research 消费者全归档」拒绝分支 → 残留漏过', async () => {
  const root = fixture(minimalBacklogFiles({
    '_backlog/research/README.md': '# research\n\n[topic](<topic/README.md>)\n',
    '_backlog/research/topic/README.md': [
      '---', 'status: 已定性', 'opened: 2026-12-25', '---', '',
      '# Topic', '',
      '> 问题：q',
      '> 消费者：[旧](../../_archive/settled_issues/2026-12-25-done.md)',
      '> 产出的卡：—',
      '> 结论：c',
      '',
      '## 材料', '',
      '- [x](2026-12-25-x.md)', '',
    ].join('\n'),
    '_backlog/research/topic/2026-12-25-x.md': '---\ntopic: 技术\nintent: X.\n---\n',
  }))
  const mut = await libMutant(
    'backlog-liveness',
    '&& consumerTargets.every(target => archivedPrefixes.some(prefix => target.startsWith(prefix)))) {',
    '&& false) {',
  )
  try {
    assert.match(
      backlogLivenessProblems(join(root, '_backlog')).join(),
      /活跃 research 的「> 消费者：」链接全部落在归档区/,
    )
    assert.ok(mut.mod.backlogLivenessProblems)
    assert.deepEqual(mut.mod.backlogLivenessProblems(join(root, '_backlog')), [])
  } finally {
    mut.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 7. keyless-lane 零命中防假绿（真实子进程退出码断言）────────────────────────

test('keyless-lane：--filter zz-none 选中 0 个资产必须非零退出（拒绝 0 命中假绿）', () => {
  const res = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT_DIR, 'checks/lanes/keyless-lane.ts'), '--filter', 'zz-none'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  })
  assert.equal(res.status, 1)
  assert.match(res.stderr, /0 个资产命中过滤条件/)
})

// ── 8. notes-supersession（rejected 活 docs 入链拒绝分支）────────────────────────

test('notes-supersession：删「rejectedOrphansDocs」判据 → 零活 docs 入链的 rejected 漏过', async () => {
  const root = fixture({
    ...NOTES_CARRIER_FILES,
    'notes/implemented/process/2026-12-01-ok.md': '# Agent Note: ok\n\nStatus: implemented\n\n## 问题\n\nx\n',
    'notes/rejected/architecture/2026-12-04-orphan.md': '# Agent Note: orphan\n\nStatus: rejected — nope\n\n## 问题\n\nx\n',
    'docs/index.md': '[ok](../notes/implemented/process/2026-12-01-ok.md)\n',
  })
  const mutated = await mutant(
    'notes-supersession',
    '...summary.rejectedOrphansDocs.map(orphan => `${orphan} 孤儿 rejected Note（零活 docs/ 入链——请把该否决件挂回所属 docs/contracts/*.md 或顶层文档，或重启核销后删除）`),',
    '/* mutated: rejected orphan check dropped */',
  )
  try {
    assert.match(invoke(notesSupersession, root).problems.join(), /孤儿 rejected Note/)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 9. vendor-pin（vendor-charter 入口链接拒绝分支）──────────────────────────────

test('vendor-pin：删「未声明 vendor/dsh 铁律或未链接 policy §P0」判据 → 删掉 P0 入口链漏过', async () => {
  const root = fixture({
    '.gitmodules': '[submodule "vendor/dsh"]\n\turl = https://github.com/deepseek-ai/deepseek-harness\n',
    '.githooks/pre-commit':
      '#!/bin/sh\nvendor/dsh\nDSH_ALLOW_VENDOR_PIN_BUMP\nexpectedSha\nstatus --porcelain\nunset GIT_DIR GIT_INDEX_FILE\n',
    'docs/policy.md': '## P0 绝对铁律\nvendor/dsh 人类 sync-dsh.ts\n',
    'tools/repo/sync-dsh.ts': 'PIN_CHANNEL_PATTERN.test(pin) assertProcessReview(review,\n',
    'AGENTS.md': '# broken\n',
    'packages/company-pack/AGENTS.md': 'vendor/dsh [p](../../docs/policy.md#p0-x)\n',
    '_backlog/AGENTS.md': 'vendor/dsh [p](../docs/policy.md#p0-x)\n',
    'checks/AGENTS.md': 'vendor/dsh [p](../docs/policy.md#p0-x)\n',
    'docs/contracts/release.md': 'vendor/dsh [p](../policy.md#p0-x)\n',
    '.agents/skills/close-out-definition/SKILL.md': 'vendor/dsh [p](../../../docs/policy.md#p0-x)\n',
  })
  spawnSync('chmod', ['+x', join(root, '.githooks/pre-commit')])
  const mutated = await mutant(
    'vendor-pin',
    "if (!text.includes('vendor/dsh') || !P0_LINK.test(text)) {\n      problems.push(`${rel} 未声明 vendor/dsh 铁律或未链接 policy §P0`)\n    }",
    '/* mutated: entry P0 link check dropped */',
  )
  try {
    assert.match(invoke(vendorPin, root).problems.join(), /AGENTS\.md 未声明 vendor\/dsh 铁律或未链接 policy §P0/)
    assert.ok(!invoke(mutated.mod, root).problems.some(p => p.includes('未链接 policy §P0')))
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 10. retired-path（配置/入口面死指针拒绝分支，2026-12-08）────────────────────────

test('retired-path：删「配置面路径存在性」判据 → 配置里指向不存在脚本的指针漏过', async () => {
  // 独立 git 仓：规则 C 用 `git ls-files` 取配置面，非 git 目录会走 fail-closed 分支而非判据分支。
  const root = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  initGitRepo(root, {
    '.github/workflows/ci.yml': 'jobs:\n  verify:\n    steps:\n      - run: node tools/dev/setup.mjs --types\n',
    'tools/dev/setup.ts': '// 迁移后的真身：同目录 .mjs 已不存在\n',
  })
  const mutated = await mutant(
    'retired-path',
    'if (existsSync(join(root, token))) continue',
    'if (true) continue',
  )
  try {
    assert.match(
      invoke(retiredPath, root).problems.join(),
      /配置\/入口面引用不存在的路径 `tools\/dev\/setup\.mjs`/,
    )
    assert.ok(!invoke(mutated.mod, root).problems.some(p => p.includes('配置/入口面引用不存在的路径')))
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('retired-path：配置面的「已退役→现家」「没有对象」「index 有盘上无」三分支各自可观测', () => {
  // 分支 1：命中 git 自动推导表 → 报「已退役」并给出 git 记录的现家（不能只报「不存在」）。
  const rootRenamed = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  const { runGit } = initGitRepo(rootRenamed, {
    '.github/workflows/ci.yml': 'jobs:\n  verify:\n    steps:\n      - run: node tools/dev/setup.mjs --types\n',
    'tools/dev/setup.mjs': '// 迁移前的旧文件\n',
  })
  runGit(['mv', 'tools/dev/setup.mjs', 'tools/dev/setup.ts'])
  runGit(['commit', '-q', '-m', 'rename setup to ts'])
  // 分支 2：配置面一个文件都没有 → fail-closed 判红（不是静默通过）。
  const rootNoFace = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  initGitRepo(rootNoFace, { 'tools/dev/only-script.ts': '// 无任何配置/入口面文件\n' })
  // 分支 3：index 与工作树不同步（rm 后未 git rm）→ 报「不在盘上」而非抛 ENOENT 中断整轮。
  const rootStale = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  initGitRepo(rootStale, { '.github/workflows/ci.yml': 'jobs: {}\n' })
  rmSync(join(rootStale, '.github/workflows/ci.yml'))
  try {
    const retired = invoke(retiredPath, rootRenamed).problems.join()
    assert.match(retired, /配置\/入口面引用近期已退役路径 `tools\/dev\/setup\.mjs`/)
    assert.match(retired, /git 记为 → tools\/dev\/setup\.ts/)
    assert.match(invoke(retiredPath, rootNoFace).problems.join(), /配置\/入口面没有对象/)
    assert.match(invoke(retiredPath, rootStale).problems.join(), /在 index 里但工作树不存在/)
  } finally {
    for (const dir of [rootRenamed, rootNoFace, rootStale]) rmSync(dir, { recursive: true, force: true })
  }
})

// ── 11. layout-block（根部目录准入的反向分支，2026-12-09）──────────────────────────

test('layout-block：把「根部未登记目录」准入阉成恒真 → 飘出来的目录漏过', async () => {
  // 独立 git 仓：反向校验走 `worktreeFiles`（tracked + untracked 非 ignored），非 git 目录会落到 fail-closed 分支。
  const root = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  initGitRepo(root, {
    'AGENTS.md': '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/`](./docs/) | 文档 |\n',
    'docs/a.md': 'x\n',
    'weird/b.md': 'x\n',
  })
  const mutated = await mutant(
    'layout-block',
    'if (declaredTop.has(top)) return',
    'if (true) return',
  )
  try {
    assert.match(invoke(layoutBlock, root).problems.join(), /未登记目录[\s\S]*weird\//)
    assert.deepEqual(invoke(mutated.mod, root).problems, [])
  } finally {
    mutated.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

// ── 12. bare-path & retired-path（repo-closed 等价分支，2026-12-13）──────────────────

test('bare-path：删裸构建产物前缀匹配或 vendorTrackedPaths → 残留欺骗漏过', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  const upstream = mkdtempSync(join(tmpdir(), 'gate-mutation-vendor-'))
  try {
    const { runGit } = initGitRepo(upstream, { 'README.md': '# vendor\n' })
    assert.ok(runGit(['rev-parse', 'HEAD']).length > 0)

    const parent = initGitRepo(root, {
      'docs/a.md': '# a\n\n`packages/company-pack/lib`\n\n`packages/experimental/agent-team`\n',
    })
    parent.runGit(['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'vendor/dsh'])
    parent.runGit(['commit', '-q', '-m', 'add vendor'])
    mkdirSync(join(root, 'packages/company-pack/lib'), { recursive: true })
    mkdirSync(join(root, 'vendor/dsh/packages/experimental/agent-team/lib'), { recursive: true })

    const mutBuild = await mutant(
      'bare-path',
      'if (BUILD_OUTPUT_PREFIXES.some(p => matchesPathPrefix(raw, p))) {',
      'if (false) {',
    )
    const mutVendor = await mutant(
      'bare-path',
      'const vendorTracked = vendorTrackedPaths(root)',
      'const vendorTracked = null',
    )
    try {
      const orig = invoke(barePath, root).problems.join('\n')
      assert.match(orig, /packages\/company-pack\/lib.*构建产物/)
      assert.match(orig, /packages\/experimental\/agent-team.*钉住 commit 中不存在/)
      assert.ok(!invoke(mutBuild.mod, root).problems.some(p => p.includes('packages/company-pack/lib')))
      assert.ok(!invoke(mutVendor.mod, root).problems.some(p => p.includes('packages/experimental/agent-team')))
    } finally {
      mutBuild.cleanup()
      mutVendor.cleanup()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(upstream, { recursive: true, force: true })
  }
})

test('retired-path：删活跃槽位豁免或配置面 gitignored 判据 → 假红或漏过', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-mutation-'))
  try {
    const { runGit } = initGitRepo(root, {
      '.gitignore': 'tools/local-ignored.json\n',
      'runtime/harness-home/README.md': '# old\n',
      'tools/live.ts': '// runtime/harness-home/diagnosis/\nexport const ok = 1\n',
      '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - run: cat tools/local-ignored.json\n',
    })
    runGit(['rm', '-f', 'runtime/harness-home/README.md'])
    runGit(['commit', '-q', '-m', 'retire runtime readme'])
    rmSync(join(root, 'runtime'), { recursive: true, force: true })
    writeFileSync(join(root, 'tools/local-ignored.json'), '{}')

    const mutRuntime = await mutant(
      'retired-path',
      'isActiveRuntimePath(dir) ||',
      'false ||',
    )
    const mutCfgIgnore = await mutant(
      'retired-path',
      'if (ignoredConfigTokens.has(normalizeRelPath(token))) {',
      'if (false) {',
    )
    try {
      const orig = invoke(retiredPath, root).problems.join('\n')
      assert.ok(!orig.includes('近期已退役目录 `runtime/harness-home/`'), '活跃槽位不应被误报成退役目录')
      assert.match(orig, /配置\/入口面引用 gitignored 路径 `tools\/local-ignored\.json`/)
      assert.match(invoke(mutRuntime.mod, root).problems.join('\n'), /近期已退役目录 `runtime\/harness-home\/`/)
      assert.ok(!invoke(mutCfgIgnore.mod, root).problems.some(p => p.includes('tools/local-ignored.json')))
    } finally {
      mutRuntime.cleanup()
      mutCfgIgnore.cleanup()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('retired-path：删浅克隆 WARN 分支 → 浅克隆静默漏警', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-mut-shallow-ret-'))
  try {
    const { runGit } = initGitRepo(root, {
      '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - run: echo ok\n',
    })
    const head = runGit(['rev-parse', 'HEAD'])
    writeFileSync(join(root, '.git/shallow'), `${head}\n`)
    const mutShallowWarn = await mutant(
      'retired-path',
      'if (auto.shallow) {',
      'if (false) {',
    )
    try {
      const origWarn = invoke(retiredPath, root)
      assert.ok(origWarn.warns.some(w => w.startsWith('retired-path-shallow: ')), `期望浅克隆 WARN：${origWarn.warns.join(' | ')}`)
      const noWarn = invoke(retiredPath, root, { warn: undefined })
      assert.match(noWarn.problems.join('\n'), /当前宿主无 warn 通道，拒当通过/)
      const mutated = invoke(mutShallowWarn.mod, root)
      assert.deepEqual(mutated.warns, [], '阉割浅克隆告警分支后 WARN 静默消失')
    } finally {
      mutShallowWarn.cleanup()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('doc-budget：删空置 WARN 分支 → slack 夹具 WARN 静默消失', async () => {
  const root = fixture({ 'docs/ok.md': `${'a'.repeat(85)}\n` })
  const mutSlack = await mutant(
    'doc-budget',
    "      if (warn === undefined) fail('doc-budget', detail)\n      else warn('doc-budget', detail)",
    '      void detail',
  )
  try {
    const orig = invoke(docBudget, root, { budgets: [['docs/ok.md', 200]] })
    assert.ok(orig.warns.some(w => w.includes('空置 >20%')), `期望空置 WARN：${orig.warns.join(' | ')}`)
    const mutated = invoke(mutSlack.mod, root, { budgets: [['docs/ok.md', 200]] })
    assert.deepEqual(mutated.warns, [], '阉割空置 WARN 分支后 WARN 静默消失')
  } finally {
    mutSlack.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})

test('guard-red-record：删 graduation 校验调用 → 非法 kind 夹具不再命中 kind 判据', async () => {
  const root = fixture({
    'tests/demo/demo.spec.ts': "// 负例留证 2026-12-28：… BUG-1217 …\nit('covers history bound', () => {})\n",
    'checks/lib/bug-graduation.json': JSON.stringify({
      schemaVersion: 1,
      entries: [{ bug: 'BUG-1217', test: 'tests/demo/demo.spec.ts', testTitle: 'covers history bound', kind: 'vibes', proof: 'p' }],
    }),
    '_backlog/_archive/fixed_bugs/BUG-1217-demo.md': '---\nstatus: 已修\nopened: 2026-12-28\n---\n\n# demo\n',
  })
  const mutCall = await mutant(
    'guard-red-record',
    'const graduation = validateGraduation(root)',
    'const graduation = { valid: [], problems: [] } as const',
  )
  try {
    assert.match(invoke(guardRedRecord, root).problems.join(), /kind 非法/)
    assert.doesNotMatch(invoke(mutCall.mod, root).problems.join(), /kind 非法/)
  } finally {
    mutCall.cleanup()
    rmSync(root, { recursive: true, force: true })
  }
})
