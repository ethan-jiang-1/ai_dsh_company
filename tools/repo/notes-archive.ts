#!/usr/bin/env node
// 状态：常驻
// 何时跑：将不再指导新工作的 `notes/implemented/<class>/<file>.md` 归档封存并更新活文档入链时（支持 `--dry-run`）；`pnpm notes:archive`。
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { prepareKnownFlagsArgv, readOptionalFlagValue } from '../drivers/cli-args.ts'
import { moveGitOrRename } from '../drivers/note-archive-git.ts'
import { isCalendarDate } from '../lib/core/calendar-date.ts'
import { repositoryRoot as DEFAULT_ROOT } from '../lib/core/repository-layout.ts'
import { applyNotesArchivePlan, planNotesArchive } from '../lib/repo/notes-archive.ts'

const USAGE = [
  '用法：pnpm notes:archive -- --note notes/implemented/<class>/<file>.md',
  '  [--date YYYY-MM-DD] [--root <仓库根>] [--dry-run] [--no-seal] [--json]',
].join('\n')

const args = prepareKnownFlagsArgv(process.argv.slice(2), USAGE, {
  label: 'notes-archive',
  booleanFlags: ['--dry-run', '--no-seal', '--json'],
  valueFlags: ['--note', '--date', '--root'],
  allowEquals: true,
})

const noteRel = readOptionalFlagValue(args, '--note')
if (noteRel === undefined || noteRel.trim() === '') {
  console.error(`notes-archive: 缺少必填参数 --note\n${USAGE}`)
  process.exit(2)
}
const date = readOptionalFlagValue(args, '--date') ?? new Date().toISOString().slice(0, 10)
if (!isCalendarDate(date)) {
  console.error(`notes-archive: --date 须为合法公历日期 YYYY-MM-DD，收到：${date}`)
  process.exit(2)
}
const root = readOptionalFlagValue(args, '--root') ?? DEFAULT_ROOT
const dryRun = args.includes('--dry-run')
const skipSeal = args.includes('--no-seal')
const asJson = args.includes('--json')

const plan = planNotesArchive(root, { noteRel, date })
applyNotesArchivePlan(root, plan, {
  dryRun,
  moveFn: (fromAbs, toAbs) => { moveGitOrRename(root, fromAbs, toAbs) },
})

let sealed = false
if (!dryRun && !skipSeal) {
  const sealScript = join(DEFAULT_ROOT, 'tools/repo/notes-seal.ts')
  const tsxBin = join(DEFAULT_ROOT, 'node_modules/.bin/tsx')
  const sealRes = spawnSync(tsxBin, [sealScript, '--write'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (sealRes.status !== 0) {
    console.error(`notes-archive: notes-seal --write failed:\n${sealRes.stderr || sealRes.stdout}`)
    process.exit(sealRes.status ?? 1)
  }
  sealed = true
}

if (asJson) {
  console.log(JSON.stringify({
    dryRun,
    fromRel: plan.fromRel,
    toRel: plan.toRel,
    sealed,
    inboundRewrites: plan.inboundWrites.map(w => w.rel),
  }, null, 2))
} else {
  console.log(`notes-archive (${dryRun ? 'dry-run' : 'applied'}): ${plan.fromRel} -> ${plan.toRel}`)
  for (const wr of plan.inboundWrites) console.log(`  rewrite inbound ${wr.rel}`)
  if (sealed) console.log('  sealed notes/archived/manifest.json')
}
