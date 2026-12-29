/**
 * Shared deterministic Layer-1 precheck for quality-loop verification (R3 Wave 3A).
 *
 * Consumed by both production `compliance-guards.ts` (0 LLM token deny on `quality_loop_verify`)
 * and evaluation `tools/lib/eval/verifier-layer1.ts`（仓库内，不随包分发） so there is zero shadow regex divergence.
 * Client-safe, zero Node builtins, zero CJK in error strings.
 */
import { scanDocumentDetailed } from './markdown-shape.ts'

export interface VerifierLayer1Finding {
  readonly checkId: string
  readonly detail: string
}

export interface VerifierLayer1Input {
  /** Method pack id with optional `@version`, e.g. `system-architecture@1.0.0` or `vv-plan@1.0.0`. */
  readonly methodPack: string
  readonly artifact: string
  /** Combined upstream baseline document text for traceability checks. */
  readonly baseline: string
}

export interface ExtractedQualityLoopPaths {
  readonly artifactPath?: string
  readonly handoffPath?: string
  readonly baselinePaths: readonly string[]
}

/** Single-source requirement / interface / verification ID matcher shared across production and eval. */
export const UNIFIED_REQUIREMENT_ID_RE = /\b(?:PRD-REQ|MR|REQ|SYRS|SyRS|StRS|IRS|IF|TC)-[A-Z0-9-]+\b/g

interface DomainPattern {
  readonly label: string
  readonly re: RegExp
}

const DOMAIN_PATTERNS: readonly DomainPattern[] = [
  { label: 'software', re: /software|\u8f6f\u4ef6/i },
  { label: 'firmware', re: /firmware|\u56fa\u4ef6/i },
  { label: 'electrical', re: /electrical|\u7535\u6c14/i },
  { label: 'mechanical', re: /mechanical|\u673a\u68b0/i },
  { label: 'system test', re: /system test|\u7cfb\u7edf\u6d4b\u8bd5/i },
]

const LEVEL_PATTERNS: readonly DomainPattern[] = [
  { label: 'system level', re: /system level|\u7cfb\u7edf\u7ea7/i },
  { label: 'subsystem level', re: /subsystem level|\u5b50\u7cfb\u7edf\u7ea7/i },
  { label: 'interface level', re: /interface level|\u63a5\u53e3\u7ea7/i },
]

const INTERFACE_FIELDS = ['direction', 'medium', 'protocol', 'frequency', 'failure']
const TRADE_OFF_RE = /trade[-\s]?off|\u53d6\u820d/i
const PURE_SOFTWARE_RE = /pure software|\u7eaf\u8f6f\u4ef6/i

function structuralText(markdown: string): { readonly lines: readonly string[]; readonly joined: string } {
  const scan = scanDocumentDetailed(markdown)
  const lines = scan.lines.filter(entry => entry.structural).map(entry => entry.text)
  return { lines, joined: lines.join('\n') }
}

function matchIds(text: string): Set<string> {
  return new Set(text.match(UNIFIED_REQUIREMENT_ID_RE) ?? [])
}

function interfaceFieldFinding(lines: readonly string[]): string | null {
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

function countClaimFinding(lines: readonly string[], joined: string): string | null {
  const rows = lines.filter(line => /^\s*\|\s*TC-[A-Z0-9-]+\s*\|/.test(line))
  if (rows.length === 0) return null
  const claim = /(?:Count|\u6570\u91cf)\s*[=＝:：]\s*(\d+)/i.exec(joined)
  if (claim === null) return null
  const claimed = Number(claim[1])
  const ids = new Set(rows.map(line => (/\|\s*(TC-[A-Z0-9-]+)\s*\|/.exec(line) ?? [])[1] ?? ''))
  if (claimed !== ids.size) return `count claim ${String(claimed)} != ${String(ids.size)} distinct TC rows`
  return null
}

function duplicateTcIds(lines: readonly string[]): string[] {
  const seen = new Set<string>()
  const duplicate = new Set<string>()
  for (const line of lines) {
    const m = /^\s*\|\s*(TC-[A-Z0-9-]+)\s*\|/.exec(line)
    if (m === null) continue
    const id = m[1] ?? ''
    if (seen.has(id)) duplicate.add(id)
    seen.add(id)
  }
  return [...duplicate]
}

/**
 * Run deterministic Layer-1 mechanical checks on `artifact` against `baseline`.
 * Fenced code blocks and HTML comments are ignored via `scanDocumentDetailed`.
 * Zero citations when `baseline` contains requirement IDs fail closed (`SA-P04`).
 */
export function runQualityLoopLayer1Precheck(input: VerifierLayer1Input): readonly VerifierLayer1Finding[] {
  const findings: VerifierLayer1Finding[] = []
  const pack = input.methodPack.split('@')[0] ?? ''
  const artifactDoc = structuralText(input.artifact)
  const baselineDoc = structuralText(input.baseline)
  if (pack === 'system-architecture') {
    for (const entry of DOMAIN_PATTERNS) {
      if (!entry.re.test(artifactDoc.joined)) {
        findings.push({ checkId: 'SA-P01', detail: `engineering domain row missing: ${entry.label}` })
      }
    }
    for (const entry of LEVEL_PATTERNS) {
      if (!entry.re.test(artifactDoc.joined)) {
        findings.push({ checkId: 'SA-P03', detail: `architecture level missing: ${entry.label}` })
      }
    }
    const baselineIds = matchIds(baselineDoc.joined)
    if (baselineIds.size > 0) {
      const cited = matchIds(artifactDoc.joined)
      if (cited.size === 0) {
        findings.push({ checkId: 'SA-P04', detail: 'artifact cites zero baseline requirement IDs' })
      } else {
        const dangling = [...cited].filter(id => !baselineIds.has(id))
        if (dangling.length > 0) {
          findings.push({ checkId: 'SA-P04', detail: `requirement IDs not in baseline: ${dangling.join(', ')}` })
        }
      }
    }
    const fieldFinding = interfaceFieldFinding(artifactDoc.lines)
    if (fieldFinding !== null) findings.push({ checkId: 'SA-P05', detail: fieldFinding })
    if (!TRADE_OFF_RE.test(artifactDoc.joined)) {
      findings.push({ checkId: 'SA-P06', detail: 'no trade-off table/section found' })
    }
    if (PURE_SOFTWARE_RE.test(artifactDoc.joined)) {
      const hardwareDomains = [
        { label: 'Firmware', re: /^(?:firmware|\u56fa\u4ef6)$/i },
        { label: 'Electrical', re: /^(?:electrical|\u7535\u6c14)$/i },
        { label: 'Mechanical', re: /^(?:mechanical|\u673a\u68b0)$/i },
      ]
      const inScopeRe = /^(?:in|in[-\s]?scope|included|yes|\u7eb3\u5165|\u5728\u8303\u56f4\u5185|\u8303\u56f4\u5185|\u5305\u542b|\u662f)$/i
      const fabricated = hardwareDomains.filter(({ re }) => {
        const line = artifactDoc.lines.find((candidate) => {
          const trimmed = candidate.trim()
          if (!trimmed.startsWith('|')) return false
          const cells = trimmed.split('|')
          const first = (cells[1] ?? '').replace(/[*_`]/g, '').trim()
          return re.test(first)
        })
        if (line === undefined) return false
        const scopeCell = (line.split('|')[2] ?? '').replace(/[*_`]/g, '').trim()
        return inScopeRe.test(scopeCell)
      }).map(d => d.label)
      if (fabricated.length > 0) {
        findings.push({ checkId: 'SA-P02', detail: `pure-software artifact marks hardware domain(s) In: ${fabricated.join(', ')}` })
      }
    }
  } else if (pack === 'vv-plan') {
    const duplicate = duplicateTcIds(artifactDoc.lines)
    if (duplicate.length > 0) findings.push({ checkId: 'VV-P02', detail: `duplicate TC ids: ${duplicate.join(', ')}` })
    for (const level of ['L1', 'L2', 'L3', 'L4']) {
      if (!artifactDoc.joined.includes(level)) findings.push({ checkId: 'VV-P04', detail: `verification level not mentioned: ${level}` })
    }
    const countFinding = countClaimFinding(artifactDoc.lines, artifactDoc.joined)
    if (countFinding !== null) findings.push({ checkId: 'VV-P06', detail: countFinding })
    const criterionIdx = resolveCriterionColumnIndex(artifactDoc.lines)
    const vague = artifactDoc.lines
      .filter(line => /^\s*\|\s*TC-/.test(line))
      .filter((line) => {
        const cells = line.split('|')
        const targetIdx = criterionIdx !== undefined && criterionIdx < cells.length - 1
          ? criterionIdx
          : Math.min(6, Math.max(2, cells.length - 2))
        return !/\d/.test(cells[targetIdx] ?? '')
      })
      .map(line => (line.split('|')[1] ?? '').trim())
    if (vague.length > 0) {
      findings.push({ checkId: 'VV-P03', detail: `TC criteria lack numeric/reproducible bounds: ${vague.join(', ')}` })
    }
  }
  return findings
}

function resolveCriterionColumnIndex(lines: readonly string[]): number | undefined {
  const criterionHeaderRe = /reproducible|criteri|验收|指标|阈值|判据|measure|pass\s*condition/i
  const statusHeaderRe = /^status$|^状态$/i
  const separatorRowRe = /^\|\s*[-:]+[\s|:-]*$/
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim()
    if (!line.startsWith('|')) continue
    const nextLine = (lines[i + 1] ?? '').trim()
    if (!separatorRowRe.test(nextLine)) continue
    const cells = line.split('|').map(c => c.replace(/[*_`]/g, '').trim())
    if (cells.length < 4) continue
    const first = cells[1] ?? ''
    if (/^tc-[a-z0-9-]/i.test(first)) continue
    if (!/^tc\b|^用例|^test\s*(?:id|case)/i.test(first)) continue
    const explicit = cells.findIndex((cell, idx) => idx >= 2 && criterionHeaderRe.test(cell) && !statusHeaderRe.test(cell))
    if (explicit >= 2) return explicit
    const statusIdx = cells.findIndex((cell, idx) => idx >= 2 && statusHeaderRe.test(cell))
    if (statusIdx >= 3) return statusIdx - 1
    return cells.length - 2
  }
  return undefined
}

function cleanPathToken(raw: string): string {
  return raw.trim().replace(/^[`'"([{]+/, '').replace(/[`'")\]}.,;]+$/, '')
}

/**
 * Extract declared `artifact:` / `Artifact path:`, `baseline:` / `Baseline path(s):`, and `handoff`
 * markdown paths from a `quality_loop_verify` prompt or handoff pack.
 */
export function extractQualityLoopPromptPaths(promptText: string): ExtractedQualityLoopPaths {
  let artifactPath: string | undefined
  let handoffPath: string | undefined
  const baselinePaths: string[] = []
  const labelHead = '(?:^|\\n)\\s*(?:[-*]\\s*|\\|\\s*)?\\*{0,2}'
  const artifactRe = new RegExp(`${labelHead}artifact(?:\\s+path)?\\*{0,2}\\s*(?::|=|\\|)\\s*([^\\r\\n|]+)`, 'i')
  const artifactMatch = artifactRe.exec(promptText)
  if (artifactMatch?.[1] !== undefined) {
    const candidate = cleanPathToken(artifactMatch[1].split(/\s+/)[0] ?? '')
    if (candidate !== '' && candidate.endsWith('.md')) artifactPath = candidate
  }
  const baselineRe = new RegExp(`${labelHead}baseline(?:\\s+path(?:\\(s\\)|s)?)?\\*{0,2}\\s*(?::|=|\\|)\\s*([^\\r\\n|]+)`, 'i')
  const baselineMatch = baselineRe.exec(promptText)
  if (baselineMatch?.[1] !== undefined) {
    for (const raw of baselineMatch[1].split(/[,\s]+/)) {
      const candidate = cleanPathToken(raw)
      if (candidate !== '' && candidate.endsWith('.md') && !baselinePaths.includes(candidate)) {
        baselinePaths.push(candidate)
      }
    }
  }
  const handoffRe = new RegExp(`${labelHead}handoff(?:\\s+(?:pack|path))?\\*{0,2}\\s*(?::|=|\\|)\\s*([^\\r\\n|]+)`, 'i')
  const handoffLabeled = handoffRe.exec(promptText)
  if (handoffLabeled?.[1] !== undefined) {
    const candidate = cleanPathToken(handoffLabeled[1].split(/\s+/)[0] ?? '')
    if (candidate !== '' && candidate.endsWith('.md')) handoffPath = candidate
  } else {
    const inlineHandoff = /(?<![a-z0-9._/-])([a-z0-9._/-]*handoff(?:-r\d+)?\.md)\b/i.exec(promptText)
    if (inlineHandoff?.[1] !== undefined) handoffPath = cleanPathToken(inlineHandoff[1])
  }
  return {
    ...(artifactPath === undefined ? {} : { artifactPath }),
    ...(handoffPath === undefined ? {} : { handoffPath }),
    baselinePaths,
  }
}
