/**
 * 子代理对话页签标题（BUG-636）+ **不经 kind 接管**的座位修法（BUG-668）。
 *
 * 上游 `ui-subagent` 的 `subagentchat` 标题 = `byId[child].projectionValues.subagent.label ?? childSessionId`
 * ⇒ 冷启/投影未就绪时页签标题会变成裸 session id（标题在开页签那刻被抓进 layout 记录）。
 *
 * **BUG-668 教训（本文件现行做法的理由）**：早先的实现用 `sidebarRightTabs.register({ kind: 'subagentchat',
 * priority: 'extension' })` 接管标题——但上游 tab-registry 契约是 **extension 整体接管**：
 * 「the extension is the one in force — claims, `get`, the guide page, and **the body** and title,
 * which the seat finds under **the definition's own `id`**」。接管后 body 座位也按本包 id 取 entry，
 * 而本包没注册 body ⇒ 页签正文空白（用户症状：推门直聊点开是空的）。
 *
 * 现行做法：**不碰 kind 注册**（body 继续由上游 builtin 提供），改为在
 * `sidebar.right.pane.tab.title` 座位上以**上游 builtin 的 definition id 为 key** 注册标题内容
 * （该座位按 `entryKey = definition.id` 派发，见 `SidebarRight.tsx` TabSlot）；标题取四级回退，
 * 最差是中性词、不会是内部 id：
 *
 * 1. 子会话自己的 `projectionValues.subagent.label`；
 * 2. 父会话 `subagentCatalog` 里该子会话的 `label`（父侧目录在，冷会话也读得到）；
 * 3. 子会话行标题（`byId[child].title`）；
 * 4. 字典中性词（成员对话 / Member chat）。
 *
 * 不改地址格式、不碰 `vendor/dsh/`。⚠ 无新依赖：`sidebar.right.pane.tab.title` 与 `useTabInfo` 都来自
 * `ui-sidebar-right`（本包既有 peer）。
 */
import type { ReactNode } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { COMPANY_NS, type CompanyT } from '../locales.ts'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { cx } from '../contract/cx.ts'
import tabIconsCss from '../contract/tab-icons.module.css'

/** 地址前缀（与 `company-triggers-shortcuts.ts::buildSubagentChatAddress` 同源）。 */
const SUBAGENT_CHAT_PREFIX = 'dsh-resource://subagentchat/'

/** 会话列表快照的形状（结构最小面；未知字段一律按 unknown 读，避免 `as unknown` 转型）。 */
interface SessionsListLike {
  readonly getSnapshot: () => unknown
}

/** `useSessions` 选择器的入参形状（与 `DelegationSessionStoreLike` 同源，不重复声明字段）。 */
type SessionsSnapshotState = Pick<DelegationSessionStoreLike, 'byId' | 'projectionsBySession'>

/** 结构读：对象取值（非对象/缺键一律 undefined），避免 `Record<string, unknown>` 与转型。 */
const field = (value: unknown, key: string): unknown =>
  (typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? Reflect.get(value, key) : undefined)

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
  } catch (error: unknown) {
    if (!(error instanceof URIError)) throw error
    return undefined
  }
}

function subagentChatParentId(address: string): string | undefined {
  if (!address.startsWith(SUBAGENT_CHAT_PREFIX)) return undefined
  const queryStart = address.indexOf('?')
  if (queryStart === -1) return undefined
  const rawQuery = address.slice(queryStart + 1).split('#', 1)[0] ?? ''
  return nonEmpty(new URLSearchParams(rawQuery).get('parent'))
}

function catalogLabelFor(catalog: unknown, childId: SessionId): string | undefined {
  if (!Array.isArray(catalog)) return undefined
  for (const entry of catalog) {
    const entryId = field(entry, 'id')
    if (typeof entryId !== 'string' && typeof entryId !== 'number') continue
    if (String(entryId) !== String(childId)) continue
    const label = nonEmpty(field(entry, 'label'))
    if (label !== undefined) return label
  }
  return undefined
}

/** 子代理对话页签应显示的标题（四级回退 + 中性词）；`snapshot` = 会话列表 store 快照。 */
export function subagentChatTitleFromSnapshot(address: string, snapshot: unknown, t: CompanyT): string {
  const childId = subagentChatChildId(address)
  const fallback = t('subagentChat.untitled')
  if (childId === undefined) return fallback
  const byId = field(snapshot, 'byId')
  const row = field(byId, String(childId))
  const displayTitle = nonEmpty(field(row, 'displayTitle'))
  // displayTitle 的兜底可能是裸 session id（子会话无标题时 = id）——绝不能把它当标题。
  const usableDisplay = displayTitle !== undefined && displayTitle !== String(childId) ? displayTitle : undefined
  // BUG-1252：无 ?query 的地址是根会话 chat（upstream sessionChatAddress）——按 session 的 displayTitle
  // 显示，不要走子代理 label/catalog 回退，更不要退成「成员对话」。
  if (!address.includes('?')) {
    return usableDisplay ?? nonEmpty(field(row, 'title')) ?? fallback
  }
  const parents = field(snapshot, 'projectionsBySession')
  const hotOwn = nonEmpty(field(field(field(field(parents, String(childId)), 'values'), 'subagent'), 'label'))
  const coldOwn = nonEmpty(field(field(field(row, 'projectionValues'), 'subagent'), 'label'))
  const own = hotOwn ?? coldOwn
  if (own !== undefined) return own
  // BUG-1109：显式 ?parent= 时只查指定父会话（热 projectionsBySession → 冷 byId[parent].projectionValues），防跨父抢先命中。
  const parentId = subagentChatParentId(address)
  if (parentId !== undefined) {
    const hotLabel = catalogLabelFor(field(field(field(parents, parentId), 'values'), 'subagentCatalog'), childId)
    if (hotLabel !== undefined) return hotLabel
    const coldLabel = catalogLabelFor(field(field(field(byId, parentId), 'projectionValues'), 'subagentCatalog'), childId)
    if (coldLabel !== undefined) return coldLabel
  } else {
    for (const parentKey of keysOf(parents)) {
      const label = catalogLabelFor(field(field(field(parents, parentKey), 'values'), 'subagentCatalog'), childId)
      if (label !== undefined) return label
    }
  }
  return nonEmpty(field(row, 'title')) ?? usableDisplay ?? fallback
}

/** 同上，但读一次快照（命令式调用点/纯函数单测用；座位组件走响应式订阅）。 */
export function subagentChatTitle(address: string, sessions: SessionsListLike, t: CompanyT): string {
  return subagentChatTitleFromSnapshot(address, sessions.getSnapshot(), t)
}

/** 上游 `ui-subagent` 的 builtin 定义 id（= body / title 座位的 entryKey；`ui-subagent` 未导出该常量）。 */
const UPSTREAM_SUBAGENT_CHAT_ID = '@deepseek-ai/dsh-client-ui-subagent'

/** 标题座位注入面：按地址算标题（纯函数，便于单测与真座位共用）。 */
export interface SubagentChatTitleInjected {
  readonly resolveSubagentChatTitle: (address: string) => string
}

/**
 * `sidebar.right.pane.tab.title` 上的子代理对话标题（上游该座位原本没有条目，显示抓取时的标题）。
 *
 * 直接经 `useSessions` 订阅会话 store，并把文案交给 `PropsLocale` 的 `kit.t`
 * （BUG-679：此前读一次性 `getSnapshot()` 闭包，投影/标题晚到后页签永久冻结在中性词）。
 */
export function SubagentChatTitleChip({
  useTabInfo,
  useSessions,
  t,
}: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<typeof COMPANY_NS>): ReactNode {
  const { tab } = useTabInfo()
  const title = useSessions((state: SessionsSnapshotState) => subagentChatTitleFromSnapshot(tab.contentId, state, t))
  return <span className={cx(tabIconsCss['wk-tab-title'])} data-subagent-chat-title="">{title}</span>
}

/**
 * 注册子代理对话标题座位条目（随插件 dispose 退场）。
 *
 * **只注册 `sidebar.right.pane.tab.title`，绝不注册 `sidebarRightTabs` 的 kind 定义**——后者会让
 * 本包成为该 kind 的 in-force 实现，body 座位改按本包 id 派发而落空（BUG-668）。
 *
 * **不得再套一层 `scoped.slots.inject`**：`registerCompanySlot` 内部已经做了
 * `slots.inject(name, () => slots.register(...))`；在外层再包一次会在右栏折叠/重声明时
 * 叠加未释放的内层控制器，同一 keyed 槽位被重复注册直接抛 `already has an entry for key`
 * （BUG-679）。
 */
export function registerSubagentChatTitle(scoped: Pick<ClientContext, 'slots'>): void {
  registerCompanySlot(
    scoped.slots as CompanySlotRegistryLike,
    {
      name: 'sidebar.right.pane.tab.title',
      key: UPSTREAM_SUBAGENT_CHAT_ID,
    },
    SubagentChatTitleChip,
  )
}

export { COMPANY_NS }
