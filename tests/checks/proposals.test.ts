// 状态：常驻
// 何时跑：改 `checks/gates/proposals.ts` 或 proposed/ 的格式后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/proposals.test.ts`
//
// 为什么：proposal-scheduled 只查「验收标准非空」时，「测试通过」也能绿——2026-11-30 把可执行标记
// 升成门禁，这里把红/绿两侧钉住；另覆盖批准标记与「该毕业」两条既有判据，防止改动时静默丢一条。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as gate from '../../checks/gates/proposals.ts'

const LIFECYCLES = ['proposed', 'implemented', 'rejected', 'archived']

function makeTree(): string {
  const root = mkdtempSync(join(tmpdir(), 'proposals-'))
  for (const file of ['notes/README.md', 'notes/AGENTS.md']) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), '# x\n')
  }
  for (const lifecycle of LIFECYCLES) {
    mkdirSync(join(root, 'notes', lifecycle, 'process'), { recursive: true })
    writeFileSync(join(root, 'notes', lifecycle, 'AGENTS.md'), '# x\n')
  }
  return root
}

const note = ({
  status = 'proposed',
  acceptance = '`pnpm test tests/x.spec.ts`',
  approval = '> 批准：用户 2026-12-01',
}: { status?: string; acceptance?: string; approval?: string } = {}): string =>
  `# Agent Note: x\n\nStatus: ${status}\n\n${approval}\n\n## 问题\n\nx\n\n`
  + `## 提案\n\nx\n\n## 备选方案\n\nx\n\n## 验收标准\n\n${acceptance}\n\n## 风险\n\nx\n`

function writeProposal(root: string, text: string): void {
  writeFileSync(join(root, 'notes/proposed/process/2026-12-01-x.md'), text)
}

function messagesOf(root: string): string[] {
  const messages: string[] = []
  gate.run({
    root,
    ok: (line: string) => messages.push(`OK ${line}`),
    fail: (name: string, detail: string) => messages.push(`FAIL ${name}: ${detail}`),
  })
  return messages
}

const withTree = (body: (root: string) => void): void => {
  const root = makeTree()
  try {
    body(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('验收标准写成「测试通过」→ 红（无可执行标记）', () => {
  withTree((root) => {
    writeProposal(root, note({ acceptance: '测试通过即可。' }))
    assert.match(messagesOf(root).join('\n'), /没有可执行标记/)
  })
})

test('验收标准带命令 / Given-When-Then / assert → 绿', () => {
  withTree((root) => {
    writeProposal(root, note({ acceptance: '`node --import tsx/esm checks/gates/proposals.ts`；Given/When/Then；assert.equal' }))
    assert.deepEqual(messagesOf(root).filter(line => line.startsWith('FAIL')), [])
  })
})

test('缺「批准：」→ 红', () => {
  withTree((root) => {
    writeProposal(root, note({ approval: '> 未批准' }))
    assert.match(messagesOf(root).join('\n'), /缺「批准：」标记/)
  })
})

test('proposed/ 里的状态不是 proposed → 该毕业红', () => {
  withTree((root) => {
    writeProposal(root, note({ status: 'implemented' }))
    assert.match(messagesOf(root).join('\n'), /状态已不是 proposed/)
  })
})

test('proposed/ 合法为空 → 绿（在途提案可以为零）', () => {
  withTree((root) => {
    assert.deepEqual(messagesOf(root).filter(line => line.startsWith('FAIL')), [])
  })
})
