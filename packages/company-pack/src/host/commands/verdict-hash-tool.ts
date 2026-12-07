/**
 * Bashless host tool `quality_loop_verdict_hash` (BUG-520).
 * Replaces `node ... verdict-hash.mjs` shell invocations in `vp-eng` / `ceo` quality-loop
 * workflows because all presets dropped `@deepseek-ai/dsh-tool-bash` (BUG-428).
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { checkVerdictText, fixVerdictText, normalizeVerdictBody } from '../../lib/docs/verdict-hash.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { plainFileProblem } from '../fs/safe-file.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'

export interface VerdictHashToolOptions {
  readonly workspace?: string | undefined
  readonly dataBlocked?: boolean | undefined
  readonly blockedReason?: string | undefined
  readonly blockedReasonEn?: string | undefined
  readonly language?: Pick<CompanyLanguageState, 'text' | 'subscribe'> | undefined
}

/** Compute lowercase hex sha256 digest of a normalized UTF-8 string. */
export function verdictBodyHash(text: string): string {
  return sha256Normalized(normalizeVerdictBody(text))
}

function sha256Normalized(normalizedBody: string): string {
  return createHash('sha256').update(normalizedBody, 'utf8').digest('hex')
}

function resolveWorkspaceRoot(ctx: Context, exec: { readonly agent?: unknown }, configuredWorkspace?: string): string | undefined {
  const agent = exec.agent as { readonly session?: { readonly header?: { readonly cwd?: unknown } } } | undefined
  const getSvc = (ctx as { readonly get?: (name: string) => unknown }).get
  const wd = typeof getSvc === 'function'
    ? getSvc.call(ctx, 'workingDirectory') as { get?(session: unknown): unknown } | undefined
    : undefined
  if (typeof wd?.get === 'function' && agent?.session !== undefined) {
    try {
      const live = wd.get(agent.session)
      if (typeof live === 'string' && live !== '') return live
    } catch { /* intentional-fallback: fall back to frozen header cwd */ }
  }
  const sessionCwd = agent?.session?.header?.cwd
  if (typeof sessionCwd === 'string' && sessionCwd !== '') return sessionCwd
  return configuredWorkspace !== undefined && configuredWorkspace !== '' ? configuredWorkspace : undefined
}

/** Register `quality_loop_verdict_hash` tool on the host plugin context. */
export function registerVerdictHashTool(ctx: Context, options: VerdictHashToolOptions = {}): void {
  const definition = () => defineTool({
    name: 'quality_loop_verdict_hash',
    description: 'Compute, backfill (`fix`), or verify (`check`) the `body-sha256` header token of `quality-loop/verdict-r<N>.md` without shell execution.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['fix', 'check', 'hash'],
        description: '`fix` updates `body-sha256` in a verdict file; `check` verifies header matches body; `hash` computes sha256 for raw body text.',
      },
      path: {
        type: 'string',
        description: 'Workspace-relative or in-workspace path to the verdict file (required for fix/check).',
      },
      body: {
        type: 'string',
        description: 'Raw verdict body text (for action=hash).',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          hash: { type: 'string' },
          actual: { type: 'string' },
          expected: { type: 'string' },
          note: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute(args, exec) {
      const action = args.action
      const run = () => {
        if (action === 'hash') {
          const hash = verdictBodyHash(typeof args.body === 'string' ? args.body : '')
          return { ok: true, hash, note: `body-sha256=${hash}` }
        }
        const workspace = resolveWorkspaceRoot(ctx, exec, options.workspace)
        if (workspace === undefined) {
          return {
            ok: false,
            note: 'Cannot resolve active workspace directory for verdict file access.',
          }
        }
        const rawPath = typeof args.path === 'string' ? args.path.trim() : ''
        if (rawPath === '') {
          return {
            ok: false,
            note: 'Parameter `path` is required when action is `fix` or `check`.',
          }
        }
        const target = isAbsolute(rawPath) ? resolve(rawPath) : resolve(workspace, rawPath)
        const problem = plainFileProblem(workspace, target)
        if (problem !== null) {
          return {
            ok: false,
            note: problem === 'outside'
              ? `Forbidden: path resolves outside workspace (${rawPath}).`
              : `Invalid or unreadable verdict file (${problem}): ${rawPath}.`,
          }
        }
        try {
          const current = readFileSync(target, 'utf8')
          if (action === 'fix') {
            const liveBlocked = companyWriteBlockReason()
            if (options.dataBlocked === true || liveBlocked !== null) {
              const reason = liveBlocked !== null
                ? (companyWriteBlockReasonEn() ?? liveBlocked)
                : (options.blockedReasonEn ?? options.blockedReason ?? 'workspace writes paused')
              return { ok: false, note: `Company data writes are paused (${reason}).` }
            }
            const { text: updated, hash } = fixVerdictText(current, sha256Normalized)
            writeFileSync(target, updated, 'utf8')
            return { ok: true, hash, note: `body-sha256=${hash}` }
          }
          const checked = checkVerdictText(current, sha256Normalized)
          if (checked.ok) {
            return {
              ok: true,
              ...(checked.actual === null ? {} : { actual: checked.actual }),
              expected: checked.expected,
              note: `ok body-sha256=${String(checked.actual)}`,
            }
          }
          return {
            ok: false,
            ...(checked.actual === null ? {} : { actual: checked.actual }),
            expected: checked.expected,
            note: `mismatch actual=${String(checked.actual)} expected=${checked.expected}`,
          }
        } catch (error) {
          return {
            ok: false,
            note: error instanceof Error ? error.message : String(error),
          }
        }
      }
      return Promise.resolve(run())
    },
  })

  ctx.tools.register(definition())
}
