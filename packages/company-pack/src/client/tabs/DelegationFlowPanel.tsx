/**
 * 委派流程面板（只读）：把 `delegation-tree` 的节点列表渲染到 live-matter-desk 的委派流程区。
 *
 * 为什么不是新页签：两页签目录/金样/注册面是硬契约（加页签要动五处）；在现有页内加区
 * 既免费拿到浮出/split，又不破坏现有目录。为什么不是新 SVG：第一版用现有 `StateDot`/`Tag`
 * + 缩进列表，信息密度够、可访问性好；等需要边/连线再复用 DagPanel 的 SVG 纪律。
 *
 * 边界：客户端只读 `sessions.byId` + `subagentCatalog` + host `companyDelegationTerminal` 投影；
 * 有投影才显示精确终态；缺数据标 missing，不伪造 completed/interrupted/lost。
 */
import { useState } from 'react'
import { StateDot, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { DelegationNode, DelegationTree } from '../../lib/delegation/delegation-tree.ts'
import { isFailureTerminal } from '../../lib/presence/presence-status.ts'
import { roleText } from '../roles.ts'
import { StateNote } from './company-panels.tsx'
import { defaultCompanyT, type CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './DelegationFlowPanel.module.css'

const defaultT = defaultCompanyT

export type OpenMemberAsideHandler<S extends string = string> = (
  sessionId: S,
  memberId: string,
  target?: { readonly parentId?: string | null; readonly mode?: string | null },
) => void

export function inspectDelegationFlowNode<S extends string>(
  sessionId: S,
  openMemberAside: OpenMemberAsideHandler<S> | undefined,
): ((node: DelegationNode) => void) | undefined {
  if (openMemberAside === undefined) return undefined
  return (node) => {
    openMemberAside(sessionId, node.id, { parentId: node.parentId ?? sessionId, mode: node.mode })
  }
}

function presetLabel(preset: string, t: CompanyT): string {
  return preset === 'subagent' ? t('delegation.preset.subagent') : roleText(preset, 'label', t, preset)
}

function modeLabel(mode: string, t: CompanyT): string {
  if (mode === 'subagent') return t('delegation.preset.subagent')
  if (mode === 'continuable') return t('delegation.mode.continuable')
  if (mode === 'one-shot') return t('delegation.mode.oneShot')
  if (mode === 'external') return t('delegation.mode.external')
  return mode
}

export function delegationFlowStateOf(node: DelegationNode): 'ongoing' | 'idle' | 'warning' {
  if (node.missing || node.status === 'unknown') return 'warning'
  // BUG-1246：terminal 失败/中断的节点没有 running 也绝不是 idle——状态点给 warning。
  if (isFailureTerminal(node.terminal)) return 'warning'
  return node.status === 'running' ? 'ongoing' : 'idle'
}

/**
 * 委派流程面板。
 * @param props.tree - 由 `buildDelegationTree` 折好的只读树。
 * @returns 面板；根缺席时给空态。
 */
export function DelegationFlowPanel({
  tree,
  onInspectNode,
  t = defaultT,
}: {
  readonly tree: DelegationTree
  readonly onInspectNode?: ((node: DelegationNode) => void) | undefined
  readonly t?: CompanyT
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<'noAside' | null>(null)
  if (tree.root === null) return <StateNote text={t('delegationFlow.empty')} />
  const handleSelect = (node: DelegationNode, canInspect: boolean): void => {
    if (!canInspect || onInspectNode === undefined) {
      setSelectedId(null)
      setNotice('noAside')
      return
    }
    const nextSelected = selectedId === node.id ? null : node.id
    setSelectedId(nextSelected)
    setNotice(null)
    if (nextSelected !== null) onInspectNode(node)
  }
  return (
    <section className={cx(s['wk-delegation-flow'])} aria-label={t('delegationFlow.aria')} data-company-delegation="flow">
      <div className={cx(s['wk-delegation-flow-head'])}>
        <strong>{t('delegationFlow.title')}</strong>
        <span className={cx(primitivesCss['wk-meta'])}>
          {tree.nodes.length === 1
            ? t('delegationFlow.metaOne', { depth: tree.maxDepth })
            : t('delegationFlow.meta', { nodes: tree.nodes.length, depth: tree.maxDepth })}
        </span>
        <Tooltip label={t('delegationFlow.source')} side="bottom">
          <span className={cx(primitivesCss['wk-meta'], s['wk-info-hint'])} tabIndex={0} aria-label={t('delegationFlow.source')}>ⓘ</span>
        </Tooltip>
      </div>
      <ol className={cx(s['wk-delegation-flow-list'])}>
        {tree.nodes.map((node) => {
          const canInspect = onInspectNode !== undefined && node.depth > 0 && !node.missing && node.mode !== 'external'
          const rowContent = (
            <>
              {Array.from({ length: node.depth }, (_, index) => (
                <span
                  key={`branch-${String(index)}`}
                  className={cx(s['wk-delegation-flow-branch'])}
                  data-last={index === node.depth - 1 ? 'true' : undefined}
                  aria-hidden="true"
                />
              ))}
              <StateDot state={delegationFlowStateOf(node)} />
              <span className={cx(s['wk-delegation-flow-label'])}>{node.label}</span>
              {node.preset !== null && <Tag tone="info">{presetLabel(node.preset, t)}</Tag>}
              {node.mode !== null && <Tag tone="outline">{modeLabel(node.mode, t)}</Tag>}
              <span className={cx(s['wk-delegation-flow-depth'])}>L{node.depth}</span>
              {node.terminal === 'completed' && <Tag tone="success">{t('delegationFlow.terminal.completed')}</Tag>}
              {node.terminal === 'failed' && <Tag tone="warning">{t('delegationFlow.terminal.failed')}</Tag>}
              {node.terminal === 'interrupted' && <Tag tone="warning">{t('delegationFlow.terminal.interrupted')}</Tag>}
              {node.terminal === 'aborted' && <Tag tone="warning">{t('delegationFlow.terminal.aborted')}</Tag>}
              {node.terminal === 'max-tokens' && <Tag tone="warning">{t('delegationFlow.terminal.max-tokens')}</Tag>}
              {node.terminal === 'refusal' && <Tag tone="danger">{t('delegationFlow.terminal.refusal')}</Tag>}
              {node.terminal === 'lost' && <Tag tone="danger">{t('delegationFlow.terminal.lost')}</Tag>}
              {node.missing && <Tag tone="warning">{t('delegationFlow.missing')}</Tag>}
            </>
          )
          return (
            <li
              className={cx(s['wk-delegation-flow-row'])}
              key={node.id}
              data-depth={node.depth}
              data-status={node.status}
              data-selected={canInspect && selectedId === node.id ? 'true' : undefined}
              data-clickable={canInspect ? 'true' : undefined}
              title={canInspect ? t('delegationFlow.openAside', { label: node.label }) : node.label}
              onClick={onInspectNode === undefined || canInspect ? undefined : () => { handleSelect(node, false) }}
            >
              {canInspect ? (
                <button
                  type="button"
                  className={cx(s['wk-delegation-flow-btn'])}
                  aria-pressed={selectedId === node.id}
                  aria-label={t('delegationFlow.openAside', { label: node.label })}
                  title={t('delegationFlow.openAside', { label: node.label })}
                  onClick={() => { handleSelect(node, true) }}
                >
                  {rowContent}
                </button>
              ) : rowContent}
            </li>
          )
        })}
      </ol>
      {notice !== null ? <div className={cx(primitivesCss['wk-meta'])} role="status">{t('delegationFlow.noAside')}</div> : null}
    </section>
  )
}
