// 纯逻辑：replay fixture 的注入面新鲜度判据（keyless，无 I/O）。
//
// 为什么（2026-10-20 BUG-r3 事故）：手册是会话注入内容——纯 docs 提交改了
// packages/company-pack/content/AGENTS.md，就等于改了回放输入；r3-delegation 的 full 档
// 「归一化零 diff」判据当晚被打红，而 pre-push 只跑 verify+test（不含 replay）、
// replay-scene-liveness 又按设计不跑进程——整条链没有任何东西能拦住或发现「注入面变了」。
// 本模块把「录制时的注入内容 vs 现行注入源」收成静态可比判据（不跑进程、秒级）。
//
// 分档（与 replay-smoke 的判据档位同源）：只有 **runnable + full 档**场景要求注入面新鲜——
// presence 档的判据本来就跳过内容比对（录制早于内容演进是其已知边界），不适用本判据。

import { unknownText } from '../../tools/lib/core/window-contract.ts'

/** 注入包裹里的起点标记（v2 agent-instructions 注入面与 v3 host systemPrompt section 注入面）。 */
const MARKER_V2 = 'Instructions from: AGENTS.md'
const MARKER_V3 = 'If `.dsh-company/overrides/...` exists, prefer the override for templates/charters/handbook.'
const V3_SECTION_BOUNDARIES = [
  '\n<!-- system/message change ',
  '\n\n本项目的启动策略（',
  '\n\nProject startup settings (',
  '\n\nProject startup strategy (',
  '\n\n⚠ 项目启动策略文件不可用',
  '\n\nWarning: startup settings file is unusable (',
  '\n\n⚠ Project startup strategy file unavailable',
  '\n\n\nAgent Teams is available in this session',
  '\n\nAgent Teams is available in this session',
  '\n\n\nCompany delegation · seat note',
  '\n\nCompany delegation · seat note',
  '\n\n\nTokens prefixed with @',
  '\n\nTokens prefixed with @',
  '\n\n\nCheck the [exit code: N]',
  '\n\nCheck the [exit code: N]',
]

export interface HandbookDrift {
  line: number
  recorded: string
  current: string
}

export interface FixtureHandbookEntry {
  file: string
  injections: readonly string[]
}

/**
 * 从一条注入文本或 system-prompt sidecar 提取手册正文：去包裹头尾与首尾空行。
 * 没有任一 marker = undefined，不误当空正文。
 */
export function extractInjectedHandbook(text: unknown): string | undefined {
  const raw = unknownText(text)
  const atV2 = raw.indexOf(MARKER_V2)
  if (atV2 !== -1) {
    const end = raw.lastIndexOf('</system-reminder>')
    const body = raw.slice(atV2 + MARKER_V2.length, end === -1 ? raw.length : end)
    return body.replace(/^\n+/, '').replace(/\n+$/, '')
  }
  const atV3 = raw.indexOf(MARKER_V3)
  if (atV3 !== -1) {
    const start = atV3 + MARKER_V3.length
    let end = raw.length
    for (const boundary of V3_SECTION_BOUNDARIES) {
      const idx = raw.indexOf(boundary, start)
      if (idx !== -1 && idx < end) end = idx
    }
    return raw.slice(start, end).replace(/^\n+/, '').replace(/\n+$/, '')
  }
  return undefined
}

/** 比较双方都按「去尾部空行」归一（注入包裹会加一层尾换行；文件以单换行结尾是本仓形状）。 */
function normalizeTail(text: unknown): string {
  return unknownText(text).replace(/\n+$/, '')
}

/**
 * 录制手册 vs 现行手册的首差异定位。
 * @returns 一致 = null；否则给首个不同行（1 基）。
 */
export function handbookDrift(recorded: unknown, current: unknown): HandbookDrift | null {
  const left = normalizeTail(recorded).split('\n')
  const right = normalizeTail(current).split('\n')
  const width = Math.max(left.length, right.length)
  for (let i = 0; i < width; i++) {
    if (left[i] !== right[i]) {
      return { line: i + 1, recorded: left[i] ?? '(缺)', current: right[i] ?? '(缺)' }
    }
  }
  return null
}

/**
 * 一个 runnable+full 场景的注入面新鲜度。
 * @param scene 场景名（报错点名用）。
 * @param fixtureHandbooks 每 fixture 的注入文本（含 marker 的 user/message 文本，可多条）。
 * @param currentHandbook 现行手册全文。
 * @returns 问题清单（空 = 新鲜）。无任何注入面 = 报形状异常（fail-loud，不静默跳过——
 *   录制形状变了或注入机制变了，得有人看一眼，而不是绿灯放行）。
 */
export function freshnessProblems(
  scene: string,
  fixtureHandbooks: readonly FixtureHandbookEntry[],
  currentHandbook: string,
): string[] {
  const problems: string[] = []
  const injections = fixtureHandbooks.flatMap(entry => entry.injections.map(text => ({ file: entry.file, text })))
  if (injections.length === 0) {
    problems.push(`${scene}（runnable+full 但全部 fixture 未找到手册注入面——录制形状变了？注入机制变了？需人核对，不静默跳过）`)
    return problems
  }
  for (const { file, text } of injections) {
    const recorded = extractInjectedHandbook(text)
    if (recorded === undefined) {
      problems.push(`${scene}/${file}（含 marker 判据的文本提取失败——内部错误，需查）`)
      continue
    }
    const drift = handbookDrift(recorded, currentHandbook)
    if (drift !== null) {
      problems.push(`${scene}/${file}（注入手册第 ${String(drift.line)} 行与现行不一致：录制「${drift.recorded.slice(0, 60)}」vs 现行「${drift.current.slice(0, 60)}」——注入面变了，重跑 replay 确认 / --record 重录 / 或翻 archived 并带日期理由）`)
    }
  }
  return problems
}
