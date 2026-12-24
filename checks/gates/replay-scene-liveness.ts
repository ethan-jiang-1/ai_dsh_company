// 状态：常驻
// 负例留证 2026-12-25（BUG-1137）：篡改 replay/tool-schemas.expected.json 而不更新 seal.json
//   → `FAIL replay-scene-liveness: …内容哈希与封印不符…`；还原 seal → 绿。（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { replaySealProblems } from '../lib/replay-seal.ts'
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'
import { canonicalSnapshotScenes } from '../../tools/lib/core/repository-layout.ts'
import { convergenceSlices } from '../../tools/lib/company/converge-rules.ts'
import { freshnessProblems, type FixtureHandbookEntry } from '../lib/replay-fixture-freshness.ts'
import { parseReplayFixtureName, verifyReplayFixtureVersion } from '../lib/replay-logic.ts'
import { missingSnapshotIndexRows, SNAPSHOT_KINDS, type SnapshotSceneRef } from '../lib/snapshot-index.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 重放场景活性、注入面新鲜度、快照索引与体积预算门禁 ──
// （合并 replay-scene-liveness + replay-fixture-freshness + snapshot-index + snapshots-budget）
// 负例留证 2026-10-09 / 2026-11-29：改 version 不匹配 / 篡改 runnable/baseline / 抹去日期 → FAIL replay-scene-liveness。
// 负例留证 2026-10-20 / 2026-11-28 / 2026-11-29：篡改 AGENTS.md 首/末行或 support 泄露手册 → FAIL replay-fixture-freshness。
// 负例留证 2026-12-09（A3）：从 snapshots/README.md 删掉 `visual/company-shell` 行 → FAIL snapshot-index；还原 → 绿。
// 负例留证 2026-10-16：把收敛子预算常量调低到触发线以下 → FAIL snapshots-budget；还原 → 绿。

function checkReplayFixtureFreshness(root: string, scenes: readonly string[], { ok, fail, skip }: GateContext): void {
  const replayRoot = join(root, 'snapshots/replay')
  const handbookPath = join(root, 'packages/company-pack/content/AGENTS.md')
  if (!existsSync(handbookPath)) {
    fail('replay-fixture-freshness', `现行手册缺失：${handbookPath}（注入源唯一家，缺了所有 full 档场景都失判）`)
    return
  }
  const currentHandbook = readFileSync(handbookPath, 'utf8')
  const problems: string[] = []
  let checkedScenes = 0
  let checkedIsolation = 0
  let skippedPresence = 0
  let skippedHeadless = 0
  let checkedInjections = 0

  for (const scene of scenes) {
    const sceneDir = join(replayRoot, scene)
    const ymlPath = join(sceneDir, 'snapshot.yml')
    if (!existsSync(ymlPath)) continue
    const yml = readFileSync(ymlPath, 'utf8')
    const eligible = /^replayEligible:\s*(\S+)\s*$/m.exec(yml)?.[1]
    if (eligible !== 'runnable') continue
    if (/^profile:\s*headless\s*$/m.test(yml)) { skippedHeadless++; continue }
    if (/^replayJudges:\s*presence\s*$/m.test(yml)) { skippedPresence++; continue }
    const agentPreset = /^agentPreset:\s*(\S+)\s*$/m.exec(yml)?.[1]
    const isSupportPreset = agentPreset !== undefined && (COMPANY_SUPPORT_PRESET_IDS as readonly string[]).includes(agentPreset)
    const fixtureDirs = [join(sceneDir, 'replay'), sceneDir]
      .filter(d => existsSync(d) && readdirSync(d).some(n => parseReplayFixtureName(n) !== undefined && /\.v[1-9]\d*\.jsonl$/.test(n)))
    if (fixtureDirs.length === 0) {
      problems.push(`${scene}（runnable+full 但找不到 replay/session*.vN.jsonl——归 replay-scene-liveness 报，此处不重复）`)
      continue
    }
    const fixtureHandbooks: FixtureHandbookEntry[] = []
    for (const dir of fixtureDirs) {
      for (const name of readdirSync(dir).filter(n => parseReplayFixtureName(n) !== undefined && /\.v[1-9]\d*\.jsonl$/.test(n)).sort()) {
        const injections: string[] = []
        for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
          if (line.trim() === '') continue
          try {
            const record = JSON.parse(line) as { type?: unknown; data?: { content?: Array<{ text?: unknown }> } }
            const text = record.type === 'user/message' ? record.data?.content?.[0]?.text : undefined
            if (typeof text === 'string' && text.includes('Instructions from: AGENTS.md')) injections.push(text)
          } catch { /* 坏行归 replay-smoke 的 fixture 校验管 */ }
        }
        if (injections.length > 0) fixtureHandbooks.push({ file: name, injections })
      }
      for (const name of readdirSync(dir).filter(n => /^system-prompt(?:\.\d+)?\.expected\.md$/.test(n)).sort()) {
        const text = readFileSync(join(dir, name), 'utf8')
        if (text.includes('prefer the override for templates/charters/handbook.') || text.includes('# Company handbook')) {
          fixtureHandbooks.push({ file: name, injections: [text] })
        }
      }
    }
    if (isSupportPreset) {
      checkedIsolation++
      if (fixtureHandbooks.length > 0) {
        const leaked = fixtureHandbooks.map(entry => entry.file).join(', ')
        problems.push(`${scene}（support 预设 ${agentPreset} 禁止注入公司手册，却在 ${leaked} 检测到手册注入面）`)
      }
      continue
    }
    checkedScenes++
    checkedInjections += fixtureHandbooks.reduce((n, entry) => n + entry.injections.length, 0)
    problems.push(...freshnessProblems(scene, fixtureHandbooks, currentHandbook))
  }

  if (problems.length > 0) {
    fail(
      'replay-fixture-freshness',
      `runnable+full 场景的注入面与现行手册漂移——改注入源必须同 diff 重跑/重录受影响场景（改动面映射 = tests/README「注入面」行）：${problems.join('；')}`,
    )
  } else if (checkedScenes === 0 && checkedIsolation === 0) {
    skip?.(
      'replay-fixture-freshness',
      `盘上没有需查注入面的 runnable 场景（headless 跳过 ${String(skippedHeadless)} / presence 跳过 ${String(skippedPresence)}）——公司行为回放已移私有仓`,
    )
  } else {
    ok(
      `replay-fixture-freshness ×${String(checkedScenes)} 场景 ${String(checkedInjections)} 处注入面与现行手册一致`
      + `（support 零泄漏 ${String(checkedIsolation)} / presence 跳过 ${String(skippedPresence)} / headless 跳过 ${String(skippedHeadless)}）`,
    )
  }
}

function checkSnapshotIndex(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  const readmePath = join(root, 'snapshots', 'README.md')
  if (!existsSync(readmePath)) {
    fail('snapshot-index', 'snapshots/README.md 不在盘上——场景索引不许消失')
    return
  }
  const scenes: SnapshotSceneRef[] = []
  for (const kind of SNAPSHOT_KINDS) {
    const dir = join(root, 'snapshots', kind)
    if (!existsSync(dir)) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) scenes.push({ kind, name: entry.name })
    }
  }
  const missing = missingSnapshotIndexRows(scenes, readFileSync(readmePath, 'utf8'))
  if (missing.length === 0) {
    ok(`snapshot-index ×${String(scenes.length)}（盘上场景全部在 README 场景表）`)
  } else {
    fail('snapshot-index', `未登记的 snapshots 场景：${missing.join('、')}（新增场景同 diff 补 README 行；清单不许手漏）`)
  }
}

function checkSnapshotsBudget(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  const snapshotsDir = join(root, 'snapshots')
  if (!existsSync(snapshotsDir)) return
  const walkBytes = (dir: string): number => readdirSync(dir, { withFileTypes: true })
    .reduce((sum, d) => {
      const p = join(dir, d.name)
      return sum + (d.isDirectory() ? walkBytes(p) : lstatSync(p).size)
    }, 0)
  const SNAPSHOTS_TOTAL_BUDGET_MB = 2
  const SNAPSHOTS_CONVERGENCE_BUDGET_MB = 1
  const totalBytes = walkBytes(snapshotsDir)
  const convergenceBytes = convergenceSlices({
    scenes: canonicalSnapshotScenes(root),
    bytesOf: walkBytes,
  }).bytes
  const mb = (b: number): string => `${(b / 1024 / 1024).toFixed(1)}M`
  if (totalBytes <= SNAPSHOTS_TOTAL_BUDGET_MB * 1024 * 1024) {
    ok(`snapshots-budget 总量 ${mb(totalBytes)}/${String(SNAPSHOTS_TOTAL_BUDGET_MB)}M`)
  } else {
    fail(
      'snapshots-budget',
      `snapshots 总量 ${mb(totalBytes)} > ${String(SNAPSHOTS_TOTAL_BUDGET_MB)}M——压缩归档（tar.zst）或外置冷存（保 journal-audit 路径契约 / CHARTER 指针 / 备份连续性）`,
    )
  }
  if (convergenceBytes <= SNAPSHOTS_CONVERGENCE_BUDGET_MB * 1024 * 1024) {
    ok(`snapshots-budget 收敛切片 ${mb(convergenceBytes)}/${String(SNAPSHOTS_CONVERGENCE_BUDGET_MB)}M（精确 ${String(convergenceBytes)}B）`)
  } else {
    fail(
      'snapshots-budget',
      `收敛切片（memory-convergence-* + convergence-*）累计 ${mb(convergenceBytes)} > ${String(SNAPSHOTS_CONVERGENCE_BUDGET_MB)}M——收敛切片是唯一无界源（压旧切片或外置）`,
    )
  }
}

export function run(ctx: GateContext): void {
  const { root, ok, fail } = ctx
  const replayRoot = join(root, 'snapshots/replay')
  if (existsSync(replayRoot)) {
    const scenes = readdirSync(replayRoot, { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.isSymbolicLink())
      .map(e => e.name).sort()
    if (scenes.length === 0) {
      // BUG-1174：目录存在但零场景（或全为软链/点前缀）与「目录缺失」一样不得 ok(×0) 假绿。
      fail('replay-scene-liveness', 'snapshots/replay/ 下没有任何可用场景目录（0 场景不得假绿）')
      return
    }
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
    problems.push(...replaySealProblems(root).map(p => `封印核验：${p}`))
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
    checkReplayFixtureFreshness(root, scenes, ctx)
  } else {
    // BUG-1119：snapshots/replay/ 缺失时严禁调用 ok() 假绿，须显式 skip 交给 run-gates EXPECTED_SKIPS 守卫。
    if (ctx.skip !== undefined) {
      ctx.skip('replay-fixture-freshness', 'snapshots/replay/ 不存在')
    } else {
      fail('replay-fixture-freshness', 'snapshots/replay/ 不存在（宿主未提供 skip 回调）')
    }
  }

  checkSnapshotIndex(root, ok, fail)
  checkSnapshotsBudget(root, ok, fail)
}
