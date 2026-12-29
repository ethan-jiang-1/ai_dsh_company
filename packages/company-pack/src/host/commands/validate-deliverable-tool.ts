/** `validate_deliverable` host tool — present 前跑与 present 同一套只读校验（R2-W2; hardened R3 Wave 0）。 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { gateToolCall, type GateToolCall, type PrdGateDeps } from './prd-gate.ts'
import { validateProductDocs } from '../../lib/docs/prd-check.ts'
import { checkRequirements } from '../../lib/docs/requirements-check.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { listCompanyDraftsAt, readCompanyFileAt } from '../run-bundle/company-root.ts'
import { defineCompanyHostTool, resolveHostToolWorkspace } from '../shared/company-host-tool.ts'

export interface ValidateDeliverableOptions {
  readonly contentDir?: string | undefined
  readonly workspace?: string | undefined
  readonly language?: Pick<CompanyLanguageState, 'text' | 'subscribe'> | undefined
}

export function registerValidateDeliverableTool(ctx: Context, options: ValidateDeliverableOptions = {}): void {
  const tr = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const deps: PrdGateDeps = {
    check: validateProductDocs,
    readFile: readCompanyFileAt,
    checkReq: checkRequirements,
    listDrafts: listCompanyDraftsAt,
    listQualityLoop: listCompanyDraftsAt,
    text: tr,
    ...(options.contentDir === undefined ? {} : { contentDir: options.contentDir }),
  }
  ctx.tools.register(defineCompanyHostTool(ctx, { tier: 'all-company-roles', mutating: false }, defineTool({
    name: 'validate_deliverable',
    description: 'Read-only pre-flight for `present`: runs the same meta/PRD/requirements/delivery checks and returns the exact deny reasons with next fix steps. Call before presenting a deliverable; it never writes.',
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
    async execute(args, exec) {
      await Promise.resolve()
      const agent = exec.agent
      if (agent === undefined) {
        return { ok: false, reason: 'validate_deliverable needs an agent session context.' }
      }
      const { anchorRoot, liveCwd } = resolveHostToolWorkspace(ctx, exec, options.workspace, {
        allowUninitializedFallback: true,
      })
      const cwd = liveCwd ?? anchorRoot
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
  })))
}
