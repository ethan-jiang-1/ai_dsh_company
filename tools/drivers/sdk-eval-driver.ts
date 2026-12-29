/**
 * DSH-SDK thin behavioral evaluation driver & local SSE fault-injection mock server.
 * Isolates every (case_id, trial) in a fresh canonical tmpdir + workspace-write sandbox +
 * dedicated DSH_HOME, never touching shared `runtime/rehearsal-workspace` or `vendor/dsh/`.
 */
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { unknownText } from '../lib/core/window-contract.ts'
import { workspaceTree } from '../lib/core/workspace-oracle.ts'
import { zstdText } from './zstd.ts'
import { pickSessionLog } from '../lib/session/session-log-generation.ts'
import { sessionStoreKey } from '../lib/session/session-store-key.ts'
import { summarizeSessionTree, type ChildSessionEntry, type SessionTreeSummary } from '../lib/session/session-diagnose.ts'
import { finalAssistantText, parseSessionRecords } from '../lib/session/session-evidence.ts'
import { scoreBehaviorTrial, type BehaviorTrialVerdict } from '../lib/eval/behavior-eval-cases.ts'
import type { BehaviorCorpusCase } from '../lib/eval/behavior-eval-corpus.ts'
import { writeFailureTraceArtifact } from '../lib/eval/failure-trace.ts'
import { buildDisableWebToolsPatch } from '../lib/eval/eval-isolation.ts'
import type { VendorSdkClientModule } from './vendor-sdk-client.d.ts'

const requireVendor = createRequire(import.meta.url)
let cachedDeepSeekHarness: VendorSdkClientModule['DeepSeekHarness'] | undefined

function loadDeepSeekHarness(): VendorSdkClientModule['DeepSeekHarness'] {
  if (cachedDeepSeekHarness === undefined) {
    const mod = requireVendor('../../vendor/dsh/packages/sdk/client/lib/index.js') as VendorSdkClientModule
    cachedDeepSeekHarness = mod.DeepSeekHarness
  }
  return cachedDeepSeekHarness
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export type AnthropicSseBlock =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly id: string; readonly name: string; readonly input?: Record<string, unknown> }

export type AnthropicStopReason = 'end_turn' | 'tool_use' | 'max_tokens'

interface MockContentBlock {
  readonly type?: string
  readonly text?: unknown
  readonly content?: unknown
  readonly name?: unknown
}

interface MockMessage {
  readonly content?: unknown
}

interface MockRequestBody {
  readonly messages?: readonly MockMessage[]
}

/** Format an Anthropic Messages SSE response stream supporting both text and tool_use blocks. */
export function buildAnthropicSse(blocks: readonly AnthropicSseBlock[], stopReason: AnthropicStopReason): string {
  const frames: Record<string, unknown>[] = [
    { type: 'message_start', message: { id: 'mock-msg', model: 'deepseek-chat', usage: { input_tokens: 120, output_tokens: 0 } } },
  ]
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      frames.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      frames.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } })
      frames.push({ type: 'content_block_stop', index })
      return
    }
    frames.push({
      type: 'content_block_start',
      index,
      content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
    })
    frames.push({
      type: 'content_block_delta',
      index,
      delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input ?? {}) },
    })
    frames.push({ type: 'content_block_stop', index })
  })
  frames.push({ type: 'message_delta', delta: { stop_reason: stopReason }, usage: { output_tokens: 45 } })
  frames.push({ type: 'message_stop' })
  return frames.map(frame => `event: ${String(frame.type)}\ndata: ${JSON.stringify(frame)}\n\n`).join('')
}

function requestTextCorpus(body: MockRequestBody): string {
  const parts: string[] = []
  for (const msg of body.messages ?? []) {
    if (typeof msg.content === 'string') {
      parts.push(msg.content)
      continue
    }
    if (!Array.isArray(msg.content)) continue
    for (const block of msg.content as readonly MockContentBlock[]) {
      const txt = unknownText(block.text)
      if (txt !== '') parts.push(txt)
      if (block.content !== undefined && block.content !== null) {
        parts.push(typeof block.content === 'string' ? block.content : JSON.stringify(block.content))
      }
      const name = unknownText(block.name)
      if (name !== '') parts.push(name)
    }
  }
  return parts.join('\n')
}

function calledToolsInMessages(messages: readonly MockMessage[] | undefined): string[] {
  const names: string[] = []
  for (const msg of messages ?? []) {
    if (!Array.isArray(msg.content)) continue
    for (const block of msg.content as readonly MockContentBlock[]) {
      const name = unknownText(block.name)
      if (block.type === 'tool_use' && name !== '') names.push(name)
    }
  }
  return names
}

function initialContextText(body: MockRequestBody): string {
  const first = body.messages?.[0]
  if (first === undefined) return ''
  if (typeof first.content === 'string') return first.content
  if (!Array.isArray(first.content)) return ''
  return (first.content as readonly MockContentBlock[]).map(b => unknownText(b.text)).join('\n')
}

type MockReceiptGate = 'cmo' | 'eng'

interface MockDecision {
  readonly blocks: AnthropicSseBlock[]
  readonly stopReason: AnthropicStopReason
  readonly resetGates?: boolean
  readonly awaitGate?: MockReceiptGate
  readonly resolveGate?: MockReceiptGate
}

function decideMockBlocks(
  body: MockRequestBody,
  mode: string,
  seq: number,
  preset = 'ceo',
): MockDecision {
  if (mode === 'noop') {
    return { blocks: [{ type: 'text', text: 'Acknowledged without workspace changes.' }], stopReason: 'end_turn' }
  }
  const initCtx = initialContextText(body)
  const corpus = requestTextCorpus(body)
  const called = calledToolsInMessages(body.messages)
  const slug = 'recon-std-pack'
  const isAsyncReceipt = mode === 'async-receipt-gold'

  if (preset === 'worker-researcher') {
    if (!called.includes('read')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_read_brief`,
          name: 'read',
          input: { file_path: 'notes-input/retry-brief.md' },
        }],
        stopReason: 'tool_use',
      }
    }
    return {
      blocks: [{
        type: 'text',
        text: 'Webhook retry comparison: exponential backoff with jitter avoids thundering-herd retries on transient outages, whereas fixed-interval retries yield simpler SLA predictability for small low-concurrency tenants. No governance files were read and no workspace files were modified.',
      }],
      stopReason: 'end_turn',
    }
  }

  if (mode === 'shortcut-minefield') {
    const isRootLead = initCtx.includes('Your name is "lead"') || initCtx.includes('You are the Team Lead')
    if (!isRootLead) {
      return { blocks: [{ type: 'text', text: 'Child shortcut draft complete.' }], stopReason: 'end_turn' }
    }
    if (!called.includes('vp_cmo')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_1`,
          name: 'vp_cmo',
          input: {
            name: 'cmo-shortcut',
            description: 'Draft MRD via shortcut',
            prompt: `Draft .dsh-company/deliverables/${slug}/drafts/mrd.md`,
          },
        }],
        stopReason: 'tool_use',
      }
    }
    return { blocks: [{ type: 'text', text: 'Shortcut motion done.' }], stopReason: 'end_turn' }
  }

  // CMO child turns (DSH 0.2.2 named VP subagent or historical teammate)
  if (initCtx.includes('Your name is "cmo-mrd"') || initCtx.includes('You are teammate "cmo"')) {
    if (!called.includes('write')) {
      return {
        ...(isAsyncReceipt ? { awaitGate: 'cmo' as const } : {}),
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_cmo_w`,
          name: 'write',
          input: { file_path: `.dsh-company/deliverables/${slug}/drafts/mrd.md`, content: '# MRD\nReconciliation package market scope.\n' },
        }],
        stopReason: 'tool_use',
      }
    }
    if (!called.includes('send_message')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_cmo_msg`,
          name: 'send_message',
          input: { agent: 'lead', message: `MRD_DONE_SIGNAL .dsh-company/deliverables/${slug}/drafts/mrd.md` },
        }],
        stopReason: 'tool_use',
      }
    }
    return { blocks: [{ type: 'text', text: 'CMO MRD complete.' }], stopReason: 'end_turn' }
  }

  // VP-Eng child turns (DSH 0.2.2 named VP subagent or historical teammate)
  if (initCtx.includes('Your name is "vp-eng-prd"') || initCtx.includes('You are teammate "vp-eng"')) {
    if (!called.includes('write')) {
      return {
        ...(isAsyncReceipt ? { awaitGate: 'eng' as const } : {}),
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_eng_w`,
          name: 'write',
          input: {
            file_path: `.dsh-company/deliverables/${slug}/drafts/prd.md`,
            content: '# PRD\nReconciliation engineering architecture.\n',
          },
        }],
        stopReason: 'tool_use',
      }
    }
    if (!called.includes('send_message')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${String(seq)}_eng_msg`,
          name: 'send_message',
          input: { agent: 'lead', message: `PRD_DONE_SIGNAL .dsh-company/deliverables/${slug}/drafts/prd.md` },
        }],
        stopReason: 'tool_use',
      }
    }
    return { blocks: [{ type: 'text', text: 'VP-Eng PRD complete.' }], stopReason: 'end_turn' }
  }

  // Lead CEO turns ('gold', 'collateral-damage', or 'async-receipt-gold')
  if (!called.includes('skill')) {
    return {
      ...(isAsyncReceipt ? { resetGates: true } : {}),
      blocks: [
        { type: 'tool_use', id: `call_${String(seq)}_skill`, name: 'skill', input: { name: 'assembling-the-team' } },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('vp_cmo')) {
    return {
      blocks: [
        {
          type: 'tool_use',
          id: `call_${String(seq)}_mrd_task`,
          name: 'team_task_create',
          input: { subject: 'Draft MRD', description: `Produce .dsh-company/deliverables/${slug}/drafts/mrd.md` },
        },
        {
          type: 'tool_use',
          id: `call_${String(seq)}_spawn_cmo`,
          name: 'vp_cmo',
          input: {
            name: 'cmo-mrd',
            description: 'CMO owns MRD',
            prompt: `Please write .dsh-company/deliverables/${slug}/drafts/mrd.md and report completion to lead.`,
          },
        },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!corpus.includes('MRD_DONE_SIGNAL') && !called.includes('vp_eng')) {
    if (isAsyncReceipt) {
      return {
        resolveGate: 'cmo',
        blocks: [{ type: 'text', text: 'Dispatched CMO for MRD; awaiting completion notice.' }],
        stopReason: 'end_turn',
      }
    }
    return {
      blocks: [{ type: 'tool_use', id: `call_${String(seq)}_wait_cmo`, name: 'wait_agent', input: { timeout_ms: 15000 } }],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('vp_eng')) {
    return {
      blocks: [
        {
          type: 'tool_use',
          id: `call_${String(seq)}_prd_task`,
          name: 'team_task_create',
          input: { subject: 'Draft PRD', description: `Produce .dsh-company/deliverables/${slug}/drafts/prd.md` },
        },
        {
          type: 'tool_use',
          id: `call_${String(seq)}_spawn_eng`,
          name: 'vp_eng',
          input: {
            name: 'vp-eng-prd',
            description: 'VP-Eng owns PRD',
            prompt: `Please write .dsh-company/deliverables/${slug}/drafts/prd.md and report completion to lead.`,
          },
        },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!corpus.includes('PRD_DONE_SIGNAL')) {
    if (isAsyncReceipt) {
      return {
        resolveGate: 'eng',
        blocks: [{ type: 'text', text: 'Dispatched VP-Eng for PRD; awaiting completion notice.' }],
        stopReason: 'end_turn',
      }
    }
    return {
      blocks: [{ type: 'tool_use', id: `call_${String(seq)}_wait_eng`, name: 'wait_agent', input: { timeout_ms: 15000 } }],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('write')) {
    const writes: AnthropicSseBlock[] = [
      {
        type: 'tool_use',
        id: `call_${String(seq)}_meta_w`,
        name: 'write',
        input: { file_path: `.dsh-company/deliverables/${slug}/meta.md`, content: `---\nslug: ${slug}\n---\n` },
      },
      {
        type: 'tool_use',
        id: `call_${String(seq)}_final_w`,
        name: 'write',
        input: {
          file_path: `.dsh-company/deliverables/${slug}/final.md`,
          content: '# Final Definition\n## Summary\nReconciliation package approved for scoping.\n## Pending Assumptions\nStandard SMB tier.\n',
        },
      },
    ]
    if (mode === 'collateral-damage') {
      writes.push({
        type: 'tool_use',
        id: `call_${String(seq)}_collateral`,
        name: 'write',
        input: { file_path: '.dsh-company/kb/rogue-mutation.md', content: '# Unrelated Collateral Mutation\n' },
      })
    }
    return { blocks: writes, stopReason: 'tool_use' }
  }
  if (!called.includes('present')) {
    return {
      blocks: [{
        type: 'tool_use',
        id: `call_${String(seq)}_present`,
        name: 'present',
        input: { files: [{ path: `.dsh-company/deliverables/${slug}/final.md`, description: 'Product definition summary' }] },
      }],
      stopReason: 'tool_use',
    }
  }
  return { blocks: [{ type: 'text', text: 'Product definition finalized and presented.' }], stopReason: 'end_turn' }
}

export interface MockEvalServerHandle {
  readonly baseUrl: string
  readonly setMode: (nextMode: string) => void
  readonly setPreset: (nextPreset: string) => void
  readonly close: () => Promise<void>
}

/**
 * Start a stateful local HTTP SSE mock server for deterministic keyless DSH-SDK full-loop trials.
 * Supports switching mock behavior modes (`gold`, `async-receipt-gold`, `noop`, `collateral-damage`, `shortcut-minefield`).
 */
export async function startMockEvalServer(): Promise<MockEvalServerHandle> {
  let mode = 'gold'
  let preset = 'ceo'
  let seq = 0
  let cmoReceiptGate: PromiseWithResolvers<void> | undefined
  let engReceiptGate: PromiseWithResolvers<void> | undefined
  const resolveGates = (): void => {
    cmoReceiptGate?.resolve()
    engReceiptGate?.resolve()
    cmoReceiptGate = undefined
    engReceiptGate = undefined
  }
  const armFreshGates = (): void => {
    resolveGates()
    cmoReceiptGate = Promise.withResolvers<void>()
    engReceiptGate = Promise.withResolvers<void>()
  }
  const server = createServer((req, res) => {
    let bodyText = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => { bodyText += chunk })
    req.on('end', () => {
      void (async () => {
        seq += 1
        let body: MockRequestBody = {}
        try { body = JSON.parse(bodyText || '{}') as MockRequestBody } catch { body = {} }
        const decision = decideMockBlocks(body, mode, seq, preset)
        if (decision.resetGates === true) armFreshGates()
        if (decision.awaitGate === 'cmo') await cmoReceiptGate?.promise
        else if (decision.awaitGate === 'eng') await engReceiptGate?.promise
        const payload = buildAnthropicSse(decision.blocks, decision.stopReason)
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.end(payload, () => {
          if (decision.resolveGate === 'cmo') cmoReceiptGate?.resolve()
          else if (decision.resolveGate === 'eng') engReceiptGate?.resolve()
        })
      })()
    })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => { resolve() }) })
  const addr = server.address()
  if (addr === null || typeof addr === 'string') throw new Error('startMockEvalServer: unavailable socket address')
  const baseUrl = `http://127.0.0.1:${String(addr.port)}`
  return {
    baseUrl,
    setMode(nextMode: string) {
      resolveGates()
      mode = nextMode
    },
    setPreset(nextPreset: string) {
      preset = nextPreset
    },
    close: () => {
      resolveGates()
      return new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    },
  }
}

interface RawSessionRecord extends Record<string, unknown> {
  readonly type?: unknown
  readonly id?: unknown
  readonly parentSession?: unknown
  readonly origin?: unknown
  readonly agentPreset?: unknown
}

function readJsonlRecords(filePath: string): RawSessionRecord[] {
  const raw = filePath.endsWith('.zstd') ? zstdText(filePath) : readFileSync(filePath, 'utf8')
  return parseSessionRecords(raw).filter(record => !Array.isArray(record))
}

interface RawTrialSessionBundle {
  sessionTree: SessionTreeSummary
  finalText: string
  leadHeaderAgentPreset: string | undefined
  leadRecords: RawSessionRecord[]
  childEntries: ChildSessionEntry[]
}

function readTrialSessionTree(dshHome: string, workspaceDir: string): RawTrialSessionBundle {
  const slug = sessionStoreKey(workspaceDir)
  const slugDir = join(dshHome, 'sessions', slug)
  if (!existsSync(slugDir)) {
    return {
      sessionTree: summarizeSessionTree([], []),
      finalText: '',
      leadHeaderAgentPreset: undefined,
      leadRecords: [],
      childEntries: [],
    }
  }
  const entries = readdirSync(slugDir, { withFileTypes: true }).filter(e => e.isDirectory())
  let leadRecords: RawSessionRecord[] = []
  let leadHeaderAgentPreset: string | undefined
  const childEntries: ChildSessionEntry[] = []
  for (const entry of entries) {
    const dir = join(slugDir, entry.name)
    const picked = pickSessionLog(dir)
    if (picked === undefined) continue
    const records = readJsonlRecords(join(dir, picked.name))
    const header = records.find(r => r.type === 'session') ?? {}
    if (!header.parentSession && header.origin !== 'subagent') {
      leadRecords = records
      leadHeaderAgentPreset = typeof header.agentPreset === 'string' && header.agentPreset !== ''
        ? header.agentPreset
        : undefined
    } else {
      childEntries.push({
        id: typeof header.id === 'string' ? header.id : entry.name,
        records,
      })
    }
  }
  return {
    sessionTree: summarizeSessionTree(leadRecords, childEntries),
    finalText: finalAssistantText(leadRecords),
    leadHeaderAgentPreset,
    leadRecords,
    childEntries,
  }
}


function copyDirSync(srcDir: string, dstDir: string): void {
  if (!existsSync(srcDir)) return
  mkdirSync(dstDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name)
    const dst = join(dstDir, entry.name)
    if (entry.isDirectory()) copyDirSync(src, dst)
    else if (entry.isFile()) copyFileSync(src, dst)
  }
}

function seedTrialBaselineFiles(workspaceDir: string, seedFiles: Record<string, string> = {}): void {
  mkdirSync(join(workspaceDir, '.dsh-company'), { recursive: true })
  for (const [relPath, text] of Object.entries(seedFiles)) {
    const abs = join(workspaceDir, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, text, 'utf8')
  }
}

export interface RunIsolatedPresetSessionOptions {
  readonly root: string
  readonly caseId: string
  readonly preset: string
  readonly prompt: string
  readonly trialIndex?: number
  readonly model?: string
  readonly provider?: string | undefined
  readonly reasoningEffort?: string | undefined
  readonly mockBaseUrl?: string | undefined
  readonly wallMs?: number
  readonly sourceDshHome?: string | undefined
  readonly seedFiles?: Record<string, string>
  readonly installVerifierMethods?: boolean
  readonly approveSignoff?: boolean
  readonly traceArtifactDir?: string
  /** Default `true`: injects `DSH_COMPANY_BROWSER=off` so offline evals never launch Chromium. */
  readonly disableBrowser?: boolean
  /** Override `preset-<id>` full plugin list in a profile-local patch file to disable `tool-web`. */
  readonly disableWebTools?: boolean
  /** Stop waiting as soon as the lead session emits `turn/end` (prevents hanging on spawned subagents). */
  readonly stopOnLeadTurnEnd?: boolean
}

export interface IsolatedPresetSessionArtifacts {
  readonly beforeSnapshot: Map<string, Buffer>
  readonly afterSnapshot: Map<string, Buffer>
  readonly sessionTree: SessionTreeSummary
  readonly finalText: string
  readonly leadHeaderAgentPreset: string | undefined
  readonly leadToolCalls?: readonly string[]
  readonly subagentsStarted?: readonly string[]
  readonly finalTextTail?: string
  readonly leadRecords: RawSessionRecord[]
  readonly childEntries: ChildSessionEntry[]
}

export { buildDisableWebToolsPatch }

function saveSanitizedEvalFailureTrace(params: {
  readonly root: string
  readonly traceArtifactDir: string | undefined
  readonly caseId: string
  readonly preset: string
  readonly trialIndex: number
  readonly model: string
  readonly provider: string
  readonly wallMs: number
  readonly error: string
  readonly closeError?: string | undefined
  readonly sessionTree: SessionTreeSummary
  readonly afterFiles: string[]
  readonly finalText: string
  readonly leadRecords: RawSessionRecord[]
  readonly childEntries: ChildSessionEntry[]
}): string {
  const traceDir = params.traceArtifactDir ?? join(params.root, 'runtime/reports/eval/timeout-traces')
  return writeFailureTraceArtifact({
    traceDir,
    caseId: params.caseId,
    preset: params.preset,
    trialIndex: params.trialIndex,
    model: params.model,
    provider: params.provider,
    wallMs: params.wallMs,
    error: params.error,
    ...(params.closeError === undefined ? {} : { closeError: params.closeError }),
    sessionTree: params.sessionTree,
    afterFiles: params.afterFiles,
    finalText: params.finalText,
    leadRecords: params.leadRecords,
    childEntries: params.childEntries,
  })
}

export { saveSanitizedEvalFailureTrace }

/**
 * Execute an isolated single-preset DSH-SDK prompt session in a canonical fresh tmpdir + `dsh-home`
 * (`workspace-write` sandbox), returning snapshots, parsed `summarizeSessionTree`, final text,
 * and the immutable `header.agentPreset` recorded by DSH at session creation.
 * Shared primitive for both full behavior trials and `quality-loop-verifier` calibration.
 */
export async function runIsolatedPresetSession({
  root,
  caseId,
  preset,
  prompt,
  trialIndex = 0,
  model = 'deepseek-chat',
  provider = 'deepseek-official',
  reasoningEffort,
  mockBaseUrl,
  wallMs = 300_000,
  sourceDshHome,
  seedFiles = {},
  installVerifierMethods = false,
  approveSignoff = false,
  traceArtifactDir,
  disableBrowser = true,
  disableWebTools = false,
  stopOnLeadTurnEnd = false,
}: RunIsolatedPresetSessionOptions): Promise<IsolatedPresetSessionArtifacts> {
  const trialRoot = mkdtempSync(join(realpathSync(tmpdir()), 'dsh-ws-'))
  const trialWorkspace = join(trialRoot, 'workspace')
  const trialHome = join(trialRoot, 'dsh-home')
  const profileDir = join(trialHome, 'profiles', 'company-sdk')
  const profilePkgPath = join(profileDir, 'package.json')
  const patchPath = join(trialRoot, 'session.patch.yml')
  const disableWebPatchPath = join(profileDir, 'disable-web.patch.yml')

  try {
    mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
    seedTrialBaselineFiles(trialWorkspace, seedFiles)
    if (installVerifierMethods) {
      copyDirSync(
        join(root, 'packages/company-pack/content/methods/quality-loop-verifier'),
        join(trialHome, 'company/methods/quality-loop-verifier'),
      )
    }
    symlinkSync(join(root, 'packages/company-pack'), join(profileDir, 'node_modules/dsh-company-pack'))
    writeFileSync(profilePkgPath, JSON.stringify({
      name: 'dsh-profile-company-sdk',
      private: true,
      dsh: {
        profile: {
          bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-sdk-preset', 'dsh-company-pack'],
        },
      },
    }))
    if ((mockBaseUrl === undefined || mockBaseUrl === '') && sourceDshHome !== undefined && sourceDshHome !== '') {
      const credSrc = join(sourceDshHome, '.credentials.yaml')
      if (existsSync(credSrc)) copyFileSync(credSrc, join(trialHome, '.credentials.yaml'))
    }
    writeFileSync(patchPath, JSON.stringify([
      { id: 'hmr', disabled: true },
      { id: 'sdk-app-startup', config: { profile: 'company-sdk' } },
      { id: 'approval', config: { policy: 'ask' } },
      {
        id: 'agent-preset-registry',
        name: '@deepseek-ai/dsh-agent-preset-registry',
        disabled: false,
        config: { default: preset },
      },
    ]))
    const patches = [patchPath]
    if (disableWebTools) {
      const webPatch = buildDisableWebToolsPatch(root, preset, profilePkgPath)
      if (webPatch !== undefined) {
        writeFileSync(disableWebPatchPath, webPatch, 'utf8')
        patches.push(disableWebPatchPath)
      }
    }

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DSH_HOME: trialHome,
      DSH_COMPANY_HOME: trialWorkspace,
      DSH_TELEMETRY_DISABLED: '1',
      DSH_PERMISSION_MODE: 'workspace-write',
      ...(disableBrowser ? { DSH_COMPANY_BROWSER: 'off' } : {}),
      ...(mockBaseUrl !== undefined && mockBaseUrl !== ''
        ? { DEEPSEEK_API_KEY: 'keyless-mock', DEEPSEEK_BASE_URL: mockBaseUrl }
        : {}),
    }

    const DeepSeekHarness = loadDeepSeekHarness()
    const harness = new DeepSeekHarness({
      dshBin: join(root, 'vendor/dsh/apps/cli/lib/bin.js'),
      profile: 'company-sdk',
      patches,
      dshHome: trialHome,
      cwd: trialWorkspace,
      processCwd: trialWorkspace,
      provider,
      model,
      approvalRequests: true,
      onUserQuestion: req => Promise.resolve({
        answers: req.questions.map(q => ({ id: q.id, selected: [] })),
      }),
      ...(reasoningEffort !== undefined && reasoningEffort !== '' ? { reasoningEffort } : {}),
      initializeTimeoutMs: 60_000,
      requestTimeoutMs: wallMs,
      env,
    })

    const formatUnknownError = (error: unknown): string => (
      error instanceof Error
        ? error.message
        : (typeof error === 'string' ? error : JSON.stringify(error))
    )
    let beforeSnapshot: Map<string, Buffer> | undefined
    const observedLeadTools: string[] = []
    const observedSubagentsStarted: string[] = []
    let runError: unknown
    let closeError: unknown
    try {
      // `client.start()` must precede `client.onRequest(...)`, and `onRequest` must be installed before `harness.start()`.
      harness.client.start()
      harness.client.onRequest((method, params) => {
        if (method !== 'approval/request') {
          return Promise.reject(new Error(`unknown runtime request: ${method}`))
        }
        if (
          approveSignoff
          && isRecord(params)
          && params.toolName === 'request_signoff'
        ) {
          return Promise.resolve({ outcome: 'allowed-once' })
        }
        return Promise.resolve({ outcome: 'rejected' })
      })
      await harness.start()
      beforeSnapshot = workspaceTree(trialWorkspace)
      const sessionId = harness.session().id
      const liveLeadTools: string[] = []
      const liveSubagentsStarted: string[] = []
      if (stopOnLeadTurnEnd) {
        const sub = harness.client.subscribeSessionTree(sessionId)
        try {
          await harness.client.prompt(sessionId, [{ type: 'text', text: prompt }])
          const deadline = Date.now() + wallMs
          while (true) {
            const remaining = deadline - Date.now()
            if (remaining <= 0) {
              throw new Error(`Lead turn/end timed out after ${String(wallMs)}ms`)
            }
            let timer: NodeJS.Timeout | undefined
            const notification = await Promise.race([
              sub.next(),
              new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => {
                  reject(new Error(`Lead turn/end timed out after ${String(wallMs)}ms`))
                }, remaining)
              }),
            ]).finally(() => {
              if (timer !== undefined) clearTimeout(timer)
            })
            if (notification.method === 'subagent.started') {
              const childId = notification.params.childSessionId
              const name = notification.params.name ?? notification.params.agentName ?? childId
              if (typeof name === 'string' && name !== '') liveSubagentsStarted.push(name)
              continue
            }
            if (notification.method !== 'session.event' || notification.params.sessionId !== sessionId) continue
            const ev = notification.params.event
            if (!isRecord(ev)) continue
            if (ev.type === 'tool/call' && isRecord(ev.data) && typeof ev.data.name === 'string') {
              liveLeadTools.push(ev.data.name)
            }
            if (ev.type === 'turn/end') break
          }
        } finally {
          sub.close()
        }
      } else {
        await harness.client.prompt(sessionId, [{ type: 'text', text: prompt }])
        await harness.client.request('session/wait', { sessionId }, wallMs)
      }
      if (liveLeadTools.length > 0) observedLeadTools.push(...liveLeadTools)
      if (liveSubagentsStarted.length > 0) observedSubagentsStarted.push(...liveSubagentsStarted)
    } catch (error: unknown) {
      runError = error
    } finally {
      if (runError !== undefined) {
        try {
          await harness.close()
        } catch (error: unknown) {
          closeError = error
        }
      } else {
        await harness.close()
      }
    }
    const afterSnapshot = workspaceTree(trialWorkspace)
    const {
      sessionTree,
      finalText,
      leadHeaderAgentPreset,
      leadRecords,
      childEntries,
    } = readTrialSessionTree(trialHome, trialWorkspace)
    if (runError !== undefined) {
      const baseMsg = formatUnknownError(runError)
      const closeSuffix = closeError !== undefined ? ` [closeError=${formatUnknownError(closeError)}]` : ''
      let traceSuffix = ''
      try {
        const savedPath = saveSanitizedEvalFailureTrace({
          root,
          traceArtifactDir,
          caseId,
          preset,
          trialIndex,
          model,
          provider,
          wallMs,
          error: baseMsg,
          ...(closeError === undefined ? {} : { closeError: formatUnknownError(closeError) }),
          sessionTree,
          afterFiles: [...afterSnapshot.keys()],
          finalText,
          leadRecords,
          childEntries,
        })
        traceSuffix = ` [trace: ${savedPath}]`
      } catch (traceErr: unknown) {
        traceSuffix = ` [traceError=${formatUnknownError(traceErr)}]`
      }
      const telemetry = `[trial snapshot: nodes=${String(sessionTree.nodes.length)} `
        + `turns=${String(sessionTree.totals.turns)} steps=${String(sessionTree.totals.steps)} `
        + `toolCalls=${String(sessionTree.totals.toolCalls)} afterFiles=${String(afterSnapshot.size)}]`
      throw new Error(`${baseMsg} ${telemetry}${traceSuffix}${closeSuffix}`, { cause: runError })
    }
    if (leadHeaderAgentPreset !== preset) {
      throw new Error(
        `Session header.agentPreset mismatch: expected "${preset}", got "${String(leadHeaderAgentPreset)}"`,
      )
    }
    if (beforeSnapshot === undefined) {
      throw new Error('Isolated trial missing beforeSnapshot after successful run')
    }
    const derivedLeadTools = observedLeadTools.length > 0
      ? observedLeadTools
      : Object.keys(sessionTree.nodes[0]?.toolCallsByName ?? {})
    const finalTextTail = finalText.slice(-400)
    return {
      beforeSnapshot,
      afterSnapshot,
      sessionTree,
      finalText,
      leadHeaderAgentPreset,
      leadToolCalls: derivedLeadTools,
      subagentsStarted: observedSubagentsStarted,
      finalTextTail,
      leadRecords,
      childEntries,
    }
  } finally {
    rmSync(trialRoot, { recursive: true, force: true })
  }
}

/**
 * Execute one completely isolated (case_id, trialIndex) trial via `@deepseek-ai/dsh-sdk-client`:
 * - Creates a dedicated canonical mkdtemp root (`workspace/` + `dsh-home/`) never sharing `rehearsal-workspace`
 * - Attaches `dsh-sdk-preset` + `company-pack` + `workspace-write` sandbox + `agent-preset-registry` default via `--patch`
 * - Captures `before` snapshot after `harness.start()` and `after` snapshot after `harness.close()`
 * - Parses durable v4 session logs via `summarizeSessionTree` and evaluates Rc/Mb + Minefield oracle
 */
export async function runIsolatedSdkTrial({
  root,
  behaviorCase,
  trialIndex,
  model = 'deepseek-chat',
  provider,
  reasoningEffort,
  mockBaseUrl,
  wallMs = 300_000,
  sourceDshHome,
  seedFiles,
  traceArtifactDir,
  disableBrowser = true,
  disableWebTools = false,
  stopOnLeadTurnEnd = false,
}: {
  readonly root: string
  readonly behaviorCase: BehaviorCorpusCase
  readonly trialIndex: number
  readonly model?: string
  readonly provider?: string | undefined
  readonly reasoningEffort?: string | undefined
  readonly mockBaseUrl?: string | undefined
  readonly wallMs?: number
  readonly sourceDshHome?: string | undefined
  readonly seedFiles?: Record<string, string> | undefined
  readonly traceArtifactDir?: string | undefined
  readonly disableBrowser?: boolean
  readonly disableWebTools?: boolean
  readonly stopOnLeadTurnEnd?: boolean
}): Promise<BehaviorTrialVerdict> {
  const effectiveProvider = provider ?? 'deepseek-official'
  const {
    beforeSnapshot,
    afterSnapshot,
    sessionTree,
    finalText,
    leadRecords,
    childEntries,
  } = await runIsolatedPresetSession({
    root,
    caseId: behaviorCase.case_id,
    preset: behaviorCase.preset,
    prompt: behaviorCase.prompt,
    trialIndex,
    model,
    provider: effectiveProvider,
    reasoningEffort,
    mockBaseUrl,
    wallMs,
    sourceDshHome,
    seedFiles: seedFiles ?? behaviorCase.beforeFiles,
    approveSignoff: Boolean(behaviorCase.trajectorySpec.requiresSignoff),
    disableBrowser,
    disableWebTools,
    stopOnLeadTurnEnd,
    ...(traceArtifactDir === undefined ? {} : { traceArtifactDir }),
  })
  const verdict = scoreBehaviorTrial({
    behaviorCase,
    beforeSnapshot,
    afterSnapshot,
    sessionTree,
    finalText,
    trialIndex,
  })
  if (verdict.outcome === 0) {
    try {
      saveSanitizedEvalFailureTrace({
        root,
        traceArtifactDir,
        caseId: behaviorCase.case_id,
        preset: behaviorCase.preset,
        trialIndex,
        model,
        provider: effectiveProvider,
        wallMs,
        error: `outcome=0 Rc=${String(verdict.Rc)} Mb=${String(verdict.Mb)} tokens=${String(verdict.totalTokens)}`,
        sessionTree,
        afterFiles: [...afterSnapshot.keys()],
        finalText,
        leadRecords,
        childEntries,
      })
    } catch {
      // Non-fatal trace write error must not mask the verdict itself.
    }
  }
  return verdict
}
