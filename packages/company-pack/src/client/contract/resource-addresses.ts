/** Wave W2 资源协议寻址与紧凑 Markdown 标签（供多领域共享，零领域 UI 耦合）。 */
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyT } from '../locales.ts'

/** 动议卷宗自定义资源协议名。 */
export const COMPANY_MOTION_PROTOCOL = 'company-motion' as const
/** 高管档案自定义资源协议名。 */
export const COMPANY_ROLE_PROTOCOL = 'company-role' as const
/** 动议卷宗右栏动态页签 ID。 */
export const MOTION_TAB_ID = 'dsh-company-pack/motion-dossier' as const
/** 高管档案右栏动态页签 ID。 */
export const ROLE_TAB_ID = 'dsh-company-pack/role-profile' as const

const MOTION_PREFIX = 'dsh-resource://company-motion/session/'
const ROLE_PREFIX = 'dsh-resource://company-role/'

/** 构造动议卷宗资源 URI：`dsh-resource://company-motion/session/<sessionId>/<slug>`。 */
export function companyMotionAddress(sessionId: SessionId, slug: string): string {
  return `${MOTION_PREFIX}${encodeURIComponent(sessionId)}/${encodeURIComponent(slug)}`
}

/** 安全 URI / 路径段校验（BUG-987 / BUG-1011 / BUG-1044）：拒绝空白、`.`/`..`、`/`、`\`、前导 `--` 与控制字符。 */
export function normalizeSafeSegment(raw: string): string | null {
  const trimmed = raw.trim()
  if (
    trimmed === ''
    || trimmed === '.'
    || trimmed === '..'
    || trimmed.includes('/')
    || trimmed.includes('\\')
    || trimmed.startsWith('-')
    || /[\u0000-\u001f\u007f]/.test(trimmed)
  ) return null
  return trimmed
}

/** 解析动议卷宗资源 URI；非法路径返回 null。 */
export function parseCompanyMotionAddress(address: string): { readonly sessionId: SessionId; readonly slug: string } | null {
  if (!address.startsWith(MOTION_PREFIX)) return null
  const rest = address.slice(MOTION_PREFIX.length)
  const slash = rest.indexOf('/')
  if (slash <= 0 || slash >= rest.length - 1) return null
  try {
    const sessionId = normalizeSafeSegment(decodeURIComponent(rest.slice(0, slash)))
    const slug = normalizeSafeSegment(decodeURIComponent(rest.slice(slash + 1)))
    if (sessionId === null || slug === null) return null
    return { sessionId: sessionId as SessionId, slug }
  } catch (error: unknown) {
    if (!(error instanceof TypeError) && !(error instanceof URIError)) throw error
    return null
  }
}

/** 构造高管档案资源 URI：`dsh-resource://company-role/<roleId>[?session=<sessionId>]`。 */
export function companyRoleAddress(roleId: RoleId, sessionId?: SessionId): string {
  const base = `${ROLE_PREFIX}${roleId}`
  if (typeof sessionId !== 'string' || sessionId.trim() === '') return base
  return `${base}?session=${encodeURIComponent(String(sessionId))}`
}

/** 解析高管档案资源 URI 与可选会话作用域；非六位公司角色返回 null。 */
export function parseCompanyRoleTarget(address: string): { readonly roleId: RoleId; readonly sessionId?: SessionId } | null {
  if (!address.startsWith(ROLE_PREFIX)) return null
  const rest = address.slice(ROLE_PREFIX.length)
  const queryIdx = rest.indexOf('?')
  const rawRole = (queryIdx === -1 ? rest : rest.slice(0, queryIdx)).trim()
  if (!isRoleId(rawRole)) return null
  if (queryIdx === -1) return { roleId: rawRole }
  const params = new URLSearchParams(rest.slice(queryIdx + 1))
  const rawSession = params.get('session')?.trim() ?? ''
  return rawSession === '' ? { roleId: rawRole } : { roleId: rawRole, sessionId: rawSession as SessionId }
}

/** 解析高管档案资源 URI；非六位公司角色返回 null。 */
export function parseCompanyRoleAddress(address: string): RoleId | null {
  return parseCompanyRoleTarget(address)?.roleId ?? null
}

/** 构造稳定 MarkdownLabels 对象（用于紧凑预览，不引入任何中文硬编码）。 */
export function companyMarkdownLabels(t: CompanyT): MarkdownLabels {
  return {
    code: {
      copyLabel: t('markdown.copy'),
      copiedLabel: t('markdown.copied'),
    },
    footnotes: t('markdown.footnotes'),
  }
}
