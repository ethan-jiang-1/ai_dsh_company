/**
 * 部署身份（客户端缓存，2026-11-09 三层分离）。
 *
 * 为什么：品牌/显示名不能写死在组件里；部署换公司只改 `.dsh-company/kb/company.md`。
 * 客户端通过 `remote.workspaceFiles` 读一次身份文件，解析 frontmatter 后广播给订阅者。
 * 失败（无 workspace/会话/文件）保持出厂词标，不阻塞渲染。
 */
import { isSampleFlag, parseLegacyCharterFields } from '../../lib/company/charter-docs.ts'
import { parseFrontmatterScalars } from '../../lib/docs/markdown-shape.ts'
import { createScopedStore, type ClientScopeKeyInput } from './scoped-store.ts'

export interface CompanyIdentity {
  readonly company: string
  readonly productName: string
  readonly productType: string
  readonly timeZone: string
  /** 是否为出厂示范底牌（`.dsh-company/kb/company.md` `sample: true`）。 */
  readonly sample?: boolean
}

export const FALLBACK_IDENTITY: CompanyIdentity = {
  company: '',
  // 出厂词标由 `company` 字典按语言给（Brand 的 `t('brand.name')`），这里留空避免把中文写死。
  productName: '',
  productType: '',
  timeZone: '',
}

export interface CompanyIdentityStore {
  get(scope?: string | ClientScopeKeyInput): CompanyIdentity
  subscribe(listener: () => void): () => void
  set(next: CompanyIdentity, scope?: string | ClientScopeKeyInput): void
  reset(scope?: string | ClientScopeKeyInput): void
  applyRead(result: CompanyIdentityReadResult, scope?: string | ClientScopeKeyInput): boolean
}

export type CompanyIdentityReadResult =
  | { readonly ok: true; readonly value: { readonly text: string; readonly eof?: boolean } }
  | { readonly ok: false }

/**
 * 解析 `identity.md` 的 frontmatter（company / productName / productType / timeZone）。
 * 没有头或缺 company 视为无效（不拿半个身份覆盖出厂词标）。
 */
export function parseCompanyIdentity(text: string | null): CompanyIdentity | null {
  if (text === null) return null
  const trimmed = text.trimStart()
  // BUG-1153/1154：与 host parseCompanyCharter 同口径（allowLooseKeys + strictScalar）——
  // 键空白形状宽容读，坏引号/尾随文本统一整份 fail-closed（BUG-368 品牌面不妥协）。
  const parsed = parseFrontmatterScalars(trimmed, { allowLooseKeys: true, strictScalar: true })
  const fields = new Map<string, string>()
  if (parsed.present) {
    if (parsed.invalid) return null
    for (const [k, v] of parsed.fields) {
      fields.set(k, v.startsWith('<') && v.endsWith('>') ? '' : v)
    }
  } else {
    // BUG-1110：以 `---` 开头但闭合围栏未独立成行时按损坏 frontmatter 返回 null，不回退 legacy 解析。
    if (parsed.unclosed) return null
    const legacy = parseLegacyCharterFields(text, { strictScalar: true })
    if (legacy === null) return null
    for (const [k, v] of legacy.entries()) fields.set(k, v)
  }
  const company = fields.get('company') ?? ''
  if (company === '') return null
  const isSample = isSampleFlag(fields.get('sample'))
  return {
    company,
    productName: fields.get('productName') ?? '',
    productType: fields.get('productType') ?? '',
    timeZone: fields.get('timeZone') ?? '',
    ...(isSample ? { sample: true } : {}),
  }
}

/** 创建按插件实例及可选 `(workspaceRoot, sessionId)` 隔离的部署身份仓（`apply(ctx)` 闭包内创建，禁止模块级单例）。 */
export function createCompanyIdentityStore(): CompanyIdentityStore {
  const scoped = createScopedStore<CompanyIdentity>(FALLBACK_IDENTITY)
  const set = (next: CompanyIdentity, scope?: string | ClientScopeKeyInput): void => {
    scoped.set(next, scope)
  }
  const reset = (scope?: string | ClientScopeKeyInput): void => {
    scoped.set(FALLBACK_IDENTITY, scope)
  }
  return {
    get: scope => scoped.get(scope),
    subscribe: listener => scoped.subscribe(listener),
    set,
    reset,
    applyRead(result, scope) {
      if (!result.ok || result.value.eof === false) {
        reset(scope)
        return false
      }
      const parsed = parseCompanyIdentity(result.value.text)
      if (parsed === null) {
        reset(scope)
        return false
      }
      set(parsed, scope)
      return true
    },
  }
}
