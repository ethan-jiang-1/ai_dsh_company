/**
 * `presented` 审计账本的单一无环权威 Schema 与解析叶模块。
 *
 * 为什么拆成独立叶模块：
 * - `presented-domain.ts` 导入 `presented-ledger.ts` 的合并/审计值导出；
 * - 若 `presented-ledger.ts` 反向导入 `presented-domain.ts` 会造成 ESM 循环依赖并拖入 Cordis/storage-domain；
 * - 同时把高版本 `schema > 1 → status: 'unsupported'` 与 Zod v4 `BUG-1065` null-prototype 字典防护收口到同一入口，
 *   让文件账本与 domain/fallback store 保持 100% 语义一致、彻底消灭 `as unknown as PresentedLedger`。
 */
import { z } from 'zod'
import { isRecord } from '../../lib/shared/guards.ts'

export interface PresentedLedger {
  readonly schema: 1
  readonly updatedAt: string
  /** 工作区相对路径 → 审计结论。 */
  readonly paths: Readonly<Record<string, boolean>>
  /** slug → true（归档/搬迁后按 slug 延续背书；false 只认精确 path）。 */
  readonly slugs: Readonly<Record<string, boolean>>
  /**
   * 目录名派生 slug → true（只给**旧账本兼容**的归档延续用；BUG-357 复审）。
   * 新写入同时写 `slugs[meta slug]` 与 `dirSlugs[目录名 slug]`；`presentedOf` 的回退只查本表，
   * 不再拿自定 meta slug 与目录名混在同一命名空间里。
   */
  readonly dirSlugs?: Readonly<Record<string, boolean>>
  /** BUG-996：从无 dirSlugs 的旧账本首次迁移时保留历史 slugs，避免历史归档延续由 true 退回 null。 */
  readonly legacySlugs?: Readonly<Record<string, boolean>>
  /**
   * 目录名 → 人工审计否决（BUG-383）。目录名在 live→archive 迁移中保持不变，
   * 用它承载「这条成品被判定未交付」，避免 slug 旧 true 在归档后翻案，也不污染同 slug 的新成品。
   */
  readonly dirVeto?: Readonly<Record<string, boolean>>
  /** 工作区相对路径 → 呈交/审计时刻的 `final.md` UTF-8 sha256（可选，缺省视为旧账本免验）。 */
  readonly finalSha256?: Readonly<Record<string, string>>
}

export type PresentedLedgerState =
  | { readonly status: 'ok'; readonly path: string; readonly ledger: PresentedLedger }
  | { readonly status: 'missing'; readonly path: string }
  | { readonly status: 'corrupt'; readonly path: string; readonly error: string }
  | { readonly status: 'unsupported'; readonly path: string; readonly schema: number; readonly error: string }

const SHA256_HEX_RE = /^[0-9a-f]{64}$/u

function cloneOwnRecord<V>(base: Readonly<Record<string, V>> | undefined): Record<string, V> {
  const next = Object.create(null) as Record<string, V>
  if (base !== undefined) {
    for (const [k, v] of Object.entries(base)) {
      Object.defineProperty(next, k, { value: v, enumerable: true, writable: true, configurable: true })
    }
  }
  return next
}

/** Copy own enumerable boolean entries into a null-prototype dictionary (preserves `'__proto__'`). */
export function cloneOwnBoolMap(base: Readonly<Record<string, boolean>> | undefined): Record<string, boolean> {
  return cloneOwnRecord(base)
}

/** Copy own enumerable string entries into a null-prototype dictionary (preserves `'__proto__'`). */
export function cloneOwnStringMap(base: Readonly<Record<string, string>> | undefined): Record<string, string> {
  return cloneOwnRecord(base)
}

function isPlainObject(value: unknown): value is object {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isBoolMap(value: unknown): value is Record<string, boolean> {
  return isPlainObject(value) && Object.values(value).every(entry => typeof entry === 'boolean')
}

function isSha256Map(value: unknown): value is Record<string, string> {
  return isPlainObject(value) && Object.values(value).every(entry => typeof entry === 'string' && SHA256_HEX_RE.test(entry))
}

// BUG-1065：Zod v4 的 z.record() 会静默剥离 '__proto__' 键；用自定义 schema + null 原型克隆保留自有属性。
export const presentedBoolMapSchema = z.custom<Record<string, boolean>>(isBoolMap, { message: 'expected boolean map' })
  .transform(value => cloneOwnBoolMap(value))

export const presentedSha256MapSchema = z.custom<Record<string, string>>(isSha256Map, { message: 'expected sha256 hex map' })
  .transform(value => cloneOwnStringMap(value))

/** 读取校验 schema：`workspace` 允许缺省以兼容文件账本与旧 fallback 账本。 */
export const presentedLedgerReadSchema = z.object({
  schema: z.literal(1),
  workspace: z.string().optional(),
  updatedAt: z.string(),
  paths: presentedBoolMapSchema,
  slugs: presentedBoolMapSchema,
  dirSlugs: presentedBoolMapSchema.optional(),
  legacySlugs: presentedBoolMapSchema.optional(),
  dirVeto: presentedBoolMapSchema.optional(),
  finalSha256: presentedSha256MapSchema.optional(),
})

/** 一段 workspace 在 domain 里的记录 schema。 */
export const presentedLedgerRecordSchema = presentedLedgerReadSchema.extend({
  workspace: z.string(),
})

/** 统一解析账本原始载荷：先区分高版本 `unsupported`，再走权威 Zod schema 与 null-prototype 克隆。 */
export function parsePresentedLedgerRecord(raw: unknown, path: string): PresentedLedgerState {
  if (!isRecord(raw)) return { status: 'corrupt', path, error: 'not an object' }
  const schema = raw.schema
  if (typeof schema !== 'number' || !Number.isSafeInteger(schema) || schema < 1) {
    return { status: 'corrupt', path, error: `schema is not a positive integer (${String(schema)})` }
  }
  if (schema > 1) {
    return { status: 'unsupported', path, schema, error: `schema ${String(schema)} exceeds supported version 1` }
  }
  const parsed = presentedLedgerReadSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue !== undefined && issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
    return { status: 'corrupt', path, error: `${field}${issue?.message ?? 'invalid ledger record'}` }
  }
  const value = parsed.data
  return {
    status: 'ok',
    path,
    ledger: {
      schema: 1,
      updatedAt: value.updatedAt,
      paths: value.paths,
      slugs: value.slugs,
      ...(value.dirSlugs === undefined ? {} : { dirSlugs: value.dirSlugs }),
      ...(value.legacySlugs === undefined ? {} : { legacySlugs: value.legacySlugs }),
      ...(value.dirVeto === undefined ? {} : { dirVeto: value.dirVeto }),
      ...(value.finalSha256 === undefined ? {} : { finalSha256: value.finalSha256 }),
    },
  }
}
