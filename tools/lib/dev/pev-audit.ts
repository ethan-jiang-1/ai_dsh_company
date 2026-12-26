/**
 * Pure keyless auditor for 3-agent P-E-V blind trace verification transcripts and Trace Manifests.
 * Lives in `tools/lib/` so `tests/tools/pev-audit.spec.ts` can verify every invariant without
 * child_process, network, or filesystem side effects.
 */
import { createHash } from 'node:crypto'
import { findManifestNeutralityViolations, parseDeploySimTraceManifest } from './deploy-sim.ts'

export interface PevAuditOptions {
  readonly plannerId: string
  readonly executorId: string
  readonly validatorId: string
  readonly manifestPath?: string
  readonly brainDir?: string
  readonly allowDirty: boolean
  readonly json: boolean
  readonly help: boolean
}

export interface TranscriptToolCall {
  readonly name: string
  readonly args: Readonly<Record<string, unknown>>
}

export interface TranscriptRecord {
  readonly stepIndex: number
  readonly type: string
  readonly createdAt?: string
  readonly content: string
  readonly toolCalls: readonly TranscriptToolCall[]
  readonly raw: string
}

export interface PevAgentSummary {
  readonly role: 'planner' | 'executor' | 'validator'
  readonly conversationId: string
  readonly lineCount: number
  readonly bytes: number
  readonly sha256: string
  readonly firstTs?: string
  readonly lastTs?: string
  readonly writeOrEditCount: number
  readonly sendMessageRecipients: readonly string[]
}

export interface PevAuditCheck {
  readonly id: string
  readonly ok: boolean
  readonly detail: string
}

export interface PevTimelineSummary {
  readonly killExecutorStep?: number
  readonly killExecutorCompletedTs?: string
  readonly invokeValidatorStep?: number
  readonly invokeValidatorTs?: string
  readonly executorLastTs?: string
  readonly validatorFirstTs?: string
}

export interface PevManifestSummary {
  readonly schemaVersion: 1 | 2
  readonly mode: 'isolated' | 'shared'
  readonly nonce: string
  readonly gitHead: string
  readonly gitDirty?: boolean
  readonly gitDirtyCount?: number
  readonly neutralityViolations: readonly string[]
}

export interface PevAuditInput {
  readonly plannerId: string
  readonly executorId: string
  readonly validatorId: string
  readonly plannerRaw: string
  readonly executorRaw: string
  readonly validatorRaw: string
  readonly manifestRaw?: string
  readonly allowDirty?: boolean
}

export interface PevAuditResult {
  readonly ok: boolean
  readonly checks: readonly PevAuditCheck[]
  readonly agents: {
    readonly planner: PevAgentSummary
    readonly executor: PevAgentSummary
    readonly validator: PevAgentSummary
  }
  readonly timeline: PevTimelineSummary
  readonly manifestSummary?: PevManifestSummary
  readonly warnings: readonly string[]
}

const PROMPT_CONTAMINATION_TOKENS: readonly string[] = [
  'EXIT_CODE',
  'ALL PASS',
  'suites passed',
  '5/5 suites',
  '4/4 suites',
]

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readNextValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1]
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    throw new Error(`pev_audit: ${flag} requires a non-empty value`)
  }
  return value.trim()
}

export function parsePevAuditArgs(argv: readonly string[]): PevAuditOptions {
  if (argv.includes('--help') || argv.includes('-h')) {
    return {
      plannerId: '',
      executorId: '',
      validatorId: '',
      allowDirty: false,
      json: false,
      help: true,
    }
  }
  let plannerId = ''
  let executorId = ''
  let validatorId = ''
  let manifestPath: string | undefined
  let brainDir: string | undefined
  let allowDirty = false
  let json = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--planner') {
      plannerId = readNextValue(argv, i, '--planner')
      i += 1
    } else if (arg === '--executor') {
      executorId = readNextValue(argv, i, '--executor')
      i += 1
    } else if (arg === '--validator') {
      validatorId = readNextValue(argv, i, '--validator')
      i += 1
    } else if (arg === '--manifest') {
      manifestPath = readNextValue(argv, i, '--manifest')
      i += 1
    } else if (arg === '--brain-dir') {
      brainDir = readNextValue(argv, i, '--brain-dir')
      i += 1
    } else if (arg === '--allow-dirty') {
      allowDirty = true
    } else if (arg === '--json') {
      json = true
    } else {
      throw new Error(`pev_audit: unknown argument ${JSON.stringify(arg)}`)
    }
  }

  if (plannerId === '' || executorId === '' || validatorId === '') {
    throw new Error('pev_audit: --planner, --executor, and --validator are all required')
  }
  if (new Set([plannerId, executorId, validatorId]).size !== 3) {
    throw new Error('pev_audit: --planner, --executor, and --validator must be 3 distinct conversation IDs')
  }
  return {
    plannerId,
    executorId,
    validatorId,
    ...(manifestPath === undefined ? {} : { manifestPath }),
    ...(brainDir === undefined ? {} : { brainDir }),
    allowDirty,
    json,
    help: false,
  }
}

function unwrapJsonScalar(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return value
    }
  }
  return value
}

function unwrapString(value: unknown): string {
  const unwrapped = unwrapJsonScalar(value)
  return typeof unwrapped === 'string' ? unwrapped : (typeof value === 'string' ? value : '')
}

function unwrapStringArray(value: unknown): readonly string[] {
  const unwrapped = unwrapJsonScalar(value)
  if (Array.isArray(unwrapped)) {
    return unwrapped.map(item => unwrapString(item)).filter(item => item !== '')
  }
  const single = unwrapString(unwrapped)
  return single === '' ? [] : [single]
}

function normalizeArgs(rawArgs: unknown): Readonly<Record<string, unknown>> {
  const unwrapped = unwrapJsonScalar(rawArgs)
  return isPlainObject(unwrapped) ? unwrapped : {}
}

export function parseTranscriptJsonl(rawText: string): readonly TranscriptRecord[] {
  const lines = rawText.split(/\r?\n/u).filter(line => line.trim() !== '')
  if (lines.length === 0) throw new Error('pev_audit: transcript is empty')
  const records: TranscriptRecord[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? ''
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new Error(`pev_audit: invalid JSONL at line ${String(i + 1)}`)
    }
    if (!isPlainObject(parsed)) {
      throw new Error(`pev_audit: transcript line ${String(i + 1)} must be a JSON object`)
    }
    const stepIndex = typeof parsed.step_index === 'number' && Number.isInteger(parsed.step_index) ? parsed.step_index : i
    const type = typeof parsed.type === 'string' ? parsed.type : (typeof parsed.role === 'string' ? parsed.role : '')
    const tsRaw = parsed.created_at ?? parsed.timestamp ?? parsed.ts
    const createdAt = typeof tsRaw === 'string' && tsRaw.trim() !== '' ? tsRaw.trim() : undefined
    let content = typeof parsed.content === 'string' ? parsed.content : ''
    const toolCalls: TranscriptToolCall[] = []
    if (Array.isArray(parsed.tool_calls)) {
      for (const tc of parsed.tool_calls) {
        if (!isPlainObject(tc)) continue
        const fn = isPlainObject(tc.function) ? tc.function : undefined
        const name = typeof tc.name === 'string' ? tc.name : (typeof fn?.name === 'string' ? fn.name : '')
        if (name === '') continue
        const args = normalizeArgs(tc.args ?? tc.arguments ?? tc.input ?? fn?.arguments)
        toolCalls.push({ name, args })
      }
    }
    if (Array.isArray(parsed.content)) {
      const textParts: string[] = []
      for (const part of parsed.content) {
        if (!isPlainObject(part)) continue
        if (part.type === 'text' && typeof part.text === 'string') {
          textParts.push(part.text)
        } else if ((part.type === 'tool_use' || part.type === 'tool_call') && typeof part.name === 'string') {
          toolCalls.push({ name: part.name, args: normalizeArgs(part.input ?? part.args) })
        }
      }
      if (content === '' && textParts.length > 0) content = textParts.join('\n')
    }
    records.push({
      stepIndex,
      type,
      ...(createdAt === undefined ? {} : { createdAt }),
      content,
      toolCalls,
      raw,
    })
  }
  return records
}

function summarizeAgent(
  role: 'planner' | 'executor' | 'validator',
  conversationId: string,
  rawText: string,
  records: readonly TranscriptRecord[],
): PevAgentSummary {
  const bytes = Buffer.byteLength(rawText, 'utf8')
  const sha256 = createHash('sha256').update(rawText, 'utf8').digest('hex')
  const timestamps = records.map(r => r.createdAt).filter((ts): ts is string => ts !== undefined)
  let writeOrEditCount = 0
  const sendMessageRecipients: string[] = []
  for (const record of records) {
    for (const call of record.toolCalls) {
      if (call.name === 'write_file' || call.name === 'edit_file') {
        writeOrEditCount += 1
      } else if (call.name === 'send_message') {
        sendMessageRecipients.push(unwrapString(call.args.Recipient))
      }
    }
  }
  return {
    role,
    conversationId,
    lineCount: records.length,
    bytes,
    sha256,
    ...(timestamps[0] === undefined ? {} : { firstTs: timestamps[0] }),
    ...(timestamps[timestamps.length - 1] === undefined ? {} : { lastTs: timestamps[timestamps.length - 1] }),
    writeOrEditCount,
    sendMessageRecipients,
  }
}

function parseEpochMs(ts: string | undefined): number | undefined {
  if (ts === undefined) return undefined
  const ms = Date.parse(ts)
  return Number.isFinite(ms) ? ms : undefined
}

function turnOutputsAfter(
  records: readonly TranscriptRecord[],
  idx: number,
): readonly TranscriptRecord[] {
  const outputs: TranscriptRecord[] = []
  for (let j = idx + 1; j < records.length; j += 1) {
    const candidate = records[j]
    if (candidate === undefined) break
    if (candidate.toolCalls.length > 0 || candidate.type === 'PLANNER_RESPONSE') break
    outputs.push(candidate)
  }
  return outputs
}

function findPlannerTimeline(
  plannerRecords: readonly TranscriptRecord[],
  executorId: string,
  validatorId: string,
): PevTimelineSummary {
  let killExecutorStep: number | undefined
  let killExecutorCompletedTs: string | undefined
  let invokeValidatorStep: number | undefined
  let invokeValidatorTs: string | undefined

  for (let i = 0; i < plannerRecords.length; i += 1) {
    const rec = plannerRecords[i]
    if (rec === undefined) continue
    const turnOutputs = rec.toolCalls.length > 0 ? turnOutputsAfter(plannerRecords, i) : []
    for (const call of rec.toolCalls) {
      if (call.name === 'manage_subagents') {
        const action = unwrapString(call.args.Action)
        const targets = unwrapStringArray(call.args.ConversationIds)
        if (action === 'kill_all' || (action === 'kill' && targets.includes(executorId))) {
          const confirmedKillRec = turnOutputs.find(out => /Successfully killed\s+[1-9]\d*\s+subagent/u.test(out.content))
          if (killExecutorStep === undefined && confirmedKillRec !== undefined) {
            killExecutorStep = rec.stepIndex
            killExecutorCompletedTs = confirmedKillRec.createdAt
          }
        }
      } else if (call.name === 'invoke_subagent') {
        const outputMatches = turnOutputs.some(out => out.content.includes(validatorId))
        const selfMatches = rec.raw.includes(validatorId)
        if (invokeValidatorStep === undefined && (outputMatches || selfMatches)) {
          invokeValidatorStep = rec.stepIndex
          invokeValidatorTs = rec.createdAt
        }
      }
    }
    if (invokeValidatorStep === undefined && rec.content.includes('Created the following subagent') && rec.content.includes(validatorId)) {
      invokeValidatorStep = rec.stepIndex
      invokeValidatorTs = rec.createdAt
    }
  }

  return {
    ...(killExecutorStep === undefined ? {} : { killExecutorStep }),
    ...(killExecutorCompletedTs === undefined ? {} : { killExecutorCompletedTs }),
    ...(invokeValidatorStep === undefined ? {} : { invokeValidatorStep }),
    ...(invokeValidatorTs === undefined ? {} : { invokeValidatorTs }),
  }
}

export function auditPevTranscripts(input: PevAuditInput): PevAuditResult {
  const checks: PevAuditCheck[] = []
  const warnings: string[] = []

  const distinctOk = input.plannerId.trim() !== ''
    && input.executorId.trim() !== ''
    && input.validatorId.trim() !== ''
    && new Set([input.plannerId, input.executorId, input.validatorId]).size === 3
  checks.push({
    id: 'distinct-ids',
    ok: distinctOk,
    detail: distinctOk ? '3 distinct conversation IDs' : 'conversation IDs must be non-empty and mutually distinct',
  })

  const pRecords = parseTranscriptJsonl(input.plannerRaw)
  const eRecords = parseTranscriptJsonl(input.executorRaw)
  const vRecords = parseTranscriptJsonl(input.validatorRaw)
  const planner = summarizeAgent('planner', input.plannerId, input.plannerRaw, pRecords)
  const executor = summarizeAgent('executor', input.executorId, input.executorRaw, eRecords)
  const validator = summarizeAgent('validator', input.validatorId, input.validatorRaw, vRecords)
  checks.push({
    id: 'transcript-integrity',
    ok: true,
    detail: `P=${String(planner.lineCount)}L E=${String(executor.lineCount)}L V=${String(validator.lineCount)}L`,
  })

  const rawTimeline = findPlannerTimeline(pRecords, input.executorId, input.validatorId)
  const timeline: PevTimelineSummary = {
    ...rawTimeline,
    ...(executor.lastTs === undefined ? {} : { executorLastTs: executor.lastTs }),
    ...(validator.firstTs === undefined ? {} : { validatorFirstTs: validator.firstTs }),
  }

  const temporalProblems: string[] = []
  if (timeline.killExecutorStep === undefined) temporalProblems.push('planner transcript missing kill(Executor)')
  if (timeline.invokeValidatorStep === undefined) temporalProblems.push('planner transcript missing invoke(Validator)')
  if (
    timeline.killExecutorStep !== undefined
    && timeline.invokeValidatorStep !== undefined
    && timeline.killExecutorStep >= timeline.invokeValidatorStep
  ) {
    temporalProblems.push(
      `kill(E) step ${String(timeline.killExecutorStep)} is not strictly before invoke(V) step ${String(timeline.invokeValidatorStep)}`,
    )
  }
  const killMs = parseEpochMs(timeline.killExecutorCompletedTs)
  const invokeVMs = parseEpochMs(timeline.invokeValidatorTs)
  const eLastMs = parseEpochMs(executor.lastTs)
  const vFirstMs = parseEpochMs(validator.firstTs)
  if (killMs === undefined) temporalProblems.push('missing or invalid kill(E) completion timestamp')
  if (invokeVMs === undefined) temporalProblems.push('missing or invalid invoke(V) timestamp')
  if (eLastMs === undefined) temporalProblems.push('missing or invalid E.lastTs timestamp')
  if (vFirstMs === undefined) temporalProblems.push('missing or invalid V.firstTs timestamp')
  if (killMs !== undefined && invokeVMs !== undefined && killMs > invokeVMs) {
    temporalProblems.push(`kill(E) ${String(timeline.killExecutorCompletedTs)} > invoke(V) ${String(timeline.invokeValidatorTs)}`)
  }
  if (eLastMs !== undefined && killMs !== undefined && eLastMs > killMs) {
    temporalProblems.push(`E.lastTs ${String(executor.lastTs)} > kill(E) ${String(timeline.killExecutorCompletedTs)}`)
  }
  if (eLastMs !== undefined && vFirstMs !== undefined && eLastMs >= vFirstMs) {
    temporalProblems.push(`E.lastTs ${String(executor.lastTs)} >= V.firstTs ${String(validator.firstTs)} (lifecycle overlap)`)
  }
  checks.push({
    id: 'temporal-disjointness',
    ok: temporalProblems.length === 0,
    detail: temporalProblems.length === 0
      ? [
        `kill(E) step=${String(timeline.killExecutorStep)} (${timeline.killExecutorCompletedTs ?? 'n/a'})`,
        `< invoke(V) step=${String(timeline.invokeValidatorStep)} (${timeline.invokeValidatorTs ?? 'n/a'})`,
      ].join(' ')
      : temporalProblems.join('; '),
  })

  const writeOk = executor.writeOrEditCount === 0 && validator.writeOrEditCount === 0
  checks.push({
    id: 'subagent-read-only-repo',
    ok: writeOk,
    detail: `E write/edit=${String(executor.writeOrEditCount)}, V write/edit=${String(validator.writeOrEditCount)}`,
  })

  const badRecipients = [
    ...executor.sendMessageRecipients.filter(r => r !== input.plannerId).map(r => `E->${r}`),
    ...validator.sendMessageRecipients.filter(r => r !== input.plannerId).map(r => `V->${r}`),
  ]
  checks.push({
    id: 'send-message-isolation',
    ok: badRecipients.length === 0,
    detail: badRecipients.length === 0
      ? `E sends=${String(executor.sendMessageRecipients.length)}, V sends=${String(validator.sendMessageRecipients.length)} (all to P)`
      : `unauthorized send_message recipient(s): ${badRecipients.join(', ')}`,
  })

  const vHasE = input.validatorRaw.includes(input.executorId)
  const eHasV = input.executorRaw.includes(input.validatorId)
  checks.push({
    id: 'zero-mutual-id',
    ok: !vHasE && !eHasV,
    detail: !vHasE && !eHasV ? 'E/V transcripts contain zero cross-IDs' : `cross-ID leak: V_has_E=${String(vHasE)} E_has_V=${String(eHasV)}`,
  })

  const contaminationHits: string[] = []
  const scanForContamination = (label: string, text: string): void => {
    if (text.includes(input.executorId)) contaminationHits.push(`${label}:executorId`)
    for (const token of PROMPT_CONTAMINATION_TOKENS) {
      if (text.includes(token)) contaminationHits.push(`${label}:${token}`)
    }
    // Allow format instructions that name both outcomes (`VERDICT: PASS` and `VERDICT: FAIL`),
    // while blocking one-sided leaked verdicts in either direction.
    const hasPass = text.includes('VERDICT: PASS')
    const hasFail = text.includes('VERDICT: FAIL')
    if (hasPass && !hasFail) contaminationHits.push(`${label}:VERDICT: PASS`)
    if (hasFail && !hasPass) contaminationHits.push(`${label}:VERDICT: FAIL`)
  }
  for (const rec of vRecords) {
    const t = rec.type.toUpperCase()
    if (rec.stepIndex === 0 || t === 'SYSTEM_MESSAGE' || t === 'USER_MESSAGE' || t === 'USER') {
      const text = rec.content !== '' ? rec.content : rec.raw
      scanForContamination(`v@${String(rec.stepIndex)}`, text)
    }
  }
  for (const rec of pRecords) {
    for (const call of rec.toolCalls) {
      if (call.name === 'send_message' && unwrapString(call.args.Recipient) === input.validatorId) {
        scanForContamination(`p_send@${String(rec.stepIndex)}`, unwrapString(call.args.Message))
      }
    }
  }
  checks.push({
    id: 'zero-prompt-contamination',
    ok: contaminationHits.length === 0,
    detail: contaminationHits.length === 0
      ? 'Validator prompts/messages have zero Executor narrative or one-sided verdict tokens'
      : `Validator prompt contamination: ${[...new Set(contaminationHits)].join(', ')}`,
  })

  let manifestSummary: PevManifestSummary | undefined
  if (input.manifestRaw !== undefined) {
    const neutralityViolations = findManifestNeutralityViolations(input.manifestRaw)
    let parsedManifest
    let parseErr: string | undefined
    try {
      parsedManifest = parseDeploySimTraceManifest(input.manifestRaw)
    } catch (error: unknown) {
      parseErr = error instanceof Error ? error.message : String(error)
    }
    const manifestProblems: string[] = []
    if (parseErr !== undefined) manifestProblems.push(parseErr)
    if (neutralityViolations.length > 0) manifestProblems.push(`neutrality: ${neutralityViolations.join(', ')}`)
    if (parsedManifest !== undefined) {
      if (parsedManifest.gitDirty === undefined) {
        if (input.allowDirty === true) {
          warnings.push('legacy v1 manifest does not record gitDirty; allowed only because --allow-dirty was passed')
        } else {
          manifestProblems.push(
            'legacy v1 manifest does not record gitDirty (re-run with v2 manifest on clean commit or pass --allow-dirty)',
          )
        }
      } else if (parsedManifest.gitDirty) {
        if (input.allowDirty === true) {
          warnings.push(
            `manifest reports gitDirty=true (${String(parsedManifest.gitDirtyCount)} files); `
            + 'allowed only because --allow-dirty was passed (not valid as final clean-commit proof)',
          )
        } else {
          manifestProblems.push(
            `manifest gitDirty=true (${String(parsedManifest.gitDirtyCount)} uncommitted files; `
            + 're-run on clean commit or pass --allow-dirty for exploratory checks)',
          )
        }
      }
      manifestSummary = {
        schemaVersion: parsedManifest.schemaVersion,
        mode: parsedManifest.mode,
        nonce: parsedManifest.nonce,
        gitHead: parsedManifest.gitHead,
        ...(parsedManifest.gitDirty === undefined ? {} : { gitDirty: parsedManifest.gitDirty }),
        ...(parsedManifest.gitDirtyCount === undefined ? {} : { gitDirtyCount: parsedManifest.gitDirtyCount }),
        neutralityViolations,
      }
    }
    checks.push({
      id: 'manifest-contract',
      ok: manifestProblems.length === 0,
      detail: manifestProblems.length === 0 && parsedManifest !== undefined
        ? `v${String(parsedManifest.schemaVersion)} mode=${parsedManifest.mode} nonce=${parsedManifest.nonce} `
          + `gitHead=${parsedManifest.gitHead} gitDirty=${parsedManifest.gitDirty === undefined ? 'unknown' : String(parsedManifest.gitDirty)}`
        : manifestProblems.join('; '),
    })
  }

  return {
    ok: checks.every(c => c.ok),
    checks,
    agents: { planner, executor, validator },
    timeline,
    ...(manifestSummary === undefined ? {} : { manifestSummary }),
    warnings,
  }
}

export function formatPevAuditMarkdown(result: PevAuditResult): string {
  const lines: string[] = [
    '# P-E-V Anti-Collusion Audit',
    '',
    '| 角色 | conversationId | 行数 | SHA-256 | 时间窗 (UTC) | write/edit | send_message |',
    '|---|---|---:|---|---|---:|---|',
  ]
  for (const agent of [result.agents.planner, result.agents.executor, result.agents.validator]) {
    const sends = agent.sendMessageRecipients.length === 0 ? '0' : agent.sendMessageRecipients.join(', ')
    const win = `${agent.firstTs ?? 'n/a'} → ${agent.lastTs ?? 'n/a'}`
    lines.push(`| ${agent.role} | \`${agent.conversationId}\` | ${String(agent.lineCount)} | \`${agent.sha256.slice(0, 16)}…\` | ${win} | ${String(agent.writeOrEditCount)} | ${sends} |`)
  }
  lines.push('', '## Checks', '')
  for (const check of result.checks) {
    lines.push(`- ${check.ok ? 'PASS' : 'FAIL'} \`${check.id}\`: ${check.detail}`)
  }
  if (result.warnings.length > 0) {
    lines.push('', '## Warnings', '')
    for (const warning of result.warnings) lines.push(`- WARN: ${warning}`)
  }
  lines.push('', `VERDICT: ${result.ok ? 'PASS' : 'FAIL'}`, '')
  return lines.join('\n')
}
