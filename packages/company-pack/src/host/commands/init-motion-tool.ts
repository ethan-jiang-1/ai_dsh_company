/** `init_motion` host tool — create a motion deliverable directory with valid meta/brief skeleton (R2-W2; hardened R3 Wave 0). */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { createCompanyDir, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import {
  defineCompanyHostTool,
  hostToolWriteBlockReason,
  resolveHostToolWorkspace,
  type HostToolWriteGateOptions,
} from '../shared/company-host-tool.ts'
import { listContentSubdirs } from './delivery-command.ts'
import { resolveProductTypeFromTexts, validateProductTypeLayers } from './req-command.ts'

const MOTION_TYPES = ['decision', 'production', 'diagnostic', 'qa'] as const

const DEFAULT_CEO_BRIEF = '# CEO brief\n\n## Goal\n\n## Constraints\n\n## Acceptance criteria\n\n## In-room roster\n'

export interface InitMotionOptions extends HostToolWriteGateOptions {
  readonly contentDir?: string | undefined
  readonly workspace?: string | undefined
  readonly language?: Pick<CompanyLanguageState, 'text' | 'subscribe'> | undefined
}

export function registerInitMotionTool(ctx: Context, options: InitMotionOptions = {}): void {
  const contentDir = options.contentDir ?? join(process.cwd(), 'packages/company-pack/content')
  const tr = (zh: string, en: string): string => options.language?.text(zh, en) ?? en
  ctx.tools.register(defineCompanyHostTool({ tier: 'ceo-only', mutating: true }, defineTool({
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
      const slug = args.slug.trim()
      if (!isValidDeliverableSlug(slug)) {
        return Promise.resolve({ ok: false, errorCode: 'INVALID_SLUG', reason: 'slug must be lowercase-hyphen.' })
      }
      if (!(MOTION_TYPES as readonly string[]).includes(args.type)) {
        return Promise.resolve({ ok: false, errorCode: 'INVALID_TYPE', reason: 'type is invalid' })
      }
      const productTypes = listContentSubdirs(contentDir, 'product-types')
      const deliveryModes = ['productized', ...listContentSubdirs(contentDir, 'delivery-modes')]
      if (!productTypes.includes(args.productType)) {
        return Promise.resolve({ ok: false, errorCode: 'UNKNOWN_PRODUCT_TYPE', reason: `unknown productType: ${args.productType}` })
      }
      const deliveryMode = args.deliveryMode ?? 'productized'
      if (!deliveryModes.includes(deliveryMode)) {
        return Promise.resolve({ ok: false, errorCode: 'UNKNOWN_DELIVERY_MODE', reason: `unknown deliveryMode: ${deliveryMode}` })
      }
      const kickoff = args.kickoff ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
      if (!/^\d{4}-\d{2}-\d{2}$/.test(kickoff)) {
        return Promise.resolve({ ok: false, errorCode: 'INVALID_KICKOFF', reason: 'kickoff must be YYYY-MM-DD' })
      }
      const layers = args.layers ?? []
      const meta = [
        `slug: ${slug}`,
        `kickoff: ${kickoff}`,
        `type: ${args.type}`,
        'numbering: identity',
        `productType: ${args.productType}`,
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
          return Promise.resolve({ ok: false, errorCode: 'INVALID_LAYERS', reason: typeRes.error })
        }
        const layerError = validateProductTypeLayers(typeRes.rules, typeRes.id, meta, tr)
        if (layerError !== null) {
          return Promise.resolve({ ok: false, errorCode: 'INVALID_LAYERS', reason: layerError })
        }
      }

      const { anchorRoot, dangerous } = resolveHostToolWorkspace(ctx, exec, options.workspace, {
        allowUninitializedFallback: true,
      })
      if (dangerous || anchorRoot === undefined) {
        return Promise.resolve({ ok: false, errorCode: 'WORKSPACE_UNRESOLVED', reason: 'cannot resolve a safe company session workspace' })
      }

      const writeBlock = hostToolWriteBlockReason(ctx, exec, anchorRoot, options)
      if (writeBlock !== null) {
        return Promise.resolve({
          ok: false,
          errorCode: writeBlock.errorCode,
          reason: writeBlock.reason,
        })
      }

      const existing = listContentSubdirs(join(anchorRoot, '.dsh-company'), 'deliverables')
      if (existing.some(name => name.endsWith(`-${slug}`))) {
        return Promise.resolve({ ok: false, errorCode: 'DUPLICATE_SLUG', reason: `a deliverable with this slug exists: ${slug}` })
      }
      const relDir = `deliverables/${kickoff}-${slug}`
      createCompanyDir(anchorRoot, relDir)
      createCompanyDir(anchorRoot, `${relDir}/drafts`)
      writeCompanyAtomic(anchorRoot, `${relDir}/meta.md`, meta)
      const briefText = typeof args.brief === 'string' && args.brief.trim() !== ''
        ? `${args.brief.trimEnd()}\n`
        : DEFAULT_CEO_BRIEF
      writeCompanyAtomic(anchorRoot, `${relDir}/drafts/ceo.md`, briefText)
      return Promise.resolve({ ok: true, dir: `.dsh-company/${relDir}` })
    },
  })))
}
