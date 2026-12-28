/**
 * `/deliverables audit …` 人命令（2026-11-03 从 src/index.ts 的 apply 闭包抽出，D2）。
 *
 * 纯解析 = `parseDeliverablesAudit`（keyless 直测）；注册只做 dataBlocked/账本/写账本/重生成索引。
 * 证明边界：不证 presented-domain 的账本实现（→ presented-domain-real.spec）。
 */
import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { commandWorkspace, type CommandAgent } from './command-workspace.ts'
import { blockedCompanyTextPair } from './blocked-text.ts'
import { registerLocalizedCommand } from './localized-command.ts'
import { isValidDeliverableSlug, extractSignoffDeliverableSlug } from '../../lib/accounting/signoff.ts'
import { encodeHubNoticePayload, upsertOutboundSignoff } from '../../lib/company/collaboration-inbox.ts'
import { isRoleId, roleLabelFor } from '../../lib/shared/role-copy.ts'
import {
  auditSeatGatePair,
  auditSeatTableCorruptPair,
  requestSignoffFailedPair,
  requestSignoffHubMissingPair,
  requestSignoffInvalidSlugPair,
  requestSignoffSelfPair,
  requestSignoffSeatTableCorruptPair,
  requestSignoffSentPair,
  requestSignoffUsagePair,
} from '../company-node/collaboration-copy.ts'
import { createCompanySeatsService } from '../workspace/company-seats.ts'
import { updateCollaborationInbox } from '../company-node/collaboration-inbox-store.ts'
import { postHubNoticeDurably } from '../company-node/hub-duty.ts'
import type { CompanyHubFetch } from '../company-node/provider.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { auditLedger, auditLedgerAndSync, type PresentedLedgerStore } from '../ledger/presented-domain.ts'
import { regenerateCatalog } from '../ledger/catalog.ts'
import type { ExportLedgerSource } from '../ledger/governance-export.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'

export const DELIVERABLES_USAGE = '用法：/deliverables audit .dsh-company/deliverables/<dir>/final.md true|false'
const DELIVERABLES_USAGE_EN = 'Usage: /deliverables audit .dsh-company/deliverables/<dir>/final.md true|false'

export interface DeliverablesHubCollaboration {
  readonly self: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
}

export type ParsedDeliverablesAudit =
  | { readonly ok: true; readonly path: string; readonly value: boolean }
  | { readonly ok: false; readonly text: string }

export type ParsedDeliverablesRequestSignoff =
  | {
    readonly ok: true
    readonly role: string
    readonly deliverableSlug?: string
    readonly line: string
    readonly summary: string
  }
  | { readonly ok: false; readonly text: string }

/** Parse `request-signoff <role> <line> [--slug=<slug>] :: <summary>` (slug is a trailing option). */
export function parseDeliverablesRequestSignoff(
  rawInput: string,
  text: (zh: string, en: string) => string = zh => zh,
): ParsedDeliverablesRequestSignoff {
  const usage = (): string => {
    const pair = requestSignoffUsagePair()
    return text(pair.zh, pair.en)
  }
  const trimmed = rawInput.trim()
  const match = /^request-signoff\s+(\S+)\s+([\s\S]+)$/.exec(trimmed)
  if (match === null) return { ok: false, text: usage() }
  const role = match[1] ?? ''
  if (!isRoleId(role)) return { ok: false, text: usage() }
  let rest = (match[2] ?? '').trim()
  let deliverableSlug: string | undefined
  const sep = rest.indexOf('::')
  if (sep === -1) return { ok: false, text: usage() }
  let linePart = rest.slice(0, sep).trim()
  const summary = rest.slice(sep + 2).trim()
  if (linePart === '' || summary === '') return { ok: false, text: usage() }
  const slugMarker = '--slug='
  const slugAt = linePart.indexOf(slugMarker)
  if (slugAt !== -1) {
    const candidate = linePart.slice(slugAt + slugMarker.length).trim()
    const hasBoundary = slugAt > 0 && /\s/.test(linePart[slugAt - 1] ?? '')
    if (!hasBoundary || !isValidDeliverableSlug(candidate)) {
      // The slug value ends at `::` and must be a whole valid slug. The old
      // prefix form (`--slug=alpha deal Margin :: …`) is therefore rejected as
      // an invalid slug instead of silently turning `deal Margin` into the line.
      const pair = requestSignoffInvalidSlugPair(candidate)
      return { ok: false, text: text(pair.zh, pair.en) }
    }
    deliverableSlug = candidate
    linePart = linePart.slice(0, slugAt).trim()
  }
  const line = linePart
  if (line === '') return { ok: false, text: usage() }
  rest = linePart
  const inferred = deliverableSlug ?? extractSignoffDeliverableSlug(line, summary)
  return {
    ok: true,
    role,
    line,
    summary,
    ...(inferred === undefined ? {} : { deliverableSlug: inferred }),
  }
}

/** 解析 `audit <path> true|false`；path 取原始剩余串（保留连续空格），只裁两端。 */
export function parseDeliverablesAudit(
  rawInput: string,
  text: (zh: string, en: string) => string = zh => zh,
): ParsedDeliverablesAudit {
  const trimmed = rawInput.trim()
  const usage = (): string => text(DELIVERABLES_USAGE, DELIVERABLES_USAGE_EN)
  const head = /^audit\s+([\s\S]+)$/.exec(trimmed)
  if (head === null) return { ok: false, text: usage() }
  const rest = head[1] as string
  const last = /\s+(\S+)$/.exec(rest)
  if (last === null) return { ok: false, text: usage() }
  const valueToken = last[1] as string
  if (valueToken !== 'true' && valueToken !== 'false') {
    return { ok: false, text: text(`审计结论只认 true/false：${valueToken}`, `The audit verdict only accepts true/false: ${valueToken}`) }
  }
  const path = rest.slice(0, last.index).trim()
  if (path === '') return { ok: false, text: usage() }
  return { ok: true, path, value: valueToken === 'true' }
}

export interface DeliverablesCommandOptions {
  readonly dataBlocked: boolean
  /** dataBlocked 的人可读原因（BUG-058）；缺省回退到通用措辞。 */
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
  readonly workspace: string
  readonly ledgerStorePromise?: Promise<PresentedLedgerStore> | undefined
  /** 按解析后的 targetWorkspace 获取对应账本 store（BUG-465/466）。 */
  readonly ledgerStoreFor?: (workspace: string) => Promise<PresentedLedgerStore> | undefined
  readonly exportNow: (ledger?: ExportLedgerSource, workspace?: string) => void
  /** 当前公司语言（可选）：命令面描述/提示/回执随语言（BUG-338）。 */
  readonly language?: CompanyLanguageState
  /** 测试注入；缺省 = 真实账本/索引实现。 */
  readonly audit?: typeof auditLedger
  readonly regenerate?: typeof regenerateCatalog
  readonly hubCollaboration?: DeliverablesHubCollaboration
}

function regenerationOutcome(
  result: {
    readonly writeError?: string
    readonly warnings?: readonly string[]
    readonly badShapeCount?: number
  } | undefined,
): { readonly writeError: string | undefined; readonly skipped: number } {
  // BUG-654：只把「扫描时跳过的坏形状」当成 skipped；warnings 里还混着旧索引不可读/备份失败等，
  // 用 `warnings.length` 会把它们一起说成「坏形状被跳过」。
  return {
    writeError: result?.writeError,
    skipped: result?.badShapeCount ?? 0,
  }
}

/**
 * 账本存储的用户话术（BUG-656）。
 *
 * `store.kind` 是内部存法（`domain` = Cordis 存储域、`file` = 工作区文件），直接拼进回执等于把实现术语
 * 当产品语言；这里映射成人话，未知值原样保留（fail-visible，便于发现新增存法没配话术）。
 * @param kind - 存储种类。
 * @param text - 本地化文本构造器。
 * @returns 面向用户的短语。
 */
export function ledgerStoreLabel(
  kind: string,
  text: (zh: string, en: string) => string,
): string {
  const zh: Readonly<Record<string, string>> = { domain: '应用存储', file: '工作区文件' }
  const en: Readonly<Record<string, string>> = { domain: 'app storage', file: 'workspace file' }
  return text(zh[kind] ?? kind, en[kind] ?? kind)
}

const AUDIT_ACTION_ZH = '审计'

/** 注册 `/deliverables` 命令；行为与抽取前逐字一致。 */
export function registerDeliverablesCommand(ctx: Context, options: DeliverablesCommandOptions): void {
  const audit = options.audit ?? auditLedger
  const regenerate = options.regenerate ?? regenerateCatalog
  const text = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const definition = () => ({
    name: 'deliverables',
    description: text(
      '交付审计：把一条 final.md 的 presented 结论写入审计账本并重生成索引（人命令）',
      'Delivery audit: write one final.md presented verdict into the audit ledger and regenerate the index (human command)',
    ),
    input: { hint: 'audit .dsh-company/deliverables/<dir>/final.md true|false' },
    handler: async ({ rawInput, agent }: { readonly rawInput: string; readonly agent?: CommandAgent }) => {
      const liveBlock = companyWriteBlockReason()
      if (options.dataBlocked || liveBlock !== null) {
        const livePaused = blockedCompanyTextPair(
          liveBlock ?? options.blockedReason,
          AUDIT_ACTION_ZH,
          'auditing',
          liveBlock !== null ? (companyWriteBlockReasonEn() ?? undefined) : options.blockedReasonEn,
        )
        return { kind: 'error' as const, text: text(livePaused.zh, livePaused.en) }
      }
      const trimmedInput = rawInput.trim()
      const targetWorkspace = commandWorkspace(options.workspace, agent)
      const targetBlock = targetWorkspace === '' ? null : targetWorkspaceWriteBlockReason(targetWorkspace)
      if (targetBlock !== null) {
        const paused = blockedCompanyTextPair(targetBlock.zh, AUDIT_ACTION_ZH, 'auditing', targetBlock.en)
        return { kind: 'error' as const, text: text(paused.zh, paused.en) }
      }
      if (trimmedInput.startsWith('request-signoff')) {
        if (targetWorkspace === '') {
          return {
            kind: 'error' as const,
            text: 'This session is not anchored to a valid company workspace root; sign-off request refused.',
          }
        }
        const parsedReq = parseDeliverablesRequestSignoff(trimmedInput, text)
        if (!parsedReq.ok) return { kind: 'error' as const, text: parsedReq.text }
        const hub = options.hubCollaboration
        if (hub === undefined) {
          const pair = requestSignoffHubMissingPair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        if (parsedReq.role === hub.self) {
          const pair = requestSignoffSelfPair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        try {
          createCompanySeatsService(targetWorkspace).providerFor('ceo')
        } catch {
          const pair = requestSignoffSeatTableCorruptPair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        const requestId = randomUUID()
        try {
          await postHubNoticeDurably({
            workspace: targetWorkspace,
            hubUrl: hub.hubUrl,
            token: hub.hubToken,
            to: parsedReq.role,
            threadKey: `signoff:${requestId}`,
            body: encodeHubNoticePayload({
              kind: 'signoff-request',
              requestId,
              line: parsedReq.line,
              summary: parsedReq.summary,
              ...(parsedReq.deliverableSlug === undefined ? {} : { deliverableSlug: parsedReq.deliverableSlug }),
            }),
            dedupKey: `signoff-request:${requestId}`,
            ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
          })
        } catch (error) {
          const pair = requestSignoffFailedPair(error instanceof Error ? error.message : String(error))
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        updateCollaborationInbox(targetWorkspace, current => upsertOutboundSignoff(current, {
          requestId,
          toSeat: parsedReq.role,
          line: parsedReq.line,
          summary: parsedReq.summary,
          ...(parsedReq.deliverableSlug === undefined ? {} : { deliverableSlug: parsedReq.deliverableSlug }),
          status: 'sent',
          createdAt: new Date().toISOString(),
        }))
        const langNow = options.language?.current() ?? 'zh'
        const pair = requestSignoffSentPair(
          roleLabelFor(parsedReq.role, langNow),
          parsedReq.role,
          parsedReq.line,
          parsedReq.deliverableSlug,
        )
        return { kind: 'success' as const, text: text(pair.zh, pair.en) }
      }
      const parsed = parseDeliverablesAudit(rawInput, text)
      if (!parsed.ok) return { kind: 'error' as const, text: parsed.text }
      if (targetWorkspace !== '') {
        const seats = createCompanySeatsService(targetWorkspace)
        let seatError = false
        try {
          seats.providerFor('ceo')
        } catch {
          seatError = true
        }
        if (seatError) {
          const pair = auditSeatTableCorruptPair()
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
        if (seats.self !== undefined && seats.self !== 'ceo') {
          const langNow = options.language?.current() ?? 'zh'
          const pair = auditSeatGatePair(roleLabelFor(seats.self, langNow), seats.self)
          return { kind: 'error' as const, text: text(pair.zh, pair.en) }
        }
      }
      const storePromise = targetWorkspace === ''
        ? undefined
        : (options.ledgerStoreFor !== undefined ? options.ledgerStoreFor(targetWorkspace) : options.ledgerStorePromise)
      if (storePromise === undefined) {
        return { kind: 'error' as const, text: text('presented 账本未初始化（无 workspace）。', 'The presented ledger is not initialized (no workspace).') }
      }
      const store = await storePromise
      // BUG-552：把当前公司语言下达到账本/索引层，错误与告警不再吐硬编码中文。
      const lang = options.language?.current() ?? 'zh'
      const useAtomicSync = options.audit === undefined || options.audit === auditLedger
      let result: Awaited<ReturnType<typeof auditLedger>>
      let outcome: { readonly writeError: string | undefined; readonly skipped: number }
      if (useAtomicSync) {
        const synced = await auditLedgerAndSync(
          targetWorkspace,
          store,
          parsed.path,
          parsed.value,
          (ledger) => {
            const nextOutcome = regenerationOutcome(regenerate(targetWorkspace, ledger, lang))
            if (nextOutcome.writeError === undefined) options.exportNow(store, targetWorkspace)
            return nextOutcome
          },
          new Date(),
          lang,
        )
        result = synced
        outcome = synced.synced ?? { writeError: undefined, skipped: 0 }
      } else {
        result = await audit(targetWorkspace, store, parsed.path, parsed.value, new Date(), lang)
        outcome = result.ledger === undefined
          ? { writeError: undefined, skipped: 0 }
          : regenerationOutcome(regenerate(targetWorkspace, result.ledger, lang))
        if (result.ledger !== undefined && outcome.writeError === undefined) {
          options.exportNow(store, targetWorkspace)
        }
      }
      if (result.ledger === undefined) {
        return { kind: 'error' as const, text: result.warning ?? text('审计写入失败', 'The audit write failed') }
      }
      const { writeError: writeFailure, skipped } = outcome
      // 结构化 writeError 是唯一写败判据（不再用中文正则辨认）；`written === false` 且无 writeError = 内容未变。
      if (writeFailure !== undefined) {
        return {
          kind: 'error' as const,
          text: text(
            `审计已写入账本，但成品索引写入失败：${writeFailure}`,
            `The audit ledger was updated, but regenerating the deliverables index failed: ${writeFailure}`,
          ),
        }
      }
      return {
        kind: 'success' as const,
        text: text(
          `已审计 ${result.path ?? parsed.path} = ${String(parsed.value)}（presented 账本存于${ledgerStoreLabel(store.kind, text)}；索引已重生成${skipped > 0 ? `；另有 ${String(skipped)} 条坏形状被跳过` : ''}）。`,
          `Audited ${result.path ?? parsed.path} = ${String(parsed.value)} (presented ledger stored in the ${ledgerStoreLabel(store.kind, text)}; the index was regenerated${skipped > 0 ? `; ${String(skipped)} malformed entries were skipped` : ''}).`,
        ),
      }
    },
  })
  registerLocalizedCommand(ctx, definition, options.language)
}
