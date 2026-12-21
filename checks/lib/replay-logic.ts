import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unknownText } from '../../tools/lib/core/window-contract.ts'

// The date channel injects the current time into durable user/message content, so recordings and replays cannot
// compare until both the sampled ISO timestamp and rhythm-dependent elapsed duration use stable tokens.
// Sandbox/mode, approval/policy, and permission/preset values are machine policy (tools/dev/env.sh's Seatbelt result),
// not scenario semantics. Preserve each event's type, position, and `source`, so permission-sequence drift remains red.
// Same doctrine for the runtime-context snapshot's harness:source / app:web-surface sections: which checkout is
// installed and which port the web surface booted on differ per machine and per launch (0.2.1 重录实测：录制机带
// dev checkout 行 + 随机端口，重放两段全红且 diff 都落在这一节)。Section NAME and position stay asserted.
const TIME_CONTEXT_SAMPLE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}\[[^\]"]*\]/g
const TIME_CONTEXT_ELAPSED = /(Elapsed since the preceding model-visible message: )[^"\\\n]*/g
const POSTURE_EVENT_TYPES = new Set(['sandbox/mode', 'approval/policy', 'permission/preset'])
// Deployment identity inside the runtime-context snapshot: the implementation checkout (dev VSIX vs installed
// npm CLI) and the web port (OS-assigned each boot) are properties of THIS machine and THIS process launch, not
// of the scenario. Whole section text is replaced so a machine without the checkout matches one with it.
const HARNESS_SOURCE_SECTION = /(\{"name":"harness:source","text":")(?:[^"\\]|\\.)*("\})/g
const WEB_SURFACE_SECTION = /(\{"name":"app:web-surface","text":")(?:[^"\\]|\\.)*("\})/g
// 同一段文字在 content 正文里也有一份（sections 只是它的投影）；只 token 化 sections 会让正文继续漂。
const HARNESS_SOURCE_SENTENCE = /(Current DeepSeek Harness implementation checkout: )\\"[^"\\]*\\"/g
const WEB_SURFACE_SENTENCE = /(Current DeepSeek Harness Web GUI URL: )\\"[^"\\]*\\"/g

export type ReplayRecord = Record<string, unknown> & { type?: string }

export interface ReplayRecordDifference {
  sessionIndex: number
  rowIndex: number
  expected: ReplayRecord | undefined
  actual: ReplayRecord | undefined
}

export interface ReplayPresenceDifference {
  sessionIndex: number
  differingIndex: number
  expectedRows: string[]
  actualRows: string[]
}

/**
 * Replace time-context samples and posture values while preserving event types, positions, and sources.
 * Non-JSON lines and JSON events whose types are not posture events remain unchanged apart from clock replacement.
 */
export function normalizeReplayTimeContext(text: string): string {
  return text
    .replace(TIME_CONTEXT_SAMPLE, '<time-context-sample>')
    .replace(TIME_CONTEXT_ELAPSED, '$1<time-context-elapsed>')
    .replace(HARNESS_SOURCE_SENTENCE, '$1\\"<harness-source>\\"')
    .replace(WEB_SURFACE_SENTENCE, '$1\\"<web-surface>\\"')
    .replace(HARNESS_SOURCE_SECTION, '$1<harness-source>$2')
    .replace(WEB_SURFACE_SECTION, '$1<web-surface>$2')
    .split(/\r?\n/)
    .map((line) => {
      if (!line.includes('"sandbox/mode"') && !line.includes('"approval/policy"') && !line.includes('"permission/preset"') && !line.includes('"plugin:company/')) return line
      try {
        const parsed = JSON.parse(line) as { type?: unknown; data?: Record<string, unknown> | null }
        if (typeof parsed.type === 'string' && parsed.type.startsWith('plugin:company/') && parsed.data && typeof parsed.data.durationMs === 'number') {
          return JSON.stringify({ ...parsed, data: { ...parsed.data, durationMs: 0 } })
        }
        if (typeof parsed.type !== 'string' || !POSTURE_EVENT_TYPES.has(parsed.type)) return line
        const data: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(parsed.data ?? {})) data[key] = key === 'source' ? value : '{{posture}}'
        return JSON.stringify({ ...parsed, data })
      } catch { return line } // Non-JSON rows are symmetric across recording and replay.
    })
    .join('\n')
}

// 重放工作区每次运行都是新建的临时目录（`dsh-replay-<场景>-<随机后缀>`）；模型会把 cwd 复述进回复正文
// （2026-10-23 r3 第八次录制实测：「工作目录已切换到 …/dsh-replay-r3-delegation-avsDnB」），同一条回复
// 在录制/重放两侧必然不同。这是环境噪音，不是场景语义——两侧对称替换成稳定 token。
const REPLAY_TEMP_PATH = /dsh-replay-[a-z0-9-]+-[A-Za-z0-9]+(?!["A-Za-z0-9-])/g

/**
 * Stabilize the per-run replay workspace path echoed into message text.
 */
export function normalizeReplayTempPaths(text: string): string {
  return text.replace(REPLAY_TEMP_PATH, '{{replay-root}}')
}

/**
 * Stabilize host-specific checkout root and temp replay roots inside extracted system-prompt sidecars.
 */
export function normalizeReplayPromptPaths(prompt: string, repoRoot: string): string {
  const withoutRepo = repoRoot ? prompt.split(repoRoot).join('{{repoRoot}}') : prompt
  return withoutRepo.replace(/(?:\/private)?\/(?:var\/folders\/[^\s"']+|tmp)\/dsh-replay-[a-z0-9-]+-[A-Za-z0-9]+/g, '{{replay-root}}')
    .replace(REPLAY_TEMP_PATH, '{{replay-root}}')
}

/**
 * Enumerate all replay scenarios declared `replayEligible: runnable` on disk.
 */
export function listRunnableReplayScenes(repoRoot: string): string[] {
  const replayRoot = join(repoRoot, 'snapshots/replay')
  if (!existsSync(replayRoot)) return []
  return readdirSync(replayRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !entry.isSymbolicLink())
    .map(entry => entry.name)
    .sort()
    .filter((scene) => {
      const ymlPath = join(replayRoot, scene, 'snapshot.yml')
      if (!existsSync(ymlPath)) return false
      return /^replayEligible:\s*runnable\s*$/m.test(readFileSync(ymlPath, 'utf8'))
    })
}

/**
 * Apply the full ordered-record judge or the presence judge for team member/task rows.
 * Full reports the first unequal record in each actual session; presence compares the sorted JSON rows
 * for only `team/member` and `team/task`, preserving the replay smoke's current missing-session behavior.
 */
export function judgeReplaySessions(
  actualSessions: readonly (readonly ReplayRecord[])[],
  expectedSessions: readonly (readonly ReplayRecord[])[],
  mode: 'full' | 'presence' = 'full',
): Array<ReplayRecordDifference | ReplayPresenceDifference> {
  if (mode === 'presence') {
    const differences: ReplayPresenceDifference[] = []
    const pick = (rows: readonly ReplayRecord[]): string[] => rows
      .filter(row => typeof row.type === 'string' && ['team/member', 'team/task', 'subagent/catalog'].includes(row.type))
      .map(row => JSON.stringify(row)).sort()
    for (const [sessionIndex, actual] of actualSessions.entries()) {
      const expected = expectedSessions[sessionIndex] ?? []
      const actualRows = pick(actual)
      const expectedRows = pick(expected)
      if (JSON.stringify(actualRows) !== JSON.stringify(expectedRows)) {
        differences.push({
          sessionIndex,
          differingIndex: actualRows.findIndex((row, index) => row !== expectedRows[index]),
          expectedRows,
          actualRows,
        })
      }
    }
    for (let sessionIndex = actualSessions.length; sessionIndex < expectedSessions.length; sessionIndex += 1) {
      const expectedRows = pick(expectedSessions[sessionIndex] ?? [])
      differences.push({ sessionIndex, differingIndex: 0, expectedRows, actualRows: [] })
    }
    for (let sessionIndex = expectedSessions.length; sessionIndex < actualSessions.length; sessionIndex += 1) {
      if (differences.some(difference => difference.sessionIndex === sessionIndex)) continue
      differences.push({ sessionIndex, differingIndex: 0, expectedRows: [], actualRows: pick(actualSessions[sessionIndex] ?? []) })
    }
    if (actualSessions.length === 0 && expectedSessions.length === 0) {
      differences.push({ sessionIndex: 0, differingIndex: 0, expectedRows: [], actualRows: [] })
    }
    return differences
  }

  const differences: ReplayRecordDifference[] = []
  for (const [sessionIndex, actual] of actualSessions.entries()) {
    const expected = expectedSessions[sessionIndex] ?? []
    for (let rowIndex = 0; rowIndex < Math.max(actual.length, expected.length); rowIndex++) {
      if (JSON.stringify(actual[rowIndex]) !== JSON.stringify(expected[rowIndex])) {
        differences.push({ sessionIndex, rowIndex, expected: expected[rowIndex], actual: actual[rowIndex] })
        break
      }
    }
  }
  for (let sessionIndex = actualSessions.length; sessionIndex < expectedSessions.length; sessionIndex += 1) {
    differences.push({ sessionIndex, rowIndex: 0, expected: expectedSessions[sessionIndex]?.[0], actual: undefined })
  }
  if (actualSessions.length === 0 && expectedSessions.length === 0) {
    differences.push({ sessionIndex: 0, rowIndex: 0, expected: undefined, actual: undefined })
  }
  return differences
}

const REPLAY_FIXTURE_FILE = /^session(?:\.([1-9]\d*))?(?:\.v([1-9]\d*))?\.jsonl$/u
const WEB_URL_IN_PROMPT = /DeepSeek Harness Web GUI at (http:\/\/127\.0\.0\.1:\d+)/

/**
 * Parse a canonical replay session fixture filename (`session[.k].v<N>.jsonl`).
 */
export function parseReplayFixtureName(name: string): { index: number; version: number; name: string } | undefined {
  const match = REPLAY_FIXTURE_FILE.exec(name)
  if (match === null) return undefined
  const index = match[1] === undefined ? 0 : Number(match[1])
  const version = match[2] === undefined ? 0 : Number(match[2])
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(version)) return undefined
  return { index, version, name }
}

/**
 * Verify that a fixture filename's physical generation matches the JSONL header `"version"`.
 */
export function verifyReplayFixtureVersion(
  name: string,
  content: unknown,
): { ok: true; index: number; version: number } | { ok: false; reason: string } {
  const parsed = parseReplayFixtureName(name)
  if (parsed === undefined) return { ok: false, reason: `${name} 不是规范回放夹具文件名` }
  const firstLine = unknownText(content).split(/\r?\n/u).find(line => line.trim() !== '')
  if (firstLine === undefined) return { ok: false, reason: `${name} 为空文件，缺 session header` }
  let header: unknown
  try {
    header = JSON.parse(firstLine)
  } catch {
    return { ok: false, reason: `${name} 首行不是合法 JSON` }
  }
  if (!header || typeof header !== 'object' || Array.isArray(header) || (header as { type?: unknown }).type !== 'session') {
    return { ok: false, reason: `${name} 首行 type 必须是 "session"` }
  }
  const rawVersion = (header as { version?: unknown }).version
  const declaredVersion = rawVersion === undefined ? 0 : rawVersion
  if (typeof declaredVersion !== 'number' || !Number.isSafeInteger(declaredVersion) || declaredVersion < 0) {
    return { ok: false, reason: `${name} header.version 非法：${String(rawVersion)}` }
  }
  if (declaredVersion !== parsed.version) {
    return { ok: false, reason: `${name} 文件名声明 v${String(parsed.version)}，但首行声明 "version": ${String(declaredVersion)}（世代名与内容错配）` }
  }
  return { ok: true, index: parsed.index, version: parsed.version }
}

export function parseJsonlRecords(text: unknown): ReplayRecord[] {
  return unknownText(text).split(/\r?\n/u).filter(line => line.trim() !== '').map(line => JSON.parse(line) as ReplayRecord)
}

export function headerOfSessionLog(text: unknown): ReplayRecord {
  return parseJsonlRecords(text)[0] ?? {}
}

export function declaredChildrenCount(meta: { session?: { children?: unknown } } | null | undefined): number {
  const children = meta?.session?.children
  if (children === undefined || children === null) return 0
  return Array.isArray(children) ? children.length : 1
}

export function runSessionCtx(texts: readonly string[]): { sessionIds: string[]; cwd: string } {
  const firstHeader = headerOfSessionLog(texts[0] ?? '')
  return {
    sessionIds: texts.map(t => unknownText(headerOfSessionLog(t).id)).filter(id => id !== ''),
    cwd: typeof firstHeader.cwd === 'string' ? firstHeader.cwd : '',
  }
}

export function modelFromSessionLog(text: unknown): { provider: string; model: string } {
  for (const record of parseJsonlRecords(text)) {
    if (record.type !== 'request/header') continue
    const data = record.data as { header?: { config?: { provider?: unknown; model?: unknown } } } | null | undefined
    const config = data?.header?.config ?? {}
    if (typeof config.provider === 'string' && typeof config.model === 'string') {
      return { provider: config.provider, model: config.model }
    }
  }
  throw new Error('录制里没有 request/header 模型信息')
}

export function tasksFromSessionLog(text: unknown): string[] {
  const out: string[] = []
  for (const record of parseJsonlRecords(text)) {
    if (record.type !== 'user/message') continue
    const msg = record.data as { source?: { kind?: unknown }; content?: unknown } | null | undefined
    if (msg?.source?.kind !== 'user' || !Array.isArray(msg.content)) continue
    const blocks = msg.content as Array<{ type?: unknown; text?: unknown } | null | undefined>
    if (blocks.length === 1 && blocks[0]?.type === 'text' && typeof blocks[0].text === 'string') {
      out.push(blocks[0].text)
    }
  }
  if (out.length === 0) throw new Error('录制里提取不到用户任务（source.kind=user 的单文本块）')
  return out
}

export function webUrlFromPrompt(text: string): string {
  return WEB_URL_IN_PROMPT.exec(text)?.[1] ?? ''
}

export function tokenizeDeliveryBarrier(text: unknown): string {
  return String(text).replace(/(\{"type":"session-log-deepseek\/delivery-accepted","data":\{[^}]*?"throughSeq":)\d+/g, '$1"<delivery-barrier>"')
}

/**
 * Split normalized session log into ordered sequence (excluding timing-sensitive delivery plumbing) + sorted deliveries.
 */
export function splitDeliveryPlumbing(log: unknown): { sequence: ReplayRecord[]; deliveries: string[] } {
  const sequence: ReplayRecord[] = []
  const deliveries: string[] = []
  for (const line of String(log).split('\n')) {
    if (line.trim() === '') continue
    const record = JSON.parse(line) as ReplayRecord
    if (record.type === 'session-log-deepseek/delivery-accepted') continue
    if (record.type === 'agent/inbox/spliced') {
      const inserted = (record.data as { inserted?: unknown } | null | undefined)?.inserted
      if (Array.isArray(inserted) && inserted.length > 0) deliveries.push(JSON.stringify(inserted))
      continue
    }
    sequence.push(record)
  }
  return { sequence, deliveries: deliveries.sort() }
}

export function firstTextDiff(expected: string, actual: string): string {
  const e = expected.split('\n')
  const a = actual.split('\n')
  for (let i = 0; i < Math.max(e.length, a.length); i++) {
    if (e[i] !== a[i]) return `第 ${String(i + 1)} 行：期望 ${JSON.stringify(e[i] ?? '(缺)').slice(0, 160)} / 实际 ${JSON.stringify(a[i] ?? '(缺)').slice(0, 160)}`
  }
  return '内容一致（可能是行尾差异）'
}

export function charTextDiff(expected: unknown, actual: unknown): string {
  const e = String(expected)
  const a = String(actual)
  let at = 0
  while (at < e.length && at < a.length && e.charAt(at) === a.charAt(at)) at++
  const win = (s: string): string => s.slice(Math.max(0, at - 60), at + 120).replace(/\n/g, '\\n')
  return `首差@字符${String(at)}：期望 …${win(e)}… / 实际 …${win(a)}…`
}

/**
 * 非写入场景的「workspace 未变化」判据：同一棵树的前后快照做零 diff 比较。
 * 为什么需要：没有独立 oracle 的场景此前只打印 SKIP，意外落盘无人知晓（DSH: 未声明写入的场景应检查未变化）。
 * @param before - 回放前的完整树快照（`workspaceTree`）。
 * @param after - 回放后的完整树快照。
 * @param ignorePrefixes - 按路径前缀豁免的子树（如 `.dsh-company/`：非 oracle 场景里它就是宿主公司态）。
 * @returns `missing:` / `extra:` / `content:` 三类差异；空数组 = 未变化。
 */
export function diffWorkspaceSnapshots(
  before: ReadonlyMap<string, Buffer>,
  after: ReadonlyMap<string, Buffer>,
  ignorePrefixes: readonly string[] = [],
): string[] {
  const ignored = (name: string): boolean => ignorePrefixes.some(prefix => name === prefix.slice(0, -1) || name.startsWith(prefix))
  return [
    ...[...before.keys()].filter(name => !after.has(name) && !ignored(name)).map(name => `missing: ${name}`),
    ...[...after.keys()].filter(name => !before.has(name) && !ignored(name)).map(name => `extra: ${name}`),
    ...[...before].filter(([name, bytes]) => {
      const next = after.get(name)
      return next !== undefined && !bytes.equals(next) && !ignored(name)
    }).map(([name]) => `content: ${name}`),
  ]
}
