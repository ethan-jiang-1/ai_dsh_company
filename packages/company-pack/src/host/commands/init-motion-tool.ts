/** `init_motion` host tool — create a motion deliverable directory with valid meta/draft skeleton (R2-W2). */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import { rawSessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'
import { createCompanyDir, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { listContentSubdirs } from './delivery-command.ts'

const MOTION_TYPES = ['decision', 'production', 'diagnostic', 'qa'] as const

export interface InitMotionOptions {
  readonly contentDir?: string
  readonly workspace?: string
}

export function registerInitMotionTool(ctx: Context, options: InitMotionOptions = {}): void {
  const contentDir = options.contentDir ?? join(process.cwd(), 'packages/company-pack/content')
  ctx.tools.register(defineTool({
    name: 'init_motion',
    description: 'Create a motion deliverable directory with a valid meta.md and drafts/ceo.md skeleton. Validates slug/type/productType/deliveryMode; no directory is written on invalid input.',
    parameters: {
      slug: { type: 'string', required: true, description: 'lowercase-hyphen slug (without date prefix).' },
      type: { type: 'string', required: true, enum: [...MOTION_TYPES], description: 'motion type.' },
      productType: { type: 'string', required: true, description: 'product type id (directory under content/product-types).' },
      deliveryMode: { type: 'string', description: 'productized (default) | project-services | managed-service.' },
      layers: { type: 'array', items: { type: 'string' }, description: 'optional layers declared this round.' },
      kickoff: { type: 'string', description: 'optional YYYY-MM-DD; defaults to today (Asia/Shanghai).' },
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
    finalizeContent: sanitizeToolContentFinalizer,
    execute(args, exec) {
      const slug = args.slug.trim()
      if (!isValidDeliverableSlug(slug)) return Promise.resolve({ ok: false, errorCode: 'INVALID_SLUG', reason: 'slug must be lowercase-hyphen.' })
      if (!(MOTION_TYPES as readonly string[]).includes(args.type)) return Promise.resolve({ ok: false, errorCode: 'INVALID_TYPE', reason: 'type is invalid' })
      const productTypes = listContentSubdirs(contentDir, 'product-types')
      const deliveryModes = ['productized', ...listContentSubdirs(contentDir, 'delivery-modes')]
      if (!productTypes.includes(args.productType)) return Promise.resolve({ ok: false, errorCode: 'UNKNOWN_PRODUCT_TYPE', reason: `unknown productType: ${args.productType}` })
      const deliveryMode = args.deliveryMode ?? 'productized'
      if (!deliveryModes.includes(deliveryMode)) return Promise.resolve({ ok: false, errorCode: 'UNKNOWN_DELIVERY_MODE', reason: `unknown deliveryMode: ${deliveryMode}` })
      const agent = exec.agent
      const cwd = agent === undefined ? undefined : rawSessionHeaderCwd(agent.session)
      const root = cwd ?? options.workspace
      if (root === undefined) return Promise.resolve({ ok: false, errorCode: 'WORKSPACE_UNRESOLVED', reason: 'cannot resolve the session workspace' })
      const kickoff = args.kickoff ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
      if (!/^\d{4}-\d{2}-\d{2}$/.test(kickoff)) return Promise.resolve({ ok: false, errorCode: 'INVALID_KICKOFF', reason: 'kickoff must be YYYY-MM-DD' })
      const existing = listContentSubdirs(join(root, '.dsh-company'), 'deliverables')
      if (existing.some(name => name.endsWith(`-${slug}`))) return Promise.resolve({ ok: false, errorCode: 'DUPLICATE_SLUG', reason: `a deliverable with this slug exists: ${slug}` })
      const layers = args.layers ?? []
      const relDir = `deliverables/${kickoff}-${slug}`
      createCompanyDir(root, relDir)
      createCompanyDir(root, `${relDir}/drafts`)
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
      writeCompanyAtomic(root, `${relDir}/meta.md`, meta)
      writeCompanyAtomic(root, `${relDir}/drafts/ceo.md`, '# CEO brief\n\n## Goal\n\n## Constraints\n\n## Acceptance criteria\n\n## In-room roster\n')
      return Promise.resolve({ ok: true, dir: `.dsh-company/${relDir}` })
    },
  }))
}
