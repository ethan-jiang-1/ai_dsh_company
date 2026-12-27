/**
 * presented 审计账本（2026-11-03 从 host/catalog.ts 拆出，D2）。
 *
 * 账本是 `presented` 的权威：true 来自会话事件，false 是操作员审计；索引只读它。
 * catalog.ts 保留目录扫描/生成；账本 I/O、迁移、观测抽取归本文件。
 */
import { createHash } from 'node:crypto'
import { isRelativeEscape } from '../../lib/shared/path-sanitize.ts'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { deliverableSlug, normalizeRel, parseMeta, slugFromDirName, type DeliverablesCatalog } from '../../lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_DIR_RE, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'

const LIVE_FINAL_RE = new RegExp(`^${RUN_BUNDLE_DIR_RE}/deliverables/([^/]+)/final\\.md$`)
const ANY_FINAL_RE = new RegExp(`^${RUN_BUNDLE_DIR_RE}/deliverables(?:-archive)?/([^/]+)/final\\.md$`)
const AUDIT_FINAL_RE = new RegExp(`^(${RUN_BUNDLE_DIR_RE}/deliverables|${RUN_BUNDLE_DIR_RE}/deliverables-archive)/[^/]+/final\\.md$`)
const CAPTURE_LIVE_FINAL_RE = new RegExp(`^(${RUN_BUNDLE_DIR_RE}/deliverables)/([^/]+)/final\\.md$`)
import {
  legacyArchivePresentedOf,
  presentedFromLegacyCatalogAdapter,
  preserveLegacySlugsOnUpgrade,
} from './presented-ledger-legacy.ts'
import { rawSessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { ledgerText, type LedgerLang } from './ledger-language.ts'
import { readCompanyFile, companyFileProblem, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { readCatalog } from './catalog-state.ts'
import { writeFailureClause } from '../fs/write-failure.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'
import {
  cloneOwnBoolMap,
  cloneOwnStringMap,
  parsePresentedLedgerRecord,
  type PresentedLedger,
  type PresentedLedgerState,
} from './presented-schema.ts'
export { cloneOwnBoolMap, cloneOwnStringMap, type PresentedLedger, type PresentedLedgerState }

/** Compute lowercase hex sha256 digest of a UTF-8 deliverable text. */
export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export const PRESENTED_LEDGER_REL = RUN_BUNDLE_PATHS.presented
export const presentedLedgerPath = (workspace: string): string => join(workspace, PRESENTED_LEDGER_REL)

export function readPresentedLedger(workspace: string): PresentedLedgerState {
  const path = presentedLedgerPath(workspace)
  const read = readCompanyFile(workspace, RUN_BUNDLE_PATHS.presented)
  if (read.kind === 'missing') return { status: 'missing', path }
  if (read.kind === 'unsafe') return { status: 'corrupt', path, error: '账本路径不安全（symlink/目录/越界），拒绝读取' }
  try {
    const raw: unknown = JSON.parse(read.text)
    return parsePresentedLedgerRecord(raw, path)
  } catch (error) {
    return { status: 'corrupt', path, error: errorMessage(error) }
  }
}

export function emptyPresentedLedger(now: Date = new Date()): PresentedLedger {
  return { schema: 1, updatedAt: now.toISOString(), paths: {}, slugs: {} }
}

export interface PresentedObservation {
  readonly paths?: Iterable<string>
  readonly slugs?: Iterable<string>
  readonly finalSha256?: Readonly<Record<string, string>>
}

export interface PresentedFinalDrift {
  readonly status: 'untracked' | 'match' | 'drift'
  readonly recorded?: string
  readonly actual?: string
}

/** Check whether a deliverable's current text drifted from its recorded `finalSha256` (legacy entries without hash return `untracked`). */
export function presentedFinalDrift(ledger: PresentedLedger, rel: string, currentText: string): PresentedFinalDrift {
  const norm = normalizeRel(rel)
  const recorded = ownString(ledger.finalSha256, norm)
  if (recorded === undefined) return { status: 'untracked' }
  const actual = sha256Text(currentText)
  return actual === recorded
    ? { status: 'match', recorded, actual }
    : { status: 'drift', recorded, actual }
}

export function writePresentedLedger(companyHome: string, ledger: PresentedLedger): void {
  writeCompanyAtomic(companyHome, RUN_BUNDLE_PATHS.presented, `${JSON.stringify(ledger, null, 2)}\n`)
}

function ownBool(map: Readonly<Record<string, boolean>> | undefined, key: string): boolean | undefined {
  return map !== undefined && Object.hasOwn(map, key) ? map[key] : undefined
}

function ownString(map: Readonly<Record<string, string>> | undefined, key: string): string | undefined {
  return map !== undefined && Object.hasOwn(map, key) ? map[key] : undefined
}

function defineOwnProp<V>(target: Record<string, V>, key: string, value: V): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

function defineOwnBool(target: Record<string, boolean>, key: string, value: boolean): void {
  defineOwnProp(target, key, value)
}

/** 合并一次观测（只把 true 写进账本；present 事件是“已声明”，不是 false）。 */
export function mergePresented(
  ledger: PresentedLedger,
  observation: PresentedObservation,
  now: Date = new Date(),
): PresentedLedger {
  // BUG-1065：使用 null 原型安全字典 + defineProperty，防止 '__proto__' 键静默丢失。
  const paths = cloneOwnBoolMap(ledger.paths)
  const slugs = cloneOwnBoolMap(ledger.slugs)
  let dirSlugs: Record<string, boolean> | undefined = ledger.dirSlugs === undefined ? undefined : cloneOwnBoolMap(ledger.dirSlugs)
  // BUG-996：旧账本（无 dirSlugs）首次升级为 dirSlugs 时保存既有 slugs，防止历史归档延续丢 true。
  let legacySlugs: Record<string, boolean> | undefined = ledger.legacySlugs === undefined ? undefined : cloneOwnBoolMap(ledger.legacySlugs)
  let finalSha256: Record<string, string> | undefined = ledger.finalSha256 === undefined ? undefined : cloneOwnStringMap(ledger.finalSha256)
  let changed = false
  for (const value of observation.paths ?? []) {
    const rel = normalizeRel(value)
    if (rel === '') continue
    // BUG-704：`paths[rel] = false` 是操作员 `/deliverables audit ... false` 的否决，模型 present
    // 不得把它翻回 true；只有人再跑 audit true 才开。（历史 true 仍保持幂等。）
    if (ownBool(paths, rel) === undefined) { defineOwnBool(paths, rel, true); changed = true }
    // BUG-801：只按完整目录名延续（避免 2026-01-01-deal 诱饵点亮 2026-12-20-deal），且 archive 路径不反向点亮 live。
    // BUG-996：已被否决（paths[rel] === false）的目录绝不写 dirSlugs[dirName] = true。
    const match = LIVE_FINAL_RE.exec(rel)
    const dirName = match?.[1] ?? ''
    if (dirName !== '' && ownBool(paths, rel) === true) {
      if (dirSlugs === undefined) {
        legacySlugs = preserveLegacySlugsOnUpgrade(ledger.slugs, undefined, legacySlugs, cloneOwnBoolMap)
        dirSlugs = cloneOwnBoolMap(undefined)
      }
      if (ownBool(dirSlugs, dirName) !== true) { defineOwnBool(dirSlugs, dirName, true); changed = true }
    }
  }
  for (const value of observation.slugs ?? []) {
    if (value === '') continue
    if (ownBool(slugs, value) !== true) { defineOwnBool(slugs, value, true); changed = true }
  }
  if (observation.finalSha256 !== undefined) {
    for (const [rawRel, digest] of Object.entries(observation.finalSha256)) {
      const rel = normalizeRel(rawRel)
      if (rel === '' || !/^[0-9a-f]{64}$/u.test(digest)) continue
      if (ownBool(paths, rel) === false) continue
      if (ownString(finalSha256, rel) !== digest) {
        finalSha256 ??= cloneOwnStringMap(undefined)
        defineOwnProp(finalSha256, rel, digest)
        changed = true
      }
    }
  }
  if (!changed) return ledger
  return {
    schema: 1,
    updatedAt: now.toISOString(),
    paths,
    slugs,
    ...(dirSlugs === undefined ? {} : { dirSlugs }),
    ...(legacySlugs === undefined ? {} : { legacySlugs }),
    ...(ledger.dirVeto === undefined ? {} : { dirVeto: ledger.dirVeto }),
    ...(finalSha256 === undefined ? {} : { finalSha256 }),
  }
}

/** 从旧索引迁移 `presented`（兼容 0.3.10 及以前：false 也在索引里；适配器住 presented-ledger-legacy.ts）。 */
export function presentedFromLegacyCatalog(catalog: DeliverablesCatalog | null): PresentedLedger {
  return presentedFromLegacyCatalogAdapter(catalog, { defineOwnBool })
}

export interface LedgerBootstrap {
  readonly ledger: PresentedLedger
  /** 索引缺失时是否需要在后台回扫会话事件补 true。 */
  readonly needsScan: boolean
  readonly migrated: boolean
  readonly warning?: string
}

/**
 * 启动时准备账本：ok 直接用；missing 从旧索引迁移（保住 false），没有索引则给空账本并标记回扫；
 * corrupt/unsupported 保留原文件、不覆盖，交调用方告警。
 * @param companyHome - 公司盘根。
 */
export function ensurePresentedLedger(companyHome: string, now: Date = new Date()): LedgerBootstrap {
  const state = readPresentedLedger(companyHome)
  if (state.status === 'ok') return { ledger: state.ledger, needsScan: false, migrated: false }
  if (state.status === 'missing') {
    const legacy = readCatalog(companyHome)
    if (legacy !== null) {
      const ledger = presentedFromLegacyCatalog(legacy)
      writePresentedLedger(companyHome, ledger)
      return { ledger, needsScan: true, migrated: true }
    }
    return { ledger: emptyPresentedLedger(now), needsScan: true, migrated: false }
  }
  return {
    ledger: emptyPresentedLedger(now),
    needsScan: false,
    migrated: false,
    warning: state.status === 'unsupported'
      ? `presented 审计账本 schema ${String(state.schema)} 高于本包支持（${state.path}）；已保留原文件，presented 暂按未核处理`
      : `presented 审计账本损坏（${state.path}：${state.error}）；已保留原文件，presented 暂按未核处理`,
  }
}

/**
 * 从账本取一条：path 优先；false 只认精确 path 或目录级 veto；true 只按**目录域**延续。
 *
 * BUG-707：meta 里的自定义 slug 不是目录域，不能给「同 slug 的另一目录」盖 presented=true——
 * 呈递一个同 slug 的新目录（decoy）不得让从未呈递的真成品变成已呈递。因此不再按 `slug` 查
 * `slugs` 的 true；只保留目录名派生 slug 的延续（归档搬家时目录名稳定）。
 * @param ledger - 账本。
 * @param path - 成品 final.md 相对路径。
 * @param _slug - 保留的成品身份 slug（当前只用于调用方/导出，不参与 true 回退）。
 */
export function presentedOf(ledger: PresentedLedger, path: string, _slug: string): boolean | null {
  const norm = normalizeRel(path)
  // BUG-1093：全部字典读取走 Object.hasOwn 且 dirMatch 锚定到 ^，防前缀嵌套路径串染与原型键误命中。
  const byPath = ownBool(ledger.paths, norm)
  // 目录名在归档迁移中稳定：人工否决随目录延续，但不污染同 slug 的新成品（BUG-383）。
  const dirMatch = ANY_FINAL_RE.exec(norm)
  const dirKey = dirMatch?.[1] ?? ''
  const veto = dirKey === '' ? undefined : ownBool(ledger.dirVeto, dirKey)
  if (byPath === true) {
    // BUG-897 / BUG-996：archive 的显式 audit true 优先于共享 dirVeto，且保留 dirVeto 保护 live 不被反转（BUG-887）。
    if (norm.startsWith(`${RUN_BUNDLE_PATHS.archive}/`)) return true
    return veto === false ? false : true
  }
  if (byPath === false) return false
  if (veto === false) return false
  // 归档路径回查同名目录 live 路径的显式结论；绝不反向由 archive 点亮 live（BUG-801）。
  if (dirKey !== '' && norm.startsWith(`${RUN_BUNDLE_PATHS.archive}/`)) {
    const liveByPath = ownBool(ledger.paths, `${RUN_BUNDLE_PATHS.deliverables}/${dirKey}/final.md`)
    if (liveByPath === true) return true
    if (liveByPath === false) return false
  }
  // 兼容升级前账本（无 dirSlugs 时把 slugs 视作目录名集）；新账本按完整目录名 dirKey 精确延续归档，防不同日期诱饵串染（BUG-801）。
  if (dirMatch === null) return null
  if (ledger.dirSlugs !== undefined && ownBool(ledger.dirSlugs, dirKey) === true) return true
  return legacyArchivePresentedOf(ledger, norm, dirKey, ownBool)
}

/**
 * 成品身份 slug：读 `meta.md` 的 `slug:`（空/空白回落目录名），与 catalog 读侧同一判据（BUG-357）。
 * 读不到 meta（历史/权限）时退回目录名，不阻断 present。
 * @param companyHome - 外层 workspace 根。
 * @param rootRel - `.dsh-company/deliverables` 或归档根。
 * @param dirName - 成品目录名。
 * @returns 生效 slug。
 */
function presentedSlugOf(companyHome: string, rootRel: string, dirName: string): string {
  const read = readCompanyFile(companyHome, `${rootRel}/${dirName}/meta.md`)
  if (read.kind === 'text') {
    const parsed = parseMeta(read.text)
    const slug = deliverableSlug(parsed.fields, dirName, parsed.problems)
    if (slug !== '') return slug
  }
  return slugFromDirName(dirName)
}

/** 记录一次 live present；损坏/未来账本不覆盖，返回 warning 给 host。 */
export function recordPresented(
  companyHome: string,
  observation: PresentedObservation,
  now: Date = new Date(),
): { readonly ledger?: PresentedLedger; readonly warning?: string } {
  const state = readPresentedLedger(companyHome)
  if (state.status === 'corrupt' || state.status === 'unsupported') {
    return {
      warning: state.status === 'unsupported'
        ? `presented 账本 schema ${String(state.schema)} 高于本包支持，本次 present 不写账本`
        : `presented 账本损坏（${state.error}），本次 present 不写账本`,
    }
  }
  const base = state.status === 'ok' ? state.ledger : ensurePresentedLedger(companyHome, now).ledger
  const ledger = mergePresented(base, observation, now)
  writePresentedLedger(companyHome, ledger)
  return { ledger }
}

/**
 * 审计路径归一与校验（旧文件实现与 domain 实现共用）。
 * @param companyHome - 公司盘根。
 * @param rawPath - 工作区相对路径（也接受公司盘内绝对路径）。
 * @returns 合法时 rel；否则 warning。
 */
export function auditRelPath(
  companyHome: string,
  rawPath: string,
  lang: LedgerLang = 'zh',
): { readonly rel?: string; readonly warning?: string } {
  const root = resolve(companyHome)
  const absolute = isAbsolute(rawPath) ? rawPath : join(root, rawPath)
  const resolvedAbs = resolve(absolute)
  // BUG-530：先做词法相对计算；macOS /tmp → /private/tmp、/var → /private/var 别名不匹配时，
  // 仅对 `.dsh-company/` 之前的盘根前缀做 canonicalPath 对账，仍保留 BUG-125 对盘内 symlink 的拦截。
  let rel = normalizeRel(relative(root, resolvedAbs))
  if ((rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) && isAbsolute(rawPath)) {
    const slashNorm = resolvedAbs.replaceAll('\\', '/')
    const markerIdx = slashNorm.toLowerCase().lastIndexOf(`/${RUN_BUNDLE_DIR}/`)
    if (markerIdx > 0) {
      const candidateRoot = slashNorm.slice(0, markerIdx)
      if (canonicalPath(candidateRoot) === canonicalPath(companyHome)) {
        rel = normalizeRel(slashNorm.slice(markerIdx + 1))
      }
    }
  }
  if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel) || !rel.endsWith('/final.md')) {
    return {
      warning: ledgerText(
        lang,
        `审计路径必须是 .dsh-company/deliverables/<dir>/final.md 或 .dsh-company/deliverables-archive/<dir>/final.md：${rawPath}`,
        `The audit path must be .dsh-company/deliverables/<dir>/final.md or .dsh-company/deliverables-archive/<dir>/final.md: ${rawPath}`,
      ),
    }
  }
  if (!AUDIT_FINAL_RE.test(rel)) {
    return {
      warning: ledgerText(
        lang,
        `审计路径只认 .dsh-company/deliverables/<dir>/final.md：${rawPath}`,
        `The audit path only accepts .dsh-company/deliverables/<dir>/final.md: ${rawPath}`,
      ),
    }
  }
  return { rel }
}

/**
 * 审计目标必须是**当前存在的普通文件**；不存在/目录 → 可操作错误（BUG-099）。
 * 只校验路径形状会让一次 typo 在账本里给未来同 slug 的成品预先背书。
 */
export function auditTargetProblem(
  companyHome: string,
  rel: string,
  lang: LedgerLang = 'zh',
): string | undefined {
  const problem = companyFileProblem(companyHome, rel)
  if (problem === null) return undefined
  if (problem === 'missing') {
    return ledgerText(
      lang,
      `审计目标不存在：${rel}（先落 final.md 再审计）`,
      `The audit target does not exist: ${rel} (write final.md before auditing)`,
    )
  }
  return ledgerText(
    lang,
    `审计目标不是普通文件（symlink/目录/越界）：${rel}`,
    `The audit target is not a regular file (symlink/directory/outside root): ${rel}`,
  )
}

function setOwnDictFlag(base: Readonly<Record<string, boolean>> | undefined, key: string, value: boolean): Record<string, boolean> {
  const next = cloneOwnBoolMap(base)
  defineOwnBool(next, key, value)
  return next
}

/** 统一把一次人工审计结论应用到账本，供文件账本与 storage-domain 账本共用（BUG-457）。 */
export function applyAuditToLedger(
  companyHome: string,
  base: PresentedLedger,
  rel: string,
  presented: boolean,
  now: Date = new Date(),
): PresentedLedger {
  const paths = setOwnDictFlag(base.paths, rel, presented)
  let next: PresentedLedger = { ...base, schema: 1, updatedAt: now.toISOString(), paths, slugs: base.slugs }
  if (presented) {
    const read = readCompanyFile(companyHome, rel)
    if (read.kind === 'text') {
      const nextHashes = cloneOwnStringMap(next.finalSha256)
      defineOwnProp(nextHashes, rel, sha256Text(read.text))
      next = { ...next, finalSha256: nextHashes }
    }
  } else if (next.finalSha256 !== undefined && Object.hasOwn(next.finalSha256, rel)) {
    const remaining = cloneOwnStringMap(undefined)
    for (const [key, val] of Object.entries(next.finalSha256)) {
      if (key !== rel) defineOwnProp(remaining, key, val)
    }
    const { finalSha256: _dropped, ...withoutHashes } = next
    next = Object.keys(remaining).length > 0 ? { ...withoutHashes, finalSha256: remaining } : withoutHashes
  }
  // BUG-887 / BUG-996：archive 的审计结论只落精确路径；不得写 dirSlugs / slugs，亦不得删除保护 live 的共享 dirVeto。
  // BUG-897 由 presentedOf 对 archive 精确 path=true 优先于 dirVeto 实现。
  if (rel.startsWith(`${RUN_BUNDLE_PATHS.archive}/`)) {
    return next
  }
  const dirName = rel.split('/').slice(-2)[0] ?? ''
  if (presented) {
    const slug = presentedSlugOf(companyHome, RUN_BUNDLE_PATHS.deliverables, dirName)
    if (slug !== '') {
      // BUG-996：applyAuditToLedger 首次初始化 dirSlugs 时同样保留既有 slugs 为 legacySlugs，避免历史归档延续丢 true。
      const legacySlugs = preserveLegacySlugsOnUpgrade(base.slugs, next.dirSlugs, next.legacySlugs, cloneOwnBoolMap)
      next = {
        ...next,
        slugs: setOwnDictFlag(next.slugs, slug, true),
        // BUG-801 / BUG-1032：dirSlugs 用安全字典写键，防止 __proto__ 等原型键被 Object.assign 丢弃。
        ...(dirName === '' ? {} : { dirSlugs: setOwnDictFlag(next.dirSlugs, dirName, true) }),
        ...(legacySlugs === undefined ? {} : { legacySlugs }),
      }
    }
    if (dirName !== '' && next.dirVeto !== undefined && Object.hasOwn(next.dirVeto, dirName)) {
      // BUG-478：返工复审通过（audit true）必须清掉该目录遗留的 dirVeto，避免归档后旧 false 翻案。
      const remaining = Object.create(null) as Record<string, boolean>
      for (const [key, val] of Object.entries(next.dirVeto)) {
        if (key !== dirName) Object.defineProperty(remaining, key, { value: val, enumerable: true, writable: true, configurable: true })
      }
      const { dirVeto: _dropped, ...withoutVeto } = next
      next = Object.keys(remaining).length > 0 ? { ...withoutVeto, dirVeto: remaining } : withoutVeto
    }
  } else if (dirName !== '') {
    next = { ...next, dirVeto: setOwnDictFlag(next.dirVeto, dirName, false) }
  }
  return next
}

/**
 * 人侧交付审计：把一条 final.md 的 presented 结论写进账本（true/false），再重生成索引。
 * 这是 `presented=false` 的第一入口；不再要求用户手改 JSON。
 * @param companyHome - 公司盘根。
 * @param rawPath - 工作区相对路径（也接受公司盘内绝对路径）。
 * @param presented - 审计结论。
 * @param now - 时钟（测试注入）。
 */
export function setPresentedAudit(
  companyHome: string,
  rawPath: string,
  presented: boolean,
  now: Date = new Date(),
): { readonly ledger?: PresentedLedger; readonly path?: string; readonly warning?: string } {
  const resolved = auditRelPath(companyHome, rawPath)
  if (resolved.rel === undefined) return { warning: resolved.warning ?? '审计路径不合法' }
  const rel = resolved.rel
  const targetProblem = auditTargetProblem(companyHome, rel)
  if (targetProblem !== undefined) return { warning: targetProblem }
  const state = readPresentedLedger(companyHome)
  if (state.status === 'corrupt' || state.status === 'unsupported') {
    return { warning: state.status === 'unsupported'
      ? `presented 账本 schema ${String(state.schema)} 高于本包支持，未写`
      : `presented 账本损坏（${state.error}），未写` }
  }
  const base = state.status === 'ok' ? state.ledger : ensurePresentedLedger(companyHome, now).ledger
  const next = applyAuditToLedger(companyHome, base, rel, presented, now)
  try {
    writePresentedLedger(companyHome, next)
  } catch (error) {
    // BUG-651：不把 Node 原始消息（含主机绝对路径与临时文件名）拼进用户可见回执。
    return { warning: `审计未写账本：${writeFailureClause(error, zh => zh)}` }
  }
  return { ledger: next, path: rel }
}

/**
 * 从会话事件回扫 `presented=true`。只用于账本缺失的迁移/修复；false 不在这里猜。
 * 只读、可取消；单会话失败计数后继续，不因一条坏日志终止整次修复。
 * @param query - `ctx.sessionQuery` 的最小面。
 * @param companyHome - 公司盘根。
 * @param options - 取消信号 / 时间上限。
 */
export interface PresentedSessionQuery {
  listSessions(signal?: AbortSignal): Promise<readonly { readonly header: { readonly id?: string; readonly cwd?: string } }[]>
  observeSession(
    sessionId: string,
    options?: { readonly projectionMode?: 'all' | 'none'; readonly signal?: AbortSignal },
  ): Promise<{
    readonly events: readonly { readonly type?: string; readonly data?: unknown }[]
    readonly [Symbol.dispose]?: () => void
  }>
}

export interface PresentedScanResult extends PresentedObservation {
  readonly scanned: number
  readonly failed: number
}

function isWithin(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel === '' || (!isRelativeEscape(rel) && !isAbsolute(rel))
}

export async function presentedFromSessions(
  query: PresentedSessionQuery,
  companyHome: string,
  signal?: AbortSignal,
): Promise<PresentedScanResult> {
  const root = canonicalPath(companyHome)
  const paths = new Set<string>()
  const slugs = new Set<string>()
  let finalSha256: Record<string, string> | undefined
  let scanned = 0
  let failed = 0
  const sessions = await query.listSessions(signal)
  for (const record of sessions) {
    if (signal?.aborted) break
    const cwd = rawSessionHeaderCwd(record)
    if (typeof cwd !== 'string' || !isWithin(root, canonicalPath(cwd))) continue
    const id = record.header.id
    if (typeof id !== 'string' || id === '') continue
    let observation: Awaited<ReturnType<PresentedSessionQuery['observeSession']>> | undefined
    try {
      observation = await query.observeSession(id, { projectionMode: 'none', ...(signal === undefined ? {} : { signal }) })
      scanned += 1
      for (const event of observation.events) {
        if ((event as { type?: unknown }).type !== 'deliverables/presented') continue
        const observed = presentedFromEvent(event, companyHome)
        for (const path of observed.paths) paths.add(path)
        for (const slug of observed.slugs) slugs.add(slug)
        if (observed.finalSha256 !== undefined) {
          finalSha256 ??= cloneOwnStringMap(undefined)
          for (const [k, v] of Object.entries(observed.finalSha256)) defineOwnProp(finalSha256, k, v)
        }
      }
    } catch {
      failed += 1
    } finally {
      try {
        observation?.[Symbol.dispose]?.()
      } catch (disposeError: unknown) {
        // intentional-fallback: 观察租约释放失败不影响已收集结果
        console.warn(`[company-pack] presented-ledger observation dispose failed: ${String(disposeError)}`)
      }
    }
  }
  return {
    paths,
    slugs,
    ...(finalSha256 === undefined ? {} : { finalSha256 }),
    scanned,
    failed,
  }
}

/**
 * 从 `deliverables/presented` 事件里抽 workspace 相对路径（并同步记录在盘 `final.md` 的 sha256）。
 * @param event - 会话事件（data.files[].path 为绝对路径，present 工具写的就是这个形状）。
 * @param companyHome - 公司盘根。
 */
export function presentedFromEvent(
  event: unknown,
  companyHome: string,
): { paths: Set<string>; slugs: Set<string>; finalSha256?: Readonly<Record<string, string>> } {
  const paths = new Set<string>()
  const slugs = new Set<string>()
  let finalSha256: Record<string, string> | undefined
  const files = (event as { data?: { files?: unknown } } | null | undefined)?.data?.files
  if (!Array.isArray(files)) return { paths, slugs }
  for (const item of files) {
    const raw = (item as { path?: unknown } | null | undefined)?.path
    if (typeof raw !== 'string' || raw.trim() === '') continue
    // vendor present 工具返回 realpath；companyHome 可能是 symlink（macOS /var → /private/var）。
    // 两侧都 canonicalize，否则升级/安装路径含 symlink 时 present 永远匹配不上 catalog。
    const root = canonicalPath(companyHome)
    const absolute = isAbsolute(raw) ? raw : join(root, raw)
    const rel = normalizeRel(relative(root, canonicalPath(absolute)))
    if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) continue
    // BUG-801：deliverables-archive 路径不得反向写入权威 presented 账本点亮活交付物。
    const match = CAPTURE_LIVE_FINAL_RE.exec(rel)
    if (match === null) continue
    const dirName = match[2] ?? ''
    if (dirName === '') continue
    paths.add(rel)
    slugs.add(presentedSlugOf(companyHome, match[1] ?? RUN_BUNDLE_PATHS.deliverables, dirName))
    const finalFile = readCompanyFile(companyHome, rel)
    if (finalFile.kind === 'text') {
      finalSha256 ??= cloneOwnStringMap(undefined)
      defineOwnProp(finalSha256, rel, sha256Text(finalFile.text))
    }
  }
  return finalSha256 === undefined ? { paths, slugs } : { paths, slugs, finalSha256 }
}

