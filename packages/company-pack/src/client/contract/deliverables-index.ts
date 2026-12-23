/**
 * 成品索引的客户端表达辅助（单一事实源 = `lib/deliverables/deliverables-catalog.ts`）。
 * 类型与 `parseCatalog`/`filterCatalog` 不再在此重复定义，仅做重导出 + 本地化文案/色调映射。
 */
import type { CompanyKey, CompanyT } from '../locales.ts'

export {
  filterCatalog,
  parseCatalog,
  type CatalogFilter,
  type DeliverablesCatalogEntry,
  type ParsedDeliverablesCatalog as DeliverablesCatalog,
} from '../../lib/deliverables/deliverables-catalog.ts'

/** 结果词表（唯一家 = 手册 meta 模板的枚举）→ Tag 色调。新增值必须在这里点名。 */
const RESULT_TONES: ReadonlyMap<string, 'success' | 'info' | 'warning' | 'danger'> = new Map([
  ['completed', 'success'],
  ['accepted', 'success'],
  ['in-progress', 'info'],
  ['undecidable', 'warning'],
  ['deferred', 'warning'],
  ['rejected', 'danger'],
  ['obsolete', 'danger'],
])

/** 结果 → Tag 色调（未知值给 outline，不猜）。 */
export function resultTone(result: string): 'success' | 'info' | 'warning' | 'danger' | 'outline' {
  return RESULT_TONES.get(result) ?? 'outline'
}

const TYPE_KEYS: ReadonlyMap<string, CompanyKey> = new Map([
  ['decision', 'catalog.type.decision'],
  ['production', 'catalog.type.production'],
  ['diagnostic', 'catalog.type.diagnostic'],
  ['qa', 'catalog.type.qa'],
])

const RESULT_KEYS: ReadonlyMap<string, CompanyKey> = new Map([
  ['in-progress', 'catalog.result.in-progress'],
  ['accepted', 'catalog.result.accepted'],
  ['rejected', 'catalog.result.rejected'],
  ['deferred', 'catalog.result.deferred'],
  ['obsolete', 'catalog.result.obsolete'],
  ['undecidable', 'catalog.result.undecidable'],
  ['completed', 'catalog.result.completed'],
])

/** 目录类型字段的表达层文案；未知值原样显示，不猜。 */
export function catalogTypeLabel(type: string, t: CompanyT): string {
  const key = TYPE_KEYS.get(type)
  return key === undefined ? type : t(key)
}

/** 目录结果字段的表达层文案；未知值原样显示，不猜。 */
export function catalogResultLabel(result: string, t: CompanyT): string {
  const key = RESULT_KEYS.get(result)
  return key === undefined ? result : t(key)
}
