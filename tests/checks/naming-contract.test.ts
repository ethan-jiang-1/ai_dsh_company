// 状态：常驻
// 何时跑：改 naming-contract 判据后；`pnpm test:checks`。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { run } from '../../checks/gates/naming-contract.ts'

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'naming-contract-'))
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), body)
  }
  for (const dir of ['checks/lanes', 'checks/audit', 'checks/gates', 'tests/checks', 'probes']) {
    mkdirSync(join(root, dir), { recursive: true })
  }
  return root
}

function gate(root: string): string {
  const problems: string[] = []
  run({ root, ok: () => {}, fail: (_name: string, detail: string) => problems.push(detail) })
  return problems.join('；')
}

test('合法后缀（含 .ts）+ 合法名 → 无问题', () => {
  const root = fixture({
    'checks/lanes/alpha.e2e.mjs': '',
    'checks/lanes/alpha-ts.e2e.ts': '',
    'checks/lanes/beta.entry.mjs': '',
    'checks/lanes/gamma-lane.ts': '',
    'checks/audit/delta-audit.ts': '',
    'checks/gates/alpha.ts': '',
    'tests/checks/eps.test.ts': '',
    'probes/team/zeta-probe.ts': '',
    'probes/team/fix/index.ts': '',
  })
  try { assert.equal(gate(root), '') } finally { rmSync(root, { recursive: true, force: true }) }
})

test('tests/checks 非 .test.ts（含遗留 .test.mjs / 散 .mjs）→ 红', () => {
  const root = fixture({
    'tests/checks/legacy.test.mjs': '',
    'tests/checks/helper.ts': '',
  })
  try {
    const problems = gate(root)
    assert.match(problems, /legacy\.test\.mjs → 期望 \.test\.ts/)
    assert.match(problems, /helper\.ts → 期望 \.test\.ts/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('lane 后缀不是 e2e/entry/-lane → 红', () => {
  const root = fixture({ 'checks/lanes/bad-smoke.mjs': '' })
  try { assert.match(gate(root), /bad-smoke\.mjs → 期望 \.e2e\.\{mjs,ts\}/) } finally { rmSync(root, { recursive: true, force: true }) }
})

test('probe 后缀不是 -probe → 红；audit 后缀不是 audit/check/eval/ratchet → 红', () => {
  const root = fixture({ 'probes/team/bad-e2e.mjs': '', 'checks/audit/bad.mjs': '' })
  try {
    const problems = gate(root)
    assert.match(problems, /bad-e2e\.mjs → 期望 -probe\.\{mjs,ts\}/)
    assert.match(problems, /bad\.mjs → 期望 -\(audit\|check\|eval\|ratchet\)\.\{mjs,ts\}/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('禁用词 token → 红', () => {
  const root = fixture({ 'checks/lanes/golden-thing.e2e.mjs': '' })
  try { assert.match(gate(root), /文件名含禁用词 golden/) } finally { rmSync(root, { recursive: true, force: true }) }
})

test('零新增 .mjs/.js 闭集守卫：未登记新增 .mjs 红、陈旧条目红、重复条目红、对齐绿', () => {
  const rootClean = fixture({
    'checks/lanes/ok.e2e.mjs': '',
    'probes/team/ok-probe.ts': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({
      permanent: [],
      transitional: ['checks/lanes/ok.e2e.mjs'],
    }),
  })
  try {
    assert.equal(gate(rootClean), '')
  } finally { rmSync(rootClean, { recursive: true, force: true }) }

  const rootExtraAndStale = fixture({
    'checks/lanes/ok.e2e.mjs': '',
    'tools/repo/extra.mjs': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({
      permanent: ['tools/dev/hooks-install.mjs'],
      transitional: ['checks/lanes/ok.e2e.mjs', 'checks/lanes/ok.e2e.mjs'],
    }),
  })
  try {
    const problems = gate(rootExtraAndStale)
    assert.match(problems, /tools\/repo\/extra\.mjs → 禁止新增未登记 \.mjs\/\.js/)
    assert.match(problems, /陈旧条目 tools\/dev\/hooks-install\.mjs/)
    assert.match(problems, /重复登记 checks\/lanes\/ok\.e2e\.mjs/)
  } finally { rmSync(rootExtraAndStale, { recursive: true, force: true }) }
})

test('过渡清零负例：transitional 为空时，checks/tools/probes/tests/packages 下任何未登记 .mjs/.js 均触发拦截', () => {
  const closedRoot = fixture({
    'checks/lanes/stray.e2e.mjs': '',
    'tools/repo/stray.mjs': '',
    'probes/analyze/stray-probe.mjs': '',
    'tests/tools/stray.spec.mjs': '',
    'packages/company-pack/stray.js': '',
    'tools/dev/hooks-install.mjs': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({
      permanent: ['tools/dev/hooks-install.mjs'],
      transitional: [],
    }),
  })
  try {
    const problems = gate(closedRoot)
    assert.match(problems, /checks\/lanes\/stray\.e2e\.mjs → 禁止新增未登记 \.mjs\/\.js/)
    assert.match(problems, /tools\/repo\/stray\.mjs → 禁止新增未登记 \.mjs\/\.js/)
    assert.match(problems, /probes\/analyze\/stray-probe\.mjs → 禁止新增未登记 \.mjs\/\.js/)
    assert.match(problems, /tests\/tools\/stray\.spec\.mjs → 禁止新增未登记 \.mjs\/\.js/)
    assert.match(problems, /packages\/company-pack\/stray\.js → 禁止新增未登记 \.mjs\/\.js/)
    assert.doesNotMatch(problems, /tools\/dev\/hooks-install\.mjs/)
  } finally { rmSync(closedRoot, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：js-mjs-allowlist.json 豁免元数据（reason + expiresAt/reviewBy + approver）缺失或过期即红。
test('2026-12-24：js-mjs-allowlist metadata 缺审批人/过期/陈旧键判红，合法 metadata 判绿', () => {
  const rootBad = fixture({
    'tools/dev/hooks-install.mjs': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({
      permanent: ['tools/dev/hooks-install.mjs'],
      transitional: [],
      metadata: {
        'tools/dev/hooks-install.mjs': {
          reason: 'pure node hook',
          expiresAt: 'permanent',
          reviewBy: '2026-01-01',
          approver: '',
        },
        'tools/dev/ghost.mjs': {
          reason: 'stale entry',
          expiresAt: '2027-06-30',
          approver: 'maintainer',
        },
      },
    }),
  })
  try {
    const problems = gate(rootBad)
    assert.match(problems, /缺少 approver/)
    assert.match(problems, /已过复审日 reviewBy=2026-01-01/)
    assert.match(problems, /陈旧 metadata 条目 tools\/dev\/ghost\.mjs/)
  } finally { rmSync(rootBad, { recursive: true, force: true }) }

  const rootGood = fixture({
    'tools/dev/hooks-install.mjs': '',
    'checks/gates/lib/js-mjs-allowlist.json': JSON.stringify({
      permanent: ['tools/dev/hooks-install.mjs'],
      transitional: [],
      metadata: {
        'tools/dev/hooks-install.mjs': {
          reason: 'pure node prepare hook',
          expiresAt: 'permanent',
          reviewBy: '2027-06-30',
          approver: 'maintainer',
        },
      },
    }),
  })
  try {
    assert.equal(gate(rootGood), '')
  } finally { rmSync(rootGood, { recursive: true, force: true }) }
})
