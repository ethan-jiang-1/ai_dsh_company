/**
 * 成品目录的 host 侧生成器（2026-10-25，RFC installed-shape-self-sufficient；2026-11-03 D2 拆分）。
 *
 * 本文件只留「扫描交付物根 + 生成派生索引（幂等）」；读取/校验 = catalog-state.ts，
 * 审计账本 = presented-ledger.ts。索引 `kb/deliverables-index.json` 是盘上 meta/final + 账本的派生视图。
 */
import { copyFileSync, existsSync, lstatSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildDeliverablesCatalog,
  deliverableSlug,
  CATALOG_ROOTS,
  ledgerSlugsFromText,
  normalizeRel,
  parseMeta,
  type CatalogScanEntry,
  type DeliverablesCatalog,
} from '../../lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { catalogPath, readCatalogState } from './catalog-state.ts'
import { plainFileProblem } from '../fs/safe-file.ts'
import { writeFailureClause } from '../fs/write-failure.ts'
import { ensureCompanyDir, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { companyWriteBlockReason } from '../run-bundle/write-gate.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { emptyPresentedLedger, presentedOf, readPresentedLedger, type PresentedLedger } from './presented-ledger.ts'
import { ledgerText, type LedgerLang } from './ledger-language.ts'

export { CATALOG_REL, catalogPath, readCatalog, readCatalogState, type CatalogReadState } from './catalog-state.ts'
export { PRESENTED_LEDGER_REL, presentedLedgerPath } from './presented-ledger.ts'
export {
  auditRelPath, emptyPresentedLedger, ensurePresentedLedger, mergePresented, presentedFromEvent,
  presentedFromLegacyCatalog, presentedFromSessions, presentedOf, readPresentedLedger,
  recordPresented, setPresentedAudit, writePresentedLedger,
  type LedgerBootstrap, type PresentedLedger, type PresentedLedgerState, type PresentedObservation,
  type PresentedScanResult, type PresentedSessionQuery,
} from './presented-ledger.ts'

/** 成品文件必须可读且不越出 company root（symlink 不跟随，BUG-108）。 */
/** 坏形状的人话标签。 */
function labelOfProblem(problem: Exclude<ReturnType<typeof plainFileProblem>, null>, lang: LedgerLang): string {
  if (problem === 'symlink') return ledgerText(lang, '是 symlink，不跟随', 'is a symlink; not following')
  if (problem === 'outside') return ledgerText(lang, '真实路径在 company root 外', 'has a real path outside the company root')
  if (problem === 'missing') return ledgerText(lang, '已不存在', 'no longer exists')
  return ledgerText(lang, '不是普通文件', 'is not a regular file')
}

/**
 * 扫描两个交付物根；presented 由账本按 path/slug 命中决定，未命中 = null。
 * 导出是给 spec 的测试缝：catalog 输出会丢弃无 `final` 的目录，只有扫描结果能看到被判 false 的 entry。
 */
export function scanCatalogEntries(
  companyHome: string,
  ledger: PresentedLedger,
  lang: LedgerLang = 'zh',
): { entries: CatalogScanEntry[]; warnings: string[] } {
  const tr = (zh: string, en: string): string => ledgerText(lang, zh, en)
  const entries: CatalogScanEntry[] = []
  const warnings: string[] = []
  for (const root of CATALOG_ROOTS) {
    const dir = join(companyHome, root)
    let dirInfo
    try { dirInfo = lstatSync(dir) } catch { continue }
    if (dirInfo.isSymbolicLink()) { warnings.push(tr(`${dir} 是 symlink，不跟随`, `${dir} is a symlink; not following`)); continue }
    if (!dirInfo.isDirectory()) { warnings.push(tr(`${dir} 不是目录`, `${dir} is not a directory`)); continue }
    let children
    try { children = readdirSync(dir, { withFileTypes: true }) } catch (error) {
      warnings.push(tr(`${dir} 无法扫描：${(error as Error).message}`, `${dir} cannot be scanned: ${(error as Error).message}`))
      continue
    }
    for (const item of children) {
      // BUG-231：Dirent.isDirectory() 不跟随 symlink；坏形状必须 warning，不静默 skip。
      if (item.isSymbolicLink()) {
        warnings.push(tr(`${join(dir, item.name)} 是 symlink，不跟随`, `${join(dir, item.name)} is a symlink; not following`))
        continue
      }
      if (!item.isDirectory()) continue
      const finalPath = join(dir, item.name, 'final.md')
      const finalProblem = plainFileProblem(companyHome, finalPath)
      let final = finalProblem === null
      if (finalProblem !== null && finalProblem !== 'missing') warnings.push(tr(`${finalPath} ${labelOfProblem(finalProblem, lang)}，按无 final 处理`, `${finalPath} ${labelOfProblem(finalProblem, lang)}; treated as no final`))
      // BUG-239：路径存在 ≠ 可读；不可读的 final 不能冒充可展示成品。
      // BUG-275：非零字节 ≠ 有内容；空白也按无 final。一次读同时判「可读」与「非空白」。
      if (final) {
        try {
          if (readFileSync(finalPath, 'utf8').trim() === '') {
            warnings.push(tr(`${finalPath} 为空，按无 final 处理`, `${finalPath} is empty; treated as no final`))
            final = false
          }
        } catch {
          warnings.push(tr(`${finalPath} 不可读，按无 final 处理`, `${finalPath} is unreadable; treated as no final`))
          final = false
        }
      }
      const metaPath = join(dir, item.name, 'meta.md')
      const metaProblem = plainFileProblem(companyHome, metaPath)
      const metaIsFile = metaProblem === null
      if (metaProblem !== null && metaProblem !== 'missing') warnings.push(tr(`${metaPath} ${labelOfProblem(metaProblem, lang)}，按无 meta 处理`, `${metaPath} ${labelOfProblem(metaProblem, lang)}; treated as no meta`))
      // BUG-238：plainFileProblem 不查可读性；EACCES 必须降级成 warning，不能整盘抛。
      let body = ''
      if (metaIsFile) {
        try { body = readFileSync(metaPath, 'utf8') } catch (error) {
          warnings.push(tr(`${metaPath} 不可读：${(error as Error).message}，按无 meta 处理`, `${metaPath} is unreadable: ${(error as Error).message}; treated as no meta`))
        }
      }
      const parsedMeta = parseMeta(body)
      const fields = parsedMeta.fields
      for (const issue of parsedMeta.problems ?? []) {
        warnings.push(tr(`${metaPath} scalar format problem: ${issue}`, `${metaPath} scalar format problem: ${issue}`))
      }
      // BUG-232：`slug:` 空值在 parseMeta 里是 ''，`??` 不会回退；空/空白视为未声明。
      const slug = deliverableSlug(fields, item.name)
      const rawSlug = (fields.get('slug') ?? '').trim()
      if (rawSlug === '' && fields.has('slug')) warnings.push(tr(`${metaPath} 的 slug 为空，按目录名 ${slug}`, `${metaPath} has an empty slug; using directory name ${slug}`))
      const path = normalizeRel(`${root}/${item.name}/final.md`)
      entries.push({
        root,
        dir: item.name,
        fields,
        final,
        // true 可按 path/slug 延续（present 过就是背书）；false 只认精确 path——
        // 同 slug 的新交付物不能继承旧 false，否则会把“审计过未 present”冒充成新件结论。
        presented: presentedOf(ledger, path, slug),
      })
    }
  }
  return { entries, warnings }
}

/**
 * BUG-276：旧索引读不出来时，覆盖前把旧字节留在旁边（`<path>.bak`）。
 * 源/目标都过 `plainFileProblem`（symlink/盘外一律不跟）；跳过或失败只降级成 warning，绝不抛。
 * @returns 备份文件路径；未备份 = null。
 */
function backupUnreadableCatalog(companyHome: string, path: string, warnings: string[], lang: LedgerLang = 'zh'): string | null {
  const tr = (zh: string, en: string): string => ledgerText(lang, zh, en)
  const backupPath = `${path}.bak`
  const sourceProblem = plainFileProblem(companyHome, path)
  if (sourceProblem !== null) {
    warnings.push(tr(`${path} ${labelOfProblem(sourceProblem, lang)}，跳过旧索引备份`, `${path} ${labelOfProblem(sourceProblem, lang)}; skipping the old index backup`))
    return null
  }
  const backupProblem = plainFileProblem(companyHome, backupPath)
  if (backupProblem !== null && backupProblem !== 'missing') {
    warnings.push(tr(`${backupPath} ${labelOfProblem(backupProblem, lang)}，跳过旧索引备份`, `${backupPath} ${labelOfProblem(backupProblem, lang)}; skipping the old index backup`))
    return null
  }
  try {
    copyFileSync(path, backupPath)
    return backupPath
  } catch {
    // 读不出来（EACCES 等）时 copyFileSync 也失败——此时**搬走**旧文件：不读字节也能留住它，
    // 比「warning + 直接覆盖」少丢一次证据（Prompt 判据 = 保留旧文件，不要求能读它）。
    try {
      renameSync(path, backupPath)
      return backupPath
    } catch (error) {
      warnings.push(tr(`旧索引备份失败：${(error as Error).message}`, `Backing up the old index failed: ${(error as Error).message}`))
      return null
    }
  }
}

export interface CatalogResult {
  readonly written: boolean
  readonly catalog: DeliverablesCatalog | null
  readonly path: string
  /** 全部告警（坏形状 + 旧索引不可读/备份失败等）；调用方负责记录，不静默。 */
  readonly warnings: readonly string[]
  /**
   * 其中真正属于「扫描时跳过的坏形状」的条数（BUG-654）。
   *
   * 为什么与 {@link warnings} 分开：审计回执会把这一类说成「另有 N 条坏形状被跳过」，而 warnings 里还混着
   * 「旧索引不可读」「备份失败」等**不是坏形状**的告警——直接用 `warnings.length` 会把它们一起算进去。
   */
  readonly badShapeCount: number
  /** 需要写盘时实际发生的写盘/安全错误（BUG-477：与「内容未变跳过」区分）。 */
  readonly writeError?: string
}

/**
 * 重新生成目录。条目未变时不写（保持 `generatedAt` 与字节稳定）。
 * @param companyHome - 公司盘根。
 * @param presented - 审计账本；缺席时读盘（ok 才用，否则空账本）。
 */
export function regenerateCatalog(
  companyHome: string,
  presented?: PresentedLedger,
  lang: LedgerLang = 'zh',
): CatalogResult {
  const tr = (zh: string, en: string): string => ledgerText(lang, zh, en)
  const path = catalogPath(companyHome)
  if (!existsSync(companyHome)) return { written: false, catalog: null, path, warnings: [], badShapeCount: 0 }
  // BUG-1030：全局写闸阻塞或目标盘为 v99/损坏时，禁止执行 backupUnreadableCatalog 等任何写盘副作用。
  if (companyWriteBlockReason() !== null || targetWorkspaceWriteBlockReason(companyHome) !== null) {
    return { written: false, catalog: null, path, warnings: [], badShapeCount: 0 }
  }
  let ledger = presented
  if (ledger === undefined) {
    const state = readPresentedLedger(companyHome)
    ledger = state.status === 'ok' ? state.ledger : emptyPresentedLedger()
  }
  const previousState = readCatalogState(companyHome)
  const previous = previousState.status === 'ok' ? previousState.catalog : null
  const scanned = scanCatalogEntries(companyHome, ledger, lang)
  const warnings = [...scanned.warnings]
  // 先记下扫描阶段的坏形状条数：后面往 warnings 里追加的旧索引/备份告警不算坏形状（BUG-654）。
  const badShapeCount = scanned.warnings.length
  // BUG-276：旧索引 corrupt/unsupported 不能静默当「没有历史」覆盖；先告警，再尽力留下旧字节。
  if (previousState.status === 'corrupt' || previousState.status === 'unsupported') {
    const rebuiltZh = `${path} 旧索引不可读或不受信（${previousState.error}），按重建处理`
    // BUG-552：previousState.error 是中文诊断串；en 面用语言中立的分类。
    const neutral = previousState.status === 'corrupt' ? 'corrupt record' : 'unsupported schema'
    const rebuiltEn = `${path} old index is unreadable or untrusted (${neutral}); rebuilding`
    const rebuilt = tr(rebuiltZh, rebuiltEn)
    const backupPath = backupUnreadableCatalog(companyHome, path, warnings, lang)
    warnings.push(backupPath === null ? rebuilt : tr(`${rebuiltZh}，旧字节已备份为 ${backupPath}`, `${rebuiltEn}; old bytes backed up to ${backupPath}`))
  }
  const ledgerPath = join(companyHome, RUN_BUNDLE_PATHS.ledger)
  const ledgerProblem = plainFileProblem(companyHome, ledgerPath)
  const ledgerIsFile = ledgerProblem === null
  if (ledgerProblem !== null && ledgerProblem !== 'missing') warnings.push(tr(`${ledgerPath} ${labelOfProblem(ledgerProblem, lang)}，按空账本处理`, `${ledgerPath} ${labelOfProblem(ledgerProblem, lang)}; treated as an empty ledger`))
  let ledgerBody = ''
  if (ledgerIsFile) {
    try { ledgerBody = readFileSync(ledgerPath, 'utf8') } catch (error) {
      warnings.push(tr(`${ledgerPath} 不可读：${(error as Error).message}，按空账本处理`, `${ledgerPath} is unreadable: ${(error as Error).message}; treated as an empty ledger`))
    }
  }
  const catalog = buildDeliverablesCatalog({
    entries: scanned.entries,
    ledgerSlugs: ledgerIsFile ? ledgerSlugsFromText(ledgerBody) : new Set(),
    generatedAt: new Date().toISOString(),
  })
  if (previous !== null && JSON.stringify(previous.entries) === JSON.stringify(catalog.entries)) {
    return { written: false, catalog: previous, path, warnings, badShapeCount }
  }
  try {
    ensureCompanyDir(companyHome, 'kb', { create: true })
  } catch (error) {
    const message = tr(`catalog 输出目录不安全：${(error as Error).message}`, `The catalog output directory is unsafe: ${(error as Error).message}`)
    warnings.push(message)
    return { written: false, catalog: previous, path, warnings, badShapeCount, writeError: message }
  }
  let targetInfo
  try { targetInfo = lstatSync(path) } catch { targetInfo = null }
  if (targetInfo !== null && targetInfo.isSymbolicLink()) {
    // BUG-260：不静默替换 catalog 链接（不跟随写外/丢用户链接）。
    const message = tr(`${path} 是 symlink，拒绝写 catalog`, `${path} is a symlink; refusing to write the catalog`)
    warnings.push(message)
    return { written: false, catalog: previous, path, warnings, badShapeCount, writeError: message }
  }
  if (targetInfo !== null && targetInfo.isDirectory()) {
    const message = tr(`${path} 被目录占用，未写 catalog`, `${path} is occupied by a directory; the catalog was not written`)
    warnings.push(message)
    return { written: false, catalog: previous, path, warnings, badShapeCount, writeError: message }
  }
  try {
    writeCompanyAtomic(companyHome, RUN_BUNDLE_PATHS.catalog, `${JSON.stringify(catalog, null, 2)}\n`)
  } catch (error) {
    // BUG-650：不把 Node 原始消息（含主机绝对路径与临时文件名）拼进用户回执。
    const message = tr(`catalog 写入失败：${writeFailureClause(error, tr)}`, `Writing the catalog failed: ${writeFailureClause(error, tr)}`)
    warnings.push(message)
    return { written: false, catalog: previous, path, warnings, badShapeCount, writeError: message }
  }
  return { written: true, catalog, path, warnings, badShapeCount }
}

function isRealDirectory(dirPath: string): boolean {
  try {
    const info = lstatSync(dirPath)
    return !info.isSymbolicLink() && info.isDirectory()
  } catch {
    return false
  }
}

/** 为已初始化公司盘的非启动工作区按需补建缺失的 `kb/deliverables-index.json`（BUG-444/BUG-474）。 */
export function ensureSecondaryWorkspaceCatalog(
  logger: { readonly info?: (msg: string) => void; readonly warn?: (msg: string) => void } | undefined,
  targetWorkspace: string,
  primaryWorkspace: string,
  presented?: PresentedLedger,
): void {
  const normalized = canonicalPath(targetWorkspace)
  if (normalized === '' || normalized === primaryWorkspace) return
  if (!isRealDirectory(join(normalized, RUN_BUNDLE_DIR))) return
  if (!isRealDirectory(join(normalized, RUN_BUNDLE_DIR, 'kb'))) return
  // BUG-687：`corrupt` / 更高版本（v99）次工作区必须彻底只读停写，派生索引也不得补建。
  if (targetWorkspaceWriteBlockReason(normalized) !== null) return
  if (readCatalogState(normalized).status !== 'missing') return
  try {
    const result = regenerateCatalog(normalized, presented)
    for (const warning of result.warnings) logger?.warn?.(`company-pack: catalog skipped malformed entry: ${warning}`)
    if (result.written) logger?.info?.(`company-pack: secondary catalog generated (${result.path})`)
  } catch (error) {
    logger?.warn?.(`company-pack: secondary catalog skipped (${(error as Error).message})`)
  }
}
