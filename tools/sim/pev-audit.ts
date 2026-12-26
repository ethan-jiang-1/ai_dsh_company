#!/usr/bin/env node
// 状态：常驻（P-E-V 三方防串通与 Trace Manifest 机械审计器，纯只读）
// 何时跑：每次 P-E-V 三代理盲验结束后机械核对三份 transcript.jsonl 与 Manifest；不进 pnpm test 与 pre-push。
/**
 * Read-only mechanical auditor for Planner-Executor-Validator (P-E-V) blind trace runs.
 * Verifies 3 distinct conversation IDs, transcript integrity/hashes, kill(E) < invoke(V)
 * temporal disjointness, zero subagent repo edits, send_message isolation, zero cross-ID
 * or prompt narrative leakage, and (with --manifest) neutrality + clean gitDirty anchor.
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { auditPevTranscripts, formatPevAuditMarkdown, parsePevAuditArgs } from '../lib/dev/pev-audit.ts'

const USAGE = [
  '用法：pnpm exec tsx tools/sim/pev-audit.ts --planner <id> --executor <id> --validator <id> [--manifest <file>] [--brain-dir <dir>] [--allow-dirty] [--json]',
  '',
  '选项：',
  '  --planner <id>       Planner 会话 conversationId',
  '  --executor <id>      Executor 会话 conversationId',
  '  --validator <id>     Validator 会话 conversationId',
  '  --manifest <file>    可选：校验 Trace Manifest 中立性与 gitDirty 洁净锚点',
  '  --brain-dir <dir>    可选：transcript 根目录（默认 ~/.gemini/antigravity-cli/brain）',
  '  --allow-dirty        仅限未提交开发期演练：允许 manifest.gitDirty=true 并打印 WARN（不可作终提交洁净证据）',
  '  --json               输出机器可读 JSON 结果',
].join('\n')

const SAFE_CONVERSATION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/u

function readTranscript(brainDir: string, id: string, role: string): string {
  if (!SAFE_CONVERSATION_ID_RE.test(id)) {
    throw new Error(`pev_audit: invalid ${role} conversationId ${JSON.stringify(id)}`)
  }
  const file = join(brainDir, id, '.system_generated', 'logs', 'transcript.jsonl')
  if (!existsSync(file)) {
    throw new Error(`pev_audit: missing ${role} transcript at ${file}`)
  }
  return readFileSync(file, 'utf8')
}

function main(): void {
  const options = parsePevAuditArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  const brainDir = options.brainDir ?? join(homedir(), '.gemini', 'antigravity-cli', 'brain')
  const plannerRaw = readTranscript(brainDir, options.plannerId, 'planner')
  const executorRaw = readTranscript(brainDir, options.executorId, 'executor')
  const validatorRaw = readTranscript(brainDir, options.validatorId, 'validator')

  let manifestRaw: string | undefined
  if (options.manifestPath !== undefined) {
    const absManifest = resolve(ROOT, options.manifestPath)
    if (!existsSync(absManifest)) {
      throw new Error(`pev_audit: missing manifest file ${options.manifestPath}`)
    }
    manifestRaw = readFileSync(absManifest, 'utf8')
  }

  const result = auditPevTranscripts({
    plannerId: options.plannerId,
    executorId: options.executorId,
    validatorId: options.validatorId,
    plannerRaw,
    executorRaw,
    validatorRaw,
    ...(manifestRaw === undefined ? {} : { manifestRaw }),
    allowDirty: options.allowDirty,
  })
  if (options.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    process.stdout.write(formatPevAuditMarkdown(result))
  }
  if (!result.ok) process.exit(1)
}

try {
  main()
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
