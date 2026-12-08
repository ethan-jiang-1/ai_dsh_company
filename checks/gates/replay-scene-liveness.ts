// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseReplayFixtureName, verifyReplayFixtureVersion } from '../lib/replay-logic.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 重放场景活性门禁（replay-scene-liveness，2026-10-09 立）─────────────────────
// 三态（各场景 snapshot.yml 的 `replayEligible:`）：runnable / archived / baseline，
// 并校 `session*.vN.jsonl` 文件名世代号与 header.version 一致 + 「# 资格理由（YYYY-MM-DD）：」行。
// 负例留证 2026-10-09 / 2026-11-29：改 version 不匹配 / 篡改 runnable/baseline / 抹去日期 → 红；还原 → 绿。
export function run({ root, ok, fail }: GateContext): void {
  const replayRoot = join(root, 'snapshots/replay')
  if (!existsSync(replayRoot)) return
  const scenes = readdirSync(replayRoot, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.isSymbolicLink())
    .map(e => e.name).sort()
  const problems: string[] = []
  const tally = { runnable: 0, archived: 0, baseline: 0 }
  for (const scene of scenes) {
    const sceneDir = join(replayRoot, scene)
    const ymlPath = join(sceneDir, 'snapshot.yml')
    if (!existsSync(ymlPath)) { problems.push(`${scene}（缺 snapshot.yml——场景元数据必填）`); continue }
    const yml = readFileSync(ymlPath, 'utf8')
    const m = /^replayEligible:\s*(\S+)\s*$/m.exec(yml)
    if (m === null) { problems.push(`${scene}（缺 replayEligible 字段）`); continue }
    const state = m[1] ?? ''
    if (state !== 'runnable' && state !== 'archived' && state !== 'baseline') {
      problems.push(`${scene}（replayEligible: ${state} 不是三态之一——只认 runnable|archived|baseline）`)
      continue
    }
    if (!/^#\s*资格理由（\d{4}-\d{2}-\d{2}）：/m.test(yml)) {
      problems.push(`${scene}（缺「# 资格理由（YYYY-MM-DD）：」行——资格是判断，判断会过期，无日期就查不出「这条还成立吗」）`)
      continue
    }
    const fixtureEntries = [join(sceneDir, 'replay'), sceneDir].flatMap(d => (
      existsSync(d)
        ? readdirSync(d)
          .filter(n => parseReplayFixtureName(n) !== undefined && /\.v[1-9]\d*\.jsonl$/.test(n))
          .map(n => ({ dir: d, name: n }))
        : []
    ))
    const hasFixture = fixtureEntries.length > 0
    for (const { dir, name } of fixtureEntries) {
      const check = verifyReplayFixtureVersion(name, readFileSync(join(dir, name), 'utf8'))
      if (!check.ok) problems.push(`${scene}（${check.reason}）`)
    }
    const hasPatch = ['replay', ''].some(sub => existsSync(join(sceneDir, sub, 'cordis.snapshot.yml')))
    if (state === 'baseline' && hasFixture) {
      problems.push(`${scene}（有 replay/session*.vN.jsonl 却声明 baseline——能重放却没人知道，静默死资产）`)
    } else if (state !== 'baseline' && !hasFixture) {
      problems.push(`${scene}（声明 ${state} 但盘上没有 replay/session*.vN.jsonl——重放起不来）`)
    } else if (state === 'runnable' && !hasPatch) {
      problems.push(`${scene}（声明 runnable 但缺 replay/cordis.snapshot.yml——replay-smoke 硬要求，缺了直接 exit(2)）`)
    }
    tally[state] += 1
  }
  if (problems.length === 0) {
    ok(
      `replay-scene-liveness ×${String(scenes.length)}（声明↔磁盘与世代号一致；`
      + `runnable ${String(tally.runnable)} / archived ${String(tally.archived)} / baseline ${String(tally.baseline)}）`,
    )
  } else {
    fail(
      'replay-scene-liveness',
      `重放场景声明与磁盘不符或元数据缺字段（三态事实家 = 各场景 snapshot.yml，散文旧记 = snapshots/README.md §快照与 live 盘差异的语义）：${problems.join('；')}`,
    )
  }
}
