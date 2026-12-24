/** 与 core `frontmatterEndOffset` 逐字同判据（允许空行/注释/缩进续行/合法列表项；拒绝散文与无空格冒号块）。 */
export function frontmatterEndIndex(lines: readonly string[]): number {
  if ((lines[0] ?? '') !== '---') return -1
  let hasField = false
  let allowList = false
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    if (line === '---') return hasField ? index : -1
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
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

export interface CompanyMarkdownLine {
  text: string
  structural: boolean
}

/**
 * 结构行扫描的 tools 孪生（BUG-381）：跳过 frontmatter / 代码围栏 / HTML 注释，
 * 只让真正的字段行参与 `meta.md` 解析。语义与 `packages/company-pack/src/lib/docs/markdown-shape-core.ts`
 * 对齐（围栏/块注释/行内注释/孤立 `---`），由 `tests/tools/markdown-lines-parity.spec.ts` 对拍防漂。
 * 为什么不直接用 `tools/lib/core/repo-markdown.ts` 的 AST 版：它对块注释内联开启/行内注释文本的
 * 结构与 core 不同（盲审实测），会再次制造 host/tools 判据分叉。
 */
export function structuralLines(text: string): CompanyMarkdownLine[] {
  const raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const out: CompanyMarkdownLine[] = []
  let fence: { char: string; length: number } | null = null
  let inComment = false
  // BUG-1142：frontmatter 边界与 core `frontmatterEndOffset` 同判据（要求块内有合法映射键；拒绝散文/空块/无空格冒号块）。
  const fmEnd = frontmatterEndIndex(raw)
  for (let index = 0; index < raw.length; index += 1) {
    const line = raw[index] ?? ''
    if (index <= fmEnd) { out.push({ text: line, structural: false }); continue }
    if (fence !== null) {
      out.push({ text: line, structural: false })
      const close = new RegExp(`^\\s*${fence.char}{${String(fence.length)},}\\s*$`)
      if (close.test(line)) fence = null
      continue
    }
    if (inComment) {
      const end = line.indexOf('-->')
      if (end === -1) { out.push({ text: '', structural: false }); continue }
      inComment = false
      // 收尾那一行本身不算结构（与 core 一致）。
      out.push({ text: '', structural: false })
      continue
    }
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceMatch !== null) {
      const marker = fenceMatch[1] ?? '```'
      fence = { char: marker[0] ?? '`', length: marker.length }
      out.push({ text: line, structural: false })
      continue
    }
    const withoutPairs = line.replace(/<!--[^]*?-->/g, '')
    const open = withoutPairs.indexOf('<!--')
    if (open !== -1) {
      inComment = true
      // 整行以注释开头 = 非结构；行中开启 = 注释前的内容仍是结构（与 core 一致）。
      out.push(open === 0 ? { text: '', structural: false } : { text: withoutPairs.slice(0, open), structural: true })
      continue
    }
    out.push({ text: withoutPairs, structural: true })
  }
  return out
}
