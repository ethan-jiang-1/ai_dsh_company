// 状态：常驻
// 何时跑：改 `probes/analyze/notes-audit-probe.ts` 或 notes/ 的树形后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/notes-audit-cli.test.ts`
//
// 为什么：2026-11-30 迁移到 `{lifecycle}/{class}/` 后，audit 探针仍平铺读目录，`pnpm notes:audit`
//   直接退出 2——它是 notes 宪章的机械面，却在 `pnpm verify` 之外没人守。这里用临时树把 CLI 路径钉住。
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'

const TSX_LOADER = pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm')).href
const PROBE = join(process.cwd(), 'probes/analyze/notes-audit-probe.ts')
const runProbe = (cliArgs: readonly string[], cwd: string) =>
  spawnSync(process.execPath, ['--import', TSX_LOADER, PROBE, ...cliArgs], { cwd, encoding: 'utf8' })

const write = (root: string, rel: string, text: string): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

interface AuditSummaryJson {
  readonly summary: {
    readonly implemented: number
    readonly rejected: number
    readonly proposed: number
    readonly archived: number
    readonly receiptsArchived: number
    readonly statusMismatch: unknown[]
    readonly rejectedOrphansDocs: string[]
  }
}

interface NotesForHit {
  readonly file: string
  readonly match: string
  readonly lifecycle: string
}

test('notes:audit CLI 能读双轴树（含 rejected/proposed）、收据区并拦截孤儿 rejected', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-audit-cli-'))
  try {
    write(root, 'notes/implemented/process/2026-11-30-a.md', '# Agent Note: a\n\nStatus: implemented\n\n## 问题\n\nx\n\n## 决定\n\nx\n')
    write(
      root,
      'notes/rejected/architecture/2026-12-04-r.md',
      '# Agent Note: r\n\nStatus: rejected — bad idea\n\n## 问题\n\nx\n\n## 提案\n\ny\n\n## 备选方案\n\nz\n',
    )
    write(root, 'notes/proposed/feature/2026-12-04-p.md', '# Agent Note: p\n\nStatus: proposed\n\n## 问题\n\nx\n')
    write(
      root,
      'notes/archived/process/2026-10-01-b.md',
      '# Agent Note: b\n\nStatus: implemented\nArchived: 2026-10-01\n\n## 问题\n\nx\n',
    )
    write(root, 'docs/index.md', '# idx\n\n[a](../notes/implemented/process/2026-11-30-a.md)\n')
    write(root, 'snapshots/receipts/2026-10-02-c.md', '# receipt\n')

    const result = runProbe(['--root', root, '--json'], root)
    assert.equal(result.status, 0, result.stderr)
    const { summary } = JSON.parse(result.stdout) as AuditSummaryJson
    assert.equal(summary.implemented, 1)
    assert.equal(summary.rejected, 1)
    assert.equal(summary.proposed, 1)
    assert.equal(summary.archived, 1)
    assert.equal(summary.receiptsArchived, 1)
    assert.deepEqual(summary.statusMismatch, [])
    assert.deepEqual(summary.rejectedOrphansDocs, ['notes/rejected/architecture/2026-12-04-r.md'])

    // --strict 必须拦截零活 docs 入链的 rejected
    const strictRed = runProbe(['--root', root, '--strict'], root)
    assert.equal(strictRed.status, 1)
    assert.match(strictRed.stdout, /零活 docs\/ 入链 rejected/)

    // 挂入 docs/ 后 --strict 转绿
    write(root, 'docs/contracts/demo.md', '# demo\n\n[r](../../notes/rejected/architecture/2026-12-04-r.md)\n')
    const strictGreen = runProbe(['--root', root, '--strict'], root)
    assert.equal(strictGreen.status, 0, strictGreen.stdout + strictGreen.stderr)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes:for 默认仅查活跃树、Owns 精确置顶、含 rejected 与合同出链反查、--archived 可展开', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-for-cli-'))
  try {
    write(root, 'packages/app/index.ts', 'export const x = 1\n')
    // 按字母序排在后面但 Owns 精确命中，必须排第 1
    write(
      root,
      'notes/implemented/architecture/2026-12-04-z-owner.md',
      '# Agent Note: z owner\n\nStatus: implemented\n\n> Owns: `packages/app/index.ts`\n'
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\nx\n',
    )
    // 字母序靠前但仅正文 ref 命中（带 :行号），应排在 Owns 与 rejected 之后
    write(
      root,
      'notes/implemented/feature/2026-11-01-a-ref.md',
      '# Agent Note: a ref\n\nStatus: implemented\n\n> Owns: `docs/contracts/demo.md`\n'
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\n提到 `packages/app/index.ts:12`\n',
    )
    // rejected 命中（既可通过 ref 命中 index.ts，又被 demo.md 出链挂靠；另有仅通过 Markdown 链接引用 demo.md 的第二篇 rejected）
    write(
      root,
      'notes/rejected/architecture/2026-12-04-no-redis.md',
      '# Agent Note: no redis\n\nStatus: rejected — 不要双源\n\n## 问题\n\n'
      + '影响 `packages/app/index.ts`，见 [demo](../../../docs/contracts/demo.md)\n',
    )
    write(
      root,
      'notes/rejected/feature/2026-12-04-only-md-link.md',
      '# Agent Note: only md link\n\nStatus: rejected — 只靠链接\n\n## 问题\n\n见 [demo](../../../docs/contracts/demo.md)\n',
    )
    // archived 命中，默认不该出现
    write(
      root,
      'notes/archived/feature/2026-09-01-old-noise.md',
      '# Agent Note: old noise\n\nStatus: implemented\nArchived: 2026-10-01\n\n## 问题\n\n提到 `packages/app/index.ts` 与 `docs/contracts/demo.md`\n',
    )

    // 仅在正文提过广域目录 `docs/` 或 `packages/`、或在围栏代码示例里提过目标路径的无关 Note，不得误命中
    write(
      root,
      'notes/implemented/process/2026-11-05-broad-dir-noise.md',
      '# Agent Note: broad dir noise\n\nStatus: implemented\n\n> Owns: `checks/gates/foo.mjs`\n'
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\n顺口提及 `docs/`、`docs/contracts/`、`/cultivation` 与 `packages/` 目录。\n\n'
      + '```md\n`packages/app/index.ts`\n```\n',
    )
    // 合同显式挂链的 implemented Note（非 Owns），排序必须高于普通 ref
    write(
      root,
      'docs/contracts/demo.md',
      '# demo\n\n[rej](../../notes/rejected/architecture/2026-12-04-no-redis.md) · '
      + '[core](../../notes/implemented/feature/2026-11-10-z-contract-core.md)\n',
    )
    write(
      root,
      'notes/implemented/feature/2026-11-10-z-contract-core.md',
      '# Agent Note: z contract core\n\nStatus: implemented\n\n> Owns: `packages/app/other.ts`\n'
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\nx\n',
    )
    write(
      root,
      'notes/implemented/feature/2026-11-02-b-plain-ref.md',
      '# Agent Note: b plain ref\n\nStatus: implemented\n\n> Owns: `packages/app/third.ts`\n'
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\n提到 `docs/contracts/demo.md`。\n',
    )

    // 1. 查代码路径：默认仅活跃，排序 = Owns 精确 → rejected → 活跃 ref（广域 `packages/` 噪音不得命中）
    const codeRes = runProbe(['--root', root, '--for', 'packages/app/index.ts#sym', '--json'], root)
    assert.equal(codeRes.status, 0, codeRes.stderr)
    const codeHits = JSON.parse(codeRes.stdout) as NotesForHit[]
    assert.deepEqual(codeHits.map(item => item.file), [
      'notes/implemented/architecture/2026-12-04-z-owner.md',
      'notes/rejected/architecture/2026-12-04-no-redis.md',
      'notes/implemented/feature/2026-11-01-a-ref.md',
    ])
    assert.deepEqual(codeHits.map(item => item.match), ['owns-exact', 'ref', 'ref'])

    // 2. 加 --archived 后应附带归档记录在末尾
    const archRes = runProbe(['--root', root, '--for', 'packages/app/index.ts', '--archived', '--json'], root)
    assert.equal(archRes.status, 0, archRes.stderr)
    const archHits = JSON.parse(archRes.stdout) as NotesForHit[]
    assert.equal(archHits.length, 4)
    assert.equal(archHits[3]?.file, 'notes/archived/feature/2026-09-01-old-noise.md')
    assert.equal(archHits[3]?.lifecycle, 'archived')

    // 3. 查合同页：Owns 置顶 → rejected → contract-link → 普通 ref（广域 `docs/` 噪音不得命中）
    const docRes = runProbe(['--root', root, '--for', 'docs/contracts/demo.md', '--json'], root)
    assert.equal(docRes.status, 0, docRes.stderr)
    const docHits = JSON.parse(docRes.stdout) as NotesForHit[]
    assert.deepEqual(docHits.map(item => item.file), [
      'notes/implemented/feature/2026-11-01-a-ref.md',
      'notes/rejected/architecture/2026-12-04-no-redis.md',
      'notes/rejected/feature/2026-12-04-only-md-link.md',
      'notes/implemented/feature/2026-11-10-z-contract-core.md',
      'notes/implemented/feature/2026-11-02-b-plain-ref.md',
    ])
    assert.deepEqual(docHits.map(item => item.match), ['owns-exact', 'contract-link', 'ref', 'contract-link', 'ref'])

    // 4. 查合同目录：必须命中所有靠合同出链反查或 Markdown 链接引用子合同的 rejected 与 core Note
    const contractsDirRes = runProbe(['--root', root, '--for', 'docs/contracts', '--json'], root)
    assert.equal(contractsDirRes.status, 0, contractsDirRes.stderr)
    const contractsDirFiles = (JSON.parse(contractsDirRes.stdout) as NotesForHit[]).map(item => item.file)
    assert.ok(contractsDirFiles.includes('notes/rejected/architecture/2026-12-04-no-redis.md'))
    assert.ok(contractsDirFiles.includes('notes/rejected/feature/2026-12-04-only-md-link.md'))
    assert.ok(contractsDirFiles.includes('notes/implemented/feature/2026-11-10-z-contract-core.md'))

    // 5. 目录带尾斜杠查询与不带尾斜杠结果完全一致；./ 相对前缀同结果；`/` 与不存在路径返回 0 命中
    const dirNoSlash = runProbe(['--root', root, '--for', 'packages/app', '--json'], root)
    const dirWithSlash = runProbe(['--root', root, '--for', 'packages/app/', '--json'], root)
    const dotSlash = runProbe(['--root', root, '--for', './packages/app/index.ts', '--json'], root)
    const rootSlash = runProbe(['--root', root, '--for', '/', '--json'], root)
    const ghostRes = runProbe(['--root', root, '--for', 'docs/nonexistent.md', '--json'], root)
    assert.equal(dirNoSlash.status, 0, dirNoSlash.stderr)
    assert.equal(dirWithSlash.status, 0, dirWithSlash.stderr)
    assert.equal(dotSlash.status, 0, dotSlash.stderr)
    assert.equal(rootSlash.status, 0, rootSlash.stderr)
    assert.equal(ghostRes.status, 0, ghostRes.stderr)
    const dirHitsNoSlash = JSON.parse(dirNoSlash.stdout) as NotesForHit[]
    const dirHitsWithSlash = JSON.parse(dirWithSlash.stdout) as NotesForHit[]
    assert.deepEqual(dirHitsWithSlash, dirHitsNoSlash)
    assert.equal(dirHitsWithSlash[0]?.file, 'notes/implemented/architecture/2026-12-04-z-owner.md')
    assert.equal(dirHitsWithSlash[0]?.match, 'owns-prefix')
    assert.deepEqual(JSON.parse(dotSlash.stdout) as NotesForHit[], codeHits)
    assert.deepEqual(JSON.parse(rootSlash.stdout) as NotesForHit[], [])
    assert.deepEqual(JSON.parse(ghostRes.stdout) as NotesForHit[], [])

    // 6. --help 正常退出 0 且包含 --archived 与 --max-drift-days
    const helpRes = runProbe(['--help'], root)
    assert.equal(helpRes.status, 0)
    assert.match(helpRes.stdout, /--archived/)
    assert.match(helpRes.stdout, /--max-drift-days/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-24：notes:drift --max-drift-days <N> 在 owner 晚于 Note 超过 N 天时 fail-closed 退出 1，放宽阈值为 0。
test('2026-12-24：notes:drift --max-drift-days 超阈值退出 1 并提示封存/同步，达标退出 0', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-drift-cli-'))
  try {
    write(
      root,
      'notes/implemented/process/2026-12-01-a.md',
      '# Agent Note: a\n\nStatus: implemented\n\n> Owns: `packages/app/index.ts`\n> Pin: `tests/a.spec.ts`\n> Supersedes: 无\n\n## 问题\n\nx\n\n## 决定\n\ny\n',
    )
    write(root, 'packages/app/index.ts', 'export const x = 2\n')
    // Force mtime delta: owner is 5 days newer than note
    const now = Math.floor(Date.now() / 1000)
    const oldTime = now - 5 * 86_400
    utimesSync(join(root, 'notes/implemented/process/2026-12-01-a.md'), oldTime, oldTime)
    utimesSync(join(root, 'packages/app/index.ts'), now, now)

    const red = runProbe(['--root', root, '--drift', '--max-drift-days', '2'], root)
    assert.equal(red.status, 1)
    assert.match(red.stderr, /notes:drift FAIL/)
    const green = runProbe(['--root', root, '--drift', '--max-drift-days', '10'], root)
    assert.equal(green.status, 0, green.stderr)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('W4-S1：notes:for-diff 按 git diff 批量汇总活跃 Owns Note 与 rejected 护栏，且新杠杆 CLI 拒未知旗标', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-for-diff-cli-'))
  try {
    write(root, 'packages/app/index.ts', 'export const v = 1\n')
    write(
      root,
      'notes/implemented/architecture/2026-12-26-owner.md',
      '# Agent Note: owner\n\nStatus: implemented\n\n> Owns: `packages/app/index.ts`\n> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\nx\n',
    )
    write(
      root,
      'notes/rejected/architecture/2026-12-26-guard.md',
      '# Agent Note: guard\n\nStatus: rejected — ban\n\n## 问题\n\n涉及 `packages/app/index.ts`\n',
    )
    const git = (gitArgs: readonly string[]) => spawnSync('git', ['-C', root, ...gitArgs], { encoding: 'utf8' })
    assert.equal(git(['init']).status, 0)
    assert.equal(git(['config', 'user.email', 'test@example.com']).status, 0)
    assert.equal(git(['config', 'user.name', 'Test']).status, 0)
    assert.equal(git(['add', '-A']).status, 0)
    assert.equal(git(['commit', '-m', 'init']).status, 0)

    // 修改 packages/app/index.ts 后，--for-diff 必须命中 owner 与 rejected guard
    write(root, 'packages/app/index.ts', 'export const v = 2\n')
    const diffRes = runProbe(['--root', root, '--for-diff', '--json'], root)
    assert.equal(diffRes.status, 0, diffRes.stderr)
    const payload = JSON.parse(diffRes.stdout) as {
      changedFiles: string[]
      hits: Array<{ file: string; lifecycle: string; matchedPaths: string[] }>
    }
    assert.deepEqual(payload.changedFiles, ['packages/app/index.ts'])
    assert.deepEqual(payload.hits.map(h => h.file), [
      'notes/implemented/architecture/2026-12-26-owner.md',
      'notes/rejected/architecture/2026-12-26-guard.md',
    ])
    assert.deepEqual(payload.hits[0]?.matchedPaths, ['packages/app/index.ts'])

    // 盲审回归（BLOCKER 3 + NIT 7）：非 ASCII 路径不被 quotepath 转义漏掉；--base=<ref> 支持等号；无效 --base 与非 git 目录 fail-closed 退出 2
    write(root, 'docs/中文手册.md', '# v1\n')
    write(
      root,
      'notes/implemented/process/2026-12-26-cn.md',
      '# Agent Note: cn\n\nStatus: implemented\n\n> Owns: `docs/中文手册.md`\n> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\nx\n',
    )
    assert.equal(git(['add', '-A']).status, 0)
    assert.equal(git(['commit', '-m', 'add cn doc']).status, 0)
    write(root, 'docs/中文手册.md', '# v2\n')
    assert.equal(git(['add', 'docs/中文手册.md']).status, 0)
    assert.equal(git(['commit', '-m', 'update cn doc']).status, 0)

    const cnRes = runProbe(['--root', root, '--for-diff', '--base=HEAD~1', '--json'], root)
    assert.equal(cnRes.status, 0, cnRes.stderr)
    const cnPayload = JSON.parse(cnRes.stdout) as { changedFiles: string[]; hits: Array<{ file: string }> }
    assert.deepEqual(cnPayload.changedFiles, ['docs/中文手册.md'])
    assert.deepEqual(cnPayload.hits.map(h => h.file), ['notes/implemented/process/2026-12-26-cn.md'])

    const badBase = runProbe(['--root', root, '--for-diff', '--base', 'refs/does-not-exist-999', '--json'], root)
    assert.equal(badBase.status, 2)
    assert.match(badBase.stderr, /git .* 失败/)

    const nonGit = mkdtempSync(join(tmpdir(), 'notes-for-diff-nongit-'))
    try {
      write(nonGit, 'notes/implemented/process/2026-12-26-x.md', '# Agent Note: x\n\nStatus: implemented\n')
      const nonGitRes = runProbe(['--root', nonGit, '--for-diff', '--json'], nonGit)
      assert.equal(nonGitRes.status, 2)
    } finally {
      rmSync(nonGit, { recursive: true, force: true })
    }

    // 验证 backlog-close 与 notes-archive CLI 对未知旗标与非法日期 fail-closed (exit 2) 且 --help 退出 0
    for (const script of ['tools/repo/backlog-close.ts', 'tools/repo/notes-archive.ts']) {
      const absScript = join(process.cwd(), script)
      const help = spawnSync(process.execPath, ['--import', TSX_LOADER, absScript, '--help'], { cwd: root, encoding: 'utf8' })
      assert.equal(help.status, 0, help.stderr)
      const badFlag = spawnSync(process.execPath, ['--import', TSX_LOADER, absScript, '--unknown-flag'], { cwd: root, encoding: 'utf8' })
      assert.equal(badFlag.status, 2)
    }
    const badDate = spawnSync(
      process.execPath,
      ['--import', TSX_LOADER, join(process.cwd(), 'tools/repo/notes-archive.ts'), '--note', 'notes/implemented/process/2026-12-26-cn.md', '--date', '2026-99-99', '--dry-run'],
      { cwd: root, encoding: 'utf8' },
    )
    assert.equal(badDate.status, 2)

    // 盲审回归（WARNING 5）：相对 --root 路径下 notes-archive 必须成功执行 git mv（暂存区呈 R），不得静默退回 renameSync
    const parentDir = dirname(root)
    const relRoot = root.slice(parentDir.length + 1)
    const relMove = spawnSync(
      process.execPath,
      ['--import', TSX_LOADER, join(process.cwd(), 'tools/repo/notes-archive.ts'), '--root', relRoot, '--note', 'notes/implemented/process/2026-12-26-cn.md', '--date', '2026-12-26', '--no-seal'],
      { cwd: parentDir, encoding: 'utf8' },
    )
    assert.equal(relMove.status, 0, relMove.stderr)
    const st = git(['status', '--short'])
    assert.match(st.stdout, /^RM\s+notes\/implemented\/process\/2026-12-26-cn\.md -> notes\/archived\/process\/2026-12-26-cn\.md/m)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes:for 档内按最近 commit 时间降序（最新排前；同时间按路径 tie-break）', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-for-recency-'))
  try {
    const note = (name: string): string =>
      `# Agent Note: ${name}\n\nStatus: implemented\n\n> Owns: \`docs/contracts/demo.md\`\n`
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\n提到 `packages/app/index.ts`\n'
    write(root, 'packages/app/index.ts', 'export const x = 1\n')
    write(root, 'notes/implemented/feature/2026-11-01-a-old.md', note('a old'))
    const git = (args: readonly string[], env: Record<string, string> = {}) =>
      spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: { ...process.env, ...env } })
    assert.equal(git(['init']).status, 0)
    assert.equal(git(['config', 'user.email', 'test@example.com']).status, 0)
    assert.equal(git(['config', 'user.name', 'Test']).status, 0)
    assert.equal(git(['add', '.']).status, 0)
    assert.equal(git(['commit', '-m', 'old'], { GIT_AUTHOR_DATE: '2026-11-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-01T00:00:00Z' }).status, 0)
    write(root, 'notes/implemented/feature/2026-12-20-z-new.md', note('z new'))
    assert.equal(git(['add', '.']).status, 0)
    assert.equal(git(['commit', '-m', 'new'], { GIT_AUTHOR_DATE: '2026-12-20T00:00:00Z', GIT_COMMITTER_DATE: '2026-12-20T00:00:00Z' }).status, 0)
    const res = runProbe(['--root', root, '--for', 'packages/app/index.ts', '--json'], root)
    assert.equal(res.status, 0, res.stderr)
    const hits = JSON.parse(res.stdout) as NotesForHit[]
    assert.deepEqual(hits.map(h => h.file), [
      'notes/implemented/feature/2026-12-20-z-new.md',
      'notes/implemented/feature/2026-11-01-a-old.md',
    ])
    const textRes = runProbe(['--root', root, '--for', 'packages/app/index.ts'], root)
    assert.equal(textRes.status, 0, textRes.stderr)
    const firstBullet = textRes.stdout.split('\n').find(line => line.includes('· ['))
    assert.ok(firstBullet?.includes('2026-12-20-z-new.md'), `文本模式首条应为最新：${String(firstBullet)}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('notes:for 同 commit 时间按文件路径 tie-break', () => {
  const root = mkdtempSync(join(tmpdir(), 'notes-for-tiebreak-'))
  try {
    const note = (name: string): string =>
      `# Agent Note: ${name}\n\nStatus: implemented\n\n> Owns: \`docs/contracts/demo.md\`\n`
      + '> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\n提到 `packages/app/index.ts`\n'
    write(root, 'packages/app/index.ts', 'export const x = 1\n')
    write(root, 'notes/implemented/feature/2026-12-20-z-new.md', note('z new'))
    write(root, 'notes/implemented/feature/2026-12-20-a-new.md', note('a new'))
    const git = (args: readonly string[]) => spawnSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_DATE: '2026-12-20T00:00:00Z', GIT_COMMITTER_DATE: '2026-12-20T00:00:00Z' },
    })
    assert.equal(git(['init']).status, 0)
    assert.equal(git(['config', 'user.email', 'test@example.com']).status, 0)
    assert.equal(git(['config', 'user.name', 'Test']).status, 0)
    assert.equal(git(['add', '.']).status, 0)
    assert.equal(git(['commit', '-m', 'same-time']).status, 0)
    const res = runProbe(['--root', root, '--for', 'packages/app/index.ts', '--json'], root)
    assert.equal(res.status, 0, res.stderr)
    const hits = JSON.parse(res.stdout) as NotesForHit[]
    assert.deepEqual(hits.map(h => h.file), [
      'notes/implemented/feature/2026-12-20-a-new.md',
      'notes/implemented/feature/2026-12-20-z-new.md',
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
