// 状态：常驻
// 何时跑：改 `checks/gates/notes-supersession.ts` 或 `tools/lib/session/notes-audit.ts` 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/notes-supersession.test.ts`
//
// 为什么：notes-supersession 同源守住「取代回链」与「活跃 implemented Note 不得零入链沦为孤儿」，
//   在隔离临时树中把两条拒绝分支与豁免分支全部钉住，判据漂移立刻红。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as gate from '../../checks/gates/notes-supersession.ts'

const write = (root: string, rel: string, text: string): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

const withTempRoot = (fn: (root: string) => void): void => {
  const root = mkdtempSync(join(tmpdir(), 'notes-supersession-'))
  try {
    fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('空 implemented 树 fail-closed 报错', () => {
  withTempRoot((root) => {
    const { checked, problems } = gate.notesSupersessionProblems(root)
    assert.equal(checked, 0)
    assert.ok(problems.some(p => p.includes('跑空就是假绿')))
  })
})

test('R4-W1：零入链 implemented Note 转为观察计数不阻断（解除 docs/ 强塞窒息）；archived 仍不计入活区入链', () => {
  withTempRoot((root) => {
    const rel = 'notes/implemented/process/2026-12-03-demo.md'
    write(root, rel, '# Agent Note: demo\n\nStatus: implemented\n\n## 问题\n\nx\n')
    const observed = gate.notesSupersessionProblems(root)
    assert.deepEqual(observed.problems, [])
    assert.equal(observed.orphanImplementedCount, 1)

    // 仅由 archived Note 链接仍算零活区入链（观察计数保持 1）
    write(
      root,
      'notes/archived/process/2026-11-01-old.md',
      '# Agent Note: old\n\nStatus: implemented\nArchived: 2026-11-01\n\nSee [demo](../../implemented/process/2026-12-03-demo.md)\n',
    )
    const stillObserved = gate.notesSupersessionProblems(root)
    assert.deepEqual(stillObserved.problems, [])
    assert.equal(stillObserved.orphanImplementedCount, 1)

    // 从 docs/ 活文档入链 → 观察计数归零
    write(root, 'docs/guide.md', '# Guide\n\n[demo](../notes/implemented/process/2026-12-03-demo.md)\n')
    const linked = gate.notesSupersessionProblems(root)
    assert.deepEqual(linked.problems, [])
    assert.equal(linked.orphanImplementedCount, 0)
  })
})

test('取代行缺反向引用判红，补回文件名转绿；archived 目标豁免回链', () => {
  withTempRoot((root) => {
    write(root, 'notes/implemented/process/2026-12-01-old.md', '# Agent Note: old\n\nStatus: implemented\n\n## 问题\n\nold\n')
    write(
      root,
      'notes/implemented/process/2026-12-03-new.md',
      '# Agent Note: new\n\nStatus: implemented\n\n取代 [old](./2026-12-01-old.md)\n',
    )
    write(root, 'notes/archived/process/2026-10-01-frozen.md', '# Agent Note: frozen\n\nStatus: implemented\nArchived: 2026-10-01\n')
    write(
      root,
      'notes/implemented/process/2026-12-02-keep.md',
      '# Agent Note: keep\n\nStatus: implemented\n\n取代 [frozen](../../archived/process/2026-10-01-frozen.md)\n',
    )
    write(
      root,
      'docs/index.md',
      '[new](../notes/implemented/process/2026-12-03-new.md)\n[keep](../notes/implemented/process/2026-12-02-keep.md)\n',
    )

    const red = gate.notesSupersessionProblems(root)
    assert.ok(red.problems.some(p => p.includes('2026-12-03-new.md:5') && p.includes('2026-12-03-new')), JSON.stringify(red))

    // 补上回链文件名后两项均转绿（frozen 在 archived 已豁免）
    write(root, 'notes/implemented/process/2026-12-01-old.md', '# Agent Note: old\n\nStatus: implemented\n\n被 2026-12-03-new 取代\n')
    const messages: string[] = []
    gate.run({
      root,
      ok: (m: string) => messages.push(`OK ${m}`),
      fail: (k: string, m: string) => messages.push(`FAIL ${k}: ${m}`),
    })
    assert.equal(messages.length, 1)
    assert.match(messages[0] ?? '', /^OK notes-supersession ×3/)
    assert.match(messages[0] ?? '', /rejected ×0/)
  })
})

test('活跃 rejected Note 必须有活 docs/ 入链（自身/其它 Note/_backlog/根文档均不算）', () => {
  withTempRoot((root) => {
    write(root, 'notes/implemented/process/2026-12-01-impl.md', '# Agent Note: impl\n\nStatus: implemented\n\n## 问题\n\nx\n')
    write(root, 'docs/index.md', '# idx\n\n[impl](../notes/implemented/process/2026-12-01-impl.md)\n')

    // 0 篇 rejected 不假红
    const zero = gate.notesSupersessionProblems(root)
    assert.deepEqual(zero.problems, [])
    assert.equal(zero.rejectedChecked, 0)

    // 放 1 篇 rejected，仅自链 + 另一篇 Note + _backlog + AGENTS.md 入链 → 仍红
    const rej = 'notes/rejected/architecture/2026-12-04-bad-idea.md'
    write(root, rej, '# Agent Note: bad\n\nStatus: rejected — nope\n\n[self](./2026-12-04-bad-idea.md)\n')
    write(
      root,
      'notes/implemented/process/2026-12-01-impl.md',
      '# Agent Note: impl\n\nStatus: implemented\n\n[bad](../../rejected/architecture/2026-12-04-bad-idea.md)\n',
    )
    write(
      root,
      '_backlog/issues/2026-12-04-card.md',
      '# card\n\n[bad](../../notes/rejected/architecture/2026-12-04-bad-idea.md)\n',
    )
    write(root, 'AGENTS.md', '# AGENTS\n\n[bad](./notes/rejected/architecture/2026-12-04-bad-idea.md)\n')
    const red = gate.notesSupersessionProblems(root)
    assert.equal(red.rejectedChecked, 1)
    assert.ok(red.problems.some(p => p.includes('孤儿 rejected Note') && p.includes(rej)), JSON.stringify(red))

    // 挂入活 docs/ 合同页 → 转绿，且印出 rejected ×1
    write(root, 'docs/contracts/demo.md', '# demo\n\n[bad](../../notes/rejected/architecture/2026-12-04-bad-idea.md)\n')
    const green = gate.notesSupersessionProblems(root)
    assert.deepEqual(green.problems, [])
    const messages: string[] = []
    gate.run({
      root,
      ok: (m: string) => messages.push(`OK ${m}`),
      fail: (k: string, m: string) => messages.push(`FAIL ${k}: ${m}`),
    })
    assert.equal(messages.length, 1)
    assert.match(messages[0] ?? '', /rejected ×1/)
  })
})

test('rejected Note 链接 implemented Note 不替 implemented 减观察计数', () => {
  withTempRoot((root) => {
    write(root, 'notes/implemented/process/2026-12-01-lonely.md', '# Agent Note: lonely\n\nStatus: implemented\n\n## 问题\n\nx\n')
    write(
      root,
      'notes/rejected/process/2026-12-04-rej.md',
      '# Agent Note: rej\n\nStatus: rejected — nope\n\n[lonely](../../implemented/process/2026-12-01-lonely.md)\n',
    )
    write(root, 'docs/contracts/demo.md', '# demo\n\n[rej](../../notes/rejected/process/2026-12-04-rej.md)\n')
    const res = gate.notesSupersessionProblems(root)
    assert.deepEqual(res.problems, [])
    assert.equal(res.orphanImplementedCount, 1)
  })
})
