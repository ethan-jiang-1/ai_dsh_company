// 状态：常驻
// 何时跑：改全仓入口（AGENTS.md / docs/{README,AGENTS}.md / _backlog/AGENTS.md / notes/AGENTS.md）或仓根 .rgignore 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/adr-lookup-consistency.test.ts`
//
// 证明什么：全仓核心入口持续携带一致的 ADR 找法（合同挂链 + `pnpm notes:for` + `notes/rejected/` + `.rgignore` 屏蔽 `/notes/archived/`），
//   原集中决策台账已彻底退役不在盘上（one home per fact），且核心活跃 Note 不再仅靠 `_backlog/issues/README.md` 归档摘要墙存活。
// 不证明什么：不判文档散文措辞质量或某篇 Note 语义本身是否正确（归人工与 P5 语义审）。
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { collectCurrentDocs, noteLinks } from '../../tools/lib/session/notes-audit.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const RETIRED_LEDGER_REL = ['docs', 'decisions.md'].join('/')

/** 核心入口必须同时在场的 ADR 找法指针（缺任一条即漂移）。 */
const ENTRY_REQUIREMENTS = [
  { file: '.rgignore', needles: ['/^\\/notes\\/archived\\/$/m'] },
  { file: 'AGENTS.md', needles: ['pnpm notes:for', 'notes/rejected/', '.rgignore'] },
  { file: 'docs/README.md', needles: ['pnpm notes:for', 'notes/rejected/', '.rgignore'] },
  { file: 'docs/AGENTS.md', needles: ['notes/rejected/', 'implemented/', '手写集中决策台账'] },
  { file: '_backlog/AGENTS.md', needles: ['pnpm notes:for', 'notes/rejected/', '.rgignore'] },
  { file: 'notes/AGENTS.md', needles: ['pnpm notes:for', 'notes/rejected/', '.rgignore', '复活'] },
]

function checkAdrLookupConsistency(root: string): string[] {
  const problems: string[] = []
  if (existsSync(join(root, RETIRED_LEDGER_REL))) {
    problems.push(`${RETIRED_LEDGER_REL} 已退役，不得重新引入手写集中决策台账（回归 DSH one home per fact）`)
  }
  for (const req of ENTRY_REQUIREMENTS) {
    const abs = join(root, req.file)
    let text: string
    try {
      text = readFileSync(abs, 'utf8')
    } catch {
      problems.push(`${req.file} 缺失`)
      continue
    }
    for (const needle of req.needles) {
      if (needle.startsWith('/') && needle.endsWith('/m')) {
        const re = new RegExp(needle.slice(1, -2), 'm')
        if (!re.test(text)) problems.push(`${req.file} 缺匹配规则 ${needle}`)
      } else if (!text.includes(needle)) {
        problems.push(`${req.file} 缺 ADR 找法指针「${needle}」`)
      }
    }
  }
  return problems
}

test('真仓基线：全部核心入口均携带一致的 ADR 找法、notes/rejected/ 与 notes:for 指针，且集中决策台账已彻底退役', () => {
  const problems = checkAdrLookupConsistency(REPO_ROOT)
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('真仓基线：原先唯靠 _backlog/issues/README.md 吊命的 5 篇核心 Note 在去除该摘要墙后仍由真实 collectCurrentDocs 存活', () => {
  // 复写门禁唯一真源 collectCurrentDocs（零影子文件清单），显式剔除 _backlog/issues/README.md 验证真正脱敏。
  const linked = new Set<string>()
  for (const doc of collectCurrentDocs(REPO_ROOT)) {
    if (doc.file === '_backlog/issues/README.md') continue
    const targets = noteLinks(doc.file, doc.text) as readonly string[]
    for (const target of targets) linked.add(target)
  }
  const formerlyFragile = [
    'notes/implemented/architecture/2026-11-23-fuzz-bounded-differential-guards.md',
    'notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md',
    'notes/implemented/process/2026-11-14-notes-tree-and-carrier-gates.md',
    'notes/implemented/testing/2026-11-13-test-asset-naming.md',
    'notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md',
  ]
  for (const target of formerlyFragile) {
    assert.ok(linked.has(target), `${target} 未在去除 _backlog/issues/README.md 后的 collectCurrentDocs 中获入链`)
  }
})

test('负例反证：删去任一核心入口指针、.rgignore 规则或回潮建回集中决策台账 → 必红；还原 → 绿', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'adr-lookup-neg-'))
  try {
    for (const req of ENTRY_REQUIREMENTS) {
      const dest = join(tmp, req.file)
      mkdirSync(dirname(dest), { recursive: true })
      cpSync(join(REPO_ROOT, req.file), dest)
    }
    assert.deepEqual(checkAdrLookupConsistency(tmp), [])

    // 回潮重新创建集中决策台账 → 必红
    const revivedLedger = join(tmp, RETIRED_LEDGER_REL)
    writeFileSync(revivedLedger, '# 决策台账\n')
    assert.ok(checkAdrLookupConsistency(tmp).some(p => p.includes('已退役')))
    rmSync(revivedLedger)

    // 破坏 AGENTS.md 删去 notes:for
    const agentsPath = join(tmp, 'AGENTS.md')
    const origAgents = readFileSync(agentsPath, 'utf8')
    writeFileSync(agentsPath, origAgents.replaceAll('pnpm notes:for', 'pnpm noop'))
    assert.ok(checkAdrLookupConsistency(tmp).some(p => p.includes('AGENTS.md') && p.includes('pnpm notes:for')))
    writeFileSync(agentsPath, origAgents)

    // 破坏 docs/README.md 删去 notes/rejected/
    const readmePath = join(tmp, 'docs/README.md')
    const origReadme = readFileSync(readmePath, 'utf8')
    writeFileSync(readmePath, origReadme.replaceAll('notes/rejected/', 'notes/none/'))
    assert.ok(checkAdrLookupConsistency(tmp).some(p => p.includes('docs/README.md') && p.includes('notes/rejected/')))
    writeFileSync(readmePath, origReadme)

    // 破坏 .rgignore 删去 /notes/archived/
    const rgPath = join(tmp, '.rgignore')
    const origRg = readFileSync(rgPath, 'utf8')
    writeFileSync(rgPath, '# empty\n')
    assert.ok(checkAdrLookupConsistency(tmp).some(p => p.includes('.rgignore')))
    writeFileSync(rgPath, origRg)

    assert.deepEqual(checkAdrLookupConsistency(tmp), [])
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
