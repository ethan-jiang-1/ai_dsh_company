/**
 * 公司页签标题组件（RFC = notes/proposed/2026-09-27-ux-tab-icons）。
 *
 * 注册面 = keyed 槽 `sidebar.right.pane.tab.title`（vendor 契约 slots.ts:73，注册可选、
 * fallback = 注册时捕获的标题文本）。**一处注册两处生效**：页签条 chip（titlesFor → TabSlot）
 * 与浮窗头（FloatLayer 的 FloatHeader 同一 renderer）都渲染这里的输出。
 *
 * 设计口诀：**琥珀喊你（要人/烧量），蓝在干活（总览/工作台），紫管机制（结构/账），绿是人心（在场/成长）。**
 * 色 = 方向（四色族 × 主/次两档），icon = 面板身份（独特 glyph）；只给 icon 上色
 * （tone 类挂 span、glyph 吃 currentColor），标题文字保持平台默认前景。
 * 颜色一律平台静态色相族令牌（--dsw-static-*，跨浅/深主题稳定的识别色；alias 墨色层在
 * 暗色下退化为墨/白，不可作识别色——RFC §色令牌）。
 */
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole, type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { isEmbeddedWorkshopSession } from './workshop-sessions.ts'
import { tabCopyFor, type FaceKey } from './tab-copy.ts'
import type { CompanyT } from '../locales.ts'
import { cx } from './cx.ts'
import s from './tab-icons.module.css'

/** 平台 icon 组件的标准形状（照 ui-primitives 的 IconProps：size + className）。
 *  显式 `| undefined`：本仓 max-strict（exactOptionalPropertyTypes）下可选 prop 需明示可传 undefined。 */
interface GlyphProps {
  readonly size?: number | undefined
  readonly className?: string | undefined
}

/** 通用线稿骨架：16×16 视窗、1.5px 圆角描边、currentColor。 */
function Glyph({ size = 16, className, children }: GlyphProps & { readonly children: ReactNode }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      {children}
    </svg>
  )
}


/** 策略：三条滑杆（机制方向·与结构同色族）。 */
function SlidersGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M2.75 4.5h10.5M2.75 8h10.5M2.75 11.5h10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="4.5" r="1.4" fill="currentColor" />
      <circle cx="10" cy="8" r="1.4" fill="currentColor" />
      <circle cx="5.25" cy="11.5" r="1.4" fill="currentColor" />
    </Glyph>
  )
}

/** 待办（原「需要你」）：铃铛（注意方向·主档）。 */
function BellGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M8 2.75C6.06 2.75 4.4 4.4 4.4 6.35c0 2.75-.9 3.7-1.5 4.4h10.2c-.6-.7-1.5-1.65-1.5-4.4C11.6 4.4 9.94 2.75 8 2.75Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6.9 12.5a1.1 1.1 0 0 0 2.2 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Glyph>
  )
}

/** 用量：半圆仪表 + 指针（注意方向·次档）。 */
function GaugeGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M3 11.5a5 5 0 0 1 10 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 11.5 10.7 8.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11.5" r="0.85" stroke="currentColor" strokeWidth="1.5" />
    </Glyph>
  )
}

/** 看板：2×2 圆角四格（执行方向·总览主档）。 */
function GridGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <rect x="2.75" y="2.75" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="8.75" y="2.75" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="2.75" y="8.75" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="8.75" y="8.75" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
    </Glyph>
  )
}

/** 任务板：三列不等高看板条（执行方向·工作台次档）。 */
function KanbanGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <rect x="2.75" y="2.75" width="3.2" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="6.4" y="2.75" width="3.2" height="7.2" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="10.05" y="2.75" width="3.2" height="8.8" rx="1" stroke="currentColor" strokeWidth="1.5" />
    </Glyph>
  )
}

/** 依赖图：一源两汇节点连线（机制方向·结构主档）。 */
function DagGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <circle cx="4.2" cy="8" r="1.7" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="4.6" r="1.7" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="11.4" r="1.7" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.75 7.25 10.45 5.3M5.75 8.75l4.7 1.95" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Glyph>
  )
}

/** 台账：开页账本（中缝 + 行线；机制方向·账本次档）。 */
function LedgerGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M8 4.1C6.9 3.15 5.2 2.7 2.9 2.85v8.9c2.3-.15 4 .3 5.1 1.25 1.1-.95 2.8-1.4 5.1-1.25v-8.9C10.8 2.7 9.1 3.15 8 4.1Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 4.1v8.9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4.6 5.4l1.9.25M4.6 7.3l1.9.25M9.5 5.65l1.9-.25M9.5 7.55l1.9-.25" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </Glyph>
  )
}

/** 成品：带盖的产出箱（机制方向·账本次档；与台账的账本一眼区分）。 */
function CatalogGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M2.9 5.3 8 3l5.1 2.3v5.4L8 13 2.9 10.7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M2.9 5.3 8 7.6l5.1-2.3M8 7.6V13" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M5.2 4.2 10.3 6.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </Glyph>
  )
}

/** 在场：双人（前全后半；人方向·在线主档）。 */
function PeopleGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <circle cx="6.2" cy="5.4" r="1.9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.1 12.9c.45-2.4 1.6-3.6 3.1-3.6s2.65 1.2 3.1 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="11" cy="6.2" r="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M13.6 12.6c-.35-1.7-1.35-2.6-2.9-2.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </Glyph>
  )
}

/** 培养：幼苗（茎 + 两叶；人方向·成长次档）。 */
function SproutGlyph({ size, className }: GlyphProps): ReactNode {
  return (
    <Glyph size={size} className={className}>
      <path d="M8 13.4V7.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 7.8C8 5.3 6.3 3.9 3.9 3.9c0 2.5 1.7 3.9 4.1 3.9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 7.8c0-1.9 1.4-3.3 3.6-3.3 0 2.2-1.5 3.3-3.6 3.3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </Glyph>
  )
}

const TONE_CLASS: Readonly<Record<string, string | undefined>> = {
  attention: s['wk-tone-attention'],
  burn: s['wk-tone-burn'],
  overview: s['wk-tone-overview'],
  work: s['wk-tone-work'],
  structure: s['wk-tone-structure'],
  archive: s['wk-tone-archive'],
  people: s['wk-tone-people'],
  growth: s['wk-tone-growth'],
}

/** 标题组件共用骨架：icon + 文字 + 原生 title 悬浮提示（页签 chip / 浮窗头），inline-flex（不破坏 TabTitle 的裁切量测）。 */
function TabTitle({ tone, glyph: GlyphComponent, label, tooltip }: {
  readonly tone: string
  readonly glyph: (props: GlyphProps) => ReactNode
  readonly label: string
  readonly tooltip: string
}): ReactNode {
  return (
    <span className={cx(s['wk-tab-title'])} title={tooltip}>
      <span className={cx(s['wk-tab-icon'], TONE_CLASS[tone])} aria-hidden="true">
        <GlyphComponent size={13} />
      </span>
      <span>{label}</span>
    </span>
  )
}

/* guide 页条目 icon（右栏 Start 页那排胶囊；GuideBody 以 <Icon size={22|26}> 调用，
   不填 icon 它画出厂立方体占位）。包 tone span = 与页签 chip / 浮窗头同一 icon 同一色。 */

/** guide 条目 icon 骨架：tone 色包装 + glyph，透传 size/className（IconProps 形状）。 */
function guideIcon(tone: string, GlyphComponent: (props: GlyphProps) => ReactNode): (props: GlyphProps) => ReactNode {
  return function GuideIcon({ size = 22, className }: GlyphProps): ReactNode {
    return (
      <span className={cx(s['wk-tab-title'], TONE_CLASS[tone], className)}>
        <GlyphComponent size={size} />
      </span>
    )
  }
}

/* ── guide 条目胶囊（Start 页；用户令 2026-09-27：挂 hover tooltip）──────────────────
   背景：vendor guide 只在条目 ≤4 时显示描述（MAX_DESCRIBED_ENTRIES=4），我们 9 条
   全被折叠成纯标题 ⇒ 走 keyed 槽 sidebar.right.tab.guide.entry 接管胶囊，挂 vendor
   Tooltip；点击 = openTab（与 vendor EntryBox 同语义，kind 由槽 owner props 给）。 */

interface GuideTabInfoHookLike {
  (): {
    readonly tab?: {
      readonly actions?: {
        readonly openTab?: (kind: string, options?: { readonly replaceTab?: boolean }) => void
        readonly close?: () => void
      }
    }
  }
}

interface GuideEntrySessionsHookLike {
  <S>(selector: (state: DelegationSessionStoreLike) => S): S
}

/** guide 条目胶囊 props：槽 owner 面（entryId/kind/title/description + sessionId/useSessions + useTabInfo）+ 注册处注入的 openTab。 */
interface GuideEntryProps {
  readonly entryId?: string | undefined
  readonly kind: string
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly sessionId?: string | undefined
  readonly useSessions?: GuideEntrySessionsHookLike | undefined
  readonly useTabInfo?: GuideTabInfoHookLike | undefined
  readonly openTab?: ((kind: string) => void) | undefined
}

const NOOP_GUIDE_SESSIONS: GuideEntrySessionsHookLike = selector => selector({})

function GuideEntryButton({ tone, glyph: GlyphComponent, label, description, tooltip, onSelect }: {
  readonly tone: string
  readonly glyph: (props: GlyphProps) => ReactNode
  readonly label: string
  readonly description?: string | undefined
  readonly tooltip: string
  readonly onSelect: () => void
}): ReactNode {
  return (
    <Tooltip label={tooltip} side="bottom" delayMs={250}>
      <button type="button" className={cx(s['wk-guide-entry'])} onClick={onSelect}>
        <span className={cx(s['wk-guide-entry-icon'], s['wk-tab-title'], TONE_CLASS[tone])}>
          <GlyphComponent size={20} />
        </span>
        <span className={cx(s['wk-guide-entry-text'])}>
          <span className={cx(s['wk-guide-entry-label'])}>{label}</span>
          {description !== undefined && description !== '' ? (
            <span className={cx(s['wk-guide-entry-desc'])}>{description}</span>
          ) : null}
        </span>
      </button>
    </Tooltip>
  )
}

type TabActionsCarrier = {
  readonly tab?: {
    readonly actions?: {
      readonly openTab?: (kind: string, options?: { readonly replaceTab?: boolean }) => void
      readonly close?: () => void
    }
  }
} | undefined

function tabActionsOf(info: TabActionsCarrier): {
  readonly openTab: ((kind: string, options?: { readonly replaceTab?: boolean }) => void) | undefined
  readonly close: (() => void) | undefined
} {
  const actions = info?.tab?.actions
  if (actions === undefined) return { openTab: undefined, close: undefined }
  return {
    openTab: typeof actions.openTab === 'function'
      ? (kind: string, options?: { readonly replaceTab?: boolean }) => { actions.openTab?.(kind, options) }
      : undefined,
    close: typeof actions.close === 'function'
      ? () => { actions.close?.() }
      : undefined,
  }
}

function GuideEntryWithTabInfo({ useTabInfo, kind, fallbackOpenTab, tone, glyph, label, description, tooltip }: {
  readonly useTabInfo: GuideTabInfoHookLike
  readonly kind: string
  readonly fallbackOpenTab?: ((kind: string) => void) | undefined
  readonly tone: string
  readonly glyph: (props: GlyphProps) => ReactNode
  readonly label: string
  readonly description?: string | undefined
  readonly tooltip: string
}): ReactNode {
  const info = useTabInfo()
  const { openTab: paneOpenTab, close: paneCloseTab } = tabActionsOf(info)
  const onSelect = (): void => {
    if (paneOpenTab !== undefined) {
      paneOpenTab(kind, { replaceTab: true })
      // BUG-605：对齐 DSH 0.2.2 GuideBody.tsx:139-140 —— 当目标页签已在窗格内打开时，
      // replaceTab: true 只揭示已有页签而不自动销毁 Guide，必须显式调用 close() 防僵尸指南标签。
      paneCloseTab?.()
      return
    }
    fallbackOpenTab?.(kind)
  }
  return (
    <GuideEntryButton
      tone={tone}
      glyph={glyph}
      label={label}
      description={description}
      tooltip={tooltip}
      onSelect={onSelect}
    />
  )
}

/** guide 条目胶囊骨架：优先通过宿主 `useTabInfo` 在原窗格替换打开，遵循紧凑模式描述折叠；非公司 standard 会话隐藏不泄漏（BUG-605）。 */
function GuideEntry({ tone, glyph, label, description, tooltip, kind, sessionId, useSessions, useTabInfo, openTab }: GuideEntryProps & {
  readonly tone: string
  readonly glyph: (props: GlyphProps) => ReactNode
  readonly label: string
  readonly description?: string | undefined
  readonly tooltip: string
}): ReactNode {
  const sessionsHook = typeof useSessions === 'function' ? useSessions : NOOP_GUIDE_SESSIONS
  const preset = sessionsHook(state => (sessionId === undefined ? undefined : resolveSessionDisplayRole(sessionId, state)))
  const isNonCompany = sessionId !== undefined
    && (isEmbeddedWorkshopSession(sessionId as SessionId) || (typeof preset === 'string' && preset !== '' && !isRoleId(preset)))
  if (isNonCompany) {
    return <span data-company-guide-entry-hidden={kind} hidden />
  }
  if (useTabInfo !== undefined) {
    return (
      <GuideEntryWithTabInfo
        useTabInfo={useTabInfo}
        kind={kind}
        fallbackOpenTab={openTab}
        tone={tone}
        glyph={glyph}
        label={label}
        description={description}
        tooltip={tooltip}
      />
    )
  }
  return (
    <GuideEntryButton
      tone={tone}
      glyph={glyph}
      label={label}
      description={description}
      tooltip={tooltip}
      onSelect={() => { openTab?.(kind) }}
    />
  )
}

/* ── 页签身份：一行 = 一个页签（label / tone / tooltip / glyph 唯一家）──────────────
   2026-10-23（架构评审候选 3）：此前同一份 label/tooltip/tone/glyph 在标题、guide icon、
   guide 胶囊三种渲染里各写一遍（9×3 处），改一个字的提示要动三处。现在三种渲染都从这一行派生；
   新增页签 = 加一行 + 在注册处加一条 body。 */

interface TabFace {
  readonly tone: string
  readonly glyph: (props: GlyphProps) => ReactNode
}

const FACES = {
  ops: { tone: 'overview', glyph: GridGlyph },
  team: { tone: 'attention', glyph: PeopleGlyph },
  archive: { tone: 'archive', glyph: CatalogGlyph },
  attention: { tone: 'attention', glyph: BellGlyph },
  board: { tone: 'overview', glyph: GridGlyph },
  dag: { tone: 'structure', glyph: DagGlyph },
  presence: { tone: 'people', glyph: PeopleGlyph },
  budget: { tone: 'burn', glyph: GaugeGlyph },
  tasks: { tone: 'work', glyph: KanbanGlyph },
  cultivation: { tone: 'growth', glyph: SproutGlyph },
  ledger: { tone: 'archive', glyph: LedgerGlyph },
  catalog: { tone: 'archive', glyph: CatalogGlyph },
  strategy: { tone: 'structure', glyph: SlidersGlyph },
} as const satisfies Record<FaceKey, TabFace>

/** 页签键（注册处按它取身份与三种渲染）。 */
export type { FaceKey }

const titleOf = (face: TabFace, key: FaceKey) => function TabFaceTitle({ t }: { readonly t: CompanyT }): ReactNode {
  const copy = tabCopyFor(key, t)
  return <TabTitle tone={face.tone} glyph={face.glyph} label={copy.label} tooltip={copy.tooltip} />
}
const entryOf = (face: TabFace, key: FaceKey) =>
  function TabFaceEntry({ t, ...props }: GuideEntryProps & { readonly t: CompanyT }): ReactNode {
    const copy = tabCopyFor(key, t)
    // 当宿主 GuideBody 传 `entryId` 且条目 > 4 主动省略 `description` 时保持省略，不覆盖为回退描述（BUG-460）。
    const description = props.entryId === undefined ? (props.description ?? copy.description) : props.description
    return <GuideEntry {...props} tone={face.tone} glyph={face.glyph} label={copy.label} description={description} tooltip={copy.tooltip} />
  }
const iconOf = (face: TabFace) => guideIcon(face.tone, face.glyph)

interface TabFaceComponents extends TabFace {
  readonly Title: (props: { readonly t: CompanyT }) => ReactNode
  readonly Entry: (props: GuideEntryProps & { readonly t: CompanyT }) => ReactNode
  readonly Icon: (props: GlyphProps) => ReactNode
}

/** 九行身份 → 三种渲染组件（每行只建一次，对象恒等，测试可直接断言同一批对象）。 */
export const TAB_IDENTITY = Object.fromEntries(
  (Object.keys(FACES) as FaceKey[]).map((key) => {
    const face = FACES[key]
    return [key, { ...face, Title: titleOf(face, key), Entry: entryOf(face, key), Icon: iconOf(face) }]
  }),
) as Record<FaceKey, TabFaceComponents>

export const OpsTabTitle = TAB_IDENTITY.ops.Title
export const TeamTabTitle = TAB_IDENTITY.team.Title
export const ArchiveTabTitle = TAB_IDENTITY.archive.Title
export const AttentionTabTitle = TAB_IDENTITY.attention.Title
export const BudgetTabTitle = TAB_IDENTITY.budget.Title
export const BoardTabTitle = TAB_IDENTITY.board.Title
export const TasksTabTitle = TAB_IDENTITY.tasks.Title
export const DagTabTitle = TAB_IDENTITY.dag.Title
export const LedgerTabTitle = TAB_IDENTITY.ledger.Title
export const CatalogTabTitle = TAB_IDENTITY.catalog.Title
export const PresenceTabTitle = TAB_IDENTITY.presence.Title
export const CultivationTabTitle = TAB_IDENTITY.cultivation.Title
export const StrategyTabTitle = TAB_IDENTITY.strategy.Title

export const OpsGuideEntry = TAB_IDENTITY.ops.Entry
export const TeamGuideEntry = TAB_IDENTITY.team.Entry
export const ArchiveGuideEntry = TAB_IDENTITY.archive.Entry
export const AttentionGuideEntry = TAB_IDENTITY.attention.Entry
export const BoardGuideEntry = TAB_IDENTITY.board.Entry
export const DagGuideEntry = TAB_IDENTITY.dag.Entry
export const PresenceGuideEntry = TAB_IDENTITY.presence.Entry
export const BudgetGuideEntry = TAB_IDENTITY.budget.Entry
export const TasksGuideEntry = TAB_IDENTITY.tasks.Entry
export const CultivationGuideEntry = TAB_IDENTITY.cultivation.Entry
export const LedgerGuideEntry = TAB_IDENTITY.ledger.Entry
export const CatalogGuideEntry = TAB_IDENTITY.catalog.Entry
export const StrategyGuideEntry = TAB_IDENTITY.strategy.Entry

export const OpsGuideIcon = TAB_IDENTITY.ops.Icon
export const TeamGuideIcon = TAB_IDENTITY.team.Icon
export const ArchiveGuideIcon = TAB_IDENTITY.archive.Icon
export const AttentionGuideIcon = TAB_IDENTITY.attention.Icon
export const BoardGuideIcon = TAB_IDENTITY.board.Icon
export const DagGuideIcon = TAB_IDENTITY.dag.Icon
export const PresenceGuideIcon = TAB_IDENTITY.presence.Icon
export const BudgetGuideIcon = TAB_IDENTITY.budget.Icon
export const TasksGuideIcon = TAB_IDENTITY.tasks.Icon
export const CultivationGuideIcon = TAB_IDENTITY.cultivation.Icon
export const LedgerGuideIcon = TAB_IDENTITY.ledger.Icon
export const CatalogGuideIcon = TAB_IDENTITY.catalog.Icon
export const StrategyGuideIcon = TAB_IDENTITY.strategy.Icon
