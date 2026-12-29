/** `init_motion` host tool — create a motion deliverable directory with valid meta/brief skeleton (R2-W2; hardened R3/R4 Wave 0). */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import type { HostLanguageLike } from './localized-command.ts'
import { createCompanyDir, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import {
  defineCompanyHostTool,
  resolveHostToolWorkspace,
  type HostToolWriteGateOptions,
} from '../shared/company-host-tool.ts'
import { listContentSubdirs } from './delivery-command.ts'
import { resolveProductTypeFromTexts, validateProductTypeLayers } from './req-command.ts'

const MOTION_TYPES = ['decision', 'production', 'diagnostic', 'qa'] as const

const DEFAULT_CEO_BRIEF = '# CEO brief\n\n## Goal\n\n## Constraints\n\n## Acceptance criteria\n\n## In-room roster\n'

export function stripDeliverableDatePrefix(dirName: string): string {
  return dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '')
}

export function todayShanghaiIsoDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

/** Shared write-guard setup for CEO motion lifecycle tools (`init_motion` / `close_motion`). */
export function resolveCeoMotionSetup(
  ctx: Context,
  options: HostToolWriteGateOptions & {
    readonly contentDir?: string | undefined
    readonly workspace?: string | undefined
    readonly language?: HostLanguageLike | undefined
  },
  shouldCheckWrite: (raw: unknown, contentDir: string, tr: (zh: string, en: string) => string) => boolean,
  allowUninitializedFallback: boolean,
): {
  readonly contentDir: string
  readonly tr: (zh: string, en: string) => string
  readonly meta: Parameters<typeof defineCompanyHostTool>[1]
} {
  const contentDir = options.contentDir ?? join(process.cwd(), 'packages/company-pack/content')
  const tr = (zh: string, en: string): string => options.language?.text(zh, en) ?? en
  const meta: Parameters<typeof defineCompanyHostTool>[1] = {
    tier: 'ceo-only',
    mutating: true,
    requireWorkspace: true,
    writeGate: options,
    shouldCheckWrite: raw => shouldCheckWrite(raw, contentDir, tr),
    resolveWorkspace: (_args, exec) => resolveHostToolWorkspace(ctx, exec, options.workspace, {
      ...(allowUninitializedFallback ? { allowUninitializedFallback: true } : {}),
    }),
    onBlocked: block => ({ ok: false, errorCode: block.errorCode, reason: block.reason }),
  }
  return { contentDir, tr, meta }
}

function hasExactDeliverableSlug(companyDir: string, slug: string): boolean {
  for (const subdir of ['deliverables', 'deliverables-archive'] as const) {
    const entries = listContentSubdirs(companyDir, subdir)
    if (entries.some(name => stripDeliverableDatePrefix(name) === slug)) return true
  }
  return false
}

export interface InitMotionOptions extends HostToolWriteGateOptions {
  readonly contentDir?: string | undefined
  readonly workspace?: string | undefined
  readonly language?: HostLanguageLike | undefined
}

interface ValidatedInitMotionArgs {
  readonly ok: true
  readonly slug: string
  readonly kickoff: string
  readonly meta: string
  readonly brief: string | undefined
}

function validateInitMotionArgs(
  raw: unknown,
  contentDir: string,
  tr: (zh: string, en: string) => string,
): ValidatedInitMotionArgs | { readonly ok: false; readonly errorCode: string; readonly reason: string } {
  if (raw === null || typeof raw !== 'object') {
    return { ok: false, errorCode: 'INVALID_SLUG', reason: 'slug must be lowercase-hyphen.' }
  }
  const args = raw as {
    readonly slug?: unknown
    readonly type?: unknown
    readonly productType?: unknown
    readonly deliveryMode?: unknown
    readonly layers?: unknown
    readonly kickoff?: unknown
    readonly brief?: unknown
  }
  const slug = typeof args.slug === 'string' ? args.slug.trim() : ''
  if (!isValidDeliverableSlug(slug)) {
    return { ok: false, errorCode: 'INVALID_SLUG', reason: 'slug must be lowercase-hyphen.' }
  }
  const motionType = typeof args.type === 'string' ? args.type : ''
  if (!(MOTION_TYPES as readonly string[]).includes(motionType)) {
    return { ok: false, errorCode: 'INVALID_TYPE', reason: 'type is invalid' }
  }
  const productType = typeof args.productType === 'string' ? args.productType : ''
  const productTypes = listContentSubdirs(contentDir, 'product-types')
  const deliveryModes = ['productized', ...listContentSubdirs(contentDir, 'delivery-modes')]
  if (!productTypes.includes(productType)) {
    return { ok: false, errorCode: 'UNKNOWN_PRODUCT_TYPE', reason: `unknown productType: ${productType}` }
  }
  const deliveryMode = typeof args.deliveryMode === 'string' ? args.deliveryMode : 'productized'
  if (!deliveryModes.includes(deliveryMode)) {
    return { ok: false, errorCode: 'UNKNOWN_DELIVERY_MODE', reason: `unknown deliveryMode: ${deliveryMode}` }
  }
  const kickoff = typeof args.kickoff === 'string'
    ? args.kickoff
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
  if (!/^\d{4}-\d{2}-\d{2}$/.test(kickoff)) {
    return { ok: false, errorCode: 'INVALID_KICKOFF', reason: 'kickoff must be YYYY-MM-DD' }
  }
  const layers = Array.isArray(args.layers) ? args.layers.filter((x): x is string => typeof x === 'string') : []
  const meta = [
    `slug: ${slug}`,
    `kickoff: ${kickoff}`,
    `type: ${motionType}`,
    'numbering: identity',
    `productType: ${productType}`,
    `deliveryMode: ${deliveryMode}`,
    ...(layers.length > 0 ? [`layers: ${layers.join(', ')}`] : []),
    'result: in-progress',
    'participants:',
    'closed:',
    'wallClock: untracked',
    'summary:',
  ].join('\n') + '\n'

  if (layers.length > 0) {
    const typeRes = resolveProductTypeFromTexts(contentDir, meta, undefined, tr)
    if (typeRes.error !== null) {
      return { ok: false, errorCode: 'INVALID_LAYERS', reason: typeRes.error }
    }
    const layerError = validateProductTypeLayers(typeRes.rules, typeRes.id, meta, tr)
    if (layerError !== null) {
      return { ok: false, errorCode: 'INVALID_LAYERS', reason: layerError }
    }
  }
  return {
    ok: true,
    slug,
    kickoff,
    meta,
    brief: typeof args.brief === 'string' ? args.brief : undefined,
  }
}

export function registerInitMotionTool(ctx: Context, options: InitMotionOptions = {}): void {
  const { contentDir, tr, meta } = resolveCeoMotionSetup(
    ctx,
    options,
    (raw, dir, textFn) => validateInitMotionArgs(raw, dir, textFn).ok,
    true,
  )
  ctx.tools.register(defineCompanyHostTool(ctx, meta, defineTool({
    name: 'init_motion',
    description: 'Create a motion deliverable directory with a valid meta.md and drafts/ceo.md brief. Validates slug/type/productType/deliveryMode/layers, sandbox read-only mode, write gates, and workspace root before writing.',
    parameters: {
      slug: { type: 'string', required: true, description: 'lowercase-hyphen slug (without date prefix).' },
      type: { type: 'string', required: true, enum: [...MOTION_TYPES], description: 'motion type.' },
      productType: { type: 'string', required: true, description: 'product type id (directory under content/product-types).' },
      deliveryMode: { type: 'string', description: 'productized (default) | project-services | managed-service.' },
      layers: { type: 'array', items: { type: 'string' }, description: 'optional layers declared this round (must be valid for productType).' },
      kickoff: { type: 'string', description: 'optional YYYY-MM-DD; defaults to today (Asia/Shanghai).' },
      brief: { type: 'string', description: 'optional drafts/ceo.md body written atomically in the same call.' },
    },
    timeoutMs: 15_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          errorCode: { type: 'string' },
          dir: { type: 'string' },
          reason: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute(args, exec) {
      const validated = validateInitMotionArgs(args, contentDir, tr)
      if (!validated.ok) {
        return Promise.resolve({ ok: false, errorCode: validated.errorCode, reason: validated.reason })
      }
      const { anchorRoot, dangerous } = resolveHostToolWorkspace(ctx, exec, options.workspace, {
        allowUninitializedFallback: true,
      })
      if (dangerous || anchorRoot === undefined) {
        return Promise.resolve({ ok: false, errorCode: 'WORKSPACE_UNRESOLVED', reason: 'cannot resolve a safe company session workspace' })
      }
      if (hasExactDeliverableSlug(join(anchorRoot, '.dsh-company'), validated.slug)) {
        return Promise.resolve({ ok: false, errorCode: 'DUPLICATE_SLUG', reason: `a deliverable with this slug exists: ${validated.slug}` })
      }
      const relDir = `deliverables/${validated.kickoff}-${validated.slug}`
      createCompanyDir(anchorRoot, relDir)
      createCompanyDir(anchorRoot, `${relDir}/drafts`)
      writeCompanyAtomic(anchorRoot, `${relDir}/meta.md`, validated.meta)
      const briefText = validated.brief !== undefined && validated.brief.trim() !== ''
        ? `${validated.brief.trimEnd()}\n`
        : DEFAULT_CEO_BRIEF
      writeCompanyAtomic(anchorRoot, `${relDir}/drafts/ceo.md`, briefText)
      return Promise.resolve({ ok: true, dir: `.dsh-company/${relDir}` })
    },
  })))
}
