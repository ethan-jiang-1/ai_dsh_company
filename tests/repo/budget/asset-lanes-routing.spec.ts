import { describe, expect, it } from 'vitest'
import { planPrePush } from '../../../tools/lib/core/asset-lanes.ts'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildReplaySeal, replaySealProblems } from '../../../checks/lib/replay-seal.ts'

// 覆盖率补测 2026-12-22：tools/dev 入口的属主单测路由（BUG-831 之后的剩余分支）。
describe('pre-push 计划：tools/dev 入口的属主单测路由', () => {
  it('tools/dev/hub-backup.ts 命中 hub-backup 单测并带 typecheck', () => {
    const plan = planPrePush(['tools/dev/hub-backup.ts'])
    expect(plan.steps).toContain('typecheck')
    expect(plan.targetedSpecs).toContain('tests/tools/hub-backup.spec.ts')
  })

  it('tools/dev/window.ts 与 tools/dev/company.ts 命中 dev-instance 单测', () => {
    for (const path of ['tools/dev/window.ts', 'tools/dev/company.ts']) {
      const plan = planPrePush([path])
      expect(plan.steps, path).toContain('typecheck')
      expect(plan.targetedSpecs, path).toContain('tests/tools/dev-instance.spec.ts')
    }
  })
})

describe('BUG-1137 contract data surface and refresh-flag ban', () => {
  // 负例留证 2026-12-24：snapshots/corpora 与 snapshots/replay 改动只触发 verify（docsOnly），且刷新开关无门禁封禁 → BUG-1137 修复前红，修复后绿。
  it('BUG-1137：契约数据（corpora / replay / visual）改动不再落 docsOnly，且触发消费者 spec', async () => {
    const { refreshFlagProblems } = await import('../../../checks/lib/ui-expected.ts').then(m => m).catch(() => ({ refreshFlagProblems: undefined }))
    const cases: Array<[string, string]> = [
      ['snapshots/corpora/company-behavior-cases/cases.json', 'tests/tools/behavior-eval-corpus.spec.ts'],
      ['snapshots/corpora/quality-loop-verifier-calibration/manifest.json', 'tests/tools/verifier-calibration.spec.ts'],
      ['snapshots/replay/company-handbook-smoke/replay/tool-schemas.expected.json', 'tests/session/replay-logic.spec.ts'],
      ['snapshots/visual/company-shell/ui.expected.json', 'tests/ui/ui-expected.spec.ts'],
    ]
    for (const [path, spec] of cases) {
      const plan = planPrePush([path])
      expect(plan.docsOnly, `${path} 不得落 docsOnly`).toBe(false)
      expect(plan.steps, `${path} 必须触发 test:spec`).toContain('test:spec')
      expect(plan.targetedSpecs, `${path} 必须定向到 ${spec}`).toContain(spec)
    }
    // snapshots/README.md 仍允许 docs-only 快速路径
    expect(planPrePush(['snapshots/README.md']).docsOnly).toBe(true)

    expect(typeof refreshFlagProblems).toBe('function')
    if (typeof refreshFlagProblems === 'function') {
      const clean = refreshFlagProblems([
        { rel: 'package.json', text: JSON.stringify({ scripts: { verify: 'tsx checks/run-gates.ts' } }) },
        { rel: '.github/workflows/ci.yml', text: 'run: pnpm verify\n# 散文注释提到 --refresh-expected 不算\n' },
      ])
      expect(clean).toEqual([])
      const dirty = refreshFlagProblems([
        { rel: 'package.json', text: JSON.stringify({ scripts: { bad: 'tsx checks/lanes/ui-scene.entry.ts --refresh-expected' } }) },
        { rel: '.github/workflows/ci.yml', text: 'run: tsx checks/lanes/replay.e2e.ts --refresh\n' },
        { rel: '.githooks/pre-push', text: 'UPDATE_EXPECT=1 pnpm test\n' },
      ])
      expect(dirty.length).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('BUG-1137 replay fixture content seal (blind-review blocker)', () => {
  // 负例留证 2026-12-25：篡改 replay 下 tool-schemas.expected.json 或会话模型回复内容时，pre-push 跑的 verify 必须红 → 修复前红，修复后绿。
  it('F3-B2：篡改 replay 夹具内容（sidecar 或会话 jsonl）触发 seal 判据失败，未篡改时通过', async () => {
    const root = mkdtempSync(join(tmpdir(), 'r8-replay-seal-'))
    try {
      const replayDir = join(root, 'snapshots/replay/scene-a/replay')
      mkdirSync(replayDir, { recursive: true })
      writeFileSync(join(replayDir, 'tool-schemas.expected.json'), JSON.stringify({ initial: [{ name: 'present', description: 'orig' }] }))
      writeFileSync(join(replayDir, 'session.v4.jsonl'), '{"type":"assistant/message","text":"original model reply"}\n')
      writeFileSync(join(root, 'snapshots/replay/seal.json'), JSON.stringify(buildReplaySeal(root)))

      expect(replaySealProblems(root)).toEqual([])

      // 1. 篡改 tool-schemas 描述 → 必须报 seal 不一致
      writeFileSync(join(replayDir, 'tool-schemas.expected.json'), JSON.stringify({ initial: [{ name: 'present', description: 'TAMPERED' }] }))
      expect(replaySealProblems(root).length).toBeGreaterThan(0)

      // 恢复后再篡改会话模型回复正文 → 也必须报
      writeFileSync(join(replayDir, 'tool-schemas.expected.json'), JSON.stringify({ initial: [{ name: 'present', description: 'orig' }] }))
      expect(replaySealProblems(root)).toEqual([])
      writeFileSync(join(replayDir, 'session.v4.jsonl'), '{"type":"assistant/message","text":"TAMPERED_ASSISTANT_REPLY"}\n')
      expect(replaySealProblems(root).length).toBeGreaterThan(0)

      // 2. seal 文件缺失也 fail-closed
      rmSync(join(root, 'snapshots/replay/seal.json'))
      expect(replaySealProblems(root).length).toBeGreaterThan(0)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
