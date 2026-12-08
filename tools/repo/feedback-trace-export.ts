#!/usr/bin/env node
// 状态：常驻
// 从 DSH 会话持久层（message-feedback 与 /feedback 命令）提取负向 Trace 并做 fail-closed 脱敏导出。
// 默认 dry-run；传入 --write 后写入脱敏草稿目录（默认 runtime/reports/feedback-drafts，不进产品仓真实客户数据）。
// 何时跑：人工试用公司角色点踩或留 /feedback 后需沉淀脱敏回归题时。
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { zstdText } from '../drivers/zstd.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { requireDevHome } from '../lib/core/runtime-home.ts'
import { scanSessionFeedbackDrafts, writeFeedbackCaseDrafts } from '../lib/eval/feedback-trace.ts'

const args = process.argv.slice(2)
const USAGE = '用法：\n'
  + '  pnpm exec tsx tools/repo/feedback-trace-export.ts [--home <dir>] [--session <slug/id|id>] '
  + '[--out <dir>] [--include-positive] [--write] [--json]'

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}

function readArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  if (idx === -1) return undefined
  const val = args[idx + 1]
  if (typeof val !== 'string' || val === '' || val.startsWith('--')) {
    throw new RangeError(`${flag} 需要非空参数值`)
  }
  return val
}

const explicitHome = readArg('--home')
const envHome = process.env.DSH_HOME
const dshHome = explicitHome !== undefined
  ? resolve(explicitHome)
  : (envHome !== undefined && envHome !== '' ? requireDevHome('feedback-trace-export') : join(ROOT, 'runtime/harness-home'))
const sessionFilter = readArg('--session')
const outDir = resolve(readArg('--out') ?? join(ROOT, 'runtime/reports/feedback-drafts'))
const includePositive = args.includes('--include-positive')
const write = args.includes('--write')
const jsonOut = args.includes('--json')

const decodeFile = (absPath: string): string => (absPath.endsWith('.zstd') ? zstdText(absPath) : readFileSync(absPath, 'utf8'))

const result = existsSync(dshHome)
  ? scanSessionFeedbackDrafts({ dshHome, sessionFilter, includePositive, decodeFile })
  : { scannedSessions: 0, matchedSessions: 0, drafts: [] }

const writtenDirs = write && result.drafts.length > 0
  ? writeFeedbackCaseDrafts({ outDir, drafts: result.drafts })
  : []

if (jsonOut) {
  console.log(JSON.stringify({
    dryRun: !write,
    dshHomeSpecified: Boolean(explicitHome),
    scannedSessions: result.scannedSessions,
    matchedSessions: result.matchedSessions,
    draftIds: result.drafts.map(d => d.caseId),
    writtenCount: writtenDirs.length,
  }, null, 2))
} else {
  console.log(
    `feedback-trace-export (${write ? 'WRITE' : 'DRY-RUN'}): `
    + `scanned=${String(result.scannedSessions)}, matched=${String(result.matchedSessions)}`,
  )
  for (const draft of result.drafts) {
    console.log(`  - ${draft.caseId} [${draft.caseJson.preset}] signals=${String(draft.caseJson.feedbackSignals.length)}`)
  }
  if (write && writtenDirs.length > 0) {
    console.log(`wrote ${String(writtenDirs.length)} sanitized draft directory(ies) under ${outDir}`)
  } else if (!write && result.drafts.length > 0) {
    console.log('dry-run only; re-run with --write to materialize sanitized drafts.')
  }
}
