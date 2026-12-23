/**
 * 公司视图的四个面板（条目 ① S1）：**纯展示**——数据由各页签容器（`company-tabs` / `TasksPanel` / `DeliverablesTab`）折好，这里只画。
 *
 * 视觉纪律：颜色一律 `--dsw-*` 令牌；状态用官方 `StateDot`/`Tag`（platform module，零体积）；
 * DAG 是自绘 SVG（平台无 mermaid / 图表渲染器，研究 §1.5）。
 */
import { clauseSeparator, joinList, listSeparator } from '../contract/list-separator.ts'
import { MAX_ACTIVITY } from '../contract/use-company-data.ts'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { BoardCard, BoardColumn, TaskRow } from '../../lib/presence/board.ts'
import type { BudgetSummary } from '../../lib/accounting/budget.ts'
import { formatTokens } from '../../lib/accounting/budget.ts'
import type { DagLayout } from '../../lib/presence/dag.ts'
import type { ActivityEntry, PresenceRow } from '../../lib/presence/presence.ts'
import { memberDot } from '../../lib/presence/presence-status.ts'
import { defaultCompanyT, type CompanyKey, type CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './tabs.module.css'

const defaultT = defaultCompanyT

const BOARD_STATUS_KEYS: Record<string, CompanyKey> = {
  pending: 'board.status.pending',
  in_progress: 'board.status.in_progress',
  completed: 'board.status.completed',
}

/** 任务状态 → Tag 色调。 */
function taskTone(status: TaskRow['status']): 'success' | 'info' | 'outline' {
  if (status === 'completed') return 'success'
  if (status === 'in_progress') return 'info'
  return 'outline'
}

/** SVG 文本宽度估算：CJK 记 1em、其余记 0.55em（卡内手动排版用，不引测量 API）。 */
function textWidth(text: string, fontSize: number): number {
  let width = 0
  for (const ch of text) width += fontSize * (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? 1 : 0.55)
  return width
}

/** 按宽度截断（超宽尾部加省略号；单字超宽也保证推进，不死循环）。 */
function truncateToWidth(text: string, maxWidth: number, fontSize: number): string {
  let width = 0
  let offset = 0
  for (const ch of text) {
    width += textWidth(ch, fontSize)
    if (width > maxWidth) return text.slice(0, Math.max(1, offset)) + '…'
    offset += ch.length
  }
  return text
}

/** 标题折行成 ≤2 行（第二行超宽尾加省略号）——SVG text 不自动换行，手动排。 */
export function wrapTitle(subject: string, maxWidth: number, fontSize = 11): readonly [string, string | null] {
  const chars = Array.from(subject)
  let first = ''
  let index = 0
  for (const ch of chars) {
    if (textWidth(first + ch, fontSize) > maxWidth) break
    first += ch
    index++
  }
  if (index >= chars.length) return [first, null]
  const fallback = chars[index]
  if (first === '' && fallback !== undefined) {
    first = fallback
    index++
  }
  const ellipsisWidth = textWidth('…', fontSize)
  let second = ''
  for (const ch of chars.slice(index)) {
    if (textWidth(second + ch, fontSize) > maxWidth - ellipsisWidth) break
    second += ch
    index++
  }
  return [first, second + (index < chars.length ? '…' : '')]
}

/** 节点状态徽章的数据面（文案 + class；class 决定 SVG text 的 fill）。 */
function statusBadge(node: DagLayout['nodes'][number], t: CompanyT): { text: string; className: string } {
  if (node.waitingOn > 0) {
    return {
      text: node.waitingOn === 1 ? t('dag.status.waitingOne') : t('dag.status.waiting', { count: node.waitingOn }),
      className: cx(s['wk-dag-wait']),
    }
  }
  if (node.status === 'completed') return { text: t('dag.status.completed'), className: cx(s['wk-dag-done']) }
  if (node.status === 'in_progress') return { text: t('dag.status.in_progress'), className: cx(s['wk-dag-progress']) }
  return { text: t('dag.status.ready'), className: cx(s['wk-dag-ready']) }
}

/**
 * 空态 / 加载态的统一呈现（条目「视觉打磨」③）：**一处定义**，四个面板与页签体共用，
 * 避免"（空）""还没有…""当前没有…"各写各的。
 * @param props.text - 文案（句末统一带句号；加载态用省略号）。
 * @param props.kind - `empty`（默认）或 `loading`。
 * @returns 提示行。
 */
export function StateNote({ text, kind = 'empty' }: { readonly text: string; readonly kind?: 'empty' | 'loading' }) {
  return <div className={kind === 'loading' ? cx(primitivesCss['wk-meta'], primitivesCss['wk-loading']) : cx(primitivesCss['wk-meta'], primitivesCss['wk-empty'])}>{text}</div>
}

/**
 * 看板：三列（待办 / 进行中 / 完成），卡上带 owner、依赖徽章与就绪状态。
 * @param props.columns - 读模型折好的列。
 * @returns 看板。
 */
function columnLabel(column: BoardColumn, t: CompanyT = defaultT): string {
  const key = Object.hasOwn(BOARD_STATUS_KEYS, column.status) ? BOARD_STATUS_KEYS[column.status] : undefined
  return key === undefined ? column.label : t(key)
}

/** 实时流断开时的统一错误条：显示的是投影快照，可能过期（BUG-105）。 */
export function StreamErrorNotice({ message, t = defaultT }: { readonly message: string; readonly t?: CompanyT }) {
  return <div className={cx(primitivesCss['wk-error'])} role="status">{t('stream.error', { message })}</div>
}

export function BoardPanel({
  columns,
  roleLabel = label => label,
  t = defaultT,
}: {
  readonly columns: readonly BoardColumn[]
  readonly roleLabel?: (ownerLabel: string) => string
  readonly t?: CompanyT
}) {
  return (
    <div className={cx(s['wk-board'])} role="list" aria-label={t('board.aria')}>
      {columns.map(column => (
        <section className={cx(s['wk-column'])} key={column.status} role="listitem" aria-label={t('board.columnAria', { label: columnLabel(column, t) })}>
          <div className={cx(s['wk-column-head'])}>
            <span>{columnLabel(column, t)}</span>
            <span className={cx(s['wk-column-count'])}>{column.cards.length}</span>
          </div>
          {column.cards.length === 0
            ? <StateNote text={t('board.emptyColumn')} />
            : column.cards.map(card => (
              <article className={cx(s['wk-card'])} key={card.id}>
                <div className={cx(s['wk-card-subject'])}>{card.subject}</div>
                <div className={cx(s['wk-card-foot'])}>
                  <Tag tone={taskTone(column.status)}>{card.ownerLabel === null ? t('tasks.unassigned') : roleLabel(card.ownerLabel)}</Tag>
                  {/* 「依赖已就绪 / 等 …」只在**待办**卡上有意义：它是"这活现在能不能开工"的答案。
                      已完成/进行中的卡挂这枚徽章只会制造噪声——2026-10-19 真投影实测：147 枚徽章里
                      129 枚挂在已完成的卡上、2 枚挂在进行中的卡上，全是「等 …」的死信息（BUG-027）。
                      门槛看 `column.status` 而不是 `card.ready`：后者对非 pending 恒 false，单看它会
                      把 pending 的「等 …」也一起吞掉。 */}
                  {column.status === 'pending' && card.blockedBy.length > 0 && (
                    <Tag tone={card.ready ? 'success' : 'warning'} className={cx(primitivesCss['wk-tag-wrap'])}>
                      {card.ready ? t('board.ready') : t('board.waiting', { ids: joinList(card.blockedBy, listSeparator(t)) })}
                    </Tag>
                  )}
                  {/* 声明 vs 板面：任务文本里写了"依赖 T1,T2"而板面没有这条边 ⇒ 上面那句
                      "依赖已就绪"是**假信号**（2026-10-13 真事故：静默缺边）。这条 tag 拆穿它。 */}
                  {card.drift !== null && <Tag tone="warning" className={cx(primitivesCss['wk-tag-wrap'])}>⚠ {driftText(card.drift, t)}</Tag>}
                  {/* BUG-277/278：读模型标出来的降级（缺 revision / 未知 status）必须到卡面，
                      否则「折成待办」与「真的待办」在页面上同一副脸。 */}
                  {card.statusGap && <Tag tone="warning">{t('tasks.gap.status')}</Tag>}
                  {card.revisionGap && <Tag tone="warning">{t('tasks.gap.revision')}</Tag>}
                  <span className={cx(s['wk-card-id'])}>{card.id}@{card.revision}</span>
                </div>
              </article>
            ))}
        </section>
      ))}
    </div>
  )
}

/** 声明 vs 板面分叉的文案（不靠 lib 的中文 driftLabel）。 */
function driftText(drift: NonNullable<BoardCard['drift']>, t: CompanyT): string {
  const parts: string[] = []
  if (drift.missing.length > 0) parts.push(t('board.drift.missing', { ids: joinList(drift.missing, listSeparator(t)) }))
  if (drift.unmapped.length > 0) parts.push(t('board.drift.unmapped', { ids: joinList(drift.unmapped, listSeparator(t)) }))
  return joinList(parts, clauseSeparator(t))
}

/** 画布缩放下限（占布局宽的比例）：再缩 11px 标题就不到 8px，宁可回退横向滚动。 */
const DAG_MIN_SCALE = 0.75

/**
 * 画布缩放系数：fit 容器宽优先，0.75 下限（再缩 11px 标题就 <8px，回退横向滚动）。
 * 纯函数（keyless 可测）；graphWidth 非正时给 1（不缩放，防除零）。
 */
export function fitScale(availableWidth: number, graphWidth: number): number {
  if (!(graphWidth > 0) || !(availableWidth > 0)) return 1
  return Math.max(DAG_MIN_SCALE, Math.min(1, availableWidth / graphWidth))
}

/**
 * 依赖图：自绘 SVG（节点左侧状态点 + 依赖连线；blocker 已完成 = 实线）。
 * 画布自适应栏宽（2026-09-28 两轮试用反馈定稿）：
 * - **transform: scale() 缩放**（非 CSS 宽度缩放）：Safari/WebKit 里 foreignObject 内的
 *   HTML **不跟 SVG 的 CSS 宽度缩放走**——纯 SVG 元素（卡、线）缩了，节点文字留在原位
 *   堆向左上角（用户实测）；transform 是绘制级缩放，整面（含 foreignObject）一起缩。
 * - 缩放系数 = `fitScale(容器宽, 布局宽)`，ResizeObserver 跟随容器；触底 0.75 后内盒比
 *   容器宽 ⇒ 由 `.wk-pane-body` 横向滚动接管。SSR/首帧 scale=1（测量后再缩）。
 * @param props.layout - `layoutDag` 算好的节点/边与画布尺寸。
 * @returns SVG（空图给空态文案）。
 */
/** 计算所选节点在依赖图上的全部上下游关联集合（W2 高亮链）。 */
export function dagDependencyChain(edges: DagLayout['edges'], selectedId: string): ReadonlySet<string> {
  const related = new Set<string>([selectedId])
  const parents = new Map<string, string[]>()
  const children = new Map<string, string[]>()
  for (const edge of edges) {
    parents.set(edge.to, [...(parents.get(edge.to) ?? []), edge.from])
    children.set(edge.from, [...(children.get(edge.from) ?? []), edge.to])
  }
  const walk = (start: string, adjacency: Map<string, string[]>): void => {
    const queue = [start]
    while (queue.length > 0) {
      const current = queue.shift()
      if (current === undefined) break
      for (const next of adjacency.get(current) ?? []) {
        if (!related.has(next)) {
          related.add(next)
          queue.push(next)
        }
      }
    }
  }
  walk(selectedId, parents)
  walk(selectedId, children)
  return related
}

export function DagPanel({
  layout,
  roleLabel = label => label,
  onInspectAssignee,
  t = defaultT,
}: {
  readonly layout: DagLayout
  readonly roleLabel?: (ownerLabel: string) => string
  readonly onInspectAssignee?: ((ownerLabel: string) => boolean) | undefined
  readonly t?: CompanyT
}) {
  const fitRef = useRef<HTMLDivElement | null>(null)
  const [availableWidth, setAvailableWidth] = useState(0)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [inspectNotice, setInspectNotice] = useState<'noChildSession' | null>(null)
  const markerPrefix = useId().replace(/:/g, '')
  const waitMarkerId = `${markerPrefix}-wk-arrow-wait`
  const doneMarkerId = `${markerPrefix}-wk-arrow-done`
  const hasNodes = layout.nodes.length > 0
  const selectedNode = useMemo(
    () => selectedTaskId === null ? null : (layout.nodes.find(n => n.id === selectedTaskId) ?? null),
    [layout.nodes, selectedTaskId],
  )
  const chain = useMemo(
    () => selectedNode === null ? null : dagDependencyChain(layout.edges, selectedNode.id),
    [layout.edges, selectedNode],
  )
  useEffect(() => {
    if (!hasNodes) return
    const element = fitRef.current
    if (element === null) return
    const measure = (): void => {
      setAvailableWidth(previous => element.clientWidth === previous ? previous : element.clientWidth)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [hasNodes])
  if (!hasNodes) return <StateNote text={t('dag.empty')} />
  const scale = availableWidth === 0 ? 1 : fitScale(availableWidth, layout.width)
  return (
    <div className={cx('wk-dag-fit')} ref={fitRef}>
      <div style={{ width: `${String(Math.round(layout.width * scale))}px`, height: `${String(Math.round(layout.height * scale))}px` }}>
        <svg
          className={cx(s['wk-dag-svg'])}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
          style={{ transform: `scale(${String(scale)})`, transformOrigin: 'top left' }}
          role="img"
          aria-label={t('dag.aria')}
        >
          <defs>
            {/* 箭头 = **双 marker 显式上色**（CSS 里 .wk-arrow-tip-*）。不用 SVG2 `context-stroke`：
            Chrome 124+/Firefox 支持，Safari 无信号——不支持时 marker 会 fallback 成黑，
            深色主题下箭头直接看不见。 */}
            <marker id={waitMarkerId} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path className={cx(s['wk-arrow-tip-wait'])} d="M 0 0 L 8 4 L 0 8 z" />
            </marker>
            <marker id={doneMarkerId} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path className={cx(s['wk-arrow-tip-done'])} d="M 0 0 L 8 4 L 0 8 z" />
            </marker>
            {layout.nodes.map((node, nodeIndex) => (
              <clipPath key={`clip-${node.id}`} id={`${markerPrefix}-node-clip-${String(nodeIndex)}`}>
                <rect x={-9} y={-7} width={node.width} height={node.height} rx={8} />
              </clipPath>
            ))}
          </defs>
          {layout.edges.map((edge) => {
            const edgeHighlighted = chain !== null && chain.has(edge.from) && chain.has(edge.to)
            const edgeDimmed = chain !== null && !edgeHighlighted
            return (
              <path
                key={`${edge.from}->${edge.to}`}
                className={cx(s['wk-edge'])}
                data-done={edge.done}
                data-highlighted={edgeHighlighted ? 'true' : undefined}
                data-dimmed={edgeDimmed ? 'true' : undefined}
                d={edge.path}
                markerEnd={`url(#${edge.done ? doneMarkerId : waitMarkerId})`}
                /* pathLength=1：把 dash 单位归一化 ⇒ dashoffset 1→0 的"画线"与真实长度无关。
             颜色/线宽/dash 全在 CSS（.wk-edge[data-done]）——含浅色对比度修正。 */
                pathLength={1}
              />
            )
          })}
          {layout.nodes.map((node, nodeIndex) => {
            // 两层 g 分家（2026-09-25 实验现场红证）：外层只管**定位**（transform 属性）；
            // 内层 wk-node 只管**入场动画**——动画关键帧里的 CSS transform 会覆盖 SVG transform
            // 属性，合在一层 = 动画结束态 translateY(0) 把定位吃掉 ⇒ 所有节点堆到 (0,0) 叠成一摞。
            // 内容 = **纯 SVG 元素**（2026-09-28 第三轮试用反馈定稿）：foreignObject 里的 HTML 在
            // Safari/WebKit 下不跟缩放/易错位（「文字堆左上角」事故根因），文字改 <text> 手动
            // 排版（wrapTitle 截两行）、状态点改 <circle>，与卡片/连线同一条坐标管线，任何浏览器
            // 都不可能错位。
            const [titleLine1, titleLine2] = wrapTitle(node.subject, node.width - 18 - 13)
            const badge = statusBadge(node, t)
            const owner = node.ownerLabel === null ? null : truncateToWidth(roleLabel(node.ownerLabel), 82, 10)
            const ownerWidth = owner === null ? 0 : Math.round(textWidth(owner, 10) + 10)
            const metaBudget = Math.max(40, node.width - 22 - 9)
            const badgeX = owner === null ? 0 : ownerWidth + 6
            const badgeMax = Math.max(24, metaBudget - badgeX)
            const badgeText = truncateToWidth(badge.text, badgeMax, 10)
            const nodeClipId = `${markerPrefix}-node-clip-${String(nodeIndex)}`
            const isSelected = selectedNode?.id === node.id
            const isHighlighted = chain !== null && chain.has(node.id)
            const isDimmed = chain !== null && !isHighlighted
            const toggleSelect = (): void => {
              setInspectNotice(null)
              setSelectedTaskId(prev => prev === node.id ? null : node.id)
            }
            return (
              <g key={node.id} transform={`translate(${String(node.x)} ${String(node.y)})`}>
                <g
                  className={cx(s['wk-node'])}
                  data-task-id={node.id}
                  data-status={node.status}
                  data-selected={isSelected ? 'true' : undefined}
                  data-highlighted={isHighlighted ? 'true' : undefined}
                  data-dimmed={isDimmed ? 'true' : undefined}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${node.id}: ${node.subject}`}
                  onClick={toggleSelect}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      toggleSelect()
                    }
                  }}
                >
                  <rect
                    className={cx(s['wk-dag-card'])}
                    width={node.width}
                    height={node.height}
                    rx={8}
                    fill="var(--dsw-alias-bg-layer-1)"
                    stroke="var(--dsw-alias-border-l2)"
                  />
                  <g className={cx(s['wk-dag-node'])} transform="translate(9 7)" clipPath={`url(#${nodeClipId})`}>
                    <title>{`${node.id}: ${node.subject}`}</title>
                    <circle className={cx(s['wk-dag-dot'])} data-status={node.status} cx={4} cy={9} r={4} />
                    <text className={cx(s['wk-dag-node-title'])} x={13} y={16}>{titleLine1}</text>
                    {titleLine2 !== null && <text className={cx(s['wk-dag-node-title'])} x={13} y={29}>{titleLine2}</text>}
                    <g className={cx('wk-dag-meta')} transform="translate(13 0)">
                      {owner !== null && (
                        <>
                          <rect className={cx(s['wk-dag-owner-pill'])} x={0} y={36} width={ownerWidth} height={12} rx={4} />
                          <text className={cx(s['wk-dag-owner'])} x={5} y={45.5}>{owner}</text>
                        </>
                      )}
                      <text className={cx('wk-dag-status', badge.className)} x={badgeX} y={45.5}>{badgeText}</text>
                    </g>
                  </g>
                </g>
              </g>
            )
          })}
        </svg>
      </div>
      {selectedNode !== null ? (
        <div className={cx(s['wk-dag-detail-bar'])} data-dag-detail="">
          <span className={cx(primitivesCss['wk-meta'])}>{t('dag.selectedTask', { subject: selectedNode.subject })}</span>
          <span className={cx(s['wk-dag-detail-actions'])}>
            {selectedNode.ownerLabel !== null && onInspectAssignee !== undefined ? (() => {
              const ownerLabel = selectedNode.ownerLabel
              return (
                <Button
                  size="sm"
                  variant="outline"
                  data-dag-inspect-owner=""
                  onClick={() => {
                    const opened = onInspectAssignee(ownerLabel)
                    if (!opened) setInspectNotice('noChildSession')
                  }}
                >
                  {t('dag.inspectAssignee', { owner: roleLabel(ownerLabel) })}
                </Button>
              )
            })() : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedTaskId(null)
                setInspectNotice(null)
              }}
            >
              {t('dag.clearSelection')}
            </Button>
          </span>
          {inspectNotice !== null ? <div className={cx(primitivesCss['wk-meta'])} role="status">{t(`dag.${inspectNotice}`)}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * 在场 + 协作动态：成员行（状态点 + 当前任务）+ 变化流。
 * @param props.rows - 在场板行。
 * @param props.activity - 动态（打开期间的变化；流式升级见 S1 后续步）。
 * @returns 在场面板。
 */
export function PresencePanel({
  rows,
  activity,
  activityCapped = 0,
  activityLimit = MAX_ACTIVITY,
  historyTruncated = false,
  t = defaultT,
}: {
  readonly rows: readonly PresenceRow[]
  readonly activity: readonly ActivityEntry[]
  readonly activityCapped?: number
  readonly activityLimit?: number
  readonly historyTruncated?: boolean
  readonly t?: CompanyT
}) {
  return (
    <div>
      {rows.length === 0
        ? <StateNote text={t('presence.empty')} />
        : rows.map(row => (
          <div className={cx(primitivesCss['wk-row'])} key={row.id}>
            <span className={cx(primitivesCss['wk-row-name'])}>
              <StateDot state={memberDot(row.status)} />
              {row.displayName}
              {row.role === 'lead' ? <Tag tone="neutral">{t('presence.leadTag')}</Tag> : null}
            </span>
            <Tag tone={row.status === 'failed' ? 'danger' : row.status === 'running' ? 'info' : 'outline'}>
              {t(`presence.status.${row.status}`)}
            </Tag>
            <span className={cx(primitivesCss['wk-row-task'])} title={row.currentTasks === null ? '' : joinList(row.currentTasks, listSeparator(t))}>{row.currentTasks === null ? '—' : joinList(row.currentTasks, listSeparator(t))}</span>
          </div>
        ))}
      <div className={cx(primitivesCss['wk-section-title'])}>{t('presence.activity')}</div>
      {activityCapped > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>{t('presence.activityCapped', { count: activityCapped, limit: activityLimit })}</div>
      )}
      {historyTruncated && (
        <div className={cx(primitivesCss['wk-meta'])} data-presence-history-truncated="">{t('presence.historyTruncated')}</div>
      )}
      {activity.length === 0
        ? <StateNote text={t('presence.emptyActivity')} />
        : (
          <ul className={cx(primitivesCss['wk-activity'])}>
            {activity.map(entry => (
              /* key 用内容而非下标：列表倒序重建时下标会整体位移，用下标会让**旧条目重放动画** */
              <li key={`${String(entry.time)}-${entry.kind}-${entry.text}`}>{activityText(entry, t)}</li>
            ))}
          </ul>
        )}
    </div>
  )
}

/** 数字滚动时长（ms）。 */
const COUNT_UP_MS = 320

/**
 * 令牌总数滚动到目标值（rAF 插值）。
 * **尊重 `prefers-reduced-motion`**：命中时直接落终值，不做插值（官方惯例）。
 * @param target - 目标值。
 * @returns 当前显示值。
 */
function useCountUp(target: number): number {
  const safeTarget = Number.isFinite(target) ? target : 0
  const [value, setValue] = useState(safeTarget)
  const fromRef = useRef(safeTarget)
  const currentRef = useRef(safeTarget)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      currentRef.current = safeTarget
      fromRef.current = safeTarget
      setValue(safeTarget)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      currentRef.current = safeTarget
      fromRef.current = safeTarget
      setValue(safeTarget)
      return
    }
    const from = fromRef.current
    if (from === safeTarget) {
      currentRef.current = safeTarget
      setValue(safeTarget)
      return
    }
    let frame = 0
    const started = performance.now()
    const tick = (now: number): void => {
      const progress = Math.min(1, (now - started) / COUNT_UP_MS)
      const next = Math.round(from + (safeTarget - from) * progress)
      currentRef.current = next
      setValue(next)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else fromRef.current = safeTarget
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      fromRef.current = currentRef.current
    }
  }, [safeTarget])
  return value
}

/**
 * 用量：总令牌 + 四路占比条 + 会话统计（**只做令牌不做美元**，研究 §1.7）。
 * @param props.summary - `budgetSummary` 折好的摘要。
 * @returns 用量面板。
 */
const BUDGET_ROW_KEYS: Record<string, CompanyKey> = {
  uncachedInput: 'budget.row.uncachedInput',
  cacheRead: 'budget.row.cacheRead',
  cacheWrite: 'budget.row.cacheWrite',
  output: 'budget.row.output',
}

export function BudgetPanel({ summary, t = defaultT }: { readonly summary: BudgetSummary; readonly t?: CompanyT }) {
  const total = useCountUp(summary.totalTokens)
  const toolSharePct = summary.toolShare !== null && Number.isFinite(summary.toolShare)
    ? Math.round(summary.toolShare * 100)
    : null
  return (
    <div>
      <div className={cx(s['wk-usage-total'])}>{formatTokens(total)} <span className={cx(primitivesCss['wk-meta'])}>{t('budget.tokensUnit')}</span></div>
      <div className={cx(primitivesCss['wk-meta'])}>
        {t('budget.turns', { turns: summary.turns ?? '—' })} · {t('budget.steps', { steps: summary.steps ?? '—' })}
        {toolSharePct === null ? '' : ` · ${t('budget.toolShare', { share: toolSharePct })}`}
      </div>
      {summary.rows.map((row) => {
        const safeTokens = Number.isFinite(row.tokens) ? row.tokens : 0
        const safePct = Number.isFinite(row.share) ? Math.round(row.share * 100) : 0
        return (
          <div className={cx(s['wk-usage-row'])} key={row.label}>
            <div className={cx(s['wk-usage-head'])}>
              <span>{Object.hasOwn(BUDGET_ROW_KEYS, row.id) ? t(BUDGET_ROW_KEYS[row.id] as CompanyKey) : row.label}</span>
              <span>{formatTokens(safeTokens)}{t('budget.share', { share: safePct })}</span>
            </div>
            <div className={cx(s['wk-bar'])}>
              <div className={cx(s['wk-bar-fill'])} style={{ width: `${String(safePct)}%` }} />
            </div>
          </div>
        )
      })}
      <StateNote text={t('budget.tokensOnly')} />
    </div>
  )
}

/** 协作动态：优先结构化 token，旧夹具/离线条目回退 text。 */
export function activityText(entry: ActivityEntry, t: CompanyT): string {
  return entry.token === undefined ? entry.text : t(entry.token.key as CompanyKey, entry.token.params)
}

