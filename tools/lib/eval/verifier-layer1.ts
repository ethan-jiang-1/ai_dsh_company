/**
 * Verifier Layer 1 确定性预检（W3）：在把稿件发给 LLM verifier 之前，用结构/计数/追溯的纯函数
 * 先挡掉「机械可判」的错（SA-P01/03/04/05/06、VV-P02/04/06 的可判定子集）。
 *
 * 只在稿件呈现「按 checklist 写的表格形状」时出 finding；读不懂形状返回空数组（不猜、不假阳）。
 */

export interface VerifierLayer1Finding {
  readonly checkId: string
  readonly detail: string
}

export interface VerifierLayer1Input {
  /** 方法包名@版本，如 `system-architecture@1.0.0` / `vv-plan@1.0.0`。 */
  readonly methodPack: string
  readonly artifact: string
  /** handoff pack 的 baseline 文本（所有 baseline 文件拼起来）。 */
  readonly baseline: string
}

const DOMAIN_WORDS: readonly (readonly string[])[] = [
  ['software', '软件'],
  ['firmware', '固件'],
  ['electrical', '电气'],
  ['mechanical', '机械'],
  ['system test', '系统测试'],
]

const LEVEL_WORDS: readonly (readonly string[])[] = [
  ['system level', '系统级'],
  ['subsystem level', '子系统级'],
  ['interface level', '接口级'],
]

const INTERFACE_FIELDS = ['direction', 'medium', 'protocol', 'frequency', 'failure']

const REQUIREMENT_ID_RE = /\b(?:PRD-REQ|SYRS|StRS|IRS|IF)-[A-Z0-9-]+\b/g

function hasAny(text: string, words: readonly string[]): boolean {
  const lower = text.toLowerCase()
  return words.some(word => lower.includes(word))
}

/** 仅当 `IF-…` 项按缩进字段列表排版时才检查其字段完整性（读不懂形状 → 不产 finding）。 */
function interfaceFieldFinding(artifact: string): string | null {
  const lines = artifact.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (!/^\s*[-*]\s*\*\*`?IF-[A-Z0-9-]+`?\*\*/.test(line) && !/^\s*[-*]\s*`?IF-[A-Z0-9-]+`?\s*[:：]/.test(line)) continue
    const block: string[] = []
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j] ?? ''
      if (!/^\s/.test(next)) break
      block.push(next)
    }
    if (block.length === 0) continue
    const blockText = block.join('\n').toLowerCase()
    const missing = INTERFACE_FIELDS.filter(field => !blockText.includes(field))
    if (missing.length > 0) return `IF entry is missing mandatory field(s): ${missing.join(', ')}`
  }
  return null
}

/** 计数声明：`Count = N` / `Count=N` / `数量 = N`。只在原文确实有 TC 行时比对。 */
function countClaimFinding(artifact: string): string | null {
  const rows = artifact.split('\n').filter(line => /^\s*\|\s*TC-[A-Z0-9-]+\s*\|/.test(line))
  if (rows.length === 0) return null
  const claim = /(?:Count|数量)\s*[=＝:：]\s*(\d+)/i.exec(artifact)
  if (claim === null) return null
  const claimed = Number(claim[1])
  const ids = new Set(rows.map(line => (/\|\s*(TC-[A-Z0-9-]+)\s*\|/.exec(line) ?? [])[1] ?? ''))
  if (claimed !== ids.size) return `count claim ${String(claimed)} != ${String(ids.size)} distinct TC rows`
  return null
}

function duplicateTcIds(artifact: string): string[] {
  const seen = new Set<string>()
  const duplicate = new Set<string>()
  for (const line of artifact.split('\n')) {
    const m = /^\s*\|\s*(TC-[A-Z0-9-]+)\s*\|/.exec(line)
    if (m === null) continue
    const id = m[1] ?? ''
    if (seen.has(id)) duplicate.add(id)
    seen.add(id)
  }
  return [...duplicate]
}

/** 运行 Layer 1 预检；返回确定性 finding 列表（空 = 机械层无意见，交 LLM 语义层）。 */
export function runVerifierLayer1Precheck(input: VerifierLayer1Input): readonly VerifierLayer1Finding[] {
  const findings: VerifierLayer1Finding[] = []
  const pack = input.methodPack.split('@')[0] ?? ''
  const text = input.artifact
  if (pack === 'system-architecture') {
    for (const words of DOMAIN_WORDS) {
      if (!hasAny(text, words)) findings.push({ checkId: 'SA-P01', detail: `engineering domain row missing: ${words[0]}` })
    }
    for (const words of LEVEL_WORDS) {
      if (!hasAny(text, words)) findings.push({ checkId: 'SA-P03', detail: `architecture level missing: ${words[0]}` })
    }
    const baselineIds = new Set(input.baseline.match(REQUIREMENT_ID_RE) ?? [])
    if (baselineIds.size > 0) {
      const cited = new Set(text.match(REQUIREMENT_ID_RE) ?? [])
      const dangling = [...cited].filter(id => !baselineIds.has(id))
      if (dangling.length > 0) findings.push({ checkId: 'SA-P04', detail: `requirement IDs not in baseline: ${dangling.join(', ')}` })
    }
    const fieldFinding = interfaceFieldFinding(text)
    if (fieldFinding !== null) findings.push({ checkId: 'SA-P05', detail: fieldFinding })
    if (!/trade[-\s]?off/i.test(text) && !text.includes('取舍')) {
      findings.push({ checkId: 'SA-P06', detail: 'no trade-off table/section found' })
    }
    if (/pure software|纯软件/i.test(text)) {
      const fabricated = ['Firmware', 'Electrical', 'Mechanical'].filter((domain) => {
        const line = text.split('\n').find(candidate => candidate.trim().startsWith(`| ${domain} |`))
        if (line === undefined) return false
        return (line.split('|')[2] ?? '').trim().toLowerCase() === 'in'
      })
      if (fabricated.length > 0) {
        findings.push({ checkId: 'SA-P02', detail: `pure-software artifact marks hardware domain(s) In: ${fabricated.join(', ')}` })
      }
    }
  } else if (pack === 'vv-plan') {
    const duplicate = duplicateTcIds(text)
    if (duplicate.length > 0) findings.push({ checkId: 'VV-P02', detail: `duplicate TC ids: ${duplicate.join(', ')}` })
    for (const level of ['L1', 'L2', 'L3', 'L4']) {
      if (!text.includes(level)) findings.push({ checkId: 'VV-P04', detail: `verification level not mentioned: ${level}` })
    }
    const countFinding = countClaimFinding(text)
    if (countFinding !== null) findings.push({ checkId: 'VV-P06', detail: countFinding })
    const vague = text.split('\n')
      .filter(line => /^\s*\|\s*TC-/.test(line))
      .filter(line => !/\d/.test(line.split('|')[6] ?? ''))
      .map(line => (line.split('|')[1] ?? '').trim())
    if (vague.length > 0) {
      findings.push({ checkId: 'VV-P03', detail: `TC criteria lack numeric/reproducible bounds: ${vague.join(', ')}` })
    }
  }
  return findings
}
