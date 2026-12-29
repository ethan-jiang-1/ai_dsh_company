/**
 * Pure failure/timeout trace extraction and secret redaction for isolated SDK eval trials.
 * Lives in `tools/lib/eval/` so keyless unit specs (`tests/tools/`) can test it without
 * importing `tools/drivers/` (`tests/repo/structure/layering.spec.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { redactTokenUrls, type ChildSessionEntry, type SessionTreeSummary } from '../session/session-diagnose.ts'

export interface RawTraceRecord extends Record<string, unknown> {
  readonly type?: unknown
  readonly id?: unknown
  readonly seq?: unknown
  readonly parentSession?: unknown
  readonly origin?: unknown
  readonly agentPreset?: unknown
}

const SECRET_SNIPPET_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._-]{8,})\b/g

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeTraceText(raw: unknown, maxLen = 200): string {
  const str = typeof raw === 'string'
    ? raw
    : (raw === undefined || raw === null
      ? ''
      : (() => { try { return JSON.stringify(raw) } catch { return '<unserializable>' } })())
  return redactTokenUrls(str).replace(SECRET_SNIPPET_RE, '<redacted>').slice(0, maxLen)
}

export interface FailureTraceEvent {
  readonly sessionId: string
  readonly isLead: boolean
  readonly seq: number
  readonly type: string
  readonly toolName?: string
  readonly ok?: boolean
  readonly argSummary?: string
  readonly errorSnippet?: string
}

function summarizeRecordArgs(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined
  let obj: unknown = raw
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw) } catch { return sanitizeTraceText(raw, 160) }
  }
  if (!isRecord(obj)) return sanitizeTraceText(raw, 160)
  const parts: string[] = []
  for (const key of ['file_path', 'path', 'slug', 'name', 'command', 'skill', 'query', 'pattern', 'productType', 'type']) {
    if (obj[key] !== undefined) parts.push(`${key}=${sanitizeTraceText(obj[key], 80)}`)
  }
  if (parts.length === 0) return sanitizeTraceText(Object.keys(obj).join(','), 120)
  return sanitizeTraceText(parts.join(' '), 220)
}

export function extractFailureTraceEvents(
  leadRecords: readonly RawTraceRecord[],
  childEntries: readonly ChildSessionEntry[],
): FailureTraceEvent[] {
  const events: FailureTraceEvent[] = []
  const collect = (sessionId: string, isLead: boolean, records: readonly RawTraceRecord[]) => {
    records.forEach((rec, index) => {
      const type = typeof rec.type === 'string' ? rec.type : ''
      if (
        type !== 'tool/call'
        && type !== 'tool/result'
        && type !== 'turn/end'
        && type !== 'error'
        && type !== 'subagent/spawn'
        && !type.startsWith('tool-workflow/')
      ) {
        return
      }
      const data = isRecord(rec.data) ? rec.data : rec
      const seq = typeof rec.seq === 'number' ? rec.seq : index
      if (type === 'tool/call') {
        const argSummary = summarizeRecordArgs(data.arguments)
        events.push({
          sessionId,
          isLead,
          seq,
          type,
          ...(typeof data.name === 'string' ? { toolName: data.name } : {}),
          ...(argSummary === undefined ? {} : { argSummary }),
        })
        return
      }
      if (type === 'tool/result') {
        const msg = isRecord(data.message) ? data.message : data
        const isError = msg.isError === true || data.isError === true
        const content = msg.content ?? data.content
        const errorSnippet = isError ? sanitizeTraceText(content, 240) : undefined
        events.push({
          sessionId,
          isLead,
          seq,
          type,
          ok: !isError,
          ...(errorSnippet === undefined ? {} : { errorSnippet }),
        })
        return
      }
      const snippet = sanitizeTraceText(data.stopReason ?? data.error ?? data.message ?? data.reason ?? data.name, 200)
      events.push({
        sessionId,
        isLead,
        seq,
        type,
        ...(snippet === '' ? {} : { errorSnippet: snippet }),
      })
    })
  }
  collect('lead', true, leadRecords)
  for (const child of childEntries) {
    collect(child.id ?? 'child', false, child.records as readonly RawTraceRecord[])
  }
  return events
}

export interface FailureTracePayload {
  readonly schemaVersion: 1
  readonly capturedAt: string
  readonly caseId: string
  readonly preset: string
  readonly trialIndex: number
  readonly model: string
  readonly provider: string
  readonly wallMs: number
  readonly error: string
  readonly closeError?: string
  readonly totals: SessionTreeSummary['totals']
  readonly nodes: readonly {
    readonly id: string
    readonly depth: number
    readonly steps: number
    readonly toolCalls: number
  }[]
  readonly afterFiles: readonly string[]
  readonly finalTextTail: string
  readonly events: readonly FailureTraceEvent[]
}

export function writeFailureTraceArtifact(input: {
  readonly traceDir: string
  readonly caseId: string
  readonly preset: string
  readonly trialIndex: number
  readonly model: string
  readonly provider: string
  readonly wallMs: number
  readonly error: string
  readonly closeError?: string
  readonly sessionTree: SessionTreeSummary
  readonly afterFiles: readonly string[]
  readonly finalText: string
  readonly leadRecords: readonly RawTraceRecord[]
  readonly childEntries: readonly ChildSessionEntry[]
}): string {
  mkdirSync(input.traceDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safeCase = input.caseId.replace(/[^A-Za-z0-9._-]+/g, '_')
  const outPath = join(input.traceDir, `${stamp}-${safeCase}-t${String(input.trialIndex)}.json`)
  const payload: FailureTracePayload = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    caseId: input.caseId,
    preset: input.preset,
    trialIndex: input.trialIndex,
    model: input.model,
    provider: input.provider,
    wallMs: input.wallMs,
    error: sanitizeTraceText(input.error, 600),
    ...(input.closeError === undefined ? {} : { closeError: sanitizeTraceText(input.closeError, 300) }),
    totals: input.sessionTree.totals,
    nodes: input.sessionTree.nodes.map(node => ({
      id: node.id,
      depth: node.depth,
      steps: node.steps,
      toolCalls: node.toolCalls,
    })),
    afterFiles: [...input.afterFiles].sort(),
    finalTextTail: sanitizeTraceText(input.finalText.slice(-800), 800),
    events: extractFailureTraceEvents(input.leadRecords, input.childEntries),
  }
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  return outPath
}
