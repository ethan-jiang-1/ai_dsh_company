/**
 * 子代理对话页签标题接管（BUG-636）。
 *
 * 上游 `ui-subagent` 的 `subagentchat` 标题 = `byId[child].projectionValues.subagent.label ?? childSessionId`
 * ⇒ 冷启/投影未就绪时页签标题**直接变成裸 session id**（实测等 10s 不收敛：标题在开页签那刻被抓进
 * layout 记录）。上游 tab-registry 允许 `extension` 覆盖 `builtin` 同 kind（`tab-registry.ts:245`
 * 「An `extension` may register a kind a `builtin` already holds and takes it over」），本包据此接管
 * 标题，给出三级回退，最差也只是中性词而不是内部 id：
 *
 * 1. 子会话自己的 `projectionValues.subagent.label`；
 * 2. 父会话 `subagentCatalog` 里该子会话的 `label`（父侧目录在，冷会话也读得到）；
 * 3. 子会话行标题（`byId[child].title`）；
 * 4. 字典中性词（成员对话 / Member chat）。
 *
 * 不改地址格式、不接管 body 槽位（body 仍由上游 `sidebar.chat.conversation` 提供），也不碰 `vendor/dsh/`。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { COMPANY_NS, type CompanyT } from '../locales.ts'

/** 地址前缀（与 `company-triggers-shortcuts.ts::buildSubagentChatAddress` 同源）。 */
const SUBAGENT_CHAT_PREFIX = 'dsh-resource://subagentchat/'

type Scope = Pick<ClientContext, 'effect' | 'sidebarRightTabs'>

/** 会话列表快照的形状（结构最小面；未知字段一律按 unknown 读，避免 `as unknown` 转型）。 */
interface SessionsListLike {
  readonly getSnapshot: () => unknown
}

/** 结构读：对象取值（非对象/缺键一律 undefined），避免 `Record<string, unknown>` 与转型。 */
const field = (value: unknown, key: string): unknown =>
  (typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined)

/** 对象键列表（非对象 = 空）。 */
const keysOf = (value: unknown): string[] =>
  (typeof value === 'object' && value !== null ? Object.keys(value) : [])

/** 非空字符串（去首尾空白），否则 undefined。 */
const nonEmpty = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

/** 从 `dsh-resource://subagentchat/session/<child>?parent=<p>&mode=<m>` 里取子会话 id。 */
export function subagentChatChildId(address: string): SessionId | undefined {
  if (!address.startsWith(SUBAGENT_CHAT_PREFIX)) return undefined
  const path = (address.slice(SUBAGENT_CHAT_PREFIX.length).split('?', 1)[0] ?? '')
  const raw = path.startsWith('session/') ? path.slice('session/'.length) : path
  if (raw === '') return undefined
  try {
    return decodeURIComponent(raw) as SessionId
  } catch {
    return undefined
  }
}

/** 子代理对话页签应显示的标题（三级回退 + 中性词）。 */
export function subagentChatTitle(address: string, sessions: SessionsListLike, t: CompanyT): string {
  const childId = subagentChatChildId(address)
  const fallback = t('subagentChat.untitled')
  if (childId === undefined) return fallback
  const snapshot: unknown = sessions.getSnapshot()
  const row = field(field(snapshot, 'byId'), String(childId))
  const own = nonEmpty(field(field(row, 'projectionValues'), 'subagent') === undefined
    ? undefined
    : field(field(field(row, 'projectionValues'), 'subagent'), 'label'))
  if (own !== undefined) return own
  const parents = field(snapshot, 'projectionsBySession')
  for (const parentKey of keysOf(parents)) {
    const catalog = field(field(field(parents, parentKey), 'values'), 'subagentCatalog')
    if (!Array.isArray(catalog)) continue
    for (const entry of catalog) {
      const entryId = field(entry, 'id')
      if (typeof entryId !== 'string' && typeof entryId !== 'number') continue
      if (String(entryId) !== String(childId)) continue
      const label = nonEmpty(field(entry, 'label'))
      if (label !== undefined) return label
    }
  }
  return nonEmpty(field(row, 'title')) ?? fallback
}

/** 注册标题接管（随插件 dispose 退场；只覆盖标题/可打开判定，不动上游 body）。 */
export function registerSubagentChatTitle(scoped: Scope, sessions: SessionsListLike, t: CompanyT): void {
  scoped.effect(() => scoped.sidebarRightTabs.register({
    id: 'dsh-company-pack/subagentchat-title',
    kind: 'subagentchat',
    priority: 'extension',
    patterns: [`${SUBAGENT_CHAT_PREFIX}**`],
    canOpen: address => subagentChatChildId(address) !== undefined,
    title: address => subagentChatTitle(address, sessions, t),
  }), 'company-pack: subagent chat title')
}

export { COMPANY_NS }
