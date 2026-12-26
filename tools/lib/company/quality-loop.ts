// 质量环（producer → verifier → 处置 → 复验）的纯判据层（2026-11-10，卡 2026-11-10-producer-verifier-quality-loop）。
//
// 为什么单独抽成 lib：审计要回答的是**契约问题**（裁决是不是原文、覆盖全不全、方法配没配对、
// 验的人有没有写盘），不是会话读取问题。判据住这里 ⇒ keyless spec 能直接喂合成输入把每条红配方
// 跑出来（tests/…/quality-loop.spec.ts），驱动脚本只负责"把盘上的东西读成输入"。
// 质量环判据的解析口径在本文件（头行字段除外——那是 pack `verdict-hash.ts` 的孪生，见下）；
// 流程口径的唯一家 = `presets/_shared/skills/quality-loop/SKILL.md`
// （改判据形状 = 两边同 diff 改，spec 会拦漂移）。
//
// 头行字段解析（BUG-682 / BUG-705）：不跑 `/body-sha256=\S+/`（那会吞掉闭合 `-->`，也拒空占位），
// 只解析 `HEADER_RE` 捕获的字段区；重复 `body-sha256=` 取**第一个**（与工具 check / fix 同口径），
// 空值占位视为未填（null）。
import { createHash } from 'node:crypto'
import { headingSections, parseFrontmatter, splitGfmTableCells } from '../core/repo-markdown.ts'
import { unknownText } from '../core/window-contract.ts'

/* jscpd:ignore-start -- BUG-682/705 cross-boundary twin of
   packages/company-pack/src/lib/docs/verdict-hash.ts; pinned by the three-parser
   parity case in tests/…/quality-loop.spec.ts */
/** 头行注释的形状（唯一解析边界 = 捕获到的字段区，绝不跨 `-->` 扫整行）。 */
const HEADER_RE = /^<!--\s*quality-loop:\s*(.+?)\s*-->\s*$/u

/** 头行字段区；不是头行 → null。 */
function headerRegion(line: string): string | null {
  const match = HEADER_RE.exec(line.trim())
  const region = match?.[1]
  if (region === undefined || region.includes('-->')) return null
  return region
}

/** 头行 `k=v` 字段：空白切分、重复键取第一个；`body-sha256=` 的空值保留在字段表里。 */
function headerFields(line: string): Readonly<Record<string, string>> | null {
  const region = headerRegion(line)
  if (region === null) return null
  const fields: Record<string, string> = {}
  for (const chunk of region.split(/\s+/u)) {
    const eq = chunk.indexOf('=')
    if (eq <= 0) continue
    const key = chunk.slice(0, eq)
    if (!Object.hasOwn(fields, key)) fields[key] = chunk.slice(eq + 1)
  }
  return fields
}
/* jscpd:ignore-end */

/** 质量环产物目录（相对交付目录）。 */
export const QUALITY_LOOP_DIR = 'quality-loop'
/** 轮次上限：R1 产出+裁决，R2 复验；超限必须升级，不许自己加轮磨平分歧。 */
export const MAX_ROUNDS = 2
/** 处置三选一：fixed / 有证据的 rebut / accept risk（写谁接受）。 */
export const DISPOSITION_VALUES = ['fixed', 'rebut', 'accept']

/** 正文口径：去掉结尾空白（文件写出与消息正文的尾随换行不该算"改了"）。 */
export function normalizeVerdictBody(text: unknown): string {
  return unknownText(text).replace(/\s+$/u, '')
}

/** 正文哈希口径的唯一实现（驱动脚本与 spec 共用；不要在别处再写一份）。 */
export function verdictBodyHash(text: unknown): string {
  return createHash('sha256').update(normalizeVerdictBody(text), 'utf8').digest('hex')
}

/** 被评产物原文哈希（raw UTF-8 hex64，供可选 `artifact-sha256` 对账）。 */
export function verdictArtifactHash(text: unknown): string {
  return createHash('sha256').update(unknownText(text), 'utf8').digest('hex')
}

export interface VerdictHeader {
  round: string | null
  session: string | null
  preset: string | null
  depth: string | null
  producer: string | null
  method: string | null
  bodySha256: string | null
  artifactSha256?: string | undefined
}

/** 解析 `k=v` 头行。缺头或格式不对 → null（调用方 fail-closed，不猜；字段口径见文件头注）。 */
export function parseVerdictHeader(text: string): VerdictHeader | null {
  for (const line of text.split('\n')) {
    const fields = headerFields(line)
    if (fields === null) continue
    const sha = fields['body-sha256']
    const artSha = fields['artifact-sha256']
    return {
      round: fields.round ?? null,
      session: fields.session ?? null,
      preset: fields.preset ?? null,
      depth: fields.depth ?? null,
      producer: fields.producer ?? null,
      method: fields.method ?? null,
      bodySha256: sha === undefined || sha === '' ? null : sha,
      ...(artSha === undefined || artSha === '' ? {} : { artifactSha256: artSha }),
    }
  }
  return null
}

/** 拆头与正文：正文 = 头行之后的全部内容（一字不改）。 */
/**
 * BUG-1163：body-sha256 覆盖域 = preamble + 头行之后正文；index 0（无 preamble）保持旧口径。
 * 有 preamble 时用 [index, preamble, body] 的 JSON 编码把边界绑进哈希（与 lib 同一判据）。
 */
export function verdictHashedText(index: number, preamble: string, body: string): string {
  return index === 0 ? body : JSON.stringify([index, preamble, body])
}

export function splitVerdict(text: string): { header: VerdictHeader | null; body: string; preamble: string; index: number } {
  const lines = text.split('\n')
  const index = lines.findIndex(line => headerRegion(line) !== null)
  if (index < 0) return { header: null, body: text, preamble: '', index: -1 }
  return {
    header: parseVerdictHeader(text),
    body: lines.slice(index + 1).join('\n'),
    preamble: lines.slice(0, index).join('\n'),
    index,
  }
}

/** 取某个 `##..#### 标题` 起的段落（经 `repo-markdown` GFM AST 到下一个同级或更高级标题为止）。 */
function section(body: string, titles: readonly string[]): string {
  const found = headingSections(body).find(
    sec => sec.depth >= 2 && sec.depth <= 4 && titles.some(title => sec.rawTitle.includes(title) || sec.title.includes(title)),
  )
  return found?.structuralBody ?? ''
}

/** 解析 markdown 表格行；跳过表头分隔行与空行，支持 GFM `\\` 与 `\|` 转义。 */
export function parseTable(text: string): string[][] {
  const rows: string[][] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line.startsWith('|')) continue
    const cells = splitGfmTableCells(line)
    if (cells.every(cell => /^:?-{2,}:?$/.test(cell) || cell === '')) continue
    rows.push(cells)
  }
  return rows
}

export interface ChecklistRow {
  id: string
  result: string
  evidence: string
}

/** 检查表：`| check-id | 结果 | 证据 |`（第一行是表头）。 */
export function parseChecklist(body: string): ChecklistRow[] {
  const rows = parseTable(section(body, ['检查表', 'Checklist']))
  if (rows.length === 0) return []
  const out: ChecklistRow[] = []
  for (const cells of rows.slice(1)) {
    if (cells.length < 2) continue
    out.push({
      id: String(cells[0]).replace(/`/g, '').trim(),
      result: String(cells[1]).toLowerCase().trim(),
      evidence: (cells[2] ?? '').trim(),
    })
  }
  return out
}

export interface QualityFinding {
  id: string
  checkId: string | null
  level: string | null
  text: string
}

/** 发现：`- F1 [<check-id>][blocker|advisory] 一句话`。 */
export function parseFindings(body: string): QualityFinding[] {
  const out: QualityFinding[] = []
  for (const raw of body.split('\n')) {
    const match = /^\s*[-*]\s*(F\d+)\s*(?:\[([^\]]+)\])?\s*(?:\[([^\]]+)\])?\s*(.*)$/.exec(raw)
    if (match === null) continue
    const id = String(match[1])
    const first = match[2]
    const second = match[3]
    const rest = String(match[4])
    const level = [first, second].find(value => /^(blocker|advisory)$/i.test(value ?? '')) ?? null
    const checkId = [first, second].find(value => value !== undefined && value !== level) ?? null
    out.push({ id, checkId, level: level === null ? null : level.toLowerCase(), text: rest.trim() })
  }
  return out
}

export interface DispositionRow {
  id: string
  disposition: string
  note: string
}

/** 处置表：`| 发现 | 处置 | 说明 |`（第一行是表头）。 */
export function parseDispositions(text: string): DispositionRow[] {
  const rows = parseTable(text)
  if (rows.length === 0) return []
  // 只认首格是 `F<n>` 开头的行——处置表里常夹着"无 / 备注 / 未验证项"这类行，它们不是发现，
  // 当成 discovering id 会让审计冒出假 warning（2026-11-10 E2E 实测）。
  return rows.slice(1).filter(cells => cells.length >= 2 && /^`?F\d+\b/.test(String(cells[0]).trim())).map((cells) => {
    const head = String(cells[0]).replace(/`/g, '').trim()
    return {
      // 首格可以是 `F1`，也可以是 `F1 [RT-04][blocker] 一句话`（把发现标题抄进处置表是常见写法）——
      // 编号按**开头**的 `F<n>` 认，别把整格当 id（2026-11-10 E2E 实测这条曾把合法处置判成 extra/missing）。
      id: /^(F\d+)\b/.exec(head)?.[1] ?? head,
      // 表格里给处置加粗/加码是常见写法（`**已修**`）——判据只认词，不认排版（2026-11-10 E2E 实测）。
      disposition: String(cells[1]).replace(/[*`]/g, '').trim(),
      note: (cells[2] ?? '').trim(),
    }
  })
}

export interface ParsedMethodSkill {
  name: string | null
  description: string | null
  method: string | null
  version: string | null
  side: string | null
  checkIds: string[]
  body: string
}

/** 方法包 skill：frontmatter 的 `metadata.method/version/side`（经 `repo-markdown` `js-yaml` 解析）+ 正文里的 check-id 表。 */
export function parseMethodSkill(text: string): ParsedMethodSkill | null {
  const parsed = parseFrontmatter(text)
  if (!parsed.present || parsed.data === null) return null
  const data = parsed.data
  const metadata = typeof data.metadata === 'object' && data.metadata !== null && !Array.isArray(data.metadata)
    ? (data.metadata as Record<string, unknown>)
    : {}
  const asScalar = (value: unknown): string | null => (value === null || value === undefined || value === '' ? null : unknownText(value))
  const body = parsed.body
  return {
    name: asScalar(data.name),
    description: asScalar(data.description),
    method: asScalar(metadata.method),
    version: asScalar(metadata.version),
    side: asScalar(metadata.side),
    checkIds: parseCheckIds(body),
    body,
  }
}

/** 方法包正文的 check-id：任何表头带 `check-id` 的表格的第一列。 */
export function parseCheckIds(body: string): string[] {
  const ids: string[] = []
  let group: string[][] = []
  const flush = (): void => {
    if (group[0]?.some(cell => /check[-\s]?id/i.test(cell))) {
      for (const cells of group.slice(1)) ids.push(String(cells[0]))
    }
    group = []
  }
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line.startsWith('|')) { flush(); continue }
    const cells = splitGfmTableCells(line)
    if (cells.every(cell => /^:?-{2,}:?$/.test(cell) || cell === '')) continue
    group.push(cells)
  }
  flush()
  return [...new Set(ids.map(id => id.replace(/`/g, '').trim()).filter(id => id !== ''))]
}

export interface QualityLoopRoundInput {
  file?: string | undefined
  round: number
  verdictText: string
  dispositionsText?: string | null | undefined
  /** 可选：该轮被评产物的当前原文，用于校验可选头字段 `artifact-sha256`（旧 verdict 缺该字段豁免）。 */
  artifactText?: string | null | undefined
}

export interface QualityLoopSessionInput {
  preset?: string | undefined
  depth?: number | undefined
  createdAt?: number | undefined
  firstTurnEnd?: number | undefined
  assistantTexts?: readonly string[] | undefined
  finalText?: string | undefined
  toolNames?: readonly string[] | undefined
}

export interface QualityLoopAuditInput {
  rounds?: readonly QualityLoopRoundInput[]
  methods?: {
    producer?: ParsedMethodSkill | null | undefined
    verifier?: ParsedMethodSkill | null | undefined
  }
  sessions?: Record<string, QualityLoopSessionInput | undefined>
  brief?: string | null | undefined
}

export interface QualityLoopIssue {
  code: string
  detail: string
}

export interface QualityLoopAuditResult {
  problems: QualityLoopIssue[]
  warnings: QualityLoopIssue[]
}

/**
 * 审计一次质量环（纯函数，零 I/O）。
 */
export function auditQualityLoop(input: QualityLoopAuditInput): QualityLoopAuditResult {
  const problems: QualityLoopIssue[] = []
  const warnings: QualityLoopIssue[] = []
  const add = (code: string, detail: string): number => problems.push({ code, detail })
  const warn = (code: string, detail: string): number => warnings.push({ code, detail })
  const rounds = [...(input.rounds ?? [])].sort((a, b) => a.round - b.round)
  const sessions = input.sessions ?? {}
  const methods = input.methods ?? {}

  if (rounds.length === 0) {
    add('no-verdict', `${QUALITY_LOOP_DIR}/verdict-r<N>.md 一份都没有——质量环没有裁决就不是质量环`)
    return { problems, warnings }
  }
  /** 已被处置过的发现 id（跨轮累计：处置归首次提出它的那一轮）。 */
  const disposed = new Set<string>()
  /** 上一轮命中的助手正文下标：原文一致必须**单调向后**（不许拿早期草稿冒充后一轮的原文）。 */
  // 原文索引进度按**会话**记：R2 可能是新 verifier session（本轮实测），不能沿用 R1 的索引，
  // 否则新 session 的第一条正文会被从中间开始找，误报 not-verbatim（BUG-059）。
  const lastTextIndexBySession = new Map<string, number>()
  const seenRounds = new Set<number>()
  for (const round of rounds) {
    if (seenRounds.has(round.round)) {
      add('duplicate-round', `${round.file ?? '?' }：第 ${round.round} 轮出现两次（裁决 append-only，不许覆盖）`)
    }
    seenRounds.add(round.round)
  }
  const overRound = rounds.filter(round => round.round > MAX_ROUNDS)
  if (overRound.length > 0) {
    add(
      'rounds-exceeded',
      `出现第 ${overRound.map(round => String(round.round)).join('、')} 轮 > 上限 ${MAX_ROUNDS}：超限要升级给授权人，不许自己加轮`,
    )
  }
  if (!rounds.some(round => round.round === 1)) add('no-round-1', '缺第 1 轮裁决（verdict-r1.md）')

  // 方法配对（两侧同名同版本）——没有方法就没有判据，属 fail-closed 面。
  const producer = methods.producer ?? null
  const verifierMethod = methods.verifier ?? null
  if (producer === null || verifierMethod === null) {
    warn('methods-unavailable', '方法层不全（producer/verifier 任一侧缺）：方法配对未核，按 fail-closed 处理')
  } else {
    if (producer.method !== verifierMethod.method) {
      add('method-mismatch', `两侧方法不同：producer=${String(producer.method)} verifier=${String(verifierMethod.method)}`)
    }
    if (producer.version !== verifierMethod.version) {
      add('version-mismatch', `两侧方法版本不同：producer=${String(producer.version)} verifier=${String(verifierMethod.version)}`)
    }
    if (producer.side !== 'producer') add('side-mismatch', `producer 侧方法 metadata.side=${String(producer.side)}（应为 producer）`)
    if (verifierMethod.side !== 'verifier') {
      add('side-mismatch', `verifier 侧方法 metadata.side=${String(verifierMethod.side)}（应为 verifier）`)
    }
  }

  const verifierPreset = 'quality-loop-verifier'
  const producerPreset = 'quality-loop-producer'

  // 任务书：字段齐全 + 方法点名（没点名 = fail-closed，不许"边做边定"）。
  const brief = typeof input.brief === 'string' ? input.brief : null
  if (brief === null) {
    add('no-brief', `缺 ${QUALITY_LOOP_DIR}/brief.md（任务书：目标/约束/基线/产物/方法/轮次/验收）`)
  } else {
    const missingLabels = ['目标', '约束', '基线', '产物', '方法', '轮次', '验收'].filter(label => !brief.includes(label))
    if (missingLabels.length > 0) add('brief-incomplete', `brief.md 缺字段：${missingLabels.join('、')}`)
    const named = /([\w.-]+)@(\d[\w.-]*)/.exec(brief)
    if (named === null) {
      add('brief-no-method', 'brief.md 没点名方法 `<pack>@<version>`（方法缺位的环不算质量环）')
    } else if (producer !== null && verifierMethod !== null
      && (named[1] !== producer.method || named[2] !== producer.version)) {
      add('brief-method-mismatch',
        `brief.md 点名 ${named[1]}@${named[2]}，方法层实际 ${String(producer.method)}@${String(producer.version)}`)
    }
  }

  for (const round of rounds) {
    const where = round.file ?? `verdict-r${round.round}.md`
    const { header, body, preamble, index } = splitVerdict(round.verdictText)
    if (header === null) {
      add('no-header', `${where}：缺 quality-loop 头行（session/preset/depth/method/body-sha256 无处可查）`)
      continue
    }
    if (String(header.round) !== String(round.round)) {
      add('header-round', `${where}：头里的 round=${String(header.round)} 与文件名轮次 ${round.round} 不一致`)
    }
    if (header.preset !== verifierPreset) {
      add('header-preset', `${where}：头里 preset=${String(header.preset)}（必须是 ${verifierPreset}——验的人不是做的人）`)
    }
    if (header.depth === null || !/^\d+$/.test(header.depth) || Number(header.depth) < 1) {
      add('header-depth', `${where}：头里 depth=${String(header.depth)} 不是可核的十进制深度（读不到就写 unavailable 并说明）`)
    }
    const bodyHash = verdictBodyHash(verdictHashedText(index, preamble, body))
    if (header.bodySha256 !== bodyHash) {
      add('body-modified',
        `${where}：正文 sha256=${bodyHash.slice(0, 12)}… ≠ 头里 ${String(header.bodySha256).slice(0, 12)}…`
        + '（裁决被改过，或头算错了；若用 `tail -n +2 | shasum` 算过，尾随换行会让它差一位——'
        + '用无 shell 工具 `quality_loop_verdict_hash` 或 `verdict-hash.mjs --fix` 重算）')
    }
    if (header.artifactSha256 !== undefined && typeof round.artifactText === 'string') {
      const actualArtifactHash = verdictArtifactHash(round.artifactText)
      if (actualArtifactHash !== header.artifactSha256) {
        add('artifact-modified',
          `${where}：被评产物 sha256=${actualArtifactHash.slice(0, 12)}… ≠ 头里 artifact-sha256=${header.artifactSha256.slice(0, 12)}…`
          + '（裁决签发后产物已被修改，须开复验轮或重算裁决）')
      }
    }
    if (producer !== null && verifierMethod !== null && header.method !== null
      && header.method !== `${String(verifierMethod.method)}@${String(verifierMethod.version)}`) {
      add(
        'header-method',
        `${where}：头里 method=${header.method} ≠ 方法层实际 ${String(verifierMethod.method)}@${String(verifierMethod.version)}`,
      )
    }

    // 会话面：独立会话 / preset / 只读 / 裁决原文。
    const session = header.session === null ? undefined : sessions[header.session]
    if (session === undefined) {
      warn('session-log-missing', `${where}：找不到会话 ${String(header.session)} 的日志——正文与 child 最终消息无法对比（只核到文件自洽）`)
    } else {
      if (session.preset !== verifierPreset) {
        add('session-preset', `${where}：会话 ${String(header.session)} 的 preset=${String(session.preset)}（必须是 ${verifierPreset}）`)
      }
      if (typeof session.depth === 'number' && Number(header.depth) !== session.depth) {
        add('session-depth', `${where}：头里 depth=${String(header.depth)} ≠ 会话实际 ${session.depth}`)
      }
      // 原文一致性：命中的是**该会话任何一条助手正文**，不限定最后一条——同一 child 可被
      // `send_to_subagent` 续跑（R2 复验就是同一 session 的下一条正文；2026-11-10 E2E 实测：
      // 只认最后一条会把 R1 裁决误判成"不是原文"）。
      const sessionKey = header.session === null ? `round:${round.round}` : header.session
      const lastTextIndex = lastTextIndexBySession.get(sessionKey) ?? -1
      const texts: readonly string[] = session.assistantTexts
        ?? (typeof session.finalText === 'string' ? [session.finalText] : [])
      if (texts.length === 0) {
        warn('session-final-missing', `${where}：会话 ${String(header.session)} 读不到最终正文——原文一致性未核`)
      } else {
        let matched = -1
        for (let i = lastTextIndex + 1; i < texts.length; i++) {
          if (verdictBodyHash(texts[i]) === bodyHash) { matched = i; break }
        }
        if (matched < 0) {
          add('not-verbatim',
            `${where}：正文与该会话第 ${lastTextIndex + 2} 条起的 ${texts.length} 条助手正文都不一致`
            + `（${bodyHash.slice(0, 12)}…）——裁决必须原文落盘，且要按轮次先后对应`)
        } else {
          lastTextIndexBySession.set(sessionKey, matched)
        }
      }
      // 次序：质量环是"先生产、再验证"，不是两条并行的手。并行发工 = 验证者拿到的是半成品，
      // 那就不是复核。机械面 = 验证者会话必须在**产出者首轮 turn/end 之后**才被创建。
      const producerId = header.producer === null || header.producer === '' ? null : header.producer
      const producerSession = producerId === null || producerId === 'unavailable' ? undefined : sessions[producerId]
      if (producerId === null) {
        add('producer-missing', `${where}：头里没写 producer=<产出者 sessionId>（次序无从核对）`)
      } else if (producerId === 'unavailable') {
        warn('producer-unverified', `${where}：头里 producer=unavailable——先产后验的次序未核`)
      } else if (producerSession === undefined) {
        warn('producer-log-missing', `${where}：找不到产出者会话 ${String(header.producer)} 的日志——先产后验未核`)
      } else {
        if (producerSession.preset !== producerPreset) {
          add('producer-preset', `${where}：产出者会话 preset=${String(producerSession.preset)}（必须是 ${producerPreset}）`)
        }
        const verifierStart = session.createdAt
        const producerStart = producerSession.createdAt
        const producerDone = producerSession.firstTurnEnd
        if (typeof producerDone !== 'number') {
          add('order-violation', `${where}：产出者会话没有 turn/end（还没收工）——两条手同时发出去不算质量环`)
        } else if (typeof verifierStart === 'number' && verifierStart < producerDone) {
          add('order-violation',
            `${where}：验证者在产出者收工前就开跑（verifier@${verifierStart} < producer turn/end@${producerDone}）——先生产、再验证`)
        } else if (typeof verifierStart === 'number' && typeof producerStart === 'number' && verifierStart < producerStart) {
          add('order-violation', `${where}：验证者比产出者还早开跑——次序反了`)
        }
      }
      for (const tool of (session.toolNames ?? [])) {
        if (/^(write|edit|bash)$/.test(tool)) {
          add('verifier-wrote', `${where}：验证者会话调过 ${tool}（只读手不该有写/跑的能力面）`)
        }
      }
    }

    // 覆盖：方法检查表逐行都要有结论。
    const expected = verifierMethod?.checkIds ?? []
    const checklist = parseChecklist(body)
    if (expected.length === 0) {
      warn('method-checklist-missing', `${where}：方法层没有 check-id 表——覆盖无从核对`)
    } else {
      const answered = new Set(checklist.map(row => row.id))
      const missing = expected.filter(id => !answered.has(id))
      if (missing.length > 0) add('checklist-gap', `${where}：检查表缺 ${missing.join(', ')}（缺行 = 不通过）`)
      for (const row of checklist) {
        if (!['pass', 'fail', 'skip'].includes(row.result)) {
          add('checklist-result', `${where}：${row.id} 的结果「${row.result}」不是 pass/fail/skip`)
        }
        if (row.result === 'skip' && row.evidence === '') {
          add('checklist-skip-reason', `${where}：${row.id} 标了 skip 却没写为什么`)
        }
      }
      for (const row of checklist) {
        if (!expected.includes(row.id)) warn('checklist-extra', `${where}：检查表多出 ${row.id}（方法里没有这个 id）`)
      }
    }

    // 处置：每条发现都要三选一，不许静默忽略。
    // 轮次语义（2026-11-10 E2E 校正）：处置归**首次提出该发现的那一轮**；复验轮把上轮发现重列为
    // 「已消除 / 仍成立」是闭环陈述，不必再出一份处置表（否则每轮都要抄一遍，抄漏就假红）。
    // 仍成立却没新处置的情况由检查表的 fail 行暴露，不靠"再抄一遍"。
    const findings = parseFindings(body)
    const dispositions = round.dispositionsText === undefined || round.dispositionsText === null
      ? []
      : parseDispositions(round.dispositionsText)
    const undisposed = findings.filter(finding => !disposed.has(finding.id))
    if (undisposed.length > 0 && dispositions.length === 0) {
      add('no-dispositions', `${where}：发现 ${undisposed.map(finding => finding.id).join('、')} 没有处置文件（dispositions-r${round.round}.md）`)
    }
    const byId = new Map(dispositions.map(row => [row.id, row]))
    for (const finding of findings) {
      const row = byId.get(finding.id)
      if (row === undefined) {
        if (disposed.has(finding.id)) {
          warn('carried-forward', `${where}：${finding.id} 沿用前一轮的处置（本轮只作闭环陈述）`)
        } else {
          add('disposition-missing', `${where}：发现 ${finding.id} 没有处置（三选一：fixed / rebut / accept）`)
        }
        continue
      }
      if (!DISPOSITION_VALUES.includes(row.disposition)) {
        add('disposition-value', `${where}：${finding.id} 的处置「${row.disposition}」不是 ${DISPOSITION_VALUES.join(' / ')}`)
      }
      if (row.note === '') add('disposition-note', `${where}：${finding.id} 的处置没写说明（理由/证据/谁接受）`)
      if (row.disposition === 'accept' && !/accepted-by[:：]/i.test(row.note)) {
        add('disposition-acceptor', `${where}：${finding.id} 标了 accept 但没写 accepted-by:<岗位/姓名>`)
      }
      if (row.disposition === 'accept' && /^blocker$/i.test(finding.level ?? '')) {
        add('blocker-accepted', `${where}：${finding.id} 是 blocker 却以 accept 结案（blocker 要升级给授权人，不能自行接受）`)
      }
    }
    const findingIds = new Set(findings.map(finding => finding.id))
    for (const row of dispositions) {
      if (!findingIds.has(row.id)) warn('disposition-extra', `${where}：处置表里的 ${row.id} 没有对应发现`)
      disposed.add(row.id)
    }
  }

  // 裁决后订正产物：处置表显式标了「未复验」且这是最后一轮 ⇒ warning 让它可见（BUG-056）。
  // 不是硬拦：接受残留由授权人决定；这里只保证审计不把「裁决后改产物」误报成原文一致。
  const latest = rounds.at(-1)
  const latestDispositions = latest?.dispositionsText
  if (typeof latestDispositions === 'string'
    && /unverified/i.test(latestDispositions)) {
    warn('post-verdict-unverified',
      `${String(latest?.file)}：处置表标了 unverified 但这是最后一轮——裁决后改产物必须 R2，或由授权人接受该残留`)
  }

  return { problems, warnings }
}
