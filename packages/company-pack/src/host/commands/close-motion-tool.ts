/**
 * `close_motion` host tool — atomically validate and close out a motion deliverable (`ceo-only`, R4 Wave 3).
 *
 * Replaces multi-step manual close-out edits across `meta.md`, `kb/motion-ledger.md`, and optional archive move.
 * Validates the prospective `meta.md` through the real `gateToolCall` (`prd-gate`) BEFORE writing any file.
 */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { isValidDeliverableSlug } from '../../lib/accounting/signoff.ts'
import {
  TERMINAL_MOTION_RESULTS,
  extractMetaField,
  updateMotionMetaText,
  upsertMotionLedgerRow,
  validateCloseMotionArgs,
} from '../../lib/deliverables/motion-closeout.ts'
import {
  archiveDeliverableDir,
  checkArchiveDeliverableReady,
  readCompanyFile,
  readCompanyFileAt,
  unarchiveDeliverableDir,
  writeCompanyAtomic,
} from '../run-bundle/company-root.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import {
  defineCompanyHostTool,
  resolveHostToolWorkspace,
  type HostToolWriteGateOptions,
} from '../shared/company-host-tool.ts'
import { resolveCeoMotionSetup, stripDeliverableDatePrefix, todayShanghaiIsoDate } from './init-motion-tool.ts'
import { listContentSubdirs } from './delivery-command.ts'
import type { HostLanguageLike } from './localized-command.ts'
import { buildRealPrdGateDeps, gateToolCall, type GateToolCall } from './prd-gate.ts'

export interface CloseMotionOptions extends HostToolWriteGateOptions {
  readonly contentDir?: string | undefined
  readonly workspace?: string | undefined
  readonly language?: HostLanguageLike | undefined
}

function readAgentPreset(agent: unknown): string | undefined {
  if (agent === null || typeof agent !== 'object') return undefined
  const agentCtx: unknown = Reflect.get(agent, 'ctx')
  if (agentCtx !== null && typeof agentCtx === 'object') {
    const composed = composedPresetOf(agentCtx as Context)
    if (composed !== undefined && composed.trim() !== '') return composed.trim()
  }
  const direct: unknown = Reflect.get(agent, 'agentPreset')
  if (typeof direct === 'string' && direct.trim() !== '') return direct.trim()
  const session: unknown = Reflect.get(agent, 'session')
  if (session !== null && typeof session === 'object') {
    const header: unknown = Reflect.get(session, 'header')
    if (header !== null && typeof header === 'object') {
      const preset: unknown = Reflect.get(header, 'agentPreset')
      if (typeof preset === 'string' && preset.trim() !== '') return preset.trim()
    }
  }
  return undefined
}

export function registerCloseMotionTool(ctx: Context, options: CloseMotionOptions = {}): void {
  const { contentDir, tr, meta } = resolveCeoMotionSetup(
    ctx,
    options,
    raw => validateCloseMotionArgs(raw, todayShanghaiIsoDate(), isValidDeliverableSlug).ok,
    false,
  )
  ctx.tools.register(defineCompanyHostTool(ctx, meta, defineTool({
    name: 'close_motion',
    description: 'Validate and atomically close out a motion deliverable (CEO only): checks final.md and runs pre-present validation against the prospective terminal meta.md before writing meta.md, upserting kb/motion-ledger.md, and optionally archiving into deliverables-archive/.',
    parameters: {
      slug: { type: 'string', required: true, description: 'lowercase-hyphen deliverable slug (without date prefix).' },
      result: { type: 'string', required: true, enum: [...TERMINAL_MOTION_RESULTS], description: 'terminal motion result.' },
      participants: { type: 'string', required: true, description: 'participating roles, e.g. CEO+CMO (no placeholders).' },
      summary: { type: 'string', required: true, description: 'one-line business conclusion copied verbatim to motion-ledger.md.' },
      closed: { type: 'string', description: 'optional YYYY-MM-DD close-out date; defaults to today (Asia/Shanghai).' },
      wallClock: { type: 'string', description: 'optional measured wallClock value (defaults to existing meta or untracked).' },
      archive: { type: 'boolean', description: 'when true, move the deliverable directory into deliverables-archive/.' },
    },
    timeoutMs: 30_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          errorCode: { type: 'string' },
          dir: { type: 'string' },
          metaPath: { type: 'string' },
          ledgerPath: { type: 'string' },
          archived: { type: 'boolean' },
          reason: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute(args, exec) {
      const agent = exec.agent
      if (agent === undefined) {
        return Promise.resolve({ ok: false, errorCode: 'AGENT_CONTEXT_REQUIRED', reason: 'close_motion needs an agent session context.' })
      }
      const preset = readAgentPreset(agent)
      if (preset !== 'ceo') {
        return Promise.resolve({
          ok: false,
          errorCode: 'FORBIDDEN_ROLE',
          reason: `Only CEO may call close_motion (got ${preset ?? 'unknown'}).`,
        })
      }
      const validated = validateCloseMotionArgs(args, todayShanghaiIsoDate(), isValidDeliverableSlug)
      if (!validated.ok) {
        return Promise.resolve({ ok: false, errorCode: validated.errorCode, reason: validated.reason })
      }
      const { anchorRoot, dangerous } = resolveHostToolWorkspace(ctx, exec, options.workspace)
      if (dangerous || anchorRoot === undefined) {
        return Promise.resolve({ ok: false, errorCode: 'WORKSPACE_UNRESOLVED', reason: 'cannot resolve a safe company session workspace' })
      }

      const companyDir = join(anchorRoot, '.dsh-company')
      const matches = listContentSubdirs(companyDir, 'deliverables')
        .filter(name => stripDeliverableDatePrefix(name) === validated.slug)
      const [dirName] = matches
      if (dirName === undefined) {
        return Promise.resolve({ ok: false, errorCode: 'DELIVERABLE_NOT_FOUND', reason: `no live deliverable found for slug: ${validated.slug}` })
      }
      if (matches.length > 1) {
        return Promise.resolve({ ok: false, errorCode: 'AMBIGUOUS_SLUG', reason: `multiple live deliverables match slug ${validated.slug}: ${matches.join(', ')}` })
      }
      const relDir = `deliverables/${dirName}`

      const finalFile = readCompanyFile(anchorRoot, `${relDir}/final.md`)
      if (finalFile.kind !== 'text' || finalFile.text.trim() === '') {
        return Promise.resolve({
          ok: false,
          errorCode: 'FINAL_MISSING',
          reason: finalFile.kind === 'unsafe' ? finalFile.reason : `non-empty ${relDir}/final.md is required before close_motion.`,
        })
      }
      const metaFile = readCompanyFile(anchorRoot, `${relDir}/meta.md`)
      if (metaFile.kind !== 'text') {
        return Promise.resolve({
          ok: false,
          errorCode: 'META_MISSING',
          reason: metaFile.kind === 'unsafe' ? metaFile.reason : `${relDir}/meta.md is required before close_motion.`,
        })
      }

      const nextMeta = updateMotionMetaText(metaFile.text, {
        result: validated.result,
        participants: validated.participants,
        closed: validated.closed,
        summary: validated.summary,
        wallClock: validated.wallClock,
      })

      const expectedMetaRel = `${relDir}/meta.md`
      const deps = buildRealPrdGateDeps({
        contentDir,
        text: tr,
        readFile: (home, rel) => (rel.replaceAll('\\', '/') === expectedMetaRel
          ? { kind: 'text', text: nextMeta }
          : readCompanyFileAt(home, rel)),
      })
      const call: GateToolCall = {
        name: 'present',
        arguments: { files: [{ path: join(companyDir, relDir, 'final.md') }] },
        cwd: anchorRoot,
        agent,
      }
      const verdict = gateToolCall(call, deps)
      if (verdict !== undefined && verdict.kind === 'deny') {
        return Promise.resolve({ ok: false, errorCode: 'VALIDATION_FAILED', reason: verdict.reason })
      }

      const ledgerRel = 'kb/motion-ledger.md'
      const ledgerFile = readCompanyFile(anchorRoot, ledgerRel)
      if (ledgerFile.kind === 'unsafe') {
        return Promise.resolve({ ok: false, errorCode: 'LEDGER_UNSAFE', reason: ledgerFile.reason })
      }
      if (validated.archive) {
        const archiveCheck = checkArchiveDeliverableReady(anchorRoot, dirName)
        if (!archiveCheck.ok) {
          return Promise.resolve({
            ok: false,
            errorCode: archiveCheck.code,
            reason: archiveCheck.reason,
          })
        }
      }

      const effectiveWallClock = validated.wallClock ?? extractMetaField(nextMeta, 'wallClock') ?? 'untracked'
      const motionType = extractMetaField(nextMeta, 'type') ?? 'decision'
      const kickoffDate = extractMetaField(nextMeta, 'kickoff') ?? validated.closed

      let metaWritten = false
      let archived = false
      let finalRelDir = relDir
      try {
        writeCompanyAtomic(anchorRoot, expectedMetaRel, nextMeta)
        metaWritten = true
        if (validated.archive) {
          finalRelDir = archiveDeliverableDir(anchorRoot, dirName)
          archived = true
        }
        const nextLedger = upsertMotionLedgerRow(ledgerFile.kind === 'text' ? ledgerFile.text : undefined, {
          slug: validated.slug,
          date: kickoffDate,
          type: motionType,
          participants: validated.participants,
          wallClock: effectiveWallClock,
          deliverable: `.dsh-company/${finalRelDir}/final.md`,
          summary: validated.summary,
        })
        writeCompanyAtomic(anchorRoot, ledgerRel, nextLedger)
      } catch (error) {
        if (archived) {
          try { unarchiveDeliverableDir(anchorRoot, dirName) } catch (rollbackErr) {
            console.warn(`[company-pack] close_motion unarchive rollback failed: ${String(rollbackErr)}`)
          }
        }
        if (metaWritten) {
          try { writeCompanyAtomic(anchorRoot, expectedMetaRel, metaFile.text) } catch (rollbackErr) {
            console.warn(`[company-pack] close_motion meta rollback failed: ${String(rollbackErr)}`)
          }
        }
        return Promise.resolve({
          ok: false,
          errorCode: 'CLOSEOUT_WRITE_FAILED',
          reason: error instanceof Error ? error.message : String(error),
        })
      }

      return Promise.resolve({
        ok: true,
        dir: `.dsh-company/${finalRelDir}`,
        metaPath: `.dsh-company/${finalRelDir}/meta.md`,
        ledgerPath: `.dsh-company/${ledgerRel}`,
        archived,
      })
    },
  })))
}
