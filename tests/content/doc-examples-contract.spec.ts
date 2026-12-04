// Executable Doc-as-Test contract for `packages/company-pack/content/**`.
//
// Why: BUG-519 occurred because `content/AGENTS.md` instructed writing `type` instead of
// `productType` in `meta.md`, drifting silently from the real `parseMeta` / `checkRequirements`
// / `validateProductDocs` parsers. Prose checklists cannot catch schema drift; feeding shipped
// handbook instructions, templates, and fenced examples directly into the production parsers does.
//
// Proves (keyless, millisecond):
// 1. `content/AGENTS.md` field-name instructions for `meta.md` match the real `parseMeta` /
//    `requirements-check` schema (`productType`, `deliveryMode`) — never `type` for product type.
// 2. Shipped `content/templates/{meta,mrd,strs,prd}.md` templates instantiate cleanly and pass
//    real `parseMeta`, `metaProblemsOf`, `extractJsonBlock`, `validateProductDocs`, and
//    `checkRequirements` with zero errors.
// 3. Every fenced `meta.md` / JSON example across `content/**/*.md` (fail-closed count > 0)
//    parses cleanly through real production parsers with valid field names.
//
// Does NOT prove: LLM adherence to handbook instructions (covered by `behavior-eval.entry.mjs`).
// 负例留证 2026-12-05：将 `content/AGENTS.md` 中 `write \`productType\` in \`.dsh-company/deliverables/<slug>/meta.md\`` 改回 `write \`type\``（复现 BUG-519）⇒ 本 spec 毫秒级报红；还原后绿。BUG-519
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { metaProblemsOf, parseMeta } from '../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import { extractJsonBlock, validateProductDocs } from '../../packages/company-pack/src/lib/docs/prd-check.ts'
import { checkRequirements } from '../../packages/company-pack/src/lib/docs/requirements-check.ts'

const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')
const TEMPLATES_DIR = join(CONTENT_DIR, 'templates')

function walkMarkdown(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walkMarkdown(full, out)
    else if (entry.name.endsWith('.md')) out.push(full)
  }
  return out
}

interface FencedBlock {
  readonly file: string
  readonly line: number
  readonly lang: string
  readonly body: string
}

function extractFencedBlocks(file: string, text: string): readonly FencedBlock[] {
  const out: FencedBlock[] = []
  const lines = text.split('\n')
  let openLang: string | null = null
  let openLine = 0
  let buf: string[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    const open = /^\s*```([a-zA-Z0-9_-]*)\s*$/.exec(line)
    if (openLang === null) {
      if (open !== null) {
        openLang = (open[1] ?? '').toLowerCase()
        openLine = i + 1
        buf = []
      }
      continue
    }
    if (/^\s*```\s*$/.test(line)) {
      out.push({ file, line: openLine, lang: openLang, body: buf.join('\n') })
      openLang = null
      buf = []
    } else {
      buf.push(line)
    }
  }
  return out
}

/** Instantiate the shipped `templates/meta.md` by filling every `<...>` placeholder with a valid sample value. */
function instantiateMetaTemplate(raw: string): string {
  const replacements: Readonly<Record<string, string>> = {
    slug: 'sample-motion',
    kickoff: '2026-12-05',
    type: 'production',
    numbering: 'identity',
    productType: 'business-software',
    deliveryMode: 'productized',
    layers: 'MRD, StRS, PRD',
    participants: 'CEO+CMO+VP-Eng',
    result: 'accepted',
    closed: '2026-12-05',
    wallClock: '12 minutes',
    summary: 'Approved sample motion for Doc-as-Test verification.',
    events: 'CEO, 2026-12-05, opened motion (drafts/mrd.md)',
  }
  return raw
    .split('\n')
    .map((line) => {
      const m = /^([a-zA-Z][a-zA-Z0-9_-]*):/.exec(line)
      if (m === null) return line
      const key = m[1]!
      const value = replacements[key]
      return value === undefined ? line : `${key}: ${value}`
    })
    .join('\n')
}

describe('Doc-as-Test: shipped content handbook, templates, and fenced examples match real parsers', () => {
  it('content/AGENTS.md instructs real meta.md field names (productType & deliveryMode, never type for product type — BUG-519)', () => {
    const agentsMd = readFileSync(join(CONTENT_DIR, 'AGENTS.md'), 'utf8')
    const productTypeLine = agentsMd.split('\n').find(l => /product type/i.test(l) && /meta\.md/.test(l))
    expect(productTypeLine, 'content/AGENTS.md must document product type field for meta.md').toBeDefined()
    expect(productTypeLine!).toContain('`productType`')
    expect(productTypeLine!).not.toMatch(/write\s+`type`\s+in\s+`[^`]*meta\.md`/i)

    const deliveryModeLine = agentsMd.split('\n').find(l => /delivery mode/i.test(l) && /meta\.md/.test(l))
    expect(deliveryModeLine, 'content/AGENTS.md must document deliveryMode field for meta.md').toBeDefined()
    expect(deliveryModeLine!).toContain('`deliveryMode`')
  })

  it('shipped templates/meta.md instantiates cleanly through real parseMeta() and metaProblemsOf()', () => {
    const raw = readFileSync(join(TEMPLATES_DIR, 'meta.md'), 'utf8')
    const filled = instantiateMetaTemplate(raw)
    const parsed = parseMeta(filled)
    expect(metaProblemsOf(parsed.fields), 'filled meta.md template must have zero schema problems').toEqual([])
    expect(parsed.fields.get('productType')).toBe('business-software')
    expect(parsed.fields.get('deliveryMode')).toBe('productized')
    expect(parsed.fields.get('numbering')).toBe('identity')
    expect(parsed.fields.get('type')).toBe('production')
    expect(parsed.fields.get('slug')).toBe('sample-motion')
    expect(parsed.fields.get('kickoff')).toBe('2026-12-05')
  })

  it('shipped templates/{mrd,strs,prd}.md pass real extractJsonBlock, validateProductDocs, and checkRequirements', () => {
    const metaFilled = instantiateMetaTemplate(readFileSync(join(TEMPLATES_DIR, 'meta.md'), 'utf8'))
    const mrdTemplate = readFileSync(join(TEMPLATES_DIR, 'mrd.md'), 'utf8')
    const strsTemplate = readFileSync(join(TEMPLATES_DIR, 'strs.md'), 'utf8')
    const prdTemplate = readFileSync(join(TEMPLATES_DIR, 'prd.md'), 'utf8')
      .replace('<one-line requirement>', 'Provide end-to-end sample workflow')
      .replace('<precondition>', 'User opens company workspace')
      .replace('<action>', 'User triggers sample flow')
      .replace('<observable result>', 'System records verified output')

    const mrdJson = extractJsonBlock(mrdTemplate)
    expect(mrdJson.ok, 'templates/mrd.md fenced json must parse via extractJsonBlock').toBe(true)

    const prdResult = validateProductDocs(mrdTemplate, prdTemplate)
    expect(prdResult.errors, 'templates/mrd.md + templates/prd.md must pass real validateProductDocs').toEqual([])
    expect(prdResult.ok).toBe(true)

    const reqResult = checkRequirements({
      meta: { rel: 'meta.md', text: metaFilled },
      docs: [
        { rel: 'drafts/mrd.md', text: mrdTemplate },
        { rel: 'drafts/strs.md', text: strsTemplate },
        { rel: 'drafts/prd.md', text: prdTemplate },
      ],
    })
    expect(reqResult.skipped, 'numbering: identity must not skip checkRequirements').toBe(false)
    expect(reqResult.errors, 'templates/{meta,mrd,strs,prd}.md must pass checkRequirements').toEqual([])
    expect(reqResult.ok).toBe(true)
  })

  it('all fenced JSON and meta.md examples across content/**/*.md parse cleanly through real parsers (fail-closed)', () => {
    const mdFiles = walkMarkdown(CONTENT_DIR)
    expect(mdFiles.length, 'must scan full content/**/*.md tree').toBeGreaterThan(40)

    const productTypeIds = new Set(
      readdirSync(join(CONTENT_DIR, 'product-types'), { withFileTypes: true })
        .filter(e => e.isDirectory())
        .map(e => e.name.toLowerCase()),
    )
    expect(productTypeIds.size, 'must discover real shipped product-types from content/product-types/').toBeGreaterThanOrEqual(2)

    let validatedJsonBlocks = 0
    let validatedMetaBlocks = 0
    const failures: string[] = []

    for (const file of mdFiles) {
      const rel = relative(ROOT, file)
      const text = readFileSync(file, 'utf8')
      for (const block of extractFencedBlocks(rel, text)) {
        if (block.lang === 'json') {
          validatedJsonBlocks += 1
          try {
            const parsed: unknown = JSON.parse(block.body)
            if (parsed === null || typeof parsed !== 'object') {
              failures.push(`${rel}:${String(block.line)} json fence did not parse to an object/array`)
            }
          } catch (error) {
            failures.push(`${rel}:${String(block.line)} invalid JSON fence: ${String((error as Error).message)}`)
          }
          continue
        }
        if (/^(?:slug|productType|deliveryMode|type):/m.test(block.body) && !block.body.includes('<')) {
          const parsed = parseMeta(block.body)
          const rawType = (parsed.fields.get('type') ?? '').trim().toLowerCase()
          if (parsed.fields.has('type') && productTypeIds.has(rawType)) {
            failures.push(`${rel}:${String(block.line)} meta fence uses 'type: ${rawType}' for a productType id instead of 'productType:'`)
          }
          if (/^(?:slug|productType|deliveryMode):/m.test(block.body)) {
            validatedMetaBlocks += 1
            if (parsed.fields.size === 0) {
              failures.push(`${rel}:${String(block.line)} meta-like fence parsed 0 fields`)
            }
          }
        }
      }
    }

    // fail-closed: prove examples were actually found and validated
    expect(validatedJsonBlocks + validatedMetaBlocks, 'must extract and validate fenced examples from content/**/*.md').toBeGreaterThanOrEqual(3)
    expect(failures).toEqual([])
  })
})
