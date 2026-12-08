// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'
import { freshnessProblems, type FixtureHandbookEntry } from '../lib/replay-fixture-freshness.ts'
import { parseReplayFixtureName } from '../lib/replay-logic.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 重放注入面新鲜度门禁（replay-fixture-freshness，2026-10-20 立）────────────────
// 为什么：手册（packages/company-pack/content/AGENTS.md，唯一家）是**会话注入内容**——
// 纯 docs 提交改它 = 改回放输入，本门做静态比对，不跑进程、秒级。
// 负例留证 2026-10-20 / 2026-11-28 / 2026-11-29：篡改 AGENTS.md 首/末行或 support 泄露手册 → FAIL；还原 → PASS。
export function run({ root, ok, fail, skip }: GateContext): void {
  const replayRoot = join(root, 'snapshots/replay')
  const handbookPath = join(root, 'packages/company-pack/content/AGENTS.md')
  if (!existsSync(replayRoot)) { ok('replay-fixture-freshness（无 replay 场景，跳过）'); return }
  if (!existsSync(handbookPath)) { fail('replay-fixture-freshness', `现行手册缺失：${handbookPath}（注入源唯一家，缺了所有 full 档场景都失判）`); return }
  const currentHandbook = readFileSync(handbookPath, 'utf8')

  const scenes = readdirSync(replayRoot, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.isSymbolicLink())
    .map(e => e.name).sort()
  const problems: string[] = []
  let checkedScenes = 0
  let checkedIsolation = 0
  let skippedPresence = 0
  let skippedHeadless = 0
  let checkedInjections = 0
  for (const scene of scenes) {
    const sceneDir = join(replayRoot, scene)
    const ymlPath = join(sceneDir, 'snapshot.yml')
    if (!existsSync(ymlPath)) continue // 元数据缺失归 replay-scene-liveness 报，本门不重复管
    const yml = readFileSync(ymlPath, 'utf8')
    const eligible = /^replayEligible:\s*(\S+)\s*$/m.exec(yml)?.[1]
    if (eligible !== 'runnable') continue // archived/baseline 的新鲜度无意义（不作为回归门）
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
