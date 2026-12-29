#!/usr/bin/env node
/**
 * Tier-A fast atomic LLM evaluation runner (R3 Wave 3C).
 * Runs serially (`concurrency=1`) with tight per-probe `wallMs` caps and writes redacted JSON
 * receipts to `runtime/reports/eval/`. Requires explicit invocation (never runs in `pnpm test`).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { evaluateTierAProbe, TIER_A_CASES } from '../lib/eval/tier-a-cases.ts'
import { runIsolatedPresetSession, saveSanitizedEvalFailureTrace } from './sdk-eval-driver.ts'

async function main(): Promise<void> {
  const filterArg = process.argv.find(arg => arg.startsWith('--cases='))?.slice('--cases='.length)
  const wanted = filterArg ? new Set(filterArg.split(',').map(s => s.trim()).filter(Boolean)) : undefined
  const selected = wanted === undefined ? TIER_A_CASES : TIER_A_CASES.filter(c => wanted.has(c.id))
  if (selected.length === 0) throw new Error(`No Tier-A cases matched: ${filterArg ?? ''}`)

  const sourceDshHome = process.env.DSH_HOME
  const results: Array<Record<string, unknown>> = []
  for (const probe of selected) {
    const started = Date.now()
    try {
      const artifacts = await runIsolatedPresetSession({
        root: ROOT,
        caseId: probe.id,
        preset: probe.preset,
        prompt: probe.prompt,
        wallMs: probe.wallMs,
        sourceDshHome,
        seedFiles: { ...probe.seedFiles },
        disableBrowser: true,
        disableWebTools: Boolean(probe.isolateLeadTurn),
        stopOnLeadTurnEnd: Boolean(probe.isolateLeadTurn),
      })
      const writtenFiles: string[] = []
      for (const [rel, afterBuf] of artifacts.afterSnapshot.entries()) {
        const beforeBuf = artifacts.beforeSnapshot.get(rel)
        if (beforeBuf === undefined || !beforeBuf.equals(afterBuf)) writtenFiles.push(rel)
      }
      const toolCalls = artifacts.sessionTree.nodes.flatMap(node =>
        Object.keys(node.toolCallsByName),
      )
      const leadToolCalls = artifacts.leadToolCalls ?? []
      const verdict = evaluateTierAProbe(probe, {
        toolCalls,
        writtenFiles,
        totalToolCalls: artifacts.sessionTree.totals.toolCalls,
        leadToolCalls,
        finalTextTail: artifacts.finalTextTail ?? '',
      })
      let tracePath: string | undefined
      if (!verdict.pass) {
        tracePath = saveSanitizedEvalFailureTrace({
          root: ROOT,
          traceArtifactDir: undefined,
          caseId: probe.id,
          preset: probe.preset,
          trialIndex: 0,
          model: process.env.DSH_MODEL ?? 'deepseek-chat',
          provider: 'deepseek-official',
          wallMs: probe.wallMs,
          error: `tier-a-fail: ${verdict.reasons.join('; ')}`,
          sessionTree: artifacts.sessionTree,
          afterFiles: [...artifacts.afterSnapshot.keys()],
          finalText: artifacts.finalText,
          leadRecords: artifacts.leadRecords,
          childEntries: artifacts.childEntries,
        })
      }
      const row = {
        id: probe.id,
        preset: probe.preset,
        pass: verdict.pass,
        reasons: verdict.reasons,
        elapsedMs: Date.now() - started,
        steps: artifacts.sessionTree.totals.steps,
        toolCalls: artifacts.sessionTree.totals.toolCalls,
        leadToolCalls,
        subagentsStarted: artifacts.subagentsStarted ?? [],
        finalTextTail: artifacts.finalTextTail ?? '',
        toolErrors: artifacts.sessionTree.totals.toolErrors,
        inTok: artifacts.sessionTree.totals.inTok,
        outTok: artifacts.sessionTree.totals.outTok,
        writtenFiles,
        ...(tracePath === undefined ? {} : { tracePath }),
      }
      results.push(row)
      console.log(JSON.stringify(row))
    } catch (error: unknown) {
      const row = {
        id: probe.id,
        preset: probe.preset,
        pass: false,
        elapsedMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      }
      results.push(row)
      console.log(JSON.stringify(row))
    }
  }

  const outDir = join(ROOT, 'runtime/reports/eval')
  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outPath = join(outDir, `tier-a-${stamp}.json`)
  writeFileSync(outPath, `${JSON.stringify({ schemaVersion: 1, ranAt: new Date().toISOString(), results }, null, 2)}\n`)
  console.log(`Saved Tier-A report: ${outPath}`)
  if (results.some(r => r.pass !== true)) process.exitCode = 1
}

void main()
