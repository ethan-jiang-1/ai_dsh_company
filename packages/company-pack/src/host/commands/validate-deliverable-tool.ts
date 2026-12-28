/** `validate_deliverable` host tool — present 前跑与 present 同一套只读校验（R2-W2）。 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { gateToolCall, type GateToolCall, type PrdGateDeps } from './prd-gate.ts'
import { validateProductDocs } from '../../lib/docs/prd-check.ts'
import { checkRequirements } from '../../lib/docs/requirements-check.ts'
import { listCompanyDraftsAt, readCompanyFileAt } from '../run-bundle/company-root.ts'
import { rawSessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'

export interface ValidateDeliverableOptions {
  readonly contentDir?: string
}

export function registerValidateDeliverableTool(ctx: Context, options: ValidateDeliverableOptions = {}): void {
  const deps: PrdGateDeps = {
    check: validateProductDocs,
    readFile: readCompanyFileAt,
    checkReq: checkRequirements,
    listDrafts: listCompanyDraftsAt,
    listQualityLoop: listCompanyDraftsAt,
    ...(options.contentDir === undefined ? {} : { contentDir: options.contentDir }),
  }
  ctx.tools.register(defineTool({
    name: 'validate_deliverable',
    description: 'Read-only pre-flight for `present`: runs the same meta/PRD/requirements/delivery checks and returns the exact deny reasons. Call before presenting a deliverable; it never writes.',
    parameters: {
      path: { type: 'string', required: true, description: 'Path to the deliverable final.md (workspace-relative or absolute).' },
    },
    timeoutMs: 30_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          reason: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    finalizeContent: sanitizeToolContentFinalizer,
    async execute(args, exec) {
      await Promise.resolve()
      const agent = exec.agent
      if (agent === undefined) return { ok: false, reason: 'validate_deliverable needs an agent session context.' }
      const cwd = rawSessionHeaderCwd(agent.session)
      const call: GateToolCall = {
        name: 'present',
        arguments: { files: [{ path: args.path }] },
        ...(cwd === undefined ? {} : { cwd }),
        agent,
      }
      const verdict = gateToolCall(call, deps)
      if (verdict === undefined || verdict.kind !== 'deny') return { ok: true }
      return { ok: false, reason: verdict.reason }
    },
  }))
}
