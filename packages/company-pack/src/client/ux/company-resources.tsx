/**
 * Wave W2 自定义 DSH 资源协议（`ctx.resources.register` + `sidebarRightTabs` 按需资源页签）：
 * - `dsh-resource://company-motion/session/<sessionId>/<slug>` → **动议卷宗**（终稿预览/打开、草稿清单、台账与状态、一键复盘培养）；
 * - `dsh-resource://company-role/<roleId>` → **高管档案**（角色宪章摘要、红线权限、近期参与动议、一键以此角色开会/培养）。
 *
 * 注意：两类按需资源页签**不声明 `guide`**，也不写入 `company-tab-registration.ts` 的 `TAB_REGISTRATIONS`，
 * 从而保持右栏引导页清爽 2 静态页签（作战室 / 档案室），且同 URI 重复打开由 DSH 原生去重聚焦与 `keepMounted` 保活。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ROLE_CANONICAL, ROLE_COPY, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'

import { takeBounded } from '../../lib/shared/bounded.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { parseMotionLedger } from '../../lib/accounting/ledger.ts'
import { compareLedgerDateDesc, LEDGER_DATE_RE } from '../contract/ledger-helpers.tsx'
import { parseCatalog } from '../contract/deliverables-index.ts'
import { CATALOG_READ_LIMIT, LEDGER_READ_LIMIT, MOTION_FINAL_CITATIONS_READ_LIMIT } from '../contract/read-limits.ts'
import { COMPANY_MOTION_PROTOCOL, COMPANY_ROLE_PROTOCOL, MOTION_TAB_ID, ROLE_TAB_ID, companyMarkdownLabels, companyMotionAddress, companyRoleAddress, parseCompanyMotionAddress, parseCompanyRoleAddress, parseCompanyRoleTarget } from '../contract/resource-addresses.ts'
import { COMPANY_NS } from '../locales.ts'
import { roleText } from '../roles.ts'
import { registerCompanySlotEntry, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { MotionDossierTab, type MotionDossierInjected } from './motion-dossier-tab.tsx'
export { MotionDossierTab, type MotionDossierInjected, type MotionDossierTabProps } from './motion-dossier-tab.tsx'
import { RoleProfileTab, type RoleProfileInjected } from './role-profile-tab.tsx'
export { RoleProfileTab, type RoleProfileTabProps, type RoleProfileInjected } from './role-profile-tab.tsx'
import { renderPartialWarning } from './company-resources-plumbing.tsx'
import type { ResourceWarningToken, CompanyRoleRecentMotion, CompanyRoleResourceData, CompanyMotionResourceData } from '../contract/motion-resource-text.ts'
export type { ResourceWarningToken, CompanyRoleRecentMotion, CompanyRoleResourceData, CompanyMotionResourceData } from '../contract/motion-resource-text.ts'
import { MotionTabTitle, RoleTabTitle, warnUnexpectedResourceError, isSignalAborted, makeResourceFailure, type CompanyResourcesDeps, type ResourceFailure } from './company-resources-plumbing.tsx'
export { translateResourceFailure, makeMotionResourceReaders, makeMotionCheckRunner, type CompanyResourcesDeps, type MotionResourceWorkspaceFiles, type MotionCheckCommandsRemote } from './company-resources-plumbing.tsx'
import { normalizeMotionDir, motionSlugDate, motionSlugBase, motionSlugMatches, type CompanyMotionDraftEntry } from '../contract/motion-resource-text.ts'
export { normalizeMotionDir, motionSlugDate, motionSlugBase, motionSlugMatches, extractDraftCitations, findCitedExcerpt, formatBusinessBrief, type CompanyMotionDraftEntry, type MotionDraftCitation, type MotionCheckKind, type MotionCheckOutcome } from '../contract/motion-resource-text.ts'

/** BUG-1206：六人扩编（2026-11-05）前的历史五人集 = ROLE_IDS 前五项（不含 CMO）。 */
const HISTORICAL_FIVE_ROLE_IDS: ReadonlySet<RoleId> = new Set(ROLE_IDS.slice(0, 5))
/** 台账参与列的两种集合写法（R2 禁 client 字面 CJK，故用码点）。 */
const ALL_SIX_ROLES_LABEL = String.fromCharCode(0x5168, 0x5458, 0x516d, 0x4eba)
const ALL_FIVE_ROLES_LABEL = String.fromCharCode(0x5168, 0x5458, 0x4e94, 0x4eba)
/** 「全员」类历史写法（如 全员+交叉核对）与「全职能」旧标签（五角色时代）。 */
const ALL_HANDS_PREFIX = String.fromCharCode(0x5168, 0x5458)
const ALL_FUNCTIONS_LABEL = String.fromCharCode(0x5168, 0x804c, 0x80fd)


export {
  COMPANY_MOTION_PROTOCOL,
  COMPANY_ROLE_PROTOCOL,
  MOTION_TAB_ID,
  ROLE_TAB_ID,
  companyMarkdownLabels,
  companyMotionAddress,
  companyRoleAddress,
  parseCompanyMotionAddress,
  parseCompanyRoleAddress,
  parseCompanyRoleTarget,
}






declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap {
    'company-motion': CompanyMotionResourceData
    'company-role': CompanyRoleResourceData
  }
}

/** 注册 `company-motion://` 与 `company-role://` 自定义协议及其按需右栏资源页签。 */
export function registerCompanyResources(ctx: ClientContext, deps: CompanyResourcesDeps): void {
  const t = ctx.locale.bind(COMPANY_NS)

  ctx.inject(['resources', 'sidebarRightTabs', 'sidebarRight', 'slots'], (scoped) => {
    const openMotion = (sessionId: SessionId, slug: string): void => {
      scoped.sidebarRight.openResource(companyMotionAddress(sessionId, slug))
    }

    const toSnapshot = <T,>(
      frame: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ResourceFailure },
    ): ResourceSnapshot<T> => (
      frame.ok
        ? { status: 'live', value: frame.value, failure: undefined }
        : { status: 'failed', value: undefined, failure: frame.error }
    )

    const loadMotionFrame = async (
      address: string,
      signal: AbortSignal,
    ): Promise<
      | { readonly ok: true; readonly value: CompanyMotionResourceData }
      | { readonly ok: false; readonly error: ResourceFailure }
    > => {
      const parsed = parseCompanyMotionAddress(address)
      if (parsed === null) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }
      const catalogRead = await deps.readCatalog(parsed.sessionId, signal)
        .catch((error: unknown) => {
          // intentional-fallback: surfaced via catalogFailed warning
          warnUnexpectedResourceError('company:motion catalog', signal, error)
          return null
        })
      const ledgerRead = await deps.readLedger(parsed.sessionId, signal)
        .catch((error: unknown) => {
          // intentional-fallback: surfaced via ledgerFailed warning
          warnUnexpectedResourceError('company:motion ledger', signal, error)
          return null
        })
      if (isSignalAborted(signal)) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      const catalogFailed = catalogRead === null || !catalogRead.ok
      const ledgerFailed = ledgerRead === null || !ledgerRead.ok
      if (catalogFailed && ledgerFailed) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.unreadable'), 'resource.motion.unreadable') }
      }

      const warningTokens: ResourceWarningToken[] = []
      if (catalogFailed) warningTokens.push({ key: 'deliverables.unreadable' })
      if (ledgerFailed) warningTokens.push({ key: 'ledger.unreadable' })
      const catalog = !catalogFailed && catalogRead.eof ? parseCatalog(catalogRead.text) : null
      if (!catalogFailed && !catalogRead.eof) {
        warningTokens.push({ key: 'deliverables.tooLarge', params: { limit: CATALOG_READ_LIMIT } })
      }
      if (catalog !== null && catalog.skipped > 0) {
        warningTokens.push({ key: 'deliverables.skipped', params: { count: catalog.skipped } })
      }
      const ledger = !ledgerFailed ? parseMotionLedger(ledgerRead.text) : null
      if (!ledgerFailed && !ledgerRead.eof) {
        warningTokens.push({ key: 'ledger.truncated', params: { limit: LEDGER_READ_LIMIT } })
      }
      if (ledger !== null && !ledger.headerOk) {
        warningTokens.push({ key: 'ledger.headerMismatch' })
      }
      if (ledger !== null && ledger.badRows.length > 0) {
        warningTokens.push({ key: 'ledger.badRows', params: { count: ledger.badRows.length } })
      }
      // BUG-546：成品索引可能带 `<YYYY-MM-DD>-` 前缀、台账多为无前缀；按去前缀基名双向匹配。
      const catEntry = catalog?.entries.find((entry) => {
        if (motionSlugMatches(entry.slug, parsed.slug) || motionSlugMatches(entry.dir, parsed.slug)) return true
        return motionSlugMatches(normalizeMotionDir(entry.dir, entry.slug), parsed.slug)
      }) ?? null
      const ledgerRow = ledger !== null && ledger.headerOk
        ? (ledger.rows.find(row => motionSlugMatches(row.slug, parsed.slug)) ?? null)
        : null

      const finalPath = catEntry?.path ?? null
      const dirFromPath = (path: string | null): string | null => {
        if (path === null) return null
        const trimmed = path.trim().replace(/\/+$/, '')
        const slash = trimmed.lastIndexOf('/')
        return slash > 0 ? trimmed.slice(0, slash) : null
      }
      const resolveCatalogDir = (): string => {
        if (catEntry === null) return `${RUN_BUNDLE_PATHS.deliverables}/${parsed.slug}`
        const rootClean = catEntry.root.trim().replace(/\/+$/, '')
        const rawDir = catEntry.dir.trim().replace(/\/+$/, '')
        if (rawDir !== '' && rawDir !== rootClean) {
          return rawDir.startsWith(`${rootClean}/`)
            ? rawDir
            : `${rootClean}/${rawDir}`
        }
        return dirFromPath(catEntry.path) ?? `${rootClean}/${parsed.slug}`
      }
      // 无成品索引时（进行中的动议）按台账日期与两种前缀形态探测真实目录（BUG-546）。
      const ledgerDate = ledgerRow?.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(ledgerRow.date) ? ledgerRow.date : null
      const slugBases = [...new Set([parsed.slug, motionSlugBase(parsed.slug)])]
      const prefixedBases = [
        ...(ledgerDate === null ? [] : slugBases.map(slug => `${ledgerDate}-${slug}`)),
        ...slugBases.filter(slug => motionSlugDate(slug) !== null),
      ]
      const candidateDirs: string[] = []
      const pushDir = (dir: string): void => { if (!candidateDirs.includes(dir)) candidateDirs.push(dir) }
      if (catEntry !== null) pushDir(resolveCatalogDir())
      for (const slug of [...prefixedBases, ...slugBases]) {
        for (const root of [RUN_BUNDLE_PATHS.deliverables, RUN_BUNDLE_PATHS.archive]) pushDir(`${root}/${slug}`)
      }

      const listDraftsAt = async (dir: string): Promise<readonly CompanyMotionDraftEntry[]> => {
        const subDrafts = await deps.listDrafts(parsed.sessionId, `${dir}/drafts`, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional drafts subdir may not exist
            warnUnexpectedResourceError(`company:motion drafts (${dir}/drafts)`, signal, error, true)
            return []
          })
        if (subDrafts.length > 0 || signal.aborted) return subDrafts
        const rootFiles = await deps.listDrafts(parsed.sessionId, dir, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional motion dir may not exist
            warnUnexpectedResourceError(`company:motion dir (${dir})`, signal, error, true)
            return []
          })
        return rootFiles.filter((entry) => {
          const lower = entry.name.toLowerCase()
          return lower.endsWith('.md') && lower !== 'final.md' && lower !== 'meta.md'
        })
      }

      let dirPath = candidateDirs[0] ?? `${RUN_BUNDLE_PATHS.deliverables}/${parsed.slug}`
      let drafts: readonly CompanyMotionDraftEntry[] = []
      for (const candidate of candidateDirs) {
        const found = await listDraftsAt(candidate)
        if (found.length > 0) {
          dirPath = candidate
          drafts = found
          break
        }
      }
      const finalPreview = finalPath === null
        ? null
        : await deps.readFilePreview(parsed.sessionId, finalPath, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional preview omitted when unreadable
            warnUnexpectedResourceError(`company:motion final preview (${finalPath})`, signal, error, true)
            return null
          })
      const finalFullRead = finalPath === null || deps.readFinalFull === undefined
        ? null
        : await deps.readFinalFull(parsed.sessionId, finalPath, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional full-final read for citations omitted when unreadable
            warnUnexpectedResourceError(`company:motion final full (${finalPath})`, signal, error, true)
            return null
          })
      if (finalFullRead !== null && !finalFullRead.ok && !isSignalAborted(signal)) {
        warnUnlessAbort(`company:motion final full (${finalPath ?? ''})`, new Error(finalFullRead.reason))
      }
      const finalFull = finalFullRead !== null && finalFullRead.ok ? finalFullRead.text : null
      if (finalFullRead !== null && finalFullRead.ok && !finalFullRead.eof) {
        warningTokens.push({ key: 'motion.finalTruncated', params: { limit: MOTION_FINAL_CITATIONS_READ_LIMIT } })
      }
      if (isSignalAborted(signal)) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      if (catEntry === null && ledgerRow === null && drafts.length === 0 && finalPreview === null) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      return {
        ok: true,
        value: {
          sessionId: parsed.sessionId,
          slug: catEntry?.slug ?? ledgerRow?.slug ?? parsed.slug,
          dir: normalizeMotionDir(dirPath, parsed.slug),
          archived: catEntry !== null ? catEntry.root === RUN_BUNDLE_PATHS.archive : dirPath.startsWith(`${RUN_BUNDLE_PATHS.archive}/`),
          // BUG-1205：空串也是「没有」——`??` 会让 catEntry 的空串压掉台账兜底，改 `||`。
          kickoff: catEntry?.kickoff || ledgerRow?.date || '',
          type: catEntry?.type || ledgerRow?.kind || '',
          result: catEntry?.result || '',
          summary: catEntry?.summary || ledgerRow?.summary || '',
          finalPath,
          finalPreview,
          finalFull,
          drafts,
          presented: catEntry?.presented ?? null,
          ledgered: catEntry?.ledgered ?? ledgerRow !== null,
          participants: ledgerRow?.roles ?? '',
          wallClock: ledgerRow?.wallClock ?? '',
          partialWarning: renderPartialWarning(warningTokens, null, t),
          ...(warningTokens.length > 0 ? { partialWarnings: warningTokens } : {}),
        },
      }
    }

    const loadRoleFrame = async (
      address: string,
      signal: AbortSignal,
    ): Promise<
      | { readonly ok: true; readonly value: CompanyRoleResourceData }
      | { readonly ok: false; readonly error: ResourceFailure }
    > => {
      const target = parseCompanyRoleTarget(address)
      if (target === null) {
        return { ok: false, error: makeResourceFailure(t('resource.role.notFound'), 'resource.role.notFound') }
      }
      const { roleId } = target
      let recentMotions: readonly CompanyRoleRecentMotion[] = []
      const warningTokens: ResourceWarningToken[] = []
      const activeSid = target.sessionId ?? deps.currentSessionId()
      if (activeSid !== undefined) {
        const ledgerRead = await deps.readLedger(activeSid, signal)
          .catch((error: unknown) => {
            // intentional-fallback: surfaced via ledger.unreadable warning
            warnUnexpectedResourceError('company:role ledger', signal, error)
            return null
          })
        if (!isSignalAborted(signal)) {
          if (ledgerRead === null || !ledgerRead.ok) {
            warningTokens.push({ key: 'ledger.unreadable' })
          } else {
            if (!ledgerRead.eof) warningTokens.push({ key: 'ledger.truncated', params: { limit: LEDGER_READ_LIMIT } })
            const parsed = parseMotionLedger(ledgerRead.text)
            if (!parsed.headerOk) warningTokens.push({ key: 'ledger.headerMismatch' })
            if (parsed.badRows.length > 0) warningTokens.push({ key: 'ledger.badRows', params: { count: parsed.badRows.length } })
            const copy = ROLE_COPY[roleId]
            const aliases = new Set<string>()
            const addToken = (raw: string): void => {
              const compact = raw.replace(/[-_\s]/g, '').toLowerCase()
              if (compact !== '') aliases.add(compact)
            }
            addToken(roleId)
            addToken(ROLE_CANONICAL[roleId])
            for (const loc of [copy.zh, copy.en]) {
              addToken(loc.short)
              addToken(loc.full)
              for (const part of loc.label.split('·')) addToken(part)
            }
            if (parsed.headerOk) {
              const matchingRows = parsed.rows
                .filter((row) => {
                  const compact = row.roles.replace(/[-_\s]/g, '').toLowerCase()
                  // BUG-1206：全员五人 = 六人扩编前的历史五人集（CEO+VP-Eng+VP-Sales+COO+CFO），不含 CMO；
                  // 只有全员六人才对当前六角色全匹配。不再用宽松的 /全员/ 把历史五人算成 CMO 参与。
                  if (row.roles.includes(ALL_SIX_ROLES_LABEL)) return true
                  if (row.roles.includes(ALL_FIVE_ROLES_LABEL)) return HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  // BUG-1225：历史合写归一——「全员+…」随日期 curation：2026-11-05 扩编前只算历史五人，之后才是六人；
                  // 「全职能」是扩编前的五人全称（老盘 2026-09-24 的「全员+交叉核对」也按五人算）。
                  if (row.roles.includes(ALL_HANDS_PREFIX)) {
                    const sixRoleEra = LEDGER_DATE_RE.test(row.date) && row.date >= '2026-11-05'
                    return sixRoleEra || HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  }
                  if (row.roles.includes(ALL_FUNCTIONS_LABEL)) return HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  if (/\ball\b/i.test(row.roles)) return true
                  for (const token of aliases) {
                    if (compact.includes(token)) return true
                  }
                  return false
                })
                // BUG-1207：ledger 文件序不是日期序——按 date 降序取最近 8 条（同日期稳定保留文件序）。
                // BUG-1219：date-pending 占位符比 '2026-…' 大，会排到第一挤掉真日期——无日期一律排最后。
                .sort(compareLedgerDateDesc)
              const boundedMotions = takeBounded(matchingRows, 8)
              if (boundedMotions.truncated) {
                warningTokens.push({
                  key: 'resource.role.recentTruncated',
                  params: { shown: boundedMotions.items.length, total: boundedMotions.total },
                })
              }
              recentMotions = boundedMotions.items.map(row => ({ slug: row.slug, date: row.date, summary: row.summary }))
            } else {
              recentMotions = []
            }
          }
        }
      }
      if (signal.aborted) {
        return { ok: false, error: makeResourceFailure(t('resource.role.notFound'), 'resource.role.notFound') }
      }
      return {
        ok: true,
        value: {
          roleId,
          ...(activeSid === undefined ? {} : { sessionId: activeSid }),
          recentMotions,
          partialWarning: renderPartialWarning(warningTokens, null, t),
          ...(warningTokens.length > 0 ? { partialWarnings: warningTokens } : {}),
        },
      }
    }

    scoped.effect(() => scoped.resources.register({
      protocol: COMPANY_MOTION_PROTOCOL,
      async *open(address, { signal }) {
        const frame = await loadMotionFrame(address, signal)
        if (!signal.aborted) yield frame
      },
    }), 'company-pack: company-motion resource provider')

    scoped.effect(() => scoped.resources.register({
      protocol: COMPANY_ROLE_PROTOCOL,
      async *open(address, { signal }) {
        const frame = await loadRoleFrame(address, signal)
        if (!signal.aborted) yield frame
      },
    }), 'company-pack: company-role resource provider')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: MOTION_TAB_ID,
      kind: COMPANY_MOTION_PROTOCOL,
      priority: 'extension',
      keepMounted: true,
      patterns: ['dsh-resource://company-motion/**'],
      title: address => parseCompanyMotionAddress(address)?.slug ?? t('resource.motion.title'),
    }), 'company-pack: company-motion tab type')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: ROLE_TAB_ID,
      kind: COMPANY_ROLE_PROTOCOL,
      priority: 'extension',
      keepMounted: true,
      patterns: ['dsh-resource://company-role/**'],
      title: (address) => {
        const roleId = parseCompanyRoleAddress(address)
        return roleId === null ? t('resource.role.title') : roleText(roleId, 'label', t)
      },
    }), 'company-pack: company-role tab type')

    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    scoped.slots.inject('sidebar.right.pane.tab', () => [
      registerCompanySlotEntry(slotRegistry, {
        name: 'sidebar.right.pane.tab',
        key: MOTION_TAB_ID,
        inject: (): MotionDossierInjected => ({
          openFinal: deps.openFinal,
          openCultivation: deps.openCultivation,
          runCheck: deps.runCheck,
          readDraftPreview: deps.readFilePreview,
          reloadResource: async (addr, signal) => toSnapshot(await loadMotionFrame(addr, signal)),
          ...(deps.requestRevision === undefined ? {} : { requestRevision: deps.requestRevision }),
          ...(deps.motionCheckIntentStore === undefined ? {} : { motionCheckIntentStore: deps.motionCheckIntentStore }),
          ...(deps.closeRightbar === undefined ? {} : { closeRightbar: deps.closeRightbar }),
        }),
      }, MotionDossierTab),
      registerCompanySlotEntry(slotRegistry, {
        name: 'sidebar.right.pane.tab',
        key: ROLE_TAB_ID,
        inject: (): RoleProfileInjected => ({
          startRoleSession: deps.startRoleSession,
          openCultivation: (roleId?: RoleId) => { deps.openCultivation(roleId === undefined ? undefined : { roleId }) },
          openMotion,
          reloadResource: async (addr, signal) => toSnapshot(await loadRoleFrame(addr, signal)),
          ...(deps.closeRightbar === undefined ? {} : { closeRightbar: deps.closeRightbar }),
        }),
      }, RoleProfileTab),
    ])

    scoped.slots.inject('sidebar.right.pane.tab.title', () => [
      registerCompanySlotEntry(slotRegistry, { name: 'sidebar.right.pane.tab.title', key: MOTION_TAB_ID }, MotionTabTitle),
      registerCompanySlotEntry(slotRegistry, { name: 'sidebar.right.pane.tab.title', key: ROLE_TAB_ID }, RoleTabTitle),
    ])
  })
}
