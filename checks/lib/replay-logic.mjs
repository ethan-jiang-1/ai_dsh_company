import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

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

/**
 * Replace time-context samples and posture values while preserving event types, positions, and sources.
 * Non-JSON lines and JSON events whose types are not posture events remain unchanged apart from clock replacement.
 * @param {string} text - JSONL session fixture text.
 * @returns {string} The fixture with volatile time-context and posture values stabilized.
 */
export function normalizeReplayTimeContext(text) {
  return text
    .replace(TIME_CONTEXT_SAMPLE, '<time-context-sample>')
    .replace(TIME_CONTEXT_ELAPSED, '$1<time-context-elapsed>')
    .replace(HARNESS_SOURCE_SENTENCE, '$1\\"<harness-source>\\"')
    .replace(WEB_SURFACE_SENTENCE, '$1\\"<web-surface>\\"')
    .replace(HARNESS_SOURCE_SECTION, '$1<harness-source>$2')
    .replace(WEB_SURFACE_SECTION, '$1<web-surface>$2')
    .split(/\r?\n/)
    .map(line => {
      if (!line.includes('"sandbox/mode"') && !line.includes('"approval/policy"') && !line.includes('"permission/preset"') && !line.includes('"plugin:company/')) return line
      try {
        const parsed = JSON.parse(line)
        if (typeof parsed.type === 'string' && parsed.type.startsWith('plugin:company/') && parsed.data && typeof parsed.data.durationMs === 'number') {
          return JSON.stringify({ ...parsed, data: { ...parsed.data, durationMs: 0 } })
        }
        if (!POSTURE_EVENT_TYPES.has(parsed.type)) return line
        /** @type {Record<string, unknown>} */
        const data = {}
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
 * @param {string} text - JSONL session fixture text.
 * @returns {string} Text with replay workspace paths replaced by `{{replay-root}}`.
 */
export function normalizeReplayTempPaths(text) {
  return text.replace(REPLAY_TEMP_PATH, '{{replay-root}}')
}

/**
 * Stabilize host-specific checkout root and temp replay roots inside extracted system-prompt sidecars.
 * @param {string} prompt - Extracted system prompt text.
 * @param {string} repoRoot - Current repository root path.
 * @returns {string} Portable sidecar text without host-specific paths.
 */
export function normalizeReplayPromptPaths(prompt, repoRoot) {
  const withoutRepo = repoRoot ? prompt.split(repoRoot).join('{{repoRoot}}') : prompt
  return withoutRepo.replace(/(?:\/private)?\/(?:var\/folders\/[^\s"']+|tmp)\/dsh-replay-[a-z0-9-]+-[A-Za-z0-9]+/g, '{{replay-root}}')
    .replace(REPLAY_TEMP_PATH, '{{replay-root}}')
}

/**
 * Enumerate all replay scenarios declared `replayEligible: runnable` on disk.
 * @param {string} repoRoot - Repository root path.
 * @returns {string[]} Sorted runnable scenario names.
 */
export function listRunnableReplayScenes(repoRoot) {
  const replayRoot = join(repoRoot, 'snapshots/replay')
  if (!existsSync(replayRoot)) return []
  return readdirSync(replayRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !entry.isSymbolicLink())
    .map(entry => entry.name)
    .sort()
    .filter(scene => {
      const ymlPath = join(replayRoot, scene, 'snapshot.yml')
      if (!existsSync(ymlPath)) return false
      return /^replayEligible:\s*runnable\s*$/m.test(readFileSync(ymlPath, 'utf8'))
    })
}

/** @typedef {Record<string, unknown> & { type?: string }} ReplayRecord */
/** @typedef {{ sessionIndex: number, rowIndex: number, expected: ReplayRecord | undefined, actual: ReplayRecord | undefined }} ReplayRecordDifference */
/** @typedef {{ sessionIndex: number, differingIndex: number, expectedRows: string[], actualRows: string[] }} ReplayPresenceDifference */

/**
 * Apply the full ordered-record judge or the presence judge for team member/task rows.
 * Full reports the first unequal record in each actual session; presence compares the sorted JSON rows
 * for only `team/member` and `team/task`, preserving the replay smoke's current missing-session behavior.
 * @param {ReplayRecord[][]} actualSessions - Per-session normalized records from the replay run.
 * @param {ReplayRecord[][]} expectedSessions - Per-session normalized fixture records.
 * @param {'full' | 'presence'} [mode='full'] - Ordered records or member/task rows.
 * @returns {(ReplayRecordDifference | ReplayPresenceDifference)[]} One difference record per mismatching actual session.
 */
export function judgeReplaySessions(actualSessions, expectedSessions, mode = 'full') {
  if (mode === 'presence') {
    const differences = []
    for (const [sessionIndex, actual] of actualSessions.entries()) {
      const expected = expectedSessions[sessionIndex] ?? []
      /** @param {ReplayRecord[]} rows @returns {string[]} */
      const pick = rows => rows
        .filter(row => typeof row.type === 'string' && ['team/member', 'team/task', 'subagent/catalog'].includes(row.type))
        .map(row => JSON.stringify(row)).sort()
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
    return differences
  }

  const differences = []
  for (const [sessionIndex, actual] of actualSessions.entries()) {
    const expected = expectedSessions[sessionIndex] ?? []
    for (let rowIndex = 0; rowIndex < Math.max(actual.length, expected.length); rowIndex++) {
      if (JSON.stringify(actual[rowIndex]) !== JSON.stringify(expected[rowIndex])) {
        differences.push({ sessionIndex, rowIndex, expected: expected[rowIndex], actual: actual[rowIndex] })
        break
      }
    }
  }
  return differences
}

const REPLAY_FIXTURE_FILE = /^session(?:\.([1-9]\d*))?(?:\.v([1-9]\d*))?\.jsonl$/u
const WEB_URL_IN_PROMPT = /DeepSeek Harness Web GUI at (http:\/\/127\.0\.0\.1:\d+)/

/**
 * Parse a canonical replay session fixture filename (`session[.k].v<N>.jsonl`).
 * @param {string} name
 * @returns {{ index: number, version: number, name: string } | undefined}
 */
export function parseReplayFixtureName(name) {
  const match = REPLAY_FIXTURE_FILE.exec(name)
  if (match === null) return undefined
  const index = match[1] === undefined ? 0 : Number(match[1])
  const version = match[2] === undefined ? 0 : Number(match[2])
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(version)) return undefined
  return { index, version, name }
}

/**
 * Verify that a fixture filename's physical generation matches the JSONL header `"version"`.
 * @param {string} name
 * @param {string} content
 * @returns {{ ok: true, index: number, version: number } | { ok: false, reason: string }}
 */
export function verifyReplayFixtureVersion(name, content) {
  const parsed = parseReplayFixtureName(name)
  if (parsed === undefined) return { ok: false, reason: `${name} 不是规范回放夹具文件名` }
  const firstLine = String(content ?? '').split(/\r?\n/u).find(line => line.trim() !== '')
  if (firstLine === undefined) return { ok: false, reason: `${name} 为空文件，缺 session header` }
  let header
  try {
    header = JSON.parse(firstLine)
  } catch {
    return { ok: false, reason: `${name} 首行不是合法 JSON` }
  }
  if (!header || typeof header !== 'object' || Array.isArray(header) || header.type !== 'session') {
    return { ok: false, reason: `${name} 首行 type 必须是 "session"` }
  }
  const declaredVersion = header.version === undefined ? 0 : header.version
  if (!Number.isSafeInteger(declaredVersion) || declaredVersion < 0) {
    return { ok: false, reason: `${name} header.version 非法：${String(header.version)}` }
  }
  if (declaredVersion !== parsed.version) {
    return { ok: false, reason: `${name} 文件名声明 v${String(parsed.version)}，但首行声明 "version": ${String(declaredVersion)}（世代名与内容错配）` }
  }
  return { ok: true, index: parsed.index, version: parsed.version }
}

/** @param {string} text @returns {any[]} */
export function parseJsonlRecords(text) {
  return String(text ?? '').split(/\r?\n/u).filter(line => line.trim() !== '').map(line => JSON.parse(line))
}

/** @param {string} text @returns {Record<string, any>} */
export function headerOfSessionLog(text) {
  return parseJsonlRecords(text)[0] ?? {}
}

/** @param {Record<string, any> | undefined} meta @returns {number} */
export function declaredChildrenCount(meta) {
  const children = meta?.session?.children
  if (children === undefined || children === null) return 0
  return Array.isArray(children) ? children.length : 1
}

/** @param {string[]} texts @returns {{ sessionIds: string[], cwd: string }} */
export function runSessionCtx(texts) {
  const firstHeader = headerOfSessionLog(texts[0] ?? '')
  return {
    sessionIds: texts.map(t => String(headerOfSessionLog(t).id ?? '')).filter(id => id !== ''),
    cwd: typeof firstHeader.cwd === 'string' ? firstHeader.cwd : '',
  }
}

/** @param {string} text @returns {{ provider: string, model: string }} */
export function modelFromSessionLog(text) {
  for (const record of parseJsonlRecords(text)) {
    if (record.type !== 'request/header') continue
    const config = record.data?.header?.config ?? {}
    if (typeof config.provider === 'string' && typeof config.model === 'string') {
      return { provider: config.provider, model: config.model }
    }
  }
  throw new Error('录制里没有 request/header 模型信息')
}

/** @param {string} text @returns {string[]} */
export function tasksFromSessionLog(text) {
  const out = []
  for (const record of parseJsonlRecords(text)) {
    if (record.type !== 'user/message') continue
    const msg = record.data
    if (msg?.source?.kind !== 'user' || !Array.isArray(msg.content)) continue
    if (msg.content.length === 1 && msg.content[0]?.type === 'text' && typeof msg.content[0].text === 'string') {
      out.push(msg.content[0].text)
    }
  }
  if (out.length === 0) throw new Error('录制里提取不到用户任务（source.kind=user 的单文本块）')
  return out
}

/** @param {string} text @returns {string} */
export function webUrlFromPrompt(text) {
  return WEB_URL_IN_PROMPT.exec(text)?.[1] ?? ''
}

/** @param {string} text @returns {string} */
export function tokenizeDeliveryBarrier(text) {
  return String(text).replace(/(\{"type":"session-log-deepseek\/delivery-accepted","data":\{[^}]*?"throughSeq":)\d+/g, '$1"<delivery-barrier>"')
}

/**
 * Split normalized session log into ordered sequence (excluding timing-sensitive delivery plumbing) + sorted deliveries.
 * @param {string} log
 * @returns {{ sequence: any[], deliveries: string[] }}
 */
export function splitDeliveryPlumbing(log) {
  const sequence = []
  const deliveries = []
  for (const line of String(log).split('\n')) {
    if (line.trim() === '') continue
    const record = JSON.parse(line)
    if (record.type === 'session-log-deepseek/delivery-accepted') continue
    if (record.type === 'agent/inbox/spliced') {
      const inserted = record.data?.inserted
      if (Array.isArray(inserted) && inserted.length > 0) deliveries.push(JSON.stringify(inserted))
      continue
    }
    sequence.push(record)
  }
  return { sequence, deliveries: deliveries.sort() }
}

/** @param {string} expected @param {string} actual @returns {string} */
export function firstTextDiff(expected, actual) {
  const e = expected.split('\n')
  const a = actual.split('\n')
  for (let i = 0; i < Math.max(e.length, a.length); i++) {
    if (e[i] !== a[i]) return `第 ${String(i + 1)} 行：期望 ${JSON.stringify(e[i] ?? '(缺)').slice(0, 160)} / 实际 ${JSON.stringify(a[i] ?? '(缺)').slice(0, 160)}`
  }
  return '内容一致（可能是行尾差异）'
}

/** @param {string} expected @param {string} actual @returns {string} */
export function charTextDiff(expected, actual) {
  const e = String(expected)
  const a = String(actual)
  let at = 0
  while (at < e.length && at < a.length && e[at] === a[at]) at++
  const win = s => s.slice(Math.max(0, at - 60), at + 120).replace(/\n/g, '\\n')
  return `首差@字符${String(at)}：期望 …${win(e)}… / 实际 …${win(a)}…`
}

/**
 * 非写入场景的「workspace 未变化」判据：同一棵树的前后快照做零 diff 比较。
 * 为什么需要：没有独立 oracle 的场景此前只打印 SKIP，意外落盘无人知晓（DSH: 未声明写入的场景应检查未变化）。
 * @param {Map<string, Buffer>} before - 回放前的完整树快照（`workspaceTree`）。
 * @param {Map<string, Buffer>} after - 回放后的完整树快照。
 * @param {readonly string[]} [ignorePrefixes] - 按路径前缀豁免的子树（如 `.dsh-company/`：非 oracle 场景里它就是宿主公司态）。
 * @returns {string[]} `missing:` / `extra:` / `content:` 三类差异；空数组 = 未变化。
 */
export function diffWorkspaceSnapshots(before, after, ignorePrefixes = []) {
  const ignored = name => ignorePrefixes.some(prefix => name === prefix.slice(0, -1) || name.startsWith(prefix))
  return [
    ...[...before.keys()].filter(name => !after.has(name) && !ignored(name)).map(name => `missing: ${name}`),
    ...[...after.keys()].filter(name => !before.has(name) && !ignored(name)).map(name => `extra: ${name}`),
    ...[...before].filter(([name, bytes]) => after.has(name) && !bytes.equals(after.get(name)) && !ignored(name)).map(([name]) => `content: ${name}`),
  ]
}
