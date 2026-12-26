#!/usr/bin/env node
// 状态：常驻
// 何时跑：结案归档一张活跃 `_backlog/issues/` 或 `_backlog/bugs/` 卡片时（支持 `--dry-run` 预览）；`pnpm backlog:close`。
import { exitOnUnknownFlags, readOptionalFlagValue } from '../drivers/cli-args.ts'
import { moveGitOrRename } from '../drivers/note-archive-git.ts'
import { repositoryRoot as DEFAULT_ROOT } from '../lib/core/repository-layout.ts'
import {
  applyBacklogClosePlan,
  planBacklogClose,
  type CloseOutcome,
} from '../lib/repo/backlog-close.ts'

const USAGE = [
  '用法：pnpm backlog:close -- --card <_backlog/issues/...md | _backlog/bugs/...md>',
  '  [--outcome settled|suspended|fixed] [--review <审查结论>] [--destination <结论/去向>]',
  '  [--date YYYY-MM-DD] [--archive-research] [--root <仓库根>] [--dry-run] [--json]',
].join('\n')

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}
exitOnUnknownFlags(args, {
  label: 'backlog-close',
  booleanFlags: ['--dry-run', '--archive-research', '--json'],
  valueFlags: ['--card', '--outcome', '--review', '--destination', '--date', '--root'],
  allowEquals: true,
})

const cardRel = readOptionalFlagValue(args, '--card')
if (cardRel === undefined || cardRel.trim() === '') {
  console.error(`backlog-close: 缺少必填参数 --card\n${USAGE}`)
  process.exit(2)
}
const rawOutcome = readOptionalFlagValue(args, '--outcome')
if (rawOutcome !== undefined && rawOutcome !== 'settled' && rawOutcome !== 'suspended' && rawOutcome !== 'fixed') {
  console.error(`backlog-close: --outcome 仅支持 settled / suspended / fixed，收到：${rawOutcome}`)
  process.exit(2)
}
const outcome: CloseOutcome | undefined = rawOutcome
const date = readOptionalFlagValue(args, '--date') ?? new Date().toISOString().slice(0, 10)
if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) {
  console.error(`backlog-close: --date 须为 YYYY-MM-DD，收到：${date}`)
  process.exit(2)
}
const root = readOptionalFlagValue(args, '--root') ?? DEFAULT_ROOT
const dryRun = args.includes('--dry-run')
const archiveResearch = args.includes('--archive-research')
const asJson = args.includes('--json')

const plan = planBacklogClose(root, {
  cardRel,
  outcome,
  review: readOptionalFlagValue(args, '--review'),
  destination: readOptionalFlagValue(args, '--destination'),
  date,
  archiveResearch,
})

applyBacklogClosePlan(root, plan, {
  dryRun,
  moveFn: (fromAbs, toAbs) => { moveGitOrRename(root, fromAbs, toAbs) },
})

if (asJson) {
  console.log(JSON.stringify({
    dryRun,
    fromRel: plan.fromRel,
    toRel: plan.toRel,
    outcome: plan.outcome,
    moves: plan.moves,
    writtenFiles: plan.writes.map(w => w.rel),
    orphanResearch: plan.orphanResearch,
    warnings: plan.warnings,
  }, null, 2))
} else {
  console.log(`backlog-close (${dryRun ? 'dry-run' : 'applied'}): ${plan.fromRel} -> ${plan.toRel}`)
  for (const mv of plan.moves) console.log(`  mv ${mv.fromRel} -> ${mv.toRel}`)
  for (const wr of plan.writes) console.log(`  write ${wr.rel}`)
  for (const warn of plan.warnings) console.warn(`  WARN: ${warn}`)
}
