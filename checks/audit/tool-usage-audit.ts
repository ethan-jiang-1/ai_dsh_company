#!/usr/bin/env node
// 状态：常驻
// 只读审计各角色预设「声明工具数 vs 会话真实调用频次 vs 零调用候选工具」，并核校 `@deepseek-ai/dsh-guard`
// （`repeat-tool-reminder` / `timeout-policy`）在 base 与 company preset 的挂载与超时边界；keyless、只读。
// 何时跑：增删 preset 工具行、调整 `tool-diet.ts` 白/黑名单，或版本迭代检视 50+ 工具面膨胀时。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { requireDevHome } from '../../tools/lib/core/runtime-home.ts'
import { zstdText } from '../../tools/drivers/zstd.mjs'
import {
  auditDeclaredVsObservedTools,
  auditDshLoopGuards,
  collectToolUsageByPreset,
  formatToolUsageMarkdown,
  loadReplayDeclaredToolsByPreset,
} from '../../tools/lib/session/tool-usage-audit.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    '用法：',
    '  tsx checks/audit/tool-usage-audit.ts [--json] [--markdown]',
    '  tsx checks/audit/tool-usage-audit.ts --self-test [--json]',
  ].join('\n'))
  process.exit(0)
}

const KNOWN_FLAGS = new Set(['--json', '--markdown', '--self-test'])
for (const token of args) {
  if (!KNOWN_FLAGS.has(token)) {
    console.error(`tool-usage-audit: unknown flag ${token}`)
    process.exit(2)
  }
}

const jsonFlag = args.includes('--json')
const mdFlag = args.includes('--markdown')
const selfTest = args.includes('--self-test')

if (selfTest) {
  const usage = collectToolUsageByPreset({
    sessionRecordSets: [[
      { type: 'session', version: 4, id: 's-cfo', agentPreset: 'cfo' },
      { type: 'tool/call', data: { name: 'read' } },
      { type: 'tool/call', data: { name: 'request_signoff' } },
    ]],
  })
  const comparison = auditDeclaredVsObservedTools({
    declaredByPreset: {
      cfo: { schemaBytes: 1200, toolNames: ['read', 'request_signoff', 'cordis_inspect_list', 'write'] },
    },
    usageByPreset: usage.byPreset,
  })
  const guards = auditDshLoopGuards(ROOT)
  if (comparison.cfo === undefined
    || !comparison.cfo.safePruneCandidates.includes('cordis_inspect_list')
    || comparison.cfo.safePruneCandidates.includes('write')) {
    console.error('tool-usage-audit --self-test FAIL: dependency protection or zero-call candidate mismatch')
    process.exit(1)
  }
  if (!guards.ok) {
    console.error(`tool-usage-audit --self-test FAIL: loop guards unhealthy: ${guards.issues.join('; ')}`)
    process.exit(1)
  }
  const out = { ok: true, selfTest: true, comparison, guards }
  console.log(jsonFlag
    ? JSON.stringify(out, null, 2)
    : `tool-usage-audit --self-test PASS (presetsChecked=${String(guards.presetsChecked.length)}, `
      + `repeatThresholds=${JSON.stringify(guards.baseGuards.repeatToolReminderThresholds)})`)
  process.exit(0)
}

const sessionDirs = [join(ROOT, 'snapshots', 'replay')]
const devHome = requireDevHome(ROOT)
if (existsSync(join(devHome, 'sessions'))) sessionDirs.unshift(join(devHome, 'sessions'))

const usage = collectToolUsageByPreset({ sessionDirs, readZstd: zstdText })
const declaredByPreset = loadReplayDeclaredToolsByPreset(ROOT)
const comparison = auditDeclaredVsObservedTools({ declaredByPreset, usageByPreset: usage.byPreset })
const guards = auditDshLoopGuards(ROOT)

if (jsonFlag) {
  console.log(JSON.stringify({ usage, declaredByPreset, comparison, guards }, null, 2))
} else if (mdFlag) {
  process.stdout.write(formatToolUsageMarkdown(comparison))
} else {
  console.log(
    `tool-usage-audit: scannedFiles=${String(usage.scannedFiles)} `
    + `parsedSessions=${String(usage.parsedSessions)} loopGuardsOk=${String(guards.ok)}`,
  )
  console.log(
    `  DSH base guards: repeat-tool-reminder=${JSON.stringify(guards.baseGuards.repeatToolReminderThresholds)} `
    + `timeout-policy=${String(guards.baseGuards.timeoutPolicyPresent)}`,
  )
  if (!guards.ok) console.log(`  Guard issues: ${guards.issues.join('; ')}`)
  process.stdout.write(formatToolUsageMarkdown(comparison))
}

if (!guards.ok) process.exit(1)
