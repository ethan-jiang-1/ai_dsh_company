/**
 * Markdown 文档形状的唯一实现（2026-11-14，单状态机收口；严格可擦除 TS 以便 Node 24 门禁直引）。
 *
 * 全文件仅保留单一扫描状态机 `scanDocumentDetailed`；`sectionRange` 与
 * `sectionStructuralText` 一律从 `scanDocumentDetailed` 的结构行视图派生，消除第二状态机分叉。
 */
import { yamlScalarOrProblem } from './yaml-scalar.ts'

const ASCII_PUNCTUATION = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/

export interface CoreDocumentLine {
  readonly text: string
  readonly structural: boolean
}

export interface CoreDocumentFence {
  readonly info: string
  readonly content: string
  readonly startLine: number
}

export interface CoreDocumentScan {
  readonly lines: CoreDocumentLine[]
  readonly frontmatterEndOffset?: number
  readonly unclosedCommentLine?: number
  readonly fences: CoreDocumentFence[]
}

export interface CoreSectionRange {
  readonly start: number
  readonly end: number
}

export interface CoreFrontmatterSplit {
  readonly present: boolean
  readonly unclosed: boolean
  readonly block: string
  readonly afterClosingFence: string
  readonly body: string
}

export interface CoreFrontmatterScalarsResult {
  readonly present: boolean
  readonly unclosed: boolean
  readonly invalid: boolean
  readonly fields: ReadonlyMap<string, string>
}

/**
 * Single authoritative line-based YAML frontmatter splitter (zero regex, browser-safe, preserves body endings).
 * Strips an optional leading UTF-8 BOM only when matching the opening `---` line.
 */
export function splitFrontmatter(text: string): CoreFrontmatterSplit {
  const bomOffset = text.charCodeAt(0) === 0xfeff ? 1 : 0
  const src = bomOffset === 1 ? text.slice(1) : text
  const firstNl = src.indexOf('\n')
  const firstLineRaw = firstNl === -1 ? src : src.slice(0, firstNl)
  const firstLine = firstLineRaw.endsWith('\r') ? firstLineRaw.slice(0, -1) : firstLineRaw
  if (firstLine !== '---') {
    return { present: false, unclosed: false, block: '', afterClosingFence: '', body: text }
  }
  if (firstNl === -1) {
    return { present: false, unclosed: true, block: '', afterClosingFence: '', body: text }
  }
  let pos = firstNl + 1
  const blockStart = pos
  while (pos <= src.length) {
    const nextNl = src.indexOf('\n', pos)
    const lineEnd = nextNl === -1 ? src.length : nextNl
    const hasCr = lineEnd > pos && src[lineEnd - 1] === '\r'
    const lineText = hasCr ? src.slice(pos, lineEnd - 1) : src.slice(pos, lineEnd)
    if (lineText === '---') {
      const blockEnd = pos > blockStart && src[pos - 1] === '\n'
        ? (pos - 1 > blockStart && src[pos - 2] === '\r' ? pos - 2 : pos - 1)
        : pos
      const rawBlock = src.slice(blockStart, blockEnd)
      // BUG-1152：frontmatter 存在性判据与 frontmatterEndOffset 完全同源（拒绝散文/空块/非映射体），不再两套结论。
      // 与 scanDocumentDetailed 的 normalizeDocument 同口径：孤 \r 也按换行切分（F4 盲审 obs 3）。
      const blockLines = rawBlock === '' ? [] : rawBlock.replace(/\r\n?/g, '\n').split('\n')
      if (!isValidFrontmatterBlockLines(blockLines)) {
        return { present: false, unclosed: false, block: '', afterClosingFence: '', body: text }
      }
      const afterClosingFence = nextNl === -1 ? '' : (hasCr ? '\r\n' : '\n')
      const bodyStart = nextNl === -1 ? src.length : nextNl + 1
      return {
        present: true,
        unclosed: false,
        block: rawBlock,
        afterClosingFence,
        body: src.slice(bodyStart),
      }
    }
    if (nextNl === -1) break
    pos = nextNl + 1
  }
  return { present: false, unclosed: true, block: '', afterClosingFence: '', body: text }
}

const BLOCK_SCALAR_INDICATOR_RE = /^[|>](?:[+-]?[1-9]?|[1-9]?[+-]?)(?:\s+#.*)?$/

/**
 * Parse top-level column-0 `key: value` frontmatter scalars via `splitFrontmatter` + `yamlScalarOrProblem`
 * (browser-safe, zero runtime deps, returns `ReadonlyMap` to prevent prototype collisions).
 */
function isValidFrontmatterBlockLines(lines: readonly string[]): boolean {
  return frontmatterEndOffset(['---', ...lines, '---']) === lines.length + 1
}

/** 前导空白列宽：空格计 1，Tab 折到下一个 8 列 tab stop（防 Tab 与空格混排击穿缩进父子比较）。 */
function leadingIndentColumns(line: string): number {
  let col = 0
  for (const ch of line) {
    if (ch === ' ') col += 1
    else if (ch === '\t') col += 8 - (col % 8)
    else break
  }
  return col
}

/** `allowLooseKeys` 下逐行上下文抽取：保护嵌套键与块标量正文不被当成顶层键覆盖。 */
function extractLooseFrontmatterFields(lines: readonly string[], strict: boolean): { fields: Map<string, string>; invalid: boolean } {
  const fields = new Map<string, string>()
  let rootIndent: number | null = null
  let containerIndent: number | null = null
  let blockScalarIndent: number | null = null
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const indent = leadingIndentColumns(rawLine)
    if (blockScalarIndent !== null) {
      if (indent > blockScalarIndent) continue
      blockScalarIndent = null
    }
    if (containerIndent !== null) {
      if (indent > containerIndent) continue
      containerIndent = null
    }
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(trimmed)
    if (m === null) continue
    if (rootIndent === null) rootIndent = indent
    if (indent > rootIndent) continue
    const key = m[1] ?? ''
    const rawVal = (m[2] ?? '').trim()
    if (BLOCK_SCALAR_INDICATOR_RE.test(rawVal)) { blockScalarIndent = indent; continue }
    if (rawVal === '' || rawVal.startsWith('#')) { containerIndent = indent; continue }
    const read = yamlScalarOrProblem(rawVal)
    if (read.problem !== null) {
      if (strict) return { fields, invalid: true }
      continue
    }
    if (!fields.has(key)) fields.set(key, read.value)
  }
  return { fields, invalid: false }
}

export function parseFrontmatterScalars(
  text: string,
  options?: { readonly strictScalar?: boolean; readonly allowLooseKeys?: boolean },
): CoreFrontmatterScalarsResult {
  const split = splitFrontmatter(text)
  const strict = options?.strictScalar === true
  if (!split.present) {
    if (options?.allowLooseKeys !== true || split.unclosed) {
      return { present: false, unclosed: split.unclosed, invalid: false, fields: new Map() }
    }
    // BUG-1153 / BUG-1155：frontmatterEndOffset 严格拒绝无空格冒号块（防 URL 误判）时，
    // 对已知键消费者提供显式原始 --- 信封解析（带缩进与块标量上下文保护）。
    const norm = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    const rawLines = norm.split('\n')
    // 与 splitFrontmatter 同源要求：必须是第 0 行即 '---'（跳过前导空行会让宽松信封单独判存在）。
    if (rawLines[0] !== '---') return { present: false, unclosed: false, invalid: false, fields: new Map() }
    let closeFence = -1
    for (let i = 1; i < rawLines.length; i += 1) {
      if (rawLines[i] === '---') { closeFence = i; break }
    }
    if (closeFence === -1) return { present: false, unclosed: true, invalid: false, fields: new Map() }
    const extracted = extractLooseFrontmatterFields(rawLines.slice(1, closeFence), strict)
    return {
      present: extracted.fields.size > 0 || extracted.invalid,
      unclosed: false,
      invalid: extracted.invalid,
      fields: extracted.fields,
    }
  }
  if (options?.allowLooseKeys === true) {
    const extracted = extractLooseFrontmatterFields(split.block.split(/\r?\n/), strict)
    return { present: true, unclosed: false, invalid: extracted.invalid, fields: extracted.fields }
  }
  const fields = new Map<string, string>()
  for (const rawLine of split.block.split(/\r?\n/)) {
    // Only column-0 top-level mapping keys; indented nested keys and block-scalar bodies are ignored.
    const match = /^([A-Za-z][\w-]*):(?:[ \t]+(.*)|[ \t]*)$/.exec(rawLine)
    if (match === null) continue
    const key = match[1] ?? ''
    const rawVal = match[2] ?? ''
    if (BLOCK_SCALAR_INDICATOR_RE.test(rawVal.trim())) continue
    const read = yamlScalarOrProblem(rawVal)
    if (read.problem !== null) {
      if (strict) return { present: true, unclosed: false, invalid: true, fields }
      continue
    }
    fields.set(key, read.value)
  }
  return { present: true, unclosed: false, invalid: false, fields }
}

interface FenceSpec {
  readonly char: string
  readonly length: number
  readonly indent: number
  readonly rest: string
}

interface ActiveFence {
  readonly char: string
  readonly length: number
  readonly indent: number
  readonly info: string
  readonly content: string[]
  readonly startLine: number
}

interface InlineCommentSpan {
  readonly endOffset: number
  readonly endCol: number
}

/**
 * 按 CommonMark / GFM §4.10 反斜杠转义切表格行（BUG-165/172）。
 *
 * 两条规则按顺序吃：`\\` 是字面反斜杠（吃掉两个字符），`\|` 是字面竖线（吃掉两个字符）；
 * 未转义的 `|` 才是列分隔（GFM 表格在行内代码解析前切列）。
 */
export function splitTableRow(line: string): string[] {
  let body = line.trim()
  if (body.startsWith('|')) body = body.slice(1)
  if (body.endsWith('|')) {
    let backslashes = 0
    let cursor = body.length - 2
    while (cursor >= 0 && body[cursor] === '\\') {
      backslashes += 1
      cursor -= 1
    }
    if (backslashes % 2 === 0) body = body.slice(0, -1)
  }
  const cells: string[] = []
  let cell = ''
  for (let index = 0; index < body.length; index += 1) {
    const ch = body[index] ?? ''
    if (ch === '\\' && body[index + 1] === '\\') {
      cell += '\\'
      index += 1
      continue
    }
    if (ch === '\\' && body[index + 1] === '|') {
      cell += '|'
      index += 1
      continue
    }
    if (ch === '|') {
      cells.push(cell.trim())
      cell = ''
      continue
    }
    cell += ch
  }
  cells.push(cell.trim())
  return cells
}

/**
 * 平台差异归一：去 UTF-8 BOM、CRLF 与孤立 CR → LF。
 */
export function normalizeDocument(text: string): string {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  return withoutBom.replace(/\r\n?/g, '\n')
}

/**
 * CommonMark §4.5 围栏开行：最多 3 个前导空格 + 三连以上反引号/波浪号；
 * 反引号围栏的信息串不得再含反引号（否则如 ```` ```foo``` ```` 属于行内代码）。
 */
function openFenceAt(line: string): FenceSpec | undefined {
  const match = /^([ ]{0,3})(`{3,}|~{3,})(.*)$/.exec(line)
  if (match === null) return undefined
  const indent = (match[1] ?? '').length
  const marker = match[2] ?? ''
  const ch = marker[0] ?? '`'
  const rest = match[3] ?? ''
  if (ch === '`' && rest.includes('`')) return undefined
  return { char: ch, length: marker.length, indent, rest }
}

function stripUpToSpaces(line: string, count: number): string {
  let index = 0
  while (index < count && line[index] === ' ') index += 1
  return line.slice(index)
}

/** CommonMark §4.5 围栏闭行：最多 3 个前导空格 + 同字符且不少于开行长度 + 仅尾随空白。 */
function isClosingFence(line: string, fence: ActiveFence): boolean {
  const match = /^[ ]{0,3}(`{3,}|~{3,})\s*$/.exec(line)
  if (match === null) return false
  const marker = match[1] ?? ''
  return marker[0] === fence.char && marker.length >= fence.length
}

/** 计算行首空白列宽（空格=1，Tab 按 4 列制表位对齐）。 */
function leadingColumns(line: string): number {
  let cols = 0
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index]
    if (ch === ' ') cols += 1
    else if (ch === '\t') cols += 4 - (cols % 4)
    else break
  }
  return cols
}

function isThematicBreak(line: string): boolean {
  return /^[ ]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)
}

/** 识别顶层列表项开头的正文缩进列宽（CommonMark §5.2）；非顶层列表项返回 0。 */
function topListContentIndent(line: string): number {
  if (isThematicBreak(line)) return 0
  const match = /^([ ]{0,3})([-+*]|\d{1,9}[.)])(?:([ \t]+)(.*)|$)/.exec(line)
  if (match === null) return 0
  const prefixCols = (match[1] ?? '').length + (match[2] ?? '').length
  const spaces = match[3] ?? ''
  if (spaces === '' || (match[4] ?? '').trim() === '') return prefixCols + 1
  let spaceCols = 0
  for (let index = 0; index < spaces.length; index += 1) {
    spaceCols += spaces[index] === '\t' ? 4 - ((prefixCols + spaceCols) % 4) : 1
  }
  return spaceCols >= 5 ? prefixCols + 1 : prefixCols + spaceCols
}

/** 从 index 起连续反引号的个数（不是反引号 → 0）。 */
function backtickRun(line: string, index: number): number {
  let run = 0
  while (line[index + run] === '`') run += 1
  return run
}

/** 在单行 from 起找**恰好等于** run 长度的反引号串起始下标（CommonMark §6.1）；无 → -1。 */
function exactBacktickClose(line: string, from: number, run: number): number {
  for (let index = from; index < line.length; index += 1) {
    if (line[index] !== '`') continue
    const actual = backtickRun(line, index)
    if (actual === run) return index
    index += actual - 1
  }
  return -1
}

/**
 * 在当前段落后续行（遇空行或新围栏即止）找恰好等于 run 长度的闭合反引号行号（1-based）；
 * 兼顾 BUG-181 跨行 code span 与 CommonMark 段落边界（未闭合反引号不跨空行吞后文）。
 */
function multilineSpanCloseLine(source: readonly string[], offset: number, run: number): number | undefined {
  for (let cursor = offset + 1; cursor < source.length; cursor += 1) {
    const line = source[cursor] ?? ''
    if (line.trim() === '' || openFenceAt(line) !== undefined) return undefined
    if (exactBacktickClose(line, 0, run) !== -1) return cursor + 1
  }
  return undefined
}

/**
 * 行内 HTML 注释（CommonMark §6.6）：仅在同一段落内存在 `-->` 时才构成注释；
 * 若直到空行/块边界/EOF 都无 `-->`（如卡片散文把 `<!--` 当字面示例），按字面文本保留，不吞后文。
 */
function inlineCommentClose(source: readonly string[], offset: number, fromCol: number): InlineCommentSpan | undefined {
  const sameLine = (source[offset] ?? '').indexOf('-->', fromCol)
  if (sameLine !== -1) return { endOffset: offset, endCol: sameLine + 3 }
  for (let cursor = offset + 1; cursor < source.length; cursor += 1) {
    const line = source[cursor] ?? ''
    if (line.trim() === '' || openFenceAt(line) !== undefined || /^[ ]{0,3}#{1,6}(?:\s|$)/.test(line)) {
      return undefined
    }
    const end = line.indexOf('-->')
    if (end !== -1) return { endOffset: cursor, endCol: end + 3 }
  }
  return undefined
}

/** 识别文档首行起的 YAML frontmatter 结束行下标（允许空行/注释/缩进续行/合法列表项，拒绝散文与孤立 `---` 分隔线）。 */
export function frontmatterEndOffset(source: readonly string[]): number {
  if ((source[0] ?? '') !== '---') return -1
  let hasField = false
  let allowList = false
  for (let index = 1; index < source.length; index += 1) {
    const line = source[index] ?? ''
    if (line === '---') return hasField ? index : -1
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    // BUG-1073：YAML 映射键冒号后必须跟空白或行尾（拒绝 https://example.com）；零缩进 `- ` 仅允许紧跟空值键或前一条列表项。
    const keyMatch = /^[A-Za-z_][\w-]*\s*:(?:[ \t](.*)|$)/.exec(trimmed)
    if (keyMatch !== null) {
      hasField = true
      const rest = (keyMatch[1] ?? '').trim()
      allowList = rest === '' || rest.startsWith('#')
      continue
    }
    if (hasField && /^[ \t]+/.test(line)) continue
    if (allowList && /^-\s/.test(trimmed)) continue
    return -1
  }
  return -1
}

/**
 * 逐行产出结构视图（行数/行号与归一化后的文档一致）。
 */
export function scanDocumentDetailed(text: string): CoreDocumentScan {
  const source = normalizeDocument(text).split('\n')
  const fmEnd = frontmatterEndOffset(source)
  const lines: CoreDocumentLine[] = []
  const fences: CoreDocumentFence[] = []
  let fence: ActiveFence | undefined
  let inBlockComment = false
  let commentStart: number | undefined
  let inlineCommentUntil: InlineCommentSpan | undefined
  let spanUntil: number | undefined
  let inParagraph = false
  let inTable = false
  let listIndent = 0
  let inIndentedCode = false

  for (const [offset, raw] of source.entries()) {
    const lineNumber = offset + 1
    if (offset <= fmEnd) {
      lines.push({ text: raw, structural: false })
      inParagraph = false
      inTable = false
      listIndent = 0
      inIndentedCode = false
      continue
    }
    if (fence !== undefined) {
      lines.push({ text: raw, structural: false })
      if (isClosingFence(raw, fence)) {
        fences.push({ info: fence.info, content: fence.content.join('\n'), startLine: fence.startLine })
        fence = undefined
      } else {
        fence.content.push(stripUpToSpaces(raw, fence.indent))
      }
      inParagraph = false
      inTable = false
      inIndentedCode = false
      continue
    }
    if (inBlockComment) {
      lines.push({ text: '', structural: false })
      if (raw.includes('-->')) {
        inBlockComment = false
        commentStart = undefined
      }
      inParagraph = false
      inTable = false
      inIndentedCode = false
      continue
    }
    if (spanUntil !== undefined) {
      lines.push({ text: raw, structural: false })
      if (lineNumber >= spanUntil) {
        spanUntil = undefined
        inParagraph = true
      }
      continue
    }
    let resumeCol = 0
    let resumedFromMultilineComment = false
    if (inlineCommentUntil !== undefined) {
      if (offset < inlineCommentUntil.endOffset) {
        lines.push({ text: '', structural: false })
        continue
      }
      resumeCol = inlineCommentUntil.endCol
      inlineCommentUntil = undefined
      if (raw.slice(resumeCol).trim() === '') {
        lines.push({ text: '', structural: false })
        inParagraph = true
        continue
      }
      resumedFromMultilineComment = true
    }

    const leadCols = leadingColumns(raw)
    if (!resumedFromMultilineComment) {
      const requiredIndent = listIndent > 0 ? listIndent + 4 : 4
      if (inIndentedCode) {
        if (raw.trim() === '') {
          let nextNonBlank = offset + 1
          while (nextNonBlank < source.length && (source[nextNonBlank] ?? '').trim() === '') nextNonBlank += 1
          const nextCols = nextNonBlank < source.length ? leadingColumns(source[nextNonBlank] ?? '') : 0
          if (nextNonBlank < source.length && nextCols >= requiredIndent) {
            lines.push({ text: raw, structural: false })
            continue
          }
          inIndentedCode = false
        } else if (leadCols >= requiredIndent) {
          lines.push({ text: raw, structural: false })
          continue
        } else {
          inIndentedCode = false
        }
      }

      if (raw.trim() === '') {
        inParagraph = false
        inTable = false
        if (listIndent > 0) {
          let nextNonBlank = offset + 1
          while (nextNonBlank < source.length && (source[nextNonBlank] ?? '').trim() === '') nextNonBlank += 1
          const nextLine = source[nextNonBlank] ?? ''
          if (nextNonBlank >= source.length || (leadingColumns(nextLine) < listIndent && topListContentIndent(nextLine) === 0)) {
            listIndent = 0
          }
        }
        lines.push({ text: raw, structural: true })
        continue
      }

      if (listIndent > 0 && leadCols < listIndent) {
        listIndent = topListContentIndent(raw)
        inParagraph = false
        inTable = false
      } else if (listIndent === 0) {
        const openedList = topListContentIndent(raw)
        if (openedList > 0) {
          listIndent = openedList
          inParagraph = false
          inTable = false
        }
      }

      const effectiveRequiredIndent = listIndent > 0 ? listIndent + 4 : 4
      const isNestedListMarker = listIndent > 0 && /^\s*(?:[-+*]|\d{1,9}[.)])(?:\s|$)/.test(raw)
      if (!inParagraph && leadCols >= effectiveRequiredIndent && !isNestedListMarker) {
        inIndentedCode = true
        inTable = false
        lines.push({ text: raw, structural: false })
        continue
      }

      const open = openFenceAt(raw)
      if (open !== undefined) {
        fence = { char: open.char, length: open.length, indent: open.indent, info: open.rest.trim(), content: [], startLine: lineNumber }
        inParagraph = false
        inTable = false
        lines.push({ text: raw, structural: false })
        continue
      }
      if (/^[ ]{0,3}<!--/.test(raw)) {
        lines.push({ text: '', structural: false })
        const startCol = raw.indexOf('<!--') + 4
        if (raw.indexOf('-->', startCol) === -1) {
          inBlockComment = true
          commentStart = lineNumber
        }
        inParagraph = false
        inTable = false
        continue
      }
    }
    let index = resumeCol

    let visible = ''
    while (index < raw.length) {
      const ch = raw[index] ?? ''
      const next = raw[index + 1] ?? ''
      if (ch === '\\' && next !== '' && ASCII_PUNCTUATION.test(next)) {
        visible += ch + next
        index += 2
        continue
      }
      const run = backtickRun(raw, index)
      if (run > 0) {
        const close = exactBacktickClose(raw, index + run, run)
        if (close !== -1) {
          visible += raw.slice(index, close + run)
          index = close + run
          continue
        }
        const later = multilineSpanCloseLine(source, offset, run)
        if (later !== undefined) spanUntil = later
        visible += raw.slice(index)
        index = raw.length
        continue
      }
      if (raw.startsWith('<!--', index)) {
        const closed = inlineCommentClose(source, offset, index + 4)
        if (closed !== undefined) {
          if (closed.endOffset === offset) {
            index = closed.endCol
            continue
          }
          inlineCommentUntil = closed
          index = raw.length
          continue
        }
      }
      visible += ch
      index += 1
    }
    const rawVisible = visible
    const emittedText = resumedFromMultilineComment
      ? `${' '.repeat(/^[ ]{0,3}#{1,6}(?:\s|$)/.test(rawVisible) ? Math.max(resumeCol, 4) : resumeCol)}${rawVisible}`
      : rawVisible
    lines.push({ text: emittedText, structural: true })
    const effectiveLine = resumedFromMultilineComment ? emittedText : raw
    if (/^[ ]{0,3}#{1,6}(?:\s|$)/.test(effectiveLine) || isThematicBreak(effectiveLine)) {
      inParagraph = false
      inTable = false
    } else if (inTable && effectiveLine.includes('|')) {
      inParagraph = false
    } else if (
      offset + 1 < source.length
      && effectiveLine.includes('|')
      && /^[ ]{0,3}\|?[\s:|-]+\|[\s:|-]*$/.test(source[offset + 1] ?? '')
    ) {
      inTable = true
      inParagraph = false
    } else {
      inTable = false
      inParagraph = true
    }
  }
  return {
    lines,
    fences,
    ...(fmEnd >= 0 ? { frontmatterEndOffset: fmEnd } : {}),
    ...(inBlockComment && commentStart !== undefined ? { unclosedCommentLine: commentStart } : {}),
  }
}

/**
 * 结构扫描的短视图：只要行。
 */
export function scanDocument(text: string): CoreDocumentLine[] {
  return scanDocumentDetailed(text).lines
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 定位 `## <heading>` 节的起止行（直接从 `scanDocumentDetailed` 单一状态机派生，零第二扫描器）。
 */
export function sectionRange(
  text: string,
  heading: string,
  preScanned?: { readonly lines: readonly CoreDocumentLine[] },
  level: number = 2,
): CoreSectionRange | undefined {
  const { lines } = preScanned ?? scanDocumentDetailed(text)
  const hashes = '#'.repeat(level)
  const pattern = new RegExp(`^[ ]{0,3}${hashes}\\s+${escapeRegExp(heading)}\\s*$`)
  let start = -1
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line !== undefined && line.structural && pattern.test(line.text)) {
      start = index
      break
    }
  }
  if (start === -1) return undefined
  let end = lines.length
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line !== undefined && line.structural && new RegExp(`^[ ]{0,3}#{1,${String(level)}}\\s+`).test(line.text)) {
      end = index
      break
    }
  }
  return { start, end }
}

/**
 * 取 `## <heading>` 节内的**结构行**文本（非结构行置空以保持行相对位置，围栏/注释/跨行代码内的假字段清零）。
 */
export function sectionStructuralText(text: string, heading: string, level: number = 2): string | undefined {
  const scan = scanDocumentDetailed(text)
  const range = sectionRange(text, heading, scan, level)
  if (range === undefined) return undefined
  const out: string[] = []
  for (let index = range.start + 1; index < range.end; index += 1) {
    const line = scan.lines[index]
    out.push(line !== undefined && line.structural ? line.text : '')
  }
  return out.join('\n')
}
