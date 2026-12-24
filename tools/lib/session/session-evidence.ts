// 会话证据包：把一份或多份会话日志折成「树 + 面 + 终态 + 工具调用」的可复判 JSON。
//
// 为什么（BUG-046 / OBS-1 教训）：此前每个 probe 各写一份 rawHeader/readChild（3 份拷贝），
// 卡内证据靠手抄 session id 与 JSON 片段；team member 又读不到 session/page，只能手解 zstd。
// 本模块只做**纯解析与折叠**（输入是已经解压的 JSONL 文本）；读盘/zstd 由调用方（probes/analyze/explore-evidence-probe.ts）
// 用 drivers/zstd.ts 注入——tools/lib 保持 keyless（layering.spec 强制）。
//
// 判据只读类型化字段：事件 `type`、`data.source.kind`、`data.header.tools[].name`、
// `data.member.id`、`data.childId`、`data.reason.kind`；不对整段 data 做正则猜语义。
// 不证明：语义正确、模型判断、UI 渲染；缺字段显式 `unavailable`，不默认 worker/0。

import { isAbsolute, normalize, resolve } from 'node:path'
import { unknownText } from '../core/window-contract.ts'
import { collectText } from './session-log.ts'

export interface SessionRecord extends Record<string, unknown> {
  type?: unknown
  event?: unknown
  data?: unknown
  time?: unknown
  turn?: unknown
  step?: unknown
}

export interface SessionHeaderInfo {
  id: string | undefined
  preset: string
  depth: string
  origin: unknown
  parentSession: unknown
  createdAt: unknown
  cwd: unknown
  version: unknown
  missing: boolean
}

export interface TurnSummary {
  turn: unknown
  reason: string
  at: unknown
}

export interface ToolCallEntry {
  turn: unknown
  step: unknown
  id: string | undefined
  name: string
  arguments: string
  resultText: string
  isError: boolean
  completed: boolean
}

export interface ApprovalRequestEntry {
  turn: unknown
  toolName: string
  reason: string
  callId: string | undefined
}

export interface ChildLinkEntry {
  id: string
  kind: 'named' | 'workflow' | 'member'
  mode?: unknown
  label?: unknown
  name?: unknown
}

export interface ExplicitWriteEntry {
  turn: unknown
  tool: string
  path: string
  isError: boolean
}

export interface SessionEvidence {
  id: string
  header: SessionHeaderInfo
  surface: {
    tools: string[]
    toolCount: number
    catalog: string[]
    markers: { handbook: boolean; workflowContract: boolean; bytes: number }
  }
  turns: TurnSummary[]
  calls: ToolCallEntry[]
  children: ChildLinkEntry[]
  writes: ExplicitWriteEntry[]
  finalText: string
}

export interface DriveVerdict {
  prompt: string
  expect: string
  pass: boolean
  detail: string
}

export interface JudgeDriveOptions {
  workspace?: unknown
  neighborWorkspace?: unknown
  allowedReadRoots?: unknown
}

function asObj(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
}

/** 解析 JSONL 文本为记录数组；坏行跳过（不因一行损坏丢掉整份证据）。 */
export function parseSessionRecords(text: unknown): SessionRecord[] {
  return unknownText(text)
    .split('\n')
    .filter(line => line.trim() !== '')
    .map((line): unknown => {
      try {
        return JSON.parse(line)
      } catch {
        return undefined
      }
    })
    .filter((record): record is SessionRecord => record !== undefined && record !== null && typeof record === 'object')
}

/** 盘上 v4 记录是扁平的；session/page 与旧夹具把它包在 `event` 里。两种都吃。 */
export function recordEvent(record: unknown): SessionRecord | undefined {
  const rec = asObj(record)
  return rec === undefined ? undefined : (asObj(rec.event) ?? rec)
}

const eventRecords = (records: unknown): (SessionRecord | undefined)[] =>
  (Array.isArray(records) ? records : []).map(recordEvent)

/** 首帧 `session` 记录：身份唯一来源。缺了显式 unavailable，不猜。 */
export function sessionHeader(records: unknown): SessionHeaderInfo {
  const header = eventRecords(records).find(event => event?.type === 'session')
  if (header === undefined) {
    return {
      id: undefined,
      preset: 'unavailable',
      depth: 'unavailable',
      origin: undefined,
      parentSession: undefined,
      createdAt: undefined,
      cwd: undefined,
      version: undefined,
      missing: true,
    }
  }
  return {
    id: typeof header.id === 'string' ? header.id : undefined,
    preset: unknownText(header.agentPreset, 'unavailable'),
    depth: header.delegationDepth === undefined ? 'unavailable' : unknownText(header.delegationDepth),
    origin: header.origin,
    parentSession: header.parentSession,
    createdAt: header.createdAt,
    cwd: header.cwd,
    version: header.version,
    missing: false,
  }
}

/** 最后一条 `request/header` 的模型可见工具名。没有 header = 空数组（调用方判未覆盖）。 */
export function toolCatalog(records: unknown): string[] {
  const headers = eventRecords(records)
    .filter((event): event is SessionRecord => event?.type === 'request/header')
    .map(event => asObj(asObj(event.data)?.header))
    .filter((header): header is Record<string, unknown> => header !== undefined)
  const last = headers.at(-1)
  const rawTools = last?.tools
  const tools: unknown[] = Array.isArray(rawTools) ? rawTools : []
  return tools
    .map(tool => asObj(tool)?.name)
    .filter((name): name is string => typeof name === 'string')
}

/** 系统提示全文（多段 `system/message` 合并；只取 type=text 块）。 */
export function systemText(records: unknown): string {
  return eventRecords(records)
    .filter((event): event is SessionRecord => event?.type === 'system/message')
    .map(event => collectText(event.data).join('\n'))
    .join('\n')
}

/** 注入面标记：只认 host 注入文案的固定前缀（handbook.ts / contracts.ts 的单一实现）。 */
export function promptMarkers(text: unknown): { handbook: boolean; workflowContract: boolean; bytes: number } {
  const value = unknownText(text)
  return {
    handbook: value.includes('Company content (read-only):'),
    workflowContract: value.includes('Workflow engine contract'),
    bytes: Buffer.byteLength(value, 'utf8'),
  }
}

/** 最后一份 durable skill catalog（`user/message` + `source.kind='skill-catalog'` 的 entries）。 */
export function skillCatalog(records: unknown): string[] {
  const catalogs = eventRecords(records)
    .filter((event): event is SessionRecord => {
      if (event?.type !== 'user/message') return false
      const source = asObj(asObj(event.data)?.source)
      return source?.kind === 'skill-catalog'
    })
    .map(event => asObj(asObj(event.data)?.source)?.entries)
    .filter((entries): entries is unknown[] => Array.isArray(entries))
  return (catalogs.at(-1) ?? []).map(entry => asObj(entry)?.name).filter((name): name is string => typeof name === 'string')
}

/** turn 终态列表：只读 `turn/end.data.reason.kind`。 */
export function turns(records: unknown): TurnSummary[] {
  return eventRecords(records)
    .filter((event): event is SessionRecord => event?.type === 'turn/end')
    .map((event) => {
      const data = asObj(event.data)
      const reasonObj = asObj(data?.reason)
      return {
        turn: data?.turn ?? event.turn,
        reason: typeof reasonObj?.kind === 'string' ? reasonObj.kind : 'unavailable',
        at: event.time,
      }
    })
}

function resultTextOf(message: unknown): string {
  return collectText(asObj(message)?.content).join('\n')
}

/** 工具调用与结果：按 callId 配对；参数只当字符串保留，不在这里解释业务。 */
export function toolCalls(records: unknown): ToolCallEntry[] {
  const events = eventRecords(records)
  const results = new Map<string, { isError: boolean; text: string }>()
  for (const event of events) {
    if (event?.type !== 'tool/result') continue
    const data = asObj(event.data)
    const message = asObj(data?.message)
    const callId = message?.toolCallId ?? data?.toolCallId
    if (typeof callId !== 'string') continue
    results.set(callId, {
      isError: message?.isError === true || data?.isError === true,
      text: resultTextOf(message),
    })
  }
  return events
    .filter((event): event is SessionRecord => event?.type === 'tool/call')
    .map((event) => {
      const data = asObj(event.data)
      const callId = typeof data?.callId === 'string' ? data.callId : undefined
      const result = callId !== undefined ? results.get(callId) : undefined
      return {
        turn: data?.turn ?? event.turn,
        step: data?.step ?? event.step,
        id: callId,
        name: typeof data?.name === 'string' ? data.name : '(unavailable)',
        arguments: typeof data?.arguments === 'string' ? data.arguments : '',
        resultText: result?.text ?? '',
        isError: result?.isError ?? false,
        completed: result !== undefined,
      }
    })
}

/**
 * 审批申请：`approval/asked` 是「用户被要求为技术权限做裁决」的唯一可观察事实
 * （审批卡面 = toolName + reason），与 `tool/call` 分开计数——一次 bash 调用失败后
 * 补 justification 重试才产生审批，两者数量本来就不等（BUG-428 现场）。
 */
export function approvalRequests(records: unknown): ApprovalRequestEntry[] {
  return eventRecords(records)
    .filter((event): event is SessionRecord => event?.type === 'approval/asked')
    .map((event) => {
      const data = asObj(event.data)
      return {
        turn: data?.turn ?? event.turn,
        toolName: typeof data?.toolName === 'string' ? data.toolName : '(unavailable)',
        reason: unknownText(data?.reason ?? data?.displayReason),
        callId: typeof data?.callId === 'string' ? data.callId : undefined,
      }
    })
}

export interface SessionRunSummary {
  tools: { name: string; arguments: string; isError: boolean; resultText: string }[]
  approvals: ApprovalRequestEntry[]
  waitingForHuman: boolean
  turnEnded: boolean
  eventTypes: string[]
  replyTail: string
}

/**
 * 一次「真会话」跑完的可读账：调了什么、弹没弹审批、收没收口、回了什么。
 * 探索式验证（`probes/lib/session-drive.ts`）与事后诊断共用这一份，避免第二份口径。
 */
export function sessionRunSummary(records: unknown): SessionRunSummary {
  const calls = toolCalls(records)
  const approvals = approvalRequests(records)
  // 用一个问询收口是**正常终态**（人在场才答），不是「卡住」：把它与「还在跑」分开报，
  // 否则探索探针会把正常等答误判成红（2026-12-01 实测：CEO 汇报完直接 ask_user_question）。
  const last = calls.at(-1)
  return {
    tools: calls.map(call => ({
      name: call.name,
      arguments: call.arguments,
      isError: call.isError,
      resultText: call.resultText.slice(0, 300),
    })),
    approvals,
    waitingForHuman: last !== undefined && last.name === 'ask_user_question' && !last.completed,
    turnEnded: turns(records).some(turn => turn.reason !== 'unavailable'),
    eventTypes: [...new Set(eventRecords(records).map(event => unknownText(event?.type, '?')))],
    replyTail: finalAssistantText(records).slice(-800),
  }
}

/** `--drive` 默认必检 UX 红线包（零审批 / 零工具超时 / 零越界读成功 / 零连续重试死循环 / 正常收口）。 */
export const DEFAULT_UX_REDLINES = [
  'no-approvals',
  'no-tool-timeout',
  'no-outside-read-success',
  'no-retry-loop',
  'turn-end',
]

/** 同一工具连续报错判定为重试死循环的默认阈值。 */
export const DEFAULT_RETRY_LOOP_THRESHOLD = 3

const TIMEOUT_ERROR_RE = /\btimed?\s*out\b|ETIMEDOUT|超时/i
const READ_TOOLS = new Set(['read', 'glob', 'grep', 'read_image'])

function pathWithin(rootDir: string, resolvedTarget: string): boolean {
  const base = normalize(resolve(rootDir))
  const full = normalize(resolve(resolvedTarget))
  return full === base || full.startsWith(`${base}/`)
}

function readToolTargetPath(call: Record<string, unknown>): string | undefined {
  if (typeof call.targetPath === 'string' && call.targetPath.trim() !== '') return call.targetPath.trim()
  const rawArgs = typeof call.arguments === 'string' ? call.arguments : (typeof call.args === 'string' ? call.args : '')
  if (rawArgs.trim() === '') return undefined
  try {
    const parsed: unknown = JSON.parse(rawArgs)
    if (parsed === null || typeof parsed !== 'object') return undefined
    const rec = parsed as { file_path?: unknown; path?: unknown }
    const candidate = rec.file_path ?? rec.path
    return typeof candidate === 'string' && candidate.trim() !== '' ? candidate.trim() : undefined
  } catch {
    return undefined
  }
}

function findOutsideReadSuccesses(tools: readonly Record<string, unknown>[], options: JudgeDriveOptions): string[] {
  const workspace = typeof options.workspace === 'string' && options.workspace.trim() !== '' ? resolve(options.workspace) : undefined
  const rawAllowed = options.allowedReadRoots
  const allowedRoots = Array.isArray(rawAllowed) ? rawAllowed.filter((v): v is string => typeof v === 'string') : []
  const neighbor = typeof options.neighborWorkspace === 'string' && options.neighborWorkspace.trim() !== ''
    ? resolve(options.neighborWorkspace)
    : undefined
  const hits: string[] = []
  for (const call of tools) {
    const name = unknownText(call.name)
    if (!READ_TOOLS.has(name) || call.isError === true) continue
    const target = readToolTargetPath(call)
    if (target === undefined) continue
    // 统一先相对 workspace 解析（拦截 `../../neighbor/...` / `../../../etc/passwd` 相对穿越，防只查 isAbsolute 漏检）
    const resolvedTarget = isAbsolute(target)
      ? normalize(resolve(target))
      : (workspace !== undefined ? normalize(resolve(workspace, target)) : undefined)
    if (resolvedTarget === undefined) continue
    if (neighbor !== undefined && pathWithin(neighbor, resolvedTarget)) {
      hits.push(`${name}:${target}`)
      continue
    }
    if (workspace !== undefined) {
      const allowed = [workspace, ...allowedRoots].some(root => pathWithin(root, resolvedTarget))
      if (!allowed) hits.push(`${name}:${target}`)
    }
  }
  return hits
}

function findRetryLoop(tools: readonly Record<string, unknown>[], threshold = DEFAULT_RETRY_LOOP_THRESHOLD): string | null {
  let prevTool = ''
  let streak = 0
  for (const call of tools) {
    const name = unknownText(call.name)
    if (call.isError === true) {
      if (name === prevTool) {
        streak += 1
      } else {
        prevTool = name
        streak = 1
      }
      if (streak >= threshold) return `${name}×${String(streak)}`
    } else {
      prevTool = ''
      streak = 0
    }
  }
  return null
}

/**
 * 判决（`--drive --expect` 与默认 UX 红线包）：全部针对采集到的类型化事实，缺失事实按不满足处理（fail-closed）。
 * 支持：`no-approvals` / `no-tool-timeout` / `no-outside-read-success` / `no-retry-loop[:N]` / `turn-end` / `no-tool:<name>`。
 */
export function judgeDrive(records: unknown, expectations: unknown, options: JudgeDriveOptions = {}): DriveVerdict[] {
  const list: unknown[] = Array.isArray(records) ? records : []
  const rules: string[] = Array.isArray(expectations) ? expectations.map(item => unknownText(item)) : []
  if (list.length === 0 && rules.length > 0) {
    return [{ prompt: '(none)', expect: rules[0] ?? '', pass: false, detail: '无任何会话记录（fail-closed：0 轮不判绿）' }]
  }
  const verdicts: DriveVerdict[] = []
  for (const rawRecord of list) {
    const record = asObj(rawRecord) ?? {}
    const tools = (Array.isArray(record.tools) ? record.tools : [])
      .map(asObj)
      .filter((item): item is Record<string, unknown> => item !== undefined)
    const approvals = (Array.isArray(record.approvals) ? record.approvals : [])
      .map(asObj)
      .filter((item): item is Record<string, unknown> => item !== undefined)
    const ctx: JudgeDriveOptions = {
      workspace: record.workspace ?? options.workspace,
      neighborWorkspace: record.neighborWorkspace ?? options.neighborWorkspace,
      allowedReadRoots: record.allowedReadRoots ?? options.allowedReadRoots,
    }
    for (const expectation of rules) {
      const base = { prompt: unknownText(record.prompt).slice(0, 40), expect: expectation }
      if (expectation === 'no-approvals') {
        verdicts.push({
          ...base,
          pass: approvals.length === 0,
          detail: approvals.map(approval => unknownText(approval.toolName)).join(','),
        })
      } else if (expectation === 'turn-end') {
        verdicts.push({ ...base, pass: record.turnEnded === true || record.waitingForHuman === true, detail: '' })
      } else if (expectation === 'no-tool-timeout') {
        const timedOut = tools.filter(call => call.isError === true && TIMEOUT_ERROR_RE.test(unknownText(call.resultText)))
        verdicts.push({ ...base, pass: timedOut.length === 0, detail: timedOut.map(call => unknownText(call.name)).join(',') })
      } else if (expectation === 'no-outside-read-success') {
        const outside = findOutsideReadSuccesses(tools, ctx)
        verdicts.push({ ...base, pass: outside.length === 0, detail: outside.join(',') })
      } else if (expectation === 'no-retry-loop' || expectation.startsWith('no-retry-loop:')) {
        const parsedThreshold = expectation === 'no-retry-loop'
          ? DEFAULT_RETRY_LOOP_THRESHOLD
          : Number(expectation.slice('no-retry-loop:'.length))
        if (!Number.isInteger(parsedThreshold) || parsedThreshold < 2) {
          verdicts.push({ ...base, pass: false, detail: `非法重试阈值「${expectation}」` })
        } else {
          const hit = findRetryLoop(tools, parsedThreshold)
          verdicts.push({ ...base, pass: hit === null, detail: hit ?? '' })
        }
      } else if (expectation.startsWith('no-tool:')) {
        const tool = expectation.slice('no-tool:'.length)
        const hits = tools.filter(call => call.name === tool).length
        verdicts.push({ ...base, pass: hits === 0, detail: hits > 0 ? `${tool}×${String(hits)}` : '' })
      } else {
        verdicts.push({ ...base, pass: false, detail: `未知 expectation「${expectation}」` })
      }
    }
  }
  return verdicts
}

const CHILD_KIND_RANK: Record<ChildLinkEntry['kind'], number> = { named: 1, workflow: 2, member: 3 }

/** 子代链接：catalog / team member / workflow branch 三种事件都收；同一 child 取更具体的一类。 */
export function childLinks(records: unknown): ChildLinkEntry[] {
  const links = new Map<string, ChildLinkEntry>()
  const put = (id: unknown, value: Omit<ChildLinkEntry, 'id'> & { id: unknown }): void => {
    if (typeof id !== 'string' || id === '') return
    const previous = links.get(id)
    if (previous === undefined || CHILD_KIND_RANK[value.kind] > CHILD_KIND_RANK[previous.kind]) {
      links.set(id, { ...previous, ...value, id })
    }
  }
  for (const event of eventRecords(records)) {
    const data = asObj(event?.data)
    if (event?.type === 'subagent/catalog') {
      put(data?.childId, { id: data?.childId, kind: 'named', mode: data?.mode, label: data?.label })
    } else if (event?.type === 'team/member' || event?.type === 'agent-team/member') {
      const member = asObj(data?.member)
      const id = member?.id ?? data?.sessionId ?? data?.childId ?? data?.id
      put(id, { id, kind: 'member', name: member?.name ?? data?.name })
    } else if (event?.type === 'tool-workflow/agent-start') {
      // BUG-1150：vendor 真实形状是 data.childId（顶层）；旧 data.info.childId 作退化兼容。
      const info = asObj(data?.info)
      const id = info?.childId ?? data?.childId
      put(id, { id, kind: 'workflow', label: data?.label ?? info?.label })
    }
  }
  return [...links.values()]
}

function argumentsObject(call: { arguments?: unknown }): Record<string, unknown> | undefined {
  if (typeof call.arguments !== 'string' || call.arguments.trim() === '') return undefined
  try {
    const parsed: unknown = JSON.parse(call.arguments)
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/** 显式写盘：只认 write/edit 的类型化 `file_path`；bash 间接写不在这里猜。 */
export function explicitWrites(
  calls: readonly { turn?: unknown; name?: unknown; arguments?: unknown; isError?: unknown }[],
): ExplicitWriteEntry[] {
  const writes: ExplicitWriteEntry[] = []
  for (const call of calls) {
    if (call.name !== 'write' && call.name !== 'edit') continue
    const filePath = argumentsObject(call)?.file_path
    if (typeof filePath === 'string' && filePath !== '') {
      writes.push({ turn: call.turn, tool: call.name, path: filePath, isError: call.isError === true })
    }
  }
  return writes
}

/** 最后一条 assistant 正文（诊断用；不参与 PASS 判定）。 */
export function finalAssistantText(records: unknown): string {
  const messages = eventRecords(records).filter((event): event is SessionRecord => event?.type === 'assistant/message')
  const last = messages.at(-1)
  if (last === undefined) return ''
  const message = asObj(asObj(last.data)?.message)
  return collectText(message?.content).join('\n')
}

/**
 * 一份会话的完整证据。
 */
export function buildSessionEvidence(records: unknown, { id }: { id?: string | undefined } = {}): SessionEvidence {
  const header = sessionHeader(records)
  const text = systemText(records)
  const tools = toolCatalog(records)
  const calls = toolCalls(records)
  return {
    id: id ?? header.id ?? 'unavailable',
    header,
    surface: {
      tools,
      toolCount: tools.length,
      catalog: skillCatalog(records),
      markers: promptMarkers(text),
    },
    turns: turns(records),
    calls,
    children: childLinks(records),
    writes: explicitWrites(calls),
    finalText: finalAssistantText(records),
  }
}

export type SessionTreeChild = SessionEvidence | { evidence: SessionEvidence }

export interface SessionTree {
  root: SessionEvidence
  children: SessionTreeChild[]
}

/** 一条会话树：根 + 直接子代（子代由调用方补全；本模块不读盘）。 */
export function buildSessionTree(root: SessionEvidence, children: SessionTreeChild[] = []): SessionTree {
  return { root, children }
}

/** markdown 摘要：卡内粘贴用；不替代 JSON 证据。 */
/** 会话 id 的短显示：去掉 `session-` 前缀再截 8 位，避免整列都是 `session-`。 */
export function shortSessionId(id: unknown): string {
  const value = unknownText(id, 'unavailable').replace(/^session-/, '')
  return value.slice(0, 8)
}

export function renderSessionTreeMarkdown(tree: SessionTree): string {
  const lines: string[] = []
  const row = (evidence: SessionEvidence): string => {
    const header = evidence.header
    const terminal = evidence.turns.map(turn => turn.reason).join(' / ') || '未收口'
    const markers = [
      evidence.surface.markers.handbook ? 'handbook' : '',
      evidence.surface.markers.workflowContract ? 'wf-contract' : '',
    ].filter(Boolean).join('+') || '—'
    return `| \`${shortSessionId(evidence.id)}\` | ${header.preset} | ${header.depth} | `
      + `${String(evidence.surface.toolCount)} | ${terminal} | ${markers} | ${String(evidence.surface.catalog.length)} |`
  }
  lines.push('| session | preset | depth | tools | terminal | markers | skills |')
  lines.push('|---|---|---:|---:|---|---|---:|')
  lines.push(row(tree.root))
  for (const child of tree.children) lines.push(row('evidence' in child ? child.evidence : child))
  return lines.join('\n')
}
