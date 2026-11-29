/**
 * 部署身份（客户端缓存，2026-11-09 三层分离）。
 *
 * 为什么：品牌/显示名不能写死在组件里；部署换公司只改 `.dsh-company/kb/company.md`。
 * 客户端通过 `remote.workspaceFiles` 读一次身份文件，解析 frontmatter 后广播给订阅者。
 * 失败（无 workspace/会话/文件）保持出厂词标，不阻塞渲染。
 */
import { yamlScalarOrProblem } from '../../lib/docs/yaml-scalar.ts'

export interface CompanyIdentity {
  readonly company: string
  readonly productName: string
  readonly productType: string
  readonly timeZone: string
}

export const FALLBACK_IDENTITY: CompanyIdentity = {
  company: '',
  // 出厂词标由 `company` 字典按语言给（Brand 的 `t('brand.name')`），这里留空避免把中文写死。
  productName: '',
  productType: '',
  timeZone: '',
}

export interface CompanyIdentityStore {
  get(): CompanyIdentity
  subscribe(listener: () => void): () => void
  set(next: CompanyIdentity): void
  reset(): void
  applyRead(result: CompanyIdentityReadResult): boolean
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
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (match === null) return null
  const fields: Record<string, string> = {}
  for (const line of (match[1] ?? '').split('\n')) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line.trim())
    if (field === null) continue
    const read = yamlScalarOrProblem(field[2] ?? '')
    // 坏引号 = 身份文件坏形状：不出带引号的品牌名（BUG-368），整份身份作废并保留出厂词标。
    if (read.problem !== null) return null
    fields[field[1] ?? ''] = read.value.startsWith('<') && read.value.endsWith('>') ? '' : read.value
  }
  const company = fields.company ?? ''
  if (company === '') return null
  return {
    company,
    productName: fields.productName ?? '',
    productType: fields.productType ?? '',
    timeZone: fields.timeZone ?? '',
  }
}

/** 创建按插件实例隔离的部署身份仓（`apply(ctx)` 闭包内创建，禁止模块级单例）。 */
export function createCompanyIdentityStore(): CompanyIdentityStore {
  let current: CompanyIdentity = FALLBACK_IDENTITY
  const listeners = new Set<() => void>()
  const set = (next: CompanyIdentity): void => {
    current = next
    for (const listener of listeners) listener()
  }
  const reset = (): void => {
    set(FALLBACK_IDENTITY)
  }
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set,
    reset,
    applyRead(result) {
      if (!result.ok || result.value.eof === false) {
        reset()
        return false
      }
      const parsed = parseCompanyIdentity(result.value.text)
      if (parsed === null) {
        reset()
        return false
      }
      set(parsed)
      return true
    },
  }
}
