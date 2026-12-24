// 负例留证 2026-12-21：既有守卫 BUG-177 BUG-178 BUG-181 BUG-182（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 负例留证 2026-12-24：伪造 runtime/cache/verify/fix-evidence.v2.json（checkedCount 任意）→
//   BUG-1134 在修复前仍报 ok，门禁必须拒绝信任缓存而逐卡实检。
// 状态：常驻
// 何时跑：改 `checks/gates/fix-evidence.ts` 的判据后；`pnpm test:checks`（pre-push 也跑）。keyless，秒级。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/fix-evidence.test.ts`
//
// 为什么：真树红证（门禁头注四形状）只证明「今天会红一次」。本文件用临时 git 仓库把四行形状与
// 提交交集钉成可回归判据——判据被改动时这里先红，不靠下一次事故发现。
//
// 负例留证 2026-11-14：删掉 `section(evidence)` 判定 → 「缺节」用例绿（红）；去掉提交交集比较 →
// 「提交没改到」用例绿（红）。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { run } from '../../checks/gates/fix-evidence.ts'

const OPENED = '2026-11-14'

interface FixtureRepo {
  readonly dir: string
  readonly git: (args: readonly string[]) => string
  readonly commit: (rel: string, body: string, message: string) => string
  readonly cleanup: () => void
}

/** 临时 git 仓库：返回 { dir, git, commit, cleanup }。 */
function repo(): FixtureRepo {
  const dir = mkdtempSync(join(tmpdir(), 'fix-evidence-'))
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git(['init', '-q', '--initial-branch', 'main'])
  git(['config', 'user.email', 't@t'])
  git(['config', 'user.name', 't'])
  git(['config', 'commit.gpgsign', 'false'])
  // 门禁会解析命令：给临时仓库一份最小 package.json 与本地 bin（否则 pnpm/npx 一律不可解析）。
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fix-evidence-fixture', scripts: { test: 'vitest run' } }))
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true })
  writeFileSync(join(dir, 'node_modules/.bin/vitest'), '#!/bin/sh\n')
  for (const rel of ['tests/demo.spec.ts', 'tests/a.spec.ts', 'tests/b.spec.ts']) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true })
    writeFileSync(join(dir, rel), '// fixture\n')
  }
  const commit = (rel: string, body: string, message: string): string => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true })
    writeFileSync(join(dir, rel), body)
    git(['add', '-A'])
    git(['commit', '-q', '-m', message])
    return git(['rev-parse', 'HEAD'])
  }
  return { dir, git, commit, cleanup: () => { rmSync(dir, { recursive: true, force: true }) } }
}

interface CardOptions {
  readonly name?: string
  readonly opened?: string
  readonly evidence?: readonly string[]
}

/** 写一张已修卡；evidence 为 `## 修复证据` 起的行（undefined = 整节缺失）。 */
function card(dir: string, { name = 'BUG-900-fixture.md', opened = OPENED, evidence }: CardOptions = {}): void {
  const lines = ['---', 'status: 已修', 'severity: P2', `opened: ${opened}`, '---', '', '# BUG-900：fixture', '']
  if (evidence !== undefined) lines.push(...evidence, '')
  mkdirSync(join(dir, '_backlog/_archive/fixed_bugs'), { recursive: true })
  writeFileSync(join(dir, '_backlog/_archive/fixed_bugs', name), lines.join('\n'))
}

const CMD = '`pnpm test tests/demo.spec.ts`'
const evidence = (
  sha: string,
  surface = 'packages/demo/a.ts',
  red = `- 红：拆掉守卫 → ${CMD} 红`,
  green = `- 绿：接回守卫 → ${CMD} 绿`,
): string[] => [
  '## 修复证据', '',
  `- 改动面：\`${surface}\``,
  red,
  green,
  `- 提交：commit ${sha}`,
]

function gate(
  dir: string,
  extra: { readonly noCache?: boolean } = {},
): { readonly problems: string[]; readonly okLine: string; readonly warns: string[] } {
  const problems: string[] = []
  const warns: string[] = []
  let okLine = ''
  run({
    root: dir,
    ...extra,
    ok: (line: string) => { okLine = line },
    fail: (_name: string, detail: string) => problems.push(detail),
    warn: (name: string, detail: string) => warns.push(`${name}: ${detail}`),
  })
  return { problems, okLine, warns }
}

function gateWithoutWarn(dir: string): { readonly problems: string[]; readonly okLine: string } {
  const problems: string[] = []
  let okLine = ''
  run({
    root: dir,
    ok: (line: string) => { okLine = line },
    fail: (_name: string, detail: string) => problems.push(detail),
  })
  return { problems, okLine }
}

test('合法卡：改动面真实 + 红/绿齐 + 提交改到改动面 → 绿', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha) })
    const { problems, okLine } = gate(dir)
    assert.deepEqual(problems, [])
    assert.match(okLine, /fix-evidence ×1/)
  } finally { cleanup() }
})

test('缺 `## 修复证据` 节 → 红（翻状态 + git mv 不算修复）', () => {
  const { dir, cleanup } = repo()
  try {
    card(dir)
    assert.match(gate(dir).problems.join(), /缺「## 修复证据」/)
  } finally { cleanup() }
})

test('证据提交不存在 → 红', () => {
  const { dir, cleanup } = repo()
  try {
    card(dir, { evidence: evidence('deadbeef') })
    assert.match(gate(dir).problems.join(), /提交 deadbeef 不存在/)
  } finally { cleanup() }
})

test('改动面路径不存在且不在证据提交里 → 红（对账失败）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha, 'packages/demo/missing.ts') })
    assert.match(gate(dir).problems.join(), /没有改到改动面里的任何路径/)
  } finally { cleanup() }
})

test('删除型修复：证据提交删除了文件 → 绿（改动面不必还在盘上）', () => {
  const { dir, git, commit, cleanup } = repo()
  try {
    commit('packages/demo/dead.ts', 'export {}\n', 'feat: dead')
    git(['rm', '-q', 'packages/demo/dead.ts'])
    git(['commit', '-qm', 'chore: remove dead'])
    const sha = git(['rev-parse', 'HEAD'])
    card(dir, { evidence: evidence(sha, 'packages/demo/dead.ts') })
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('同一条不存在的 pnpm 脚本 → 红（假命令不算证据）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const fake = '`pnpm definitely-not-a-real-script-xyz`'
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts', `- 红：拆守卫 → ${fake} 红`, `- 绿：接回 → ${fake} 绿`) })
    assert.match(gate(dir).problems.join(), /命令不可执行.*pnpm 没有脚本 definitely-not-a-real-script-xyz/)
  } finally { cleanup() }
})

test('npx 引用的 spec 不存在 → 红', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const missing = '`npx vitest run tests/demo/missing.spec.ts`'
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts', `- 红：拆守卫 → ${missing} 红`, `- 绿：接回 → ${missing} 绿`) })
    assert.match(gate(dir).problems.join(), /命令引用的路径不存在/)
  } finally { cleanup() }
})

test('改动面只指向 notes/ → 红（不算系统面改动）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    commit('notes/implemented/x.md', '# x\n', 'docs: note')
    card(dir, { evidence: evidence(sha, 'notes/implemented/x.md') })
    assert.match(gate(dir).problems.join(), /只指向卡\/笔记\/vendor/)
  } finally { cleanup() }
})

test('改动面存在但证据提交没改它 → 红（卡与提交对不上）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    commit('packages/demo/b.ts', 'export const b = 1\n', 'feat: b')
    card(dir, { evidence: evidence(sha, 'packages/demo/b.ts') })
    assert.match(gate(dir).problems.join(), /没有改到改动面里的任何路径/)
  } finally { cleanup() }
})

test('存量卡（opened < 生效日）不追补：无证据也不红', () => {
  const { dir, cleanup } = repo()
  try {
    card(dir, { opened: '2026-11-13' })
    const { problems, okLine } = gate(dir)
    assert.deepEqual(problems, [])
    assert.match(okLine, /×0/)
  } finally { cleanup() }
})

test('红/绿没有同一条命令 → 红（红→绿必须同一条命令复跑）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, {
      evidence: evidence(sha, 'packages/demo/a.ts', '- 红：拆守卫 → `pnpm test tests/a.spec.ts` 红', '- 绿：接回 → `pnpm test tests/b.spec.ts` 绿'),
    })
    assert.match(gate(dir).problems.join(), /红\/绿没有同一条命令/)
  } finally { cleanup() }
})

test('红/绿没点名命令 → 红', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts', '- 红：拆守卫 → 用例红', '- 绿：接回 → 用例绿') })
    assert.match(gate(dir).problems.join(), /必须点名一条可执行命令/)
  } finally { cleanup() }
})

test('证据提交不在 HEAD 历史上 → 红（当前分支无法复算）', () => {
  const { dir, git, commit, cleanup } = repo()
  try {
    commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    git(['checkout', '-q', '-b', 'side'])
    const sideSha = commit('packages/demo/a.ts', 'export const a = 2\n', 'side: a2')
    git(['checkout', '-q', 'main'])
    card(dir, { evidence: evidence(sideSha) })
    assert.match(gate(dir).problems.join(), /不在 HEAD 历史上/)
  } finally { cleanup() }
})

test('卡面代码块里引用节标题不影响真实节（BUG-178）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha) })
    const path = join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace('## 修复证据', '```md\n## 修复证据\n```\n\n## 修复证据'))
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('只有代码块里的节标题 → 缺节', () => {
  const { dir, cleanup } = repo()
  try {
    const path = join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md')
    mkdirSync(join(dir, '_backlog/_archive/fixed_bugs'), { recursive: true })
    writeFileSync(path, ['---', 'status: 已修', 'severity: P2', `opened: ${OPENED}`, '---', '', '```md', '## 修复证据', '```', ''].join('\n'))
    assert.match(gate(dir).problems.join(), /缺「## 修复证据」/)
  } finally { cleanup() }
})

test('合法命令形态不误伤：pnpm run / --filter / node --import（BUG-177）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    mkdirSync(join(dir, 'tests/demo'), { recursive: true })
    writeFileSync(join(dir, 'tests/demo/run.mjs'), '// probe\n')
    const forms = [
      '`pnpm run test`',
      '`pnpm --filter fix-evidence-fixture test`',
      '`node --import tsx/esm tests/demo/run.mjs`',
    ]
    forms.forEach((command, index) => {
      card(dir, {
        name: `BUG-90${String(index + 1)}-fixture.md`,
        evidence: evidence(sha, 'packages/demo/a.ts', `- 红：拆守卫 → ${command} 红`, `- 绿：接回守卫 → ${command} 绿`),
      })
    })
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('空操作命令不算证据：sh -c / node 配置 / git（BUG-182）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const forms = ['sh -c true', 'node package.json', 'git status']
    forms.forEach((command, index) => {
      card(dir, {
        name: `BUG-91${String(index + 1)}-fixture.md`,
        evidence: evidence(sha, 'packages/demo/a.ts', `- 红：拆守卫 → \`${command}\` 红`, `- 绿：接回守卫 → \`${command}\` 绿`),
      })
    })
    const problems = gate(dir).problems.join('；')
    assert.match(problems, /sh -c 是内联脚本/)
    assert.match(problems, /node 目标须是脚本文件/)
    assert.match(problems, /git 子命令不产生红→绿/)
  } finally { cleanup() }
})

test('正文里的字面 `<!--` 不影响证据节定位（BUG-181）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha) })
    const path = join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace('## 修复证据', '扫描器把 `<!--` 当普通结构。\n\n## 修复证据'))
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('BOM + CRLF 不影响证据节定位', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha) })
    const path = join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md')
    const text = readFileSync(path, 'utf8')
    writeFileSync(path, `\uFEFF${text.replace(/\n/g, '\r\n')}`)
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('`## 修复证据` 围栏块内写假字段、正文留空 → 判缺字段红（W2.1 假字段封堵）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, {
      evidence: [
        '## 修复证据',
        '',
        '```md',
        '- 改动面：`packages/demo/a.ts`',
        `- 红：拆守卫 → ${CMD} 红`,
        `- 绿：接回守卫 → ${CMD} 绿`,
        `- 提交：commit ${sha}`,
        '```',
      ],
    })
    const problems = gate(dir).problems.join('；')
    assert.match(problems, /缺反引号路径/)
    assert.match(problems, /缺 `- 红：`/)
    assert.match(problems, /缺 `- 提交：commit <sha>`/)
  } finally { cleanup() }
})

test('跨行反引号假标题与同行块注释标题不顶替真实 `## 修复证据`（W2.1 单状态机）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha) })
    const path = join(dir, '_backlog/_archive/fixed_bugs/BUG-900-fixture.md')
    const decoys = [
      '前缀 `',
      '## 修复证据',
      '` 后缀',
      '',
      '<!-- memo --> ## 修复证据',
      '',
      '## 修复证据',
    ].join('\n')
    writeFileSync(path, readFileSync(path, 'utf8').replace('## 修复证据', decoys))
    assert.deepEqual(gate(dir).problems, [])
  } finally { cleanup() }
})

test('7 位短 SHA 命中批量祖先索引；merge 提交空 log 文件列表回落 git show 仍准确对账', () => {
  const { dir, git, commit, cleanup } = repo()
  try {
    const baseSha = commit('packages/demo/base.ts', 'export const base = 1\n', 'feat: base')
    git(['checkout', '-q', '-b', 'side'])
    commit('packages/demo/side.ts', 'export const side = 1\n', 'feat: side')
    git(['checkout', '-q', 'main'])
    commit('packages/demo/main-only.ts', 'export const m = 1\n', 'feat: main')
    git(['merge', '--no-commit', 'side'])
    writeFileSync(join(dir, 'packages/demo/merged.ts'), 'export const merged = 1\n')
    git(['add', '-A'])
    git(['commit', '-q', '-m', 'merge: add merged.ts'])
    const mergeSha = git(['rev-parse', 'HEAD'])

    card(dir, { name: 'BUG-920-short.md', evidence: evidence(baseSha.slice(0, 7), 'packages/demo/base.ts') })
    card(dir, { name: 'BUG-921-merge.md', evidence: evidence(mergeSha.slice(0, 8), 'packages/demo/merged.ts') })
    const res = gate(dir)
    assert.deepEqual(res.problems, [])
    assert.match(res.okLine, /fix-evidence ×2/)
  } finally { cleanup() }
})

test('已迁扩展名的历史脚本：脚本在提交 sha 时存在、HEAD 已迁 .ts → 绿；提交与 HEAD 均不存在 → 红', () => {
  const { dir, git, commit, cleanup } = repo()
  try {
    const sha = commit('tests/checks/old-check.test.mjs', '// check at sha\n', 'feat: add old check')
    git(['mv', 'tests/checks/old-check.test.mjs', 'tests/checks/old-check.test.ts'])
    git(['commit', '-q', '-m', 'refactor: migrate old check to ts'])

    const historicalCmd = '`node tests/checks/old-check.test.mjs`'
    card(dir, {
      name: 'BUG-930-historical.md',
      evidence: evidence(sha, 'tests/checks/old-check.test.mjs', `- 红：拆守卫 → ${historicalCmd} 红`, `- 绿：接回 → ${historicalCmd} 绿`),
    })
    assert.deepEqual(gate(dir).problems, [])

    const missingCmd = '`node tests/demo/never-existed.mjs`'
    card(dir, {
      name: 'BUG-931-missing.md',
      evidence: evidence(sha, 'tests/checks/old-check.test.mjs', `- 红：拆守卫 → ${missingCmd} 红`, `- 绿：接回 → ${missingCmd} 绿`),
    })
    assert.match(gate(dir).problems.join(), /node 目标不存在：tests\/demo\/never-existed\.mjs/)
  } finally { cleanup() }
})

test('归档卡引迁移后的 .ts 兄弟脚本或使用 tsx 前缀：有对应 .ts 则绿，真正缺失则红', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('checks/lanes/demo-lane.entry.ts', '// migrated entry\n', 'feat: add demo lane ts')
    const staleMjsCmd = '`node checks/lanes/demo-lane.entry.mjs`'
    card(dir, {
      name: 'BUG-932-mjs-to-ts.md',
      evidence: evidence(sha, 'checks/lanes/demo-lane.entry.ts', `- 红：拆守卫 → ${staleMjsCmd} 红`, `- 绿：接回 → ${staleMjsCmd} 绿`),
    })
    const tsxCmd = '`tsx checks/lanes/demo-lane.entry.ts`'
    card(dir, {
      name: 'BUG-933-tsx-cmd.md',
      evidence: evidence(sha, 'checks/lanes/demo-lane.entry.ts', `- 红：拆守卫 → ${tsxCmd} 红`, `- 绿：接回 → ${tsxCmd} 绿`),
    })
    assert.deepEqual(gate(dir).problems, [])

    const missingTsxCmd = '`tsx checks/lanes/missing-lane.entry.ts`'
    card(dir, {
      name: 'BUG-934-missing-tsx.md',
      evidence: evidence(sha, 'checks/lanes/demo-lane.entry.ts', `- 红：拆守卫 → ${missingTsxCmd} 红`, `- 绿：接回 → ${missingTsxCmd} 绿`),
    })
    assert.match(gate(dir).problems.join(), /tsx 目标不存在：checks\/lanes\/missing-lane\.entry\.ts/)
  } finally { cleanup() }
})

test('浅克隆不可达提交：有 warn 通道时发 fix-evidence-shallow 告警，无 warn 通道时 fail-closed 判红', () => {
  const { dir, git, commit, cleanup } = repo()
  try {
    commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const head = git(['rev-parse', 'HEAD'])
    writeFileSync(join(dir, '.git/shallow'), `${head}\n`)
    card(dir, {
      name: 'BUG-940-shallow.md',
      evidence: evidence('11111111', 'packages/demo/a.ts'),
    })

    const withWarn = gate(dir)
    assert.deepEqual(withWarn.problems, [])
    assert.match(withWarn.okLine, /1 张跳过提交解析/)
    assert.equal(withWarn.warns.length, 1)
    assert.match(withWarn.warns[0] ?? '', /^fix-evidence-shallow: 浅克隆\/无 git 跳过 1 张已修卡的提交解析/)

    const noWarn = gateWithoutWarn(dir)
    assert.equal(noWarn.okLine, '')
    assert.match(noWarn.problems.join('；'), /当前宿主无 warn 通道，拒当通过/)

    // 历史提交不可达且 HEAD 已重命名/移除旧 spec 路径时：浅克隆不误报「路径不存在」，但坏命令语法（sh -c）仍判红。
    card(dir, {
      name: 'BUG-941-shallow-renamed-spec.md',
      evidence: evidence(
        '11111111',
        'packages/demo/a.ts',
        '- 红：还原 → `npx vitest run tests/demo/retired-spec.spec.ts` 红',
        '- 绿：修复 → `npx vitest run tests/demo/retired-spec.spec.ts` 绿',
      ),
    })
    const shallowSpec = gate(dir)
    assert.deepEqual(shallowSpec.problems, [])
    assert.match(shallowSpec.warns.join(), /^fix-evidence-shallow: 浅克隆\/无 git 跳过 2 张/)

    // 剥掉 .git/shallow 退回全历史视图后，不存在的 spec 路径立即判红（非浅克隆下不放行）。
    rmSync(join(dir, '.git/shallow'))
    assert.match(gate(dir).problems.join('；'), /命令引用的路径不存在：tests\/demo\/retired-spec\.spec\.ts/)
    writeFileSync(join(dir, '.git/shallow'), `${head}\n`)

    card(dir, {
      name: 'BUG-942-shallow-bad-cmd.md',
      evidence: evidence('11111111', 'packages/demo/a.ts', '- 红：`sh -c "echo bad"`', '- 绿：`sh -c "echo bad"`'),
    })
    assert.match(gate(dir).problems.join('；'), /sh -c 是内联脚本/)
  } finally { cleanup() }
})

// 负例留证 2026-12-24：BUG-1134 缓存机制拆除后，任何写入 runtime/cache/verify/ 的伪造 JSON（含 checkedCount: 999、
//   checkedBins/Targets 空数组、headSha 非祖先、或篡改 trees/codeHash）都不得改变 fix-evidence 判据；默认与 --no-cache 完全等价。
test('BUG-1134：丢弃归档缓存后逐卡实检——伪造/脏目录/改脚本/rebase/删磁盘目标一律按真实现状判', () => {
  const { dir, commit, git, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const validBody = [
      '---', 'status: 已修', 'severity: P2', `opened: ${OPENED}`, '---', '',
      '# BUG-900：fixture', '',
      ...evidence(sha), '',
    ].join('\n')
    const relCard = '_backlog/_archive/fixed_bugs/BUG-900-fixture.md'
    commit(relCard, validBody, 'chore: archive BUG-900')
    const baseHead = git(['rev-parse', 'HEAD'])

    const first = gate(dir)
    assert.deepEqual(first.problems, [])
    assert.match(first.okLine, /fix-evidence ×1/)
    assert.equal(existsSync(join(dir, 'runtime/cache/verify/fix-evidence.v2.json')), false, '门禁不再写归档缓存文件')

    // 伪造 cache 文件（checkedCount: 999 + 不存在的 bins/targets）→ 被完全忽略
    const cacheDir = join(dir, 'runtime/cache/verify')
    mkdirSync(cacheDir, { recursive: true })
    const cacheFile = join(cacheDir, 'fix-evidence.v2.json')
    writeFileSync(cacheFile, JSON.stringify({
      version: 2, rootReal: realpathSync(dir), codeHash: 'x', trees: {}, headSha: baseHead,
      packageScriptsHash: 'y', checkedBins: [], checkedTargets: [], checkedCount: 999,
    }))
    const forgedPresent = gate(dir)
    assert.deepEqual(forgedPresent.problems, [])
    assert.match(forgedPresent.okLine, /fix-evidence ×1/)
    assert.doesNotMatch(forgedPresent.okLine, /999/)

    // 未跟踪坏卡 → 必红
    writeFileSync(join(dir, '_backlog/_archive/fixed_bugs/BUG-991-untracked.md'), '---\nstatus: 已修\nseverity: P2\nopened: 2026-11-14\n---\n\n# bad\n')
    assert.match(gate(dir).problems.join('；'), /缺「## 修复证据」/)
    rmSync(join(dir, '_backlog/_archive/fixed_bugs/BUG-991-untracked.md'))

    // 就地改坏已提交卡 → 必红
    writeFileSync(join(dir, relCard), '---\nstatus: 已修\nseverity: P2\nopened: 2026-11-14\n---\n\n# dirty bad\n')
    assert.match(gate(dir).problems.join('；'), /缺「## 修复证据」/)
    writeFileSync(join(dir, relCard), validBody)
    assert.deepEqual(gate(dir).problems, [])

    // package.json scripts 被改 → 必红
    const origPkg = readFileSync(join(dir, 'package.json'), 'utf8')
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fix-evidence-fixture', scripts: {} }))
    assert.match(gate(dir).problems.join('；'), /pnpm 没有脚本 test/)
    writeFileSync(join(dir, 'package.json'), origPkg)

    // 磁盘目标删除 → 必红
    const diskTarget = 'tests/disk-only-evidence.ts'
    mkdirSync(dirname(join(dir, diskTarget)), { recursive: true })
    writeFileSync(join(dir, diskTarget), '// ok\n')
    commit(relCard, validBody.replace(/- 红：.*\n- 绿：.*\n/, `- 红：\`node ${diskTarget}\`\n- 绿：\`node ${diskTarget}\`\n`), 'chore: evidence with disk target')
    assert.deepEqual(gate(dir).problems, [])
    rmSync(join(dir, diskTarget))
    assert.match(gate(dir).problems.join('；'), /目标不存在/)

    // rebase 到不含 fixSha 的历史 → 必红（提交不在 HEAD 祖先链）
    git(['checkout', '-q', '-B', 'main', baseHead])
    // baseHead 已含 sha（fixSha=sha），改用更早的空提交重建一条不含 sha 的分支
    git(['checkout', '-q', '--orphan', 'fresh'])
    git(['rm', '-rf', '--quiet', '.'])
    commit('README.md', '# fresh base without fix\n', 'chore: orphan base')
    commit(relCard, validBody, 'chore: archive without fix sha')
    assert.match(gate(dir).problems.join('；'), /不在 HEAD 历史上/)

    // 浅克隆：sha 不可达 → 走 WARN（宿主无 warn 拒当通过）
    const { dir: dir2, commit: commit2, cleanup: cleanup2 } = repo()
    try {
      const s2 = commit2('packages/demo/a.ts', 'export const a = 2\n', 'feat: b')
      const rel2 = '_backlog/_archive/fixed_bugs/BUG-992-shallow.md'
      commit2(rel2, ['---', 'status: 已修', 'severity: P2', `opened: ${OPENED}`, '---', '', '# BUG-992', '', ...evidence('11111111', 'packages/demo/a.ts')].join('\n') + '\n', 'chore: shallow card')
      assert.match(gate(dir2).problems.join('；'), /提交 11111111 不存在/)
      writeFileSync(join(dir2, '.git/shallow'), `${s2}\n`)
      const shallowRes = gate(dir2)
      assert.deepEqual(shallowRes.problems, [])
      assert.equal(shallowRes.warns.length, 1)
    } finally { cleanup2() }
  } finally { cleanup() }
})

test('4 位编号卡（四位数）缺 ## 修复证据 → 红', () => {
  const { dir, cleanup } = repo()
  try {
    card(dir, { name: 'BUG-1000-four-digit.md' })
    assert.match(gate(dir).problems.join(), /缺「## 修复证据」/)
  } finally { cleanup() }
})

test('4 位编号卡（四位数）证据齐全 → 绿', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { name: 'BUG-1000-four-digit.md', evidence: evidence(sha) })
    const { problems, okLine } = gate(dir)
    assert.deepEqual(problems, [])
    assert.match(okLine, /fix-evidence ×1/)
  } finally { cleanup() }
})


// 负例留证 2026-12-21：BUG-867 —— pnpm exec / pnpm <script> 的目标路径不校验存在性与面范围。
test('BUG-867：pnpm exec 与 pnpm script 指向不存在或非证据面目标 → 红', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts', '- 红：拆守卫 → `pnpm exec vitest run tests/nope.spec.ts` 红', '- 绿：接回 → `pnpm test tests/nope.spec.ts` 绿') })
    const problems = gate(dir).problems.join('；')
    assert.match(problems, /证据命令目标不存在：tests\/nope\.spec\.ts/)
  } finally { cleanup() }
})

// 负例留证 2026-12-21：BUG-873 —— pnpm exec tsx -e 'console.log(1)' 内联求值被当可复跑红/绿证据放行。
test('BUG-873：pnpm exec 内联求值（tsx -e）不算可复跑证据', () => {
  const r = repo()
  try {
    writeFileSync(join(r.dir, 'node_modules/.bin/tsx'), '#!/bin/sh\n')
    const sha = r.commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const inline = "`pnpm exec tsx -e 'console.log(1)'`"
    card(r.dir, { evidence: evidence(sha, 'packages/demo/a.ts', `- 红：${inline} 红`, `- 绿：${inline} 绿`) })
    const g = gate(r.dir, { noCache: true })
    assert.ok(g.problems.length > 0, `inline eval must be rejected: ${JSON.stringify(g)}`)
  } finally {
    r.cleanup()
  }
})

// 负例留证 2026-12-21：BUG-925 —— INLINE_EVAL_FLAG 黑名单漏 --version，pnpm exec tsx --version 被当红/绿证据。
test('BUG-925：pnpm exec tsx --version 不得当红/绿证据', () => {
  const { dir, commit, cleanup } = repo()
  try {
    writeFileSync(join(dir, 'node_modules/.bin/tsx'), '#!/bin/sh\n')
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：拆掉守卫 → `pnpm exec tsx --version` 红',
      '- 绿：接回守卫 → `pnpm exec tsx --version` 绿') })
    assert.match(gate(dir).problems.join(), /内联求值|--version/)
  } finally { cleanup() }
})

// 负例留证 2026-12-22：BUG-995 —— node/tsx/npx 分支漏检 INLINE_EVAL_FLAG（node --eval="..." tests/demo.spec.ts）、-c 与未归一化 ./_backlog / tests/../ 路径。
test('BUG-995：node --eval、npx tsx -e 与未归一化路径均被 fix-evidence 拒绝', () => {
  const { dir, commit, cleanup } = repo()
  try {
    writeFileSync(join(dir, 'node_modules/.bin/tsx'), '#!/bin/sh\n')
    mkdirSync(join(dir, 'packages/demo'), { recursive: true })
    writeFileSync(join(dir, 'packages/demo/not-evidence.ts'), 'export const x = 1\n')
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`node --eval="process.exit(0)" tests/demo.spec.ts` 红',
      '- 绿：`node --eval="process.exit(0)" tests/demo.spec.ts` 绿') })
    assert.ok(gate(dir, { noCache: true }).problems.length > 0, 'node --eval must fail')

    card(dir, { evidence: evidence(sha, './_backlog/bugs/BUG-1.md',
      '- 红：`npx tsx -e "1"` 红',
      '- 绿：`npx tsx -e "1"` 绿') })
    const p2 = gate(dir, { noCache: true }).problems.join('；')
    assert.match(p2, /只指向卡\/笔记\/vendor/)
    assert.match(p2, /内联求值/)

    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`node tests/../packages/demo/not-evidence.ts` 红',
      '- 绿：`node tests/../packages/demo/not-evidence.ts` 绿') })
    assert.match(gate(dir, { noCache: true }).problems.join('；'), /tests\/checks\/tools 面/)

    // 盲审补测：合法 vitest -c 不得被误拒；npx vitest run tests/../../x.ts 必须被拒。
    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`vitest -c vitest.config.ts run tests/demo.spec.ts` 红',
      '- 绿：`vitest -c vitest.config.ts run tests/demo.spec.ts` 绿') })
    assert.deepEqual(gate(dir, { noCache: true }).problems, [])

    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`npx vitest run tests/../../x.ts` 红',
      '- 绿：`npx vitest run tests/../../x.ts` 绿') })
    assert.match(gate(dir, { noCache: true }).problems.join('；'), /越界/)

    card(dir, { evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`node -e1 tests/demo.spec.ts` 红',
      '- 绿：`node -e1 tests/demo.spec.ts` 绿') })
    assert.match(gate(dir, { noCache: true }).problems.join('；'), /内联求值/)
  } finally { cleanup() }
})

// 负例留证 2026-12-23：BUG-1055 —— sh -ec/--command=、pnpm test --help、vitest run tests/../README.md 与缺 opened 的已修卡均绕过 fix-evidence。
test('BUG-1055：sh 组合短旗/--command=、pnpm --help、越面 vitest 与缺 opened 卡均被 fix-evidence 拒绝', () => {
  const { dir, commit, cleanup } = repo()
  try {
    writeFileSync(join(dir, 'README.md'), '# doc\n')
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')

    card(dir, { name: 'BUG-1055-a.md', evidence: evidence(sha, 'packages/demo/a.ts',
      "- 红：`sh -ec 'true' tests/demo.spec.ts` 红",
      "- 绿：`sh -ec 'true' tests/demo.spec.ts` 绿") })
    card(dir, { name: 'BUG-1055-b.md', evidence: evidence(sha, 'packages/demo/a.ts',
      "- 红：`sh --command='true'` 红",
      "- 绿：`sh --command='true'` 绿") })
    card(dir, { name: 'BUG-1055-c.md', evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`pnpm test --help` 红',
      '- 绿：`pnpm test --help` 绿') })
    card(dir, { name: 'BUG-1055-d.md', evidence: evidence(sha, 'packages/demo/a.ts',
      '- 红：`vitest run tests/../README.md` 红',
      '- 绿：`vitest run tests/../README.md` 绿') })
    // 缺 opened 的已修卡也必须 fail-closed
    mkdirSync(join(dir, '_backlog/_archive/fixed_bugs'), { recursive: true })
    writeFileSync(
      join(dir, '_backlog/_archive/fixed_bugs/BUG-1055-e.md'),
      '---\nstatus: 已修\nseverity: P1\n---\n\n# BUG-1055-e\n',
    )

    const problems = gate(dir, { noCache: true }).problems.join('；')
    assert.match(problems, /BUG-1055-a\.md.*(?:内联脚本|内联求值)/)
    assert.match(problems, /BUG-1055-b\.md.*(?:内联脚本|内联求值)/)
    assert.match(problems, /BUG-1055-c\.md.*--help/)
    assert.match(problems, /BUG-1055-d\.md.*tests\/checks\/tools 面/)
    assert.match(problems, /BUG-1055-e\.md.*opened/)
  } finally { cleanup() }

  // 盲审补测（独立临时仓避开 gate 输出前 6 条截断）：--help 出现在脚本/可执行名之前也必须拦截；vitest -t 'foo/bar' 不得误报。
  const r2 = repo()
  try {
    const sha2 = r2.commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    card(r2.dir, { name: 'BUG-1055-f.md', evidence: evidence(sha2, 'packages/demo/a.ts',
      '- 红：`pnpm --help test` 红',
      '- 绿：`pnpm --help test` 绿') })
    card(r2.dir, { name: 'BUG-1055-g.md', evidence: evidence(sha2, 'packages/demo/a.ts',
      '- 红：`npx --help vitest run tests/demo.spec.ts` 红',
      '- 绿：`npx --help vitest run tests/demo.spec.ts` 绿') })
    card(r2.dir, { name: 'BUG-1055-h.md', evidence: evidence(sha2, 'packages/demo/a.ts',
      "- 红：`vitest run tests/demo.spec.ts -t 'foo/bar'` 红",
      "- 绿：`vitest run tests/demo.spec.ts -t 'foo/bar'` 绿") })
    const p2 = gate(r2.dir, { noCache: true }).problems.join('；')
    assert.match(p2, /BUG-1055-f\.md.*--help/)
    assert.match(p2, /BUG-1055-g\.md.*--help/)
    assert.doesNotMatch(p2, /BUG-1055-h\.md/)
  } finally { r2.cleanup() }
})

// BUG-1134：可伪造归档缓存曾让 fix-evidence 零读卡 PASS；缓存机制整体移除后仍用伪造文件探测，必须不被信任。
test('BUG-1134：伪造 fix-evidence 归档缓存文件不得旁路逐卡证据检查（缓存文件被完全忽略）', () => {
  const { dir, commit, cleanup } = repo()
  try {
    const realRoot = realpathSync(dir)
    const sha = commit('packages/demo/a.ts', 'export const a = 1\n', 'feat: a')
    const lines = ['---', 'status: 已修', 'severity: P1', 'opened: 2026-12-24', '---', '', '# BUG-980：zz-probe', '',
      '## 修复证据', '', '- 改动面：`packages/demo/a.ts`', '- 红：`sh -c "exit 1"`', '- 绿：`sh -c "exit 1"`', `- 提交：commit ${sha}`, '']
    commit('_backlog/_archive/fixed_bugs/BUG-980-forged-cache-bypass.md', lines.join('\n'), 'chore: add bad evidence card')
    // 上面红/绿用的是内联 sh -c（门禁必拒），先确认冷跑确实报错
    const cold = gate(dir)
    assert.ok(cold.problems.length > 0, '预期冷跑对坏红绿命令报错')

    // 用门禁自己的键计算规则伪造一份「完美形状」缓存写进 gitignored 的 runtime/
    const root = process.cwd()
    const codeFiles = [
      'checks/gates/fix-evidence.ts',
      'tools/lib/core/markdown-links.ts',
      'tools/lib/core/repo-markdown.ts',
      'tools/lib/core/repository-layout.ts',
      'packages/company-pack/src/lib/docs/markdown-shape-core.ts',
      'tools/lib/core/window-contract.ts',
    ].map(rel => join(root, rel)).sort()
    const hash = createHash('sha256')
    for (const file of codeFiles) {
      hash.update(`${file}\0${existsSync(file) ? readFileSync(file, 'utf8') : ''}\0`)
    }
    const treeSha = execFileSync('git', ['rev-parse', 'HEAD:_backlog/_archive/fixed_bugs'], { cwd: dir, encoding: 'utf8' }).trim()
    const headSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim()
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
    const scriptsHash = createHash('sha256').update(JSON.stringify(pkg.scripts ?? {}), 'utf8').digest('hex')
    const cacheDir = join(dir, 'runtime/cache/verify')
    mkdirSync(cacheDir, { recursive: true })
    writeFileSync(join(cacheDir, 'fix-evidence.v2.json'), JSON.stringify({
      version: 2,
      rootReal: realRoot,
      codeHash: hash.digest('hex'),
      trees: { '_backlog/_archive/fixed_bugs': treeSha },
      headSha,
      packageScriptsHash: scriptsHash,
      checkedBins: [],
      checkedTargets: [],
      checkedCount: 999,
    }, null, 2))

    const afterForgedCache = gate(dir)
    assert.ok(
      afterForgedCache.problems.some(p => p.includes('sh -c') || p.includes('缺「## 修复证据」')),
      `伪造缓存不得让坏卡 PASS，实际 problems=${JSON.stringify(afterForgedCache.problems)} ok=${afterForgedCache.okLine}`,
    )
    assert.equal(existsSync(join(cacheDir, 'fix-evidence.v1.json')), false)
  } finally { cleanup() }
})
