/**
 * 侧栏会话行首的角色标记（角色身份 UX · B 段，2026-09-26 立；2026-10-13 收进座位）。
 * 提案：notes/archived/feature/2026-09-26-role-identity-ux.md §五 B。
 *
 * 挂载点 = 官方 ambient 行装饰位 `sidebar.session.row.leading`（vendor
 * `ui-workspace/contract/slots.ts:129`；仅 idle 行渲染，archived/blank 行留空）。
 *
 * ⚠ **座位是 16px 格**（合同原话 "the 16px cell before the title that the row's own state
 * dot otherwise occupies"；vendor `ui-workspace/src/client/rows/Rows.module.css` 的
 * `.slot{flex:none;width:16px;justify-content:center}`），且是 **list 座位**——同格还住着
 * 计划任务时钟图标（`data-session-schedule-mark`，12px）。B 段首版的 3 字药丸（`CEO`）实测
 * 宽 32.45px = 座位的 2.03 倍：居中后左溢 8.22px（把标记推出行框，窄窗里被容器边界切掉字母）、
 * 右溢 8.23px（吃掉整条 4px 标题间隙、压到标题首字盒上）——几何防线现已并入
 * `probes/browser-visual/cdp-probe.mjs` `--audit-layout`（不随包分发）。故座位标记改按 **12px** 设计
 * （= 同格既有 occupant 的尺寸，与时钟图标同居一格仍不越界）。
 *
 * 数据 = **上游现成的 `agentPreset` 投影**（vendor `agent-preset-registry/src/session.ts`：
 * "Current Session preset, initialized from its header and advanced by selection events"——
 * A 段已实测 7/7 会话带值且跟随中途切换；本包零 host 代码）。
 *
 * ⚠ root 作用域的占领者**只拿 owner props（sessionId）**——槽合同原话："Both take the row's
 * Session identity and nothing else"。所以数据经注册处的 `inject` 面注入会话列表快照
 * （`ObservableSnapshot`：getSnapshot/subscribe，标准 useSyncExternalStore 形状）。
 *
 * 优雅降级：无投影值 / 空 / 未知 preset（非公司盘）⇒ **不渲染任何角色痕迹**。
 * 颜色纪律：只用平台令牌（品牌底 + 反色字）；每角色不同色需上游分类色板（提案开放问题 2）。
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  deriveCompanySessionStage,
  readSessionProjectionValues,
  type CompanySessionStage,
  type ProjectionBag,
} from './workspace-text.ts'
import type { CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { ROLE_COPY, type RoleId } from '../../lib/shared/role-copy.ts'
import { cx } from './cx.ts'
import s from './RoleBadge.module.css'

/**
 * 会话列表快照的最小结构面（本地声明，照 `use-company-data.ts` 的 `SessionsStoreLike`
 * 惯例——只取徽标要读的一格，不为此引一个包）。
 * 结构上即 vendor `dsh-client-store` 的 `ObservableSnapshot`（getSnapshot/subscribe，
 * 标准 useSyncExternalStore 形状），`sessions.list` 天然满足。
 */
interface SnapshotLike<T> {
  getSnapshot(): T
  subscribe(fn: () => void): () => void
}

/** 徽标要读的最小结构面：按会话寻址的 live 投影值块 + `byId` 列表摘要投影（0.2.2 未打开会话仅在 `byId`）。 */
export interface RoleBadgeSourceFace {
  readonly projectionsBySession: Readonly<
    Record<string, { readonly values: ProjectionBag } | undefined>
  >
  readonly byId?: Readonly<
    Record<string, { readonly projectionValues?: ProjectionBag } | undefined>
  >
}

/** 注册处注入的数据面：会话列表快照（订阅投影更新，无需轮询）。 */
export interface RoleBadgeInjected {
  readonly roleSource: SnapshotLike<RoleBadgeSourceFace>
}

/** 行槽的 owner props（vendor `SessionRowScheduleOwnerProps`）+ 本占位注入的数据面。 */
export interface RoleBadgeProps extends RoleBadgeInjected {
  readonly sessionId: SessionId
  /** 槽注入的 company translator。 */
  readonly t: CompanyT
}

/** 角色 → 全称缩写（窗口标题【角色】前缀、标记 title、会话头 preset 标签用）。 */
export const ROLE_SHORT: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(ROLE_COPY).map(([id, copy]) => [id, copy.en.short]),
)

/**
 * 角色 → **座位标记字母**（16px 格子里放得下的那一格；不在表内的 preset 不渲染）。
 * 取**可区分**的单个字母：C/F/O 来自 CEO/CFO/COO 的区分位，E/S 来自 VPE/VPS——
 * 三字缩写（21.6px 文本 + 10.24px 内边距 = 32.45px）塞不进 16px 座位（见文件头实测）。
 * 全称不丢：窗口标题【角色】前缀、外界面的 preset 标签、以及标记自身的 `title`（= `ROLE_SHORT`）。
 */
export const ROLE_MARK: Readonly<Record<string, string>> = {
  ceo: 'C',
  cfo: 'F',
  coo: 'O',
  cmo: 'M',
  'vp-eng': 'E',
  'vp-sales': 'S',
}

/**
 * 侧栏一行的角色标记：座位尺度的单字母标记（`title` 带全称缩写）。
 * @param props - 行 sessionId + 注入的会话列表快照。
 * @returns 标记；无角色痕迹时 null。
 */
/** 从已取出的会话列表快照中读取当前角色（live `projectionsBySession` 优先，回退 `byId[id].projectionValues`；无/空/非字符串 ⇒ null）。 */
export function readPresetFromSnapshot(snapshot: RoleBadgeSourceFace, sessionId: SessionId): string | null {
  const value = readSessionProjectionValues(snapshot, sessionId)?.agentPreset
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 读一个会话的当前角色（上游 agentPreset 投影；无/空/非字符串 ⇒ null）。
 * 标记与 C 段窗口标题共用。
 */
export function readPresetOf(source: SnapshotLike<RoleBadgeSourceFace>, sessionId: SessionId): string | null {
  return readPresetFromSnapshot(source.getSnapshot(), sessionId)
}

/** 会话行的显示标题（客户端列表行带 title/displayTitle；防御性双读）。 */
export function sessionTitleOf(session: unknown): string | undefined {
  const s = session as { title?: unknown; displayTitle?: unknown }
  for (const value of [s.displayTitle, s.title]) {
    if (typeof value === 'string' && value !== '') return value
  }
  return undefined
}

function readLeadingStateKey(source: SnapshotLike<RoleBadgeSourceFace>, sessionId: SessionId): string {
  const snapshot = source.getSnapshot()
  const values = readSessionProjectionValues(snapshot, sessionId)
  const preset = readPresetFromSnapshot(snapshot, sessionId)
  if (preset === null) return ''
  const stage: CompanySessionStage = deriveCompanySessionStage(values)
  return `${preset}:${stage}`
}

/**
 * 侧栏行首 16px 格的静默常态信号（2026-12-04 管理者减重）：
 * - 普通 CEO 对话返回 null（留白，告别满屏 [C]）；
 * - 非 CEO 职能单聊保留 12px 角色色标（F/O/M/E/S）；
 * - 正式推进中 / 已出成品显示 12px 组织进展微标；待拍板与运行中由上游原生 SessionStatusDots 优先接管。
 */
export function RoleBadge({ sessionId, roleSource, t }: RoleBadgeProps) {
  // subscribe 必须跨渲染稳定（每次 bind 会生成新引用 ⇒ 每渲染重订阅）。
  const subscribe = useMemo(() => roleSource.subscribe.bind(roleSource), [roleSource])
  // getServerSnapshot 同 getSnapshot：返回原始 string 以满足 useSyncExternalStore Object.is 稳定快照约束。
  const getStateKey = useCallback(() => readLeadingStateKey(roleSource, sessionId), [roleSource, sessionId])
  const stateKey = useSyncExternalStore(subscribe, getStateKey, getStateKey)
  if (stateKey === '') return null
  const sep = stateKey.indexOf(':')
  const preset = sep === -1 ? stateKey : stateKey.slice(0, sep)
  const stage = (sep === -1 ? 'normal' : stateKey.slice(sep + 1)) as CompanySessionStage
  const mark = ROLE_MARK[preset]
  if (mark === undefined) return null

  // 普通 CEO 纯对话留白；推进/成品阶段亮组织信号（含 role="img" 供读屏识别）。
  if (preset === 'ceo') {
    if (stage === 'delivered') {
      const label = t('sessionStage.delivered')
      return (
        <span
          className={cx(s['wk-role-badge'], s['wk-session-signal'])}
          data-company-signal="delivered"
          role="img"
          aria-label={label}
          title={label}
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="5.2" stroke="currentColor" strokeWidth="1.35" />
            <path d="M4.7 7.1l1.6 1.6 3.1-3.2" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )
    }
    if (stage === 'initiative') {
      const label = t('sessionStage.initiative')
      return (
        <span
          className={cx(s['wk-role-badge'], s['wk-session-signal'])}
          data-company-signal="initiative"
          role="img"
          aria-label={label}
          title={label}
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <rect x="2.2" y="2.2" width="9.6" height="9.6" rx="2.6" stroke="currentColor" strokeWidth="1.35" />
            <circle cx="7" cy="7" r="2" fill="currentColor" />
          </svg>
        </span>
      )
    }
    return null
  }

  // 非 CEO 职能单聊在所有阶段均保留角色身份，推进/成品阶段附加阶段属性与合并无障碍名（BUG-440 / BUG-445）。
  const roleLabel = roleText(preset, 'label', t, ROLE_SHORT[preset] ?? preset)
  const signalAttr = stage === 'normal' ? {} : { 'data-company-signal': stage }
  const combinedLabel = stage === 'normal'
    ? roleLabel
    : `${roleLabel} · ${t(stage === 'delivered' ? 'sessionStage.delivered' : 'sessionStage.initiative')}`

  return (
    <span
      className={cx(s['wk-role-badge'])}
      data-wk-role={preset}
      {...signalAttr}
      role="img"
      aria-label={combinedLabel}
      title={combinedLabel}
    >
      {mark}
    </span>
  )
}

/** 高管药丸内部色标 + 短名标签（HQ 培养台与原位立规矩浮层共用）。 */
export function RolePillContent({ roleId, t }: { readonly roleId: RoleId; readonly t: CompanyT }) {
  const shortLabel = roleText(roleId, 'short', t)
  return (
    <span className={cx(s['wk-hq-role-pill'])}>
      <span className={cx(s['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{ROLE_MARK[roleId]}</span>
      <span>{shortLabel}</span>
    </span>
  )
}
