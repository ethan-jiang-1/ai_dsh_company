/**
 * 培养面板的状态/动作缝（2026-10-28 R4-E4 自 `CultivationBoard` 483 行的组件体抽出）。
 *
 * 组件只负责“把状态排成四块可见面”；状态机、双击护栏、动作回执、列表折叠、时间标签都在这里。
 * 测试仍从组件外向里断言；本 hook 不 import React 组件（只借 `Button` 渲染折叠控件）。
 */
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CULTIVATION_ROLES,
  recordInbox,
  recordStampOf,
  timeParts,
  type CultivationRecord,
} from '../../lib/cultivation/cultivation.ts'
import {
  cultivationCopyFor,
  cultivationTimeLabel,
  rejectLine,
  renderThrown,
  resolveDraftProblem,
  type ActionOutcome,
  type CultivationActions,
  type CultivationLanguage,
  type DraftProblem,
  type DraftResult,
} from '../contract/cultivation-actions.ts'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import { cx } from '../contract/cx.ts'
import s from './cultivation.module.css'

/** 正文折叠阈值：超过这么多行就先只展前几行（长正文不该把别的待办顶走）。 */
export const BODY_PREVIEW_LINES = 4

/** 三个列表的默认可见条数（超过就给「显示全部（共 N 条）」）。 */
const LIST_CAPS = { inbox: 10, mine: 5, adopted: 5 } as const

/** 状态 hook 所需的最小 props（组件把完整 props 传进来即可，结构相容）。 */
export interface CultivationBoardStateProps {
  readonly viewerRole: string | null
  readonly viewerLabel: string | null
  readonly currentSessionId?: string | undefined
  readonly workspaceLabel?: string | null | undefined
  readonly recordsProblem?: import('../contract/cultivation-data.ts').CultivationReadProblem | null | undefined
  readonly records: readonly CultivationRecord[] | null
  readonly brokenRecords?: readonly string[] | undefined
  readonly unexpandedRecords?: number | undefined
  readonly actions?: CultivationActions | undefined
  readonly openContext?: (
    (context: CultivationContext) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  ) | undefined
  readonly onRefresh?: (() => void) | undefined
  readonly language: CultivationLanguage
  readonly actionRole?: string | undefined
}

export type CultivationBoardState = ReturnType<typeof useCultivationBoard>

/** 培养面板的全部可变状态与动作。 */
export function useCultivationBoard(props: CultivationBoardStateProps) {
  const lang = props.language
  const copy = cultivationCopyFor(lang)
  // 会话 preset 不在五角色名册（Standard / PTC / 自建 mode）⇒ 与“未选角色”同处理：
  // 否则面板会把它当成一个角色（实测显示“我的分身：ptc”、还开创作入口——提了也会被 host 拒）。
  const viewer = props.viewerRole !== null && (CULTIVATION_ROLES as readonly string[]).includes(props.viewerRole)
    ? props.viewerRole
    : null
  const actions = props.actions
  const inbox = recordInbox(props.records ?? [], viewer ?? '')
  /** 正在执行的记录 id 集合（飞行中禁按钮，按记录判，不误伤并发）。 */
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set())
  /** 每条记录的回执/失败原话（key = 记录 id；不吞失败原因）。 */
  const [outcomes, setOutcomes] = useState<Readonly<Record<string, ActionOutcome>>>({})
  /** 正在写理由的记录 id。 */
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  /** 每条记录背景卡的展开状态（每个记录独立）。 */
  const [expandedContexts, setExpandedContexts] = useState<Readonly<Record<string, boolean>>>({})
  /** 背景原文打开中的记录 id / 失败原话。 */
  const [openingContextIds, setOpeningContextIds] = useState<ReadonlySet<string>>(() => new Set())
  const [contextOutcomes, setContextOutcomes] = useState<Readonly<Record<string, string>>>({})

  const openContextOf = async (recordId: string, context: CultivationContext): Promise<void> => {
    if (props.openContext === undefined) return
    const runGen = scopeGenRef.current
    setOpeningContextIds(previous => new Set(previous).add(recordId))
    setContextOutcomes(previous => ({ ...previous, [recordId]: '' }))
    let result: { readonly ok: true } | { readonly ok: false; readonly problem: string }
    try {
      result = await props.openContext(context)
    } catch (error) {
      result = { ok: false, problem: copy.unexpected(renderThrown(error, lang)) }
    } finally {
      if (scopeGenRef.current === runGen) {
        setOpeningContextIds((previous) => {
          const next = new Set(previous)
          next.delete(recordId)
          return next
        })
      }
    }
    if (scopeGenRef.current !== runGen) return
    if (!result.ok) setContextOutcomes(previous => ({ ...previous, [recordId]: result.problem }))
  }
  const openingContextId = openingContextIds.values().next().value ?? null
  const [reason, setReason] = useState('')
  const [reasonProblem, setReasonProblem] = useState<DraftProblem | null>(null)
  /** 正在确认撤回的方法 slug 与记录 id（按 id 精确锁定，避免重采纳同名 slug 命中旧已撤回记录）。 */
  const [revokingSlug, setRevokingSlug] = useState<string | null>(null)
  const [revokingRecordId, setRevokingRecordId] = useState<string | null>(null)
  /** 刚创作提交、待高亮的记录 id。 */
  const [highlightId, setHighlightId] = useState<string | null>(null)
  /** 哪些列表被展开（默认按 {@link LIST_CAPS} 截断）。 */
  const [expandedLists, setExpandedLists] = useState<Readonly<Record<string, boolean>>>({})
  /** 哪些记录的长正文被展开（默认折叠前 {@link BODY_PREVIEW_LINES} 行）。 */
  const [expandedBodies, setExpandedBodies] = useState<Readonly<Record<string, boolean>>>({})
  const inFlight = useRef<Set<string>>(new Set())
  // BUG-1070：渲染期同步自增单调 scopeGenRef 与独立字段比较，消除批量 A→B→A 竞态与冒号碰撞。
  const scopeGenRef = useRef(0)
  const lastScopeRef = useRef<{ readonly sessionId: string | undefined; readonly viewer: string | null }>({
    sessionId: props.currentSessionId,
    viewer,
  })
  const lastResetGenRef = useRef(0)
  if (lastScopeRef.current.sessionId !== props.currentSessionId || lastScopeRef.current.viewer !== viewer) {
    lastScopeRef.current = { sessionId: props.currentSessionId, viewer }
    scopeGenRef.current += 1
    inFlight.current.clear()
  }
  const currentScopeGen = scopeGenRef.current
  useEffect(() => {
    if (lastResetGenRef.current === currentScopeGen) return
    lastResetGenRef.current = currentScopeGen
    setRejectingId(null)
    setReason('')
    setReasonProblem(null)
    setRevokingSlug(null)
    setRevokingRecordId(null)
    setOutcomes({})
    setContextOutcomes({})
    setOpeningContextIds(new Set())
    setHighlightId(null)
    setPendingIds(new Set())
  }, [currentScopeGen])
  /** 时间标签的锚点：挂载时取一次（轮询重渲染不跳动；跨小时误差可接受，30s 轮询会带新 now）。 */
  const now = Date.now()
  /** 列表折叠：默认只给最近的 `LIST_CAPS[key]` 条，超出部分用「显示全部（共 N 条）」打开。 */
  const capList = <T,>(key: keyof typeof LIST_CAPS, list: readonly T[]): readonly T[] =>
    expandedLists[key] === true ? list : list.slice(0, LIST_CAPS[key])
  /**
   * 折叠控件的渲染（**没有真的隐藏任何行就不给**，BUG-307）。
   * 多列表共用一键时（如「我提交的」两个子列表各折 5 条），`hidden` 必须由调用方算
   * 「两个子列表实际隐藏数之和」——按总数判断会出现「8 条全显示还挂显示全部」。
   * @param key - 折叠档位（`LIST_CAPS` 的键）。
   * @param total - 展开后的总条数（控件文案用）。
   * @param hidden - 收起时被隐藏的条数（缺省 = 总数 − 上限）。
   */
  const capControl = (key: keyof typeof LIST_CAPS, total: number, hidden: number = Math.max(0, total - LIST_CAPS[key])): ReactNode =>
    hidden <= 0
      ? null
      : (
        <div className={cx(s['wk-cultivation-actions'])}>
          <Button size="sm" onClick={() => { setExpandedLists(previous => ({ ...previous, [key]: previous[key] !== true })) }}>
            {expandedLists[key] === true ? copy.listShowLess : copy.listShowAll(total)}
          </Button>
        </div>
      )
  /** 记录的时间标签（id 形状不符给 null——不猜）；渲染走当前语言（BUG-302）。 */
  const stampOf = (id: string): string | null => {
    const at = recordStampOf(id)
    return at === null ? null : cultivationTimeLabel(timeParts(at, now), lang)
  }

  const run = async (key: string, draftOrLine: string | DraftResult, after?: () => void): Promise<void> => {
    if (actions === undefined) return
    // BUG-1165：构造器返回 DraftResult 失败（脏 id 等）→ 可见失败，不发命令、不抛。
    if (typeof draftOrLine !== 'string' && !draftOrLine.ok) {
      setOutcomes(previous => ({ ...previous, [key]: { ok: false, text: resolveDraftProblem(draftOrLine.problem, lang) } }))
      return
    }
    const line = typeof draftOrLine === 'string' ? draftOrLine : draftOrLine.line
    // 双击护栏：同一 tick 的两次点击会发两条命令。
    if (inFlight.current.has(key)) return
    const runGen = scopeGenRef.current
    inFlight.current.add(key)
    setPendingIds(previous => new Set(previous).add(key))
    setReasonProblem(null)
    let result: ActionOutcome
    try {
      result = await actions.run(line)
    } catch (error) {
      // 契约上 `run` 永不抛；真抛了也必须把 pending 收回来，否则按钮永久停在「处理中…」。
      result = { ok: false, text: copy.unexpected(renderThrown(error, lang)) }
    } finally {
      // BUG-1012 / BUG-1070：仅在仍处于同一代际时清理 inFlight 与 pendingIds，防旧 RPC 晚到解除新锁。
      if (scopeGenRef.current === runGen) {
        inFlight.current.delete(key)
        setPendingIds((previous) => {
          const next = new Set(previous)
          next.delete(key)
          return next
        })
      }
    }
    // 动作飞行期间若已切会话或视角，不再把旧作用域回执/回调写进新面板状态。
    if (scopeGenRef.current !== runGen) return
    setOutcomes(previous => ({ ...previous, [key]: result }))
    if (result.ok) {
      after?.()
      props.onRefresh?.()
    }
  }

  const confirmReject = async (id: string): Promise<void> => {
    const draft = rejectLine(id, reason, lang, props.actionRole)
    if (!draft.ok) {
      setReasonProblem(draft.problem)
      return
    }
    await run(id, draft.line, () => { setRejectingId(null); setReason('') })
  }

  const outcomeOf = (id: string): ActionOutcome | undefined => outcomes[id]

  return {
    viewer,
    actionRole: props.actionRole,
    actions,
    inbox,
    pendingIds,
    outcomes,
    rejectingId,
    expandedContexts,
    openingContextId,
    openingContextIds,
    contextOutcomes,
    reason,
    reasonProblem,
    revokingSlug,
    revokingRecordId,
    highlightId,
    expandedLists,
    expandedBodies,
    now,
    openContextOf,
    openContext: props.openContext,
    openContextAvailable: props.openContext !== undefined,
    brokenRecords: props.brokenRecords,
    unexpandedRecords: props.unexpandedRecords,
    records: props.records,
    workspaceLabel: props.workspaceLabel ?? null,
    recordsProblem: props.recordsProblem ?? null,
    setRejectingId,
    setExpandedContexts,
    setReason,
    setReasonProblem,
    setRevokingSlug,
    setRevokingRecordId,
    setHighlightId,
    setExpandedBodies,
    capList,
    capControl,
    stampOf,
    run,
    confirmReject,
    outcomeOf,
  }
}
