/**
 * 台账页签体（呈现叙事切片一）：动议台账面板——读 `kb/motion-ledger.md` 渲染每场动议的
 * 日期/类型/参与/墙钟/成品/结论。数据面 = `remote.workspaceFiles`（与培养页签同款）。
 * 素材与场景分镜（demo.md 场景 D/E + 快照）已由新动议条目交付；本页签是"公司累计干了什么、
 * 值不值"的常驻答案。
 */
import { LEDGER_READ_LIMIT } from '../data/read-limits.ts'
import type { WorkspaceTextRead } from '../cultivation/cultivation-data.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
// 静态渲染（react-dom/server）没有布局，useLayoutEffect 会打 SSR 警告；浏览器里仍用 layout 版。
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
import type { ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { LEDGER_KIND_CANONICAL, ledgerStats, parseMotionLedger } from '../../lib/accounting/ledger.ts'
import { StateNote } from './company-panels.tsx'
import { PanelFrame, type PanelFrameProps } from './company-tabs.tsx'
import { useLeadCompanySessionPulse, useWorkspaceText } from '../data/workspace-text.ts'
import type { FloatRectLike } from '../ui/float-geometry.ts'
import { zh, type CompanyKey, type CompanyT } from '../locales.ts'

/** 页签体注入面：台账文件读取闭包 + 浮出。 */
export interface LedgerTabInjected {
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  /** 读 `kb/motion-ledger.md` 全文；不可达给 null（面板显示读取失败，不静默）。 */
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  /** 点击动议打开 `dsh-resource://company-motion/...` 动议卷宗（W2）。 */
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  /** 把任意会话（含子代理）归到其 Lead 会话（BUG-622）。 */
  readonly leadOf?: ((sessionId: SessionId) => SessionId) | undefined
}

export type LedgerTabProps = PropsRuntime<'sidebar.right.pane.tab'> & LedgerTabInjected & {
  readonly t: CompanyT
  readonly compact?: boolean | undefined
}

const defaultT = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const template = zh[key]
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT

const LEDGER_KIND_KEYS: Record<'decision' | 'production' | 'diagnostic' | 'qa', CompanyKey> = {
  decision: 'catalog.type.decision',
  production: 'catalog.type.production',
  diagnostic: 'catalog.type.diagnostic',
  qa: 'catalog.type.qa',
}

function ledgerKindLabel(kind: string, t: CompanyT): string {
  const canonical = LEDGER_KIND_CANONICAL[kind]
  return canonical === undefined ? kind : t(LEDGER_KIND_KEYS[canonical])
}

/** 刷新间隔（台账随当轮收敛更新，低频）。 */
const REFRESH_MS = 30_000
/** 首屏即给全文入口的字符数（**只是提示**：真裁没裁由布局量出来，见 `LedgerSummary`）。 */
const FULL_TEXT_HINT = 120


/**
 * 台账摘要的内联加粗：历史行里带 `**…**` 这类记号，直接吐出来在面板上是噪声（呈现层的事，
 * 不动数据）。只认**成对**的 `**…**` → `<strong>`；落单的记号原样保留（宁可难看，不许吞字）。
 * @param text - 摘要原文。
 * @returns 文本与粗体片段交替的节点数组。
 */
export function ledgerInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /\*\*([^*]+)\*\*/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0
    if (at > cursor) parts.push(text.slice(cursor, at))
    parts.push(<strong key={`b${String(at)}`}>{match[1]}</strong>)
    cursor = at + match[0].length
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

/**
 * 台账摘要行：**所有**行都保持两行边界，被裁掉的行给可聚焦的全文/收起入口。
 *
 * 为什么边界按布局量、不按字符数（2026-10-11 真浏览器实测）：同一条 103 字摘要在 390px 栏里
 * 会折成 4 行，而 60 字也可能折 3 行——按字数决定裁不裁时，这些行既不裁也没有入口，行高在
 * 6–9 行间跳（实测 22/29 行如此）。改成「一律两行 + 量出溢出才加入口」后，行高稳定，且
 * **被裁必有入口**（RFC 批 3：clamp 后无全文入口 = 失败）。
 * 量溢出用 `useLayoutEffect`（在浏览器绘制前跑）：首帧就不会闪出「有裁切、没入口」的样子——
 * 60–120 字在窄栏里会被裁，它们不满足字符提示，只靠这一层兜住（`useEffect` 会晚一帧，实测可见闪）。
 * 导出供 keyless 层做静态渲染断言（同 `DelegationCard` 的测试面）。
 * @param props - 摘要文本。
 * @returns 摘要行元素。
 */
export function LedgerSummary({ summary, t = defaultT }: { readonly summary: string; readonly t?: CompanyT }) {
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)
  const textRef = useRef<HTMLSpanElement | null>(null)
  const hinted = summary.length > FULL_TEXT_HINT
  useIsoLayoutEffect(() => {
    const node = textRef.current
    if (node === null || expanded) return
    const measure = (): void => { setClipped(node.scrollHeight > node.clientHeight + 1) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [summary, expanded])
  return (
    <span className={`wk-row-summary${expanded ? ' is-expanded' : ''}`}>
      <span className="wk-row-task" ref={textRef}>{ledgerInline(summary)}</span>
      {(hinted || clipped || expanded) && (
        <Button
          size="sm"
          variant="ghost"
          title={expanded ? t('ledger.collapseTitle') : t('ledger.fullTitle')}
          // WCAG 2.5.3（Label in Name）：可访问名要包含可见标签（「全文」/「收起」）。
          aria-label={expanded ? t('ledger.collapseAria') : t('ledger.fullAria')}
          aria-expanded={expanded}
          onClick={() => { setExpanded(value => !value) }}
        >
          {expanded ? t('ledger.collapse') : t('ledger.full')}
        </Button>
      )}
    </span>
  )
}

/**
 * 台账页签体。
 * @param props - 槽 props + 注入面。
 * @returns 动议台账面板。
 */
/** 台账顶部的提示（纯函数：文案 key 由状态决定，渲染处只翻译）。 */
export type LedgerBanner =
  | { readonly key: 'ledger.unreadable' }
  | { readonly key: 'ledger.truncated'; readonly params: { readonly limit: number } }
  | null

/**
 * 台账要显示的提示：不可读 / 截断（**截断 ≠ 完整**，BUG-298）各一句；正常无提示。
 * @param state - 读取状态机。
 * @returns 提示描述；null = 不显示。
 */
export function ledgerBannerOf(state: { readonly status: 'loading' | 'unreadable' | 'ready'; readonly truncated?: boolean }): LedgerBanner {
  if (state.status === 'unreadable') return { key: 'ledger.unreadable' }
  if (state.status === 'ready' && state.truncated === true) return { key: 'ledger.truncated', params: { limit: LEDGER_READ_LIMIT } }
  return null
}

export function LedgerTab(props: LedgerTabProps) {
  const { t = defaultT, openMotion } = props
  const [query, setQuery] = useState('')
  useEffect(() => {
    setQuery('')
  }, [props.sessionId])
  const pulse = useLeadCompanySessionPulse(props.sessionId, props.useProjection, props.useSessions, props.leadOf)
  const { state } = useWorkspaceText(props.readLedger, props.sessionId, { refreshMs: REFRESH_MS, invalidationKey: pulse?.revision })
  const parsed = state.status === 'ready' ? parseMotionLedger(state.text) : null
  const allRows = parsed === null ? null : [...parsed.rows]
  const trimmedQuery = query.trim().toLowerCase()
  const rows = allRows === null || trimmedQuery === ''
    ? allRows
    : allRows.filter(row =>
      row.slug.toLowerCase().includes(trimmedQuery)
        || row.roles.toLowerCase().includes(trimmedQuery)
        || row.summary.toLowerCase().includes(trimmedQuery)
        || row.date.toLowerCase().includes(trimmedQuery)
        || ledgerKindLabel(row.kind, t).toLowerCase().includes(trimmedQuery))
  const banner = ledgerBannerOf(state)
  const error = banner === null ? null : t(banner.key, 'params' in banner ? banner.params : undefined)

  const stats = allRows === null ? null : ledgerStats(allRows)

  return (
    <PanelFrame
      tone="archive"
      title={t('ledger.title')}
      tabProps={props satisfies PanelFrameProps}
      compact={props.compact === true}
      refreshLabel={pulse !== undefined ? t('panel.projected') : t('ledger.refresh', { seconds: REFRESH_MS / 1000 })}
    >
      {error !== null && <div className="wk-error">{error}</div>}
      {/* 表头不符必须可见（BUG-311）：否则「共 0 场」会被读成「台账是空的」。 */}
      {parsed !== null && !parsed.headerOk && <div className="wk-error">{t('ledger.headerMismatch')}</div>}
      {/* 坏行必须可见（BUG-303）：4 行文件声称 2 场动议 = 台账少报。 */}
      {(parsed?.badRows.length ?? 0) > 0 && (
        <div className="wk-error">{t('ledger.badRows', { count: parsed?.badRows.length ?? 0 })}</div>
      )}
      {stats !== null && stats.total > 0 && (
        <>
          <div className="wk-meta" aria-label={t('ledger.statsAria')}>
            {t('ledger.stats', { total: stats.total, finals: stats.finals, untimed: stats.untimed })}
          </div>
          <div className="wk-search-bar">
            <Input
              value={query}
              onChange={(event) => { setQuery(event.currentTarget.value) }}
              placeholder={t('ledger.searchPlaceholder')}
              aria-label={t('ledger.searchPlaceholder')}
              data-ledger-search=""
            />
          </div>
        </>
      )}
      {rows === null
        ? (error === null && <div className="wk-meta">{t('ledger.loading')}</div>)
        : rows.length === 0
          ? (
            trimmedQuery !== ''
              ? (
                <div className="wk-empty-row">
                  <StateNote text={t('ledger.emptySearch', { query: query.trim() })} />
                  <Button size="sm" variant="ghost" onClick={() => { setQuery('') }}>
                    {t('ledger.clearSearch')}
                  </Button>
                </div>
              )
              : (parsed?.headerOk === true && error === null ? <StateNote text={t('ledger.emptyAll')} /> : null)
          )
          : (
            <div role="list" aria-label={t('ledger.listAria')} className="wk-list wk-ledger-list">
              {rows.map((row, index) => (
                <div key={`${row.slug}#${String(index)}`} role="listitem" className="wk-row" aria-label={t('ledger.rowAria', { slug: row.slug, kind: ledgerKindLabel(row.kind, t).replace(/\*\*/g, ''), date: row.date })}>
                  <span className="wk-row-name">
                    {row.final.includes('✅') ? <Tag tone="info">{t('ledger.final')}</Tag> : <Tag tone="outline">{t('ledger.noFinal')}</Tag>}
                    {openMotion === undefined ? (
                      row.slug
                    ) : (
                      <button
                        type="button"
                        className="wk-row-link"
                        aria-label={t('ledger.openDossier', { slug: row.slug })}
                        onClick={() => { openMotion(props.sessionId, row.slug) }}
                      >
                        {row.slug}
                      </button>
                    )}
                  </span>
                  <span className="wk-row-status">{row.date} · {ledgerInline(ledgerKindLabel(row.kind, t))} · {row.roles}</span>
                  <LedgerSummary summary={row.summary} t={t} />
                </div>
              ))}
            </div>
          )}
      <details className="wk-diag-details">
        <summary>{t('ledger.maintainSummary')}</summary>
        <div className="wk-meta">{t('ledger.maintain')}</div>
      </details>
    </PanelFrame>
  )
}
