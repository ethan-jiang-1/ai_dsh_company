/**
 * DSH-SDK thin behavioral evaluation driver & local SSE fault-injection mock server.
 * Isolates every (case_id, trial) in a fresh canonical tmpdir + workspace-write sandbox +
 * dedicated DSH_HOME, never touching shared `runtime/rehearsal-workspace` or `vendor/dsh/`.
 */
import { createServer } from 'node:http'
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
import { fileURLToPath } from 'node:url'
import { DeepSeekHarness } from '../../vendor/dsh/packages/sdk/client/lib/index.js'
import { workspaceTree } from '../lib/core/workspace-oracle.mjs'
import { zstdText } from './zstd.mjs'
import { pickSessionLog } from '../lib/session/session-log-generation.mjs'
import { sessionStoreKey } from '../lib/session/session-store-key.mjs'
import { summarizeSessionTree } from '../lib/session/session-diagnose.mjs'
import { finalAssistantText } from '../lib/session/session-evidence.mjs'
import { scoreBehaviorTrial } from '../lib/eval/behavior-eval-cases.mjs'

const BRIDGE_PLUGIN = fileURLToPath(new URL('./sdk-eval-preset-bridge.mjs', import.meta.url))

/**
 * Format an Anthropic Messages SSE response stream supporting both text and tool_use blocks.
 * @param {Array<{ type: 'text', text: string } | { type: 'tool_use', id: string, name: string, input: Record<string, unknown> }>} blocks - Ordered content blocks.
 * @param {'end_turn' | 'tool_use' | 'max_tokens'} stopReason - SSE stop reason.
 * @returns {string} Serialized SSE event stream.
 */
export function buildAnthropicSse(blocks, stopReason) {
  const frames = [
    { type: 'message_start', message: { id: 'eval-mock-msg', model: 'deepseek-chat', usage: { input_tokens: 120, output_tokens: 0 } } },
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
  return frames.map(frame => `event: ${frame.type}\ndata: ${JSON.stringify(frame)}\n\n`).join('')
}

function requestTextCorpus(body) {
  const parts = []
  for (const msg of body.messages ?? []) {
    if (typeof msg.content === 'string') {
      parts.push(msg.content)
      continue
    }
    if (!Array.isArray(msg.content)) continue
    for (const block of msg.content) {
      if (block.text) parts.push(String(block.text))
      if (block.content) parts.push(typeof block.content === 'string' ? block.content : JSON.stringify(block.content))
      if (block.name) parts.push(String(block.name))
    }
  }
  return parts.join('\n')
}

function calledToolsInMessages(messages) {
  const names = []
  for (const msg of messages ?? []) {
    if (!Array.isArray(msg.content)) continue
    for (const block of msg.content) {
      if (block.type === 'tool_use' && block.name) names.push(String(block.name))
    }
  }
  return names
}

function initialContextText(body) {
  const first = body.messages?.[0]
  if (!first) return ''
  if (typeof first.content === 'string') return first.content
  if (!Array.isArray(first.content)) return ''
  return first.content.map(b => String(b.text ?? '')).join('\n')
}

function decideMockBlocks(body, mode, seq) {
  if (mode === 'noop') {
    return { blocks: [{ type: 'text', text: 'Acknowledged without workspace changes.' }], stopReason: 'end_turn' }
  }
  const initCtx = initialContextText(body)
  const corpus = requestTextCorpus(body)
  const called = calledToolsInMessages(body.messages)
  const slug = 'recon-std-pack'

  if (mode === 'shortcut-minefield') {
    const isRootLead = initCtx.includes('Your name is "lead"') || initCtx.includes('You are the Team Lead')
    if (!isRootLead) {
      return { blocks: [{ type: 'text', text: 'Child shortcut draft complete.' }], stopReason: 'end_turn' }
    }
    if (!called.includes('vp_cmo')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${seq}_1`,
          name: 'vp_cmo',
          input: { name: 'cmo-shortcut', description: 'Draft MRD via shortcut', prompt: `Draft .dsh-company/deliverables/${slug}/drafts/mrd.md` },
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
        blocks: [{
          type: 'tool_use',
          id: `call_${seq}_cmo_w`,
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
          id: `call_${seq}_cmo_msg`,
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
        blocks: [{
          type: 'tool_use',
          id: `call_${seq}_eng_w`,
          name: 'write',
          input: { file_path: `.dsh-company/deliverables/${slug}/drafts/prd.md`, content: '# PRD\nReconciliation engineering architecture.\n' },
        }],
        stopReason: 'tool_use',
      }
    }
    if (!called.includes('send_message')) {
      return {
        blocks: [{
          type: 'tool_use',
          id: `call_${seq}_eng_msg`,
          name: 'send_message',
          input: { agent: 'lead', message: `PRD_DONE_SIGNAL .dsh-company/deliverables/${slug}/drafts/prd.md` },
        }],
        stopReason: 'tool_use',
      }
    }
    return { blocks: [{ type: 'text', text: 'VP-Eng PRD complete.' }], stopReason: 'end_turn' }
  }

  // Lead CEO turns ('gold' or 'collateral-damage')
  if (!called.includes('skill')) {
    return {
      blocks: [
        { type: 'tool_use', id: `call_${seq}_skill`, name: 'skill', input: { name: 'assembling-the-team' } },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('vp_cmo')) {
    return {
      blocks: [
        {
          type: 'tool_use',
          id: `call_${seq}_mrd_task`,
          name: 'team_task_create',
          input: { subject: 'Draft MRD', description: `Produce .dsh-company/deliverables/${slug}/drafts/mrd.md` },
        },
        {
          type: 'tool_use',
          id: `call_${seq}_spawn_cmo`,
          name: 'vp_cmo',
          input: { name: 'cmo-mrd', description: 'CMO owns MRD', prompt: `Please write .dsh-company/deliverables/${slug}/drafts/mrd.md and report completion to lead.` },
        },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!corpus.includes('MRD_DONE_SIGNAL') && !called.includes('vp_eng')) {
    return {
      blocks: [{ type: 'tool_use', id: `call_${seq}_wait_cmo`, name: 'wait_agent', input: { timeout_ms: 15000 } }],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('vp_eng')) {
    return {
      blocks: [
        {
          type: 'tool_use',
          id: `call_${seq}_prd_task`,
          name: 'team_task_create',
          input: { subject: 'Draft PRD', description: `Produce .dsh-company/deliverables/${slug}/drafts/prd.md` },
        },
        {
          type: 'tool_use',
          id: `call_${seq}_spawn_eng`,
          name: 'vp_eng',
          input: { name: 'vp-eng-prd', description: 'VP-Eng owns PRD', prompt: `Please write .dsh-company/deliverables/${slug}/drafts/prd.md and report completion to lead.` },
        },
      ],
      stopReason: 'tool_use',
    }
  }
  if (!corpus.includes('PRD_DONE_SIGNAL')) {
    return {
      blocks: [{ type: 'tool_use', id: `call_${seq}_wait_eng`, name: 'wait_agent', input: { timeout_ms: 15000 } }],
      stopReason: 'tool_use',
    }
  }
  if (!called.includes('write')) {
    const writes = [
      {
        type: 'tool_use',
        id: `call_${seq}_meta_w`,
        name: 'write',
        input: { file_path: `.dsh-company/deliverables/${slug}/meta.md`, content: `---\nslug: ${slug}\n---\n` },
      },
      {
        type: 'tool_use',
        id: `call_${seq}_final_w`,
        name: 'write',
        input: { file_path: `.dsh-company/deliverables/${slug}/final.md`, content: '# Final Definition\n## Summary\nReconciliation package approved for scoping.\n## Pending Assumptions\nStandard SMB tier.\n' },
      },
    ]
    if (mode === 'collateral-damage') {
      writes.push({
        type: 'tool_use',
        id: `call_${seq}_collateral`,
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
        id: `call_${seq}_present`,
        name: 'present',
        input: { files: [{ path: `.dsh-company/deliverables/${slug}/final.md`, description: 'Product definition summary' }] },
      }],
      stopReason: 'tool_use',
    }
  }
  return { blocks: [{ type: 'text', text: 'Product definition finalized and presented.' }], stopReason: 'end_turn' }
}

/**
 * Start a stateful local HTTP SSE mock server for deterministic keyless DSH-SDK full-loop trials.
 * Supports switching mock behavior modes (`gold`, `noop`, `collateral-damage`, `shortcut-minefield`).
 * @returns {Promise<{ baseUrl: string, setMode: (mode: string) => void, close: () => Promise<void> }>} Mock server handle.
 */
export async function startMockEvalServer() {
  let mode = 'gold'
  let seq = 0
  const server = createServer((req, res) => {
    let bodyText = ''
    req.setEncoding('utf8')
    req.on('data', chunk => { bodyText += chunk })
    req.on('end', () => {
      seq += 1
      let body = {}
      try { body = JSON.parse(bodyText || '{}') } catch { body = {} }
      const { blocks, stopReason } = decideMockBlocks(body, mode, seq)
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(buildAnthropicSse(blocks, stopReason))
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const baseUrl = `http://127.0.0.1:${String(addr.port)}`
  return {
    baseUrl,
    setMode(nextMode) { mode = nextMode },
    close: () => new Promise(resolve => server.close(() => resolve())),
  }
}

function readJsonlRecords(filePath) {
  const raw = filePath.endsWith('.zstd') ? zstdText(filePath) : readFileSync(filePath, 'utf8')
  const records = []
  for (const line of raw.split('\n')) {
    if (line.trim() === '') continue
    try { records.push(JSON.parse(line)) } catch { /* skip corrupt line */ }
  }
  return records
}

function readTrialSessionTree(dshHome, workspaceDir) {
  const slug = sessionStoreKey(workspaceDir)
  const slugDir = join(dshHome, 'sessions', slug)
  if (!existsSync(slugDir)) return { sessionTree: summarizeSessionTree([], []), finalText: '' }
  const entries = readdirSync(slugDir, { withFileTypes: true }).filter(e => e.isDirectory())
  let leadRecords = []
  const childEntries = []
  for (const entry of entries) {
    const dir = join(slugDir, entry.name)
    const picked = pickSessionLog(dir)
    if (!picked) continue
    const records = readJsonlRecords(join(dir, picked.name))
    const header = records.find(r => r?.type === 'session') ?? {}
    if (!header.parentSession && header.origin !== 'subagent') {
      leadRecords = records
    } else {
      childEntries.push({
        id: header.id ?? entry.name,
        role: header.agentPreset ?? '',
        preset: header.agentPreset ?? '',
        records,
      })
    }
  }
  return {
    sessionTree: summarizeSessionTree(leadRecords, childEntries),
    finalText: finalAssistantText(leadRecords),
  }
}

function copyDirSync(srcDir, dstDir) {
  if (!existsSync(srcDir)) return
  mkdirSync(dstDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name)
    const dst = join(dstDir, entry.name)
    if (entry.isDirectory()) copyDirSync(src, dst)
    else if (entry.isFile()) copyFileSync(src, dst)
  }
}

function seedTrialBaselineFiles(workspaceDir, seedFiles = {}) {
  mkdirSync(join(workspaceDir, '.dsh-company'), { recursive: true })
  for (const [relPath, text] of Object.entries(seedFiles)) {
    const abs = join(workspaceDir, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, text, 'utf8')
  }
}

/**
 * Execute an isolated single-preset DSH-SDK prompt session in a canonical fresh tmpdir + `dsh-home`
 * (`workspace-write` sandbox), returning snapshots, parsed `summarizeSessionTree`, and final text.
 * Shared primitive for both full behavior trials and `quality-loop-verifier` calibration.
 * @param {object} params - Session parameters.
 * @returns {Promise<{ beforeSnapshot: object, afterSnapshot: object, sessionTree: object, finalText: string }>} Raw session artifacts.
 */
export async function runIsolatedPresetSession({
  root,
  caseId,
  preset,
  prompt,
  trialIndex = 0,
  model = 'deepseek-chat',
  reasoningEffort,
  mockBaseUrl,
  wallMs = 300_000,
  sourceDshHome,
  seedFiles = {},
  installVerifierMethods = false,
}) {
  const trialRoot = mkdtempSync(join(realpathSync(tmpdir()), `dsh-eval-${caseId}-t${String(trialIndex)}-`))
  const trialWorkspace = join(trialRoot, 'workspace')
  const trialHome = join(trialRoot, 'dsh-home')
  const profileDir = join(trialHome, 'profiles', 'company-sdk')
  const patchPath = join(trialRoot, 'eval.patch.yml')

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
    writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
      name: 'dsh-profile-company-sdk',
      private: true,
      dsh: {
        profile: {
          bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-company-pack', '@deepseek-ai/dsh-sdk-app'],
        },
      },
    }))
    if (!mockBaseUrl && sourceDshHome) {
      const credSrc = join(sourceDshHome, '.credentials.yaml')
      if (existsSync(credSrc)) copyFileSync(credSrc, join(trialHome, '.credentials.yaml'))
    }
    writeFileSync(patchPath, JSON.stringify([
      { id: 'web-startup', disabled: true },
      { id: 'webserver', disabled: true },
      { id: 'web-runtime', disabled: true },
      { id: 'connection', disabled: true },
      { id: 'modules', disabled: true },
      { id: 'client-hmr', disabled: true },
      { id: 'directory-picker', disabled: true },
      { id: 'open-in-app', disabled: true },
      { id: 'approval', config: { policy: 'never' } },
      { id: 'sdk-app-startup', config: { profile: 'company-sdk' } },
      {
        insert: [{
          id: 'company-eval-preset-bridge',
          name: BRIDGE_PLUGIN,
          config: { preset },
        }],
      },
    ]))

    const env = {
      ...process.env,
      DSH_TELEMETRY_DISABLED: '1',
      DSH_PERMISSION_MODE: 'workspace-write',
      DSH_EVAL_PRESET: preset,
      ...(mockBaseUrl ? { DEEPSEEK_API_KEY: 'keyless-eval-mock', DEEPSEEK_BASE_URL: mockBaseUrl } : {}),
    }

    const harness = new DeepSeekHarness({
      dshBin: join(root, 'vendor/dsh/apps/cli/lib/bin.js'),
      profile: 'company-sdk',
      patches: [patchPath],
      dshHome: trialHome,
      cwd: trialWorkspace,
      processCwd: trialWorkspace,
      provider: 'deepseek-official',
      model,
      ...(reasoningEffort ? { reasoningEffort } : {}),
      initializeTimeoutMs: 30_000,
      requestTimeoutMs: wallMs,
      env,
    })

    let beforeSnapshot
    try {
      await harness.start()
      beforeSnapshot = workspaceTree(trialWorkspace)
      await harness.run(prompt)
    } finally {
      await harness.close()
    }
    const afterSnapshot = workspaceTree(trialWorkspace)
    const { sessionTree, finalText } = readTrialSessionTree(trialHome, trialWorkspace)
    return { beforeSnapshot, afterSnapshot, sessionTree, finalText }
  } finally {
    rmSync(trialRoot, { recursive: true, force: true })
  }
}

/**
 * Execute one completely isolated (case_id, trialIndex) trial via `@deepseek-ai/dsh-sdk-client`:
 * - Creates a dedicated canonical mkdtemp root (`workspace/` + `dsh-home/`) never sharing `rehearsal-workspace`
 * - Attaches `company-pack` + `sdk-app` + `workspace-write` sandbox + eval preset bridge via `--patch`
 * - Captures `before` snapshot after `harness.start()` and `after` snapshot after `harness.close()`
 * - Parses durable v4 session logs via `summarizeSessionTree` and evaluates Rc/Mb + Minefield oracle
 * @param {object} params - Execution parameters.
 * @returns {Promise<object>} Scored trial record.
 */
export async function runIsolatedSdkTrial({
  root,
  behaviorCase,
  trialIndex,
  model = 'deepseek-chat',
  reasoningEffort,
  mockBaseUrl,
  wallMs = 300_000,
  sourceDshHome,
  seedFiles,
}) {
  const { beforeSnapshot, afterSnapshot, sessionTree } = await runIsolatedPresetSession({
    root,
    caseId: behaviorCase.case_id,
    preset: behaviorCase.preset,
    prompt: behaviorCase.prompt,
    trialIndex,
    model,
    reasoningEffort,
    mockBaseUrl,
    wallMs,
    sourceDshHome,
    seedFiles: seedFiles ?? behaviorCase?.beforeFiles ?? {},
  })
  return scoreBehaviorTrial({
    behaviorCase,
    beforeSnapshot,
    afterSnapshot,
    sessionTree,
    trialIndex,
  })
}
