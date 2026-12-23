/**
 * 成品目录的读取与校验（2026-11-03 从 host/catalog.ts 拆出，D2）。
 *
 * 只做「读盘 + schema 校验 + 坏形状报错」；生成/扫描在 catalog.ts，审计账本在 presented-ledger.ts。
 * 拆出原因：ledger 的旧索引迁移要读 catalog，若 ledger 反向 import catalog 会成环；读取面独立成叶。
 */
import { join } from 'node:path'
import { CATALOG_ROOTS, type CatalogCounts, type CatalogEntry, type DeliverablesCatalog } from '../../lib/deliverables/deliverables-catalog.ts'
import { RUN_BUNDLE_DIR_RE, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { readCompanyFile } from '../run-bundle/company-root.ts'

export const CATALOG_REL = RUN_BUNDLE_PATHS.catalog

export const catalogPath = (companyHome: string): string => join(companyHome, CATALOG_REL)

/** BUG-941：counts 是 entries 的派生面——一律重算，模型改写的假 counts 不得留下。 */
function deriveCatalogCounts(entries: readonly CatalogEntry[]): CatalogCounts {
  return {
    total: entries.length,
    active: entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.deliverables).length,
    archive: entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.archive).length,
    unledgered: entries.filter(entry => !entry.ledgered).length,
    presented: entries.filter(entry => entry.presented === true).length,
    notPresented: entries.filter(entry => entry.presented === false).length,
    presentUnknown: entries.filter(entry => entry.presented === null).length,
  }
}

export type CatalogReadState =
  | { readonly status: 'ok'; readonly catalog: DeliverablesCatalog }
  | { readonly status: 'missing' }
  | { readonly status: 'corrupt'; readonly error: string }
  | { readonly status: 'unsupported'; readonly schema: number; readonly error: string }

/**
 * 读并校验既有目录。schema 比当前新时单独报 unsupported，host 可以告警而不是静默重建。
 * @param companyHome - workspace根；历史形参名沿用，读取入口按workspace语义解析 `.dsh-company/`。
 */
export function readCatalogState(companyHome: string): CatalogReadState {
  const read = readCompanyFile(companyHome, CATALOG_REL)
  if (read.kind === 'missing') return { status: 'missing' }
  if (read.kind === 'unsafe') return { status: 'corrupt', error: 'catalog 路径不安全（symlink/目录/越界），拒绝读取' }
  try {
    const raw: unknown = JSON.parse(read.text)
    if (!isRecord(raw)) return { status: 'corrupt', error: '不是对象' }
    const schema = raw.schema
    if (typeof schema !== 'number' || !Number.isSafeInteger(schema) || schema < 1) {
      return { status: 'corrupt', error: `schema 不是正整数（${String(schema)}）` }
    }
    if (schema > 1) return { status: 'unsupported', schema, error: `schema ${String(schema)} 高于本包支持的 1` }
    if (!Array.isArray(raw.entries)) return { status: 'corrupt', error: 'entries 不是数组' }
    for (const entry of raw.entries) {
      if (!isRecord(entry) || typeof entry.path !== 'string' || typeof entry.slug !== 'string') {
        return { status: 'corrupt', error: 'entries 含坏形状（缺 path/slug）' }
      }
      if (entry.presented !== null && entry.presented !== true && entry.presented !== false) {
        return { status: 'corrupt', error: `entries[${entry.path}] 的 presented 不是布尔/null` }
      }
      if ('root' in entry && entry.root !== undefined && !(CATALOG_ROOTS as readonly unknown[]).includes(entry.root)) {
        return { status: 'corrupt', error: `entries[${entry.path}] invalid root` }
      }
      if ('ledgered' in entry && entry.ledgered !== undefined && typeof entry.ledgered !== 'boolean') {
        return { status: 'corrupt', error: `entries[${entry.path}] ledgered must be boolean` }
      }
    }
    // BUG-698 / BUG-1031：索引是派生面，`presented: true` 必须符合 deliverables(-archive)/<dir>/final.md 形貌
    // 且盘上正文非空；禁止将 bundle.json 或空白 final.md 伪造为已呈递成品。
    const DELIVERABLE_FINAL_RE = new RegExp(`^${RUN_BUNDLE_DIR_RE}/deliverables(?:-archive)?/[^/\\\\]+/final\\.md$`, 'u')
    const catalog = raw as unknown as DeliverablesCatalog
    const entries = catalog.entries
    const checked = entries.map((entry) => {
      if (entry.presented !== true) return entry
      if (!DELIVERABLE_FINAL_RE.test(entry.path) || entry.path.includes('/../') || entry.path.includes('/./')) {
        return { ...entry, presented: null }
      }
      const file = readCompanyFile(companyHome, entry.path)
      if (file.kind === 'text' && file.text.trim() !== '') return entry
      return { ...entry, presented: null }
    })
    // BUG-941：counts 永不信任盘上值，按 entries 重算（篡改的 99 立即被覆盖）。
    return { status: 'ok', catalog: { ...catalog, entries: checked, counts: deriveCatalogCounts(checked) } }
  } catch (error) {
    return { status: 'corrupt', error: (error as Error).message }
  }
}

/** 读既有目录；不存在/损坏/schema 不符返回 null。 */
export function readCatalog(companyHome: string): DeliverablesCatalog | null {
  const state = readCatalogState(companyHome)
  return state.status === 'ok' ? state.catalog : null
}
