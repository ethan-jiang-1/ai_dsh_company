/**
 * 背景选择面板（RFC 存档 notes/archived/feature/2026-10-23-cultivation-context.md）。
 *
 * 形态 = 内联面板（不是 modal）：本次会话 / 最近会话 / 最近成品三组 + 客户端搜索；
 * 键盘 ↑/↓/Enter/Escape；焦点回到触发点。数据源经 `CultivationContextSources` 注入
 * （会话只读本地快照、成品复用成品页签 parser、预览读只取 follow 第一帧）。
 */
import { useEffect, useRef, useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { cultivationCopyFor, useCultivationLanguage } from '../contract/cultivation-actions.ts'
import {
  CONTEXT_CANDIDATE_CAP,
  contextSessionLabel,
  type ContextDeliverableRow,
  type ContextSessionRow,
  type CultivationContextSources,
} from '../contract/cultivation-context-data.ts'
import { cx } from '../contract/cx.ts'
import { isImeComposing } from '../contract/ime.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './cultivation.module.css'

export type ContextPickerPick =
  | { readonly kind: 'session'; readonly row: ContextSessionRow }
  | { readonly kind: 'deliverable'; readonly row: ContextDeliverableRow }

export interface CultivationContextPickerProps {
  /** 角色名表达层取用；缺席 = canonical 英文。 */
  readonly roleLabel?: (role: string) => string
  readonly sources: CultivationContextSources
  readonly currentSessionId: string
  readonly targetRole?: string | undefined
  readonly onPick: (pick: ContextPickerPick) => void
  readonly onCancel: () => void
}

const matches = (query: string, ...values: readonly (string | undefined)[]): boolean => {
  const needle = query.trim().toLocaleLowerCase()
  if (needle === '') return true
  return values.some(value => value !== undefined && value.toLocaleLowerCase().includes(needle))
}

/**
 * 选择参考背景。
 * @param props - 见 {@link CultivationContextPickerProps}。
 * @returns 内联面板（含搜索、三组候选、加载/错误/空态）。
 */
export function CultivationContextPicker(props: CultivationContextPickerProps) {
  const roleLabel = props.roleLabel ?? (role => role)
  const [query, setQuery] = useState('')
  const [deliverables, setDeliverables] = useState<readonly ContextDeliverableRow[]>([])
  const [deliverablesSkipped, setDeliverablesSkipped] = useState(0)
  const [deliverablesCapped, setDeliverablesCapped] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const panel = useRef<HTMLDivElement>(null)
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  useEffect(() => {
    if (typeof panel.current?.scrollIntoView === 'function') {
      panel.current.scrollIntoView({ block: 'nearest' })
    }
  }, [])
  const sessionsResult = props.sources.listSessions(props.currentSessionId, props.targetRole)
  // BUG-340：边界字段 capped 必须跟着结果一起消费（会话路径不产 skipped）。
  // BUG-366：未知 cwd 的 ok:false 原因必须露出来，不能折成「没有候选」。
  const { sessions, sessionsCapped, sessionsProblem } = sessionsResult.ok
    ? { sessions: sessionsResult.value, sessionsCapped: sessionsResult.capped ?? 0, sessionsProblem: null as string | null }
    : { sessions: [], sessionsCapped: 0, sessionsProblem: sessionsResult.problem }

  useEffect(() => {
    const controller = new AbortController()
    let live = true
    // BUG-1101：切盘立即清空上一工作区成品列表并进入加载态，且 { ok: false } 分支同步清空。
    setLoading(true)
    setProblem(null)
    setDeliverables([])
    setDeliverablesSkipped(0)
    setDeliverablesCapped(0)
    void props.sources.listDeliverables(props.currentSessionId, controller.signal).then((result) => {
      if (!live) return
      setLoading(false)
      if (result.ok) {
        setProblem(null)
        setDeliverables(result.value)
        setDeliverablesSkipped(result.skipped ?? 0)
        setDeliverablesCapped(result.capped ?? 0)
      } else {
        setDeliverables([])
        setDeliverablesSkipped(0)
        setDeliverablesCapped(0)
        setProblem(result.problem)
      }
    }).catch((error: unknown) => {
      if (!live || controller.signal.aborted) return
      setLoading(false)
      setDeliverables([])
      setDeliverablesSkipped(0)
      setDeliverablesCapped(0)
      const reason = error instanceof Error ? error.message : String(error)
      setProblem(CULTIVATION_COPY.contextCatalogReadFailed(reason))
    })
    return () => { live = false; controller.abort() }
  }, [props.sources, props.currentSessionId, lang, CULTIVATION_COPY])

  const current = sessions.find(row => row.current) ?? null
  const recent = sessions.filter(row => !row.current && matches(query, row.title, row.role, contextSessionLabel(row, roleLabel, lang)))
  const currentMatches = current !== null && matches(query, current.title, current.role, contextSessionLabel(current, roleLabel, lang))
  const visibleCurrent = currentMatches ? current : null
  const filteredDeliverables = deliverables.filter(row => matches(query, row.slug, row.result, row.summary))
  const hasAnyCandidates = sessions.length > 0 || deliverables.length > 0
  const hasVisibleCandidates = currentMatches || recent.length > 0 || filteredDeliverables.length > 0
  const searchEmpty = !loading && query.trim() !== '' && hasAnyCandidates && !hasVisibleCandidates
  const trulyEmpty = !loading && !hasAnyCandidates && sessionsProblem === null && problem === null

  const move = (direction: 1 | -1): void => {
    const items = [...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])]
    if (items.length === 0) return
    const active = document.activeElement
    const index = items.findIndex(item => item === active)
    const next = index === -1 ? (direction === 1 ? 0 : items.length - 1) : (index + direction + items.length) % items.length
    items[next]?.focus()
  }

  return (
    <div
      ref={panel}
      className={cx(s['wk-cultivation-context-picker'])}
      role="group"
      aria-label={CULTIVATION_COPY.contextPickTitle}
      onKeyDown={(event) => {
        if (isImeComposing(event)) return
        if (event.key === 'Escape') { event.preventDefault(); props.onCancel(); return }
        const inInput = event.target instanceof HTMLInputElement
        if (event.key === 'ArrowDown') {
          if (inInput) {
            const first = panel.current?.querySelector<HTMLButtonElement>('[role="option"]')
            if (first !== null && first !== undefined) {
              event.preventDefault()
              first.focus()
            }
            return
          }
          event.preventDefault()
          move(1)
          return
        }
        if (event.key === 'ArrowUp') {
          if (inInput) return
          const items = [...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])]
          if (items.length > 0 && document.activeElement === items[0]) {
            event.preventDefault()
            panel.current?.querySelector<HTMLInputElement>('input')?.focus()
            return
          }
          event.preventDefault()
          move(-1)
        }
      }}
    >
      <div className={cx(s['wk-cultivation-context-picker-head'])}>
        <strong>{CULTIVATION_COPY.contextPickTitle}</strong>
        <Input
          value={query}
          placeholder={CULTIVATION_COPY.contextSearchPlaceholder}
          aria-label={CULTIVATION_COPY.contextSearchPlaceholder}
          onChange={(event) => { setQuery(event.target.value) }}
        />
      </div>
      <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-context-privacy'])}>{CULTIVATION_COPY.contextPrivacy}</div>
      {loading && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextLoading}</div>}
      {sessionsProblem !== null && <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{sessionsProblem}</div>}
      {sessionsCapped > 0 && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextSessionsCapped(sessionsCapped, CONTEXT_CANDIDATE_CAP)}</div>}
      {deliverablesCapped > 0 && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextDeliverablesCapped(deliverablesCapped, CONTEXT_CANDIDATE_CAP)}</div>}
      {deliverablesSkipped > 0 && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextCatalogSkipped(deliverablesSkipped)}</div>}
      {problem !== null && <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{problem}</div>}
      <div className={cx(s['wk-cultivation-context-list'])} role="listbox" aria-label={CULTIVATION_COPY.contextPickTitle}>
        {visibleCurrent !== null && (
          <>
            <div className={cx(primitivesCss['wk-meta'])} role="presentation">{CULTIVATION_COPY.contextUseCurrent}</div>
            <button type="button" role="option" aria-selected="false" className={cx(s['wk-cultivation-context-option'])}
              onClick={() => { props.onPick({ kind: 'session', row: visibleCurrent }) }}>
              <span>{contextSessionLabel(visibleCurrent, roleLabel, lang)} · {visibleCurrent.title}</span>
            </button>
          </>
        )}
        {recent.length > 0 && (
          <>
            <div className={cx(primitivesCss['wk-meta'])} role="presentation">{CULTIVATION_COPY.contextSessions}</div>
            {recent.map(row => (
              <button key={row.sessionId} type="button" role="option" aria-selected="false"
                className={cx(s['wk-cultivation-context-option'])}
                onClick={() => { props.onPick({ kind: 'session', row }) }}>
                <span>{row.title}</span>
                <span className={cx(primitivesCss['wk-meta'])}>{contextSessionLabel(row, roleLabel, lang)}</span>
              </button>
            ))}
          </>
        )}
        {filteredDeliverables.length > 0 && (
          <>
            <div className={cx(primitivesCss['wk-meta'])} role="presentation">{CULTIVATION_COPY.contextDeliverables}</div>
            {filteredDeliverables.map(row => (
              <button key={row.path} type="button" role="option" aria-selected="false"
                className={cx(s['wk-cultivation-context-option'])}
                onClick={() => { props.onPick({ kind: 'deliverable', row }) }}>
                <span>{row.slug}</span>
                <span className={cx(primitivesCss['wk-meta'])}>{row.result}{row.kickoff === '' ? '' : ` · ${row.kickoff}`}</span>
              </button>
            ))}
          </>
        )}
      </div>
      {searchEmpty && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextSearchEmpty}</div>}
      {trulyEmpty && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextEmpty}</div>}
      <div className={cx(s['wk-cultivation-actions'])}>
        <Button onClick={props.onCancel}>{CULTIVATION_COPY.cancel}</Button>
      </div>
    </div>
  )
}
