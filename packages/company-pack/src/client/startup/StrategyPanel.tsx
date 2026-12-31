/**
 * 右栏「项目策略」面板（页签体）。
 *
 * 形态：三个下拉，第一项恒为「自动」= 不约束；其余项由 host 按 `content/` 枚举后写进
 * `.dsh-company/startup-options.json`，所以换公司 / 加产品类型 / 加交付模式时界面不用改。
 *
 * 没有「保存」按钮：每次选完立即发一条 `/company-settings set …`（client → host 的写通道），
 * 成功即重读盘；注入段是活读的，所以最快下一轮生效。
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Input, Menu, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { startupRows, type StartupField, type StartupRow, type WikiCheck } from '../../lib/startup/startup-settings.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { PanelFrame } from '../contract/PanelFrame.tsx'
import {
  formatStartupOptionLabel,
  type SaveResult,
  type StrategyPanelInjected,
  type StrategyPanelProps,
} from '../contract/startup-types.ts'
import type { StartupFace, StartupStore } from '../contract/startup-store.ts'
import { cx } from '../contract/cx.ts'
import { isImeComposing } from '../contract/ime.ts'
import s from './StrategyPanel.module.css'
import { errorMessage, warnUnlessAbort } from '../../lib/shared/error-message.ts'
import {
  beginOrQueueStrategyCommit,
  completeStrategyCommit,
  discardStrategyQueue,
  feedbackForSession,
  initialStrategyFeedbackState,
  initialStrategyMutationState,
  invalidateStrategySession,
  isCurrentStrategyEpoch,
  isStrategyBusy,
  setStrategyErrorFeedback,
  type StrategyFeedbackState,
  type StrategyMutationState,
} from './strategy-panel-state.ts'

export {
  formatStartupOptionLabel,
  type SaveResult,
  type StrategyPanelInjected,
  type StrategyPanelProps,
}

/** 字段 → 文案 key。 */
const FIELD_LABEL: Readonly<Record<StartupField, CompanyKey>> = {
  productType: 'strategy.field.productType',
  deliveryMode: 'strategy.field.deliveryMode',
  wiki: 'strategy.field.wiki',
}

/** 字段 → 该字段的可选项（wiki 是本地目录指针，没有枚举；可用性见 `wikiCheck`）。 */
function optionsFor(row: StartupRow): readonly string[] {
  return row.field === 'wiki' ? [] : row.options
}

/**
 * 单行：一个下拉 + 可选的失效提示。
 * @param props - 行数据 + 当前语言 + 改动回调。
 * @returns 行元素。
 */
/** wiki 失效原因 → 文案 key（A3：要说出是哪一种，不能只说「失效」）。 */
const WIKI_PROBLEM_KEY = {
  missing: 'strategy.wiki.missing',
  'not-directory': 'strategy.wiki.notDirectory',
  'no-index': 'strategy.wiki.noIndex',
} as const

/** 检查时间 → 人话（只到分钟；按公司语言切 zh-CN 24h / en-US；无法解析时原样）。 */
export function formatCheckedAt(iso: string, lang: 'zh' | 'en' = 'zh'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(
    lang === 'en' ? 'en-US' : 'zh-CN',
    lang === 'en'
      ? { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
      : { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false },
  )
}

function StrategyRow({
  row, t, onPick, onWiki, busy, wikiCheck, checkCurrent, templatePath,
  skipBlurRef, resetNonce, defaultProductType, compact,
}: {
  readonly row: StartupRow
  readonly t: CompanyT
  readonly onPick: (field: StartupField, value: string | null) => void
  readonly onWiki: (value: string | null) => void
  readonly busy: boolean
  readonly wikiCheck: WikiCheck
  /** 这次检查是否对得上当前设置且有 `checkedAt`；false = 不拿快照冒充当前值。 */
  readonly checkCurrent: boolean
  /** 当前部署的模板绝对路径（缺 index.md 的提示用；null = 不知道）。 */
  readonly templatePath: string | null
  /** 点「自动/恢复自动」按钮时避让 wiki onBlur 自动保存竞态（BUG-419）。 */
  readonly skipBlurRef: RefObject<boolean>
  /** 「恢复自动」成功后的非零计数：即使 `row.value` 未变（null → null）也强制把 draft 对齐。 */
  readonly resetNonce: number
  /** Company-level default productType for clear inheritance labeling in HQ. */
  readonly defaultProductType?: string | undefined
  readonly compact?: boolean | undefined
}): ReactNode {
  const labelKey: CompanyKey = compact === true && row.field === 'productType'
    ? 'strategy.field.productTypeOverride'
    : compact === true && row.field === 'deliveryMode'
      ? 'strategy.field.deliveryModeOverride'
      : FIELD_LABEL[row.field]
  const label = t(labelKey)
  const inputId = useId()
  const labelId = `${inputId}-label`
  const valueId = `${inputId}-value`
  const options = optionsFor(row)
  // wiki 输入必须受控（BUG-301）：值来自 store，重置/保存生效时输入框要跟着变；
  // 非受控时「恢复自动」只在盘上生效，输入框仍显示旧值，碰一下失焦还会把旧值写回去。
  const [draft, setDraft] = useState<string>(row.value ?? '')
  const [synced, setSynced] = useState<string | null>(row.value)
  const [syncedResetNonce, setSyncedResetNonce] = useState(resetNonce)
  const [menuOpen, setMenuOpen] = useState(false)
  if (row.value !== synced || resetNonce !== syncedResetNonce) {
    // 外部值变了（保存生效 / 恢复自动 / 别的观察窗改了）或刚点过「恢复自动」：以 store 为准刷新草稿。
    // BUG-564：原值 null 保存失败后重置回 null 时 row.value 不变，只有 resetNonce 能触发清空。
    setSynced(row.value)
    setSyncedResetNonce(resetNonce)
    setDraft(row.value ?? '')
  }
  const hasDefaultProduct = row.field === 'productType' && typeof defaultProductType === 'string' && defaultProductType.trim() !== ''
  const autoOptionLabel = hasDefaultProduct
    ? t('strategy.followCompanyDefault', { value: formatStartupOptionLabel(defaultProductType, t) })
    : compact === true
      ? t('strategy.followDefaultPlain')
      : t('strategy.auto')
  const menuItems: readonly MenuEntry[] = row.field === 'wiki' ? [] : [
    { id: '__auto__', label: autoOptionLabel },
    ...options.map(option => ({ id: option, label: formatStartupOptionLabel(option, t) })),
    ...(row.invalid && row.value !== null && !options.includes(row.value)
      ? [{ id: row.value, label: formatStartupOptionLabel(row.value, t) }]
      : []),
  ]
  // wiki 的失效原因来自 host 的盘上检查；另两行的失效是「值不在枚举里」。
  // 检查过期 / 对不上当前值时，失效结论也不许冒充（BUG-082 的对称面）。
  const invalid = row.invalid && (row.field !== 'wiki' || checkCurrent)
    ? (row.field === 'wiki' && wikiCheck.problem !== null
      ? t(WIKI_PROBLEM_KEY[wikiCheck.problem], { path: templatePath ?? t('strategy.wiki.defaultTemplate') })
      : t('strategy.invalid'))
    : null
  const wikiNote = row.field === 'wiki' && row.value !== null && checkCurrent && !row.invalid && wikiCheck.location !== null
    ? t(wikiCheck.location === 'inside' ? 'strategy.wiki.inside' : 'strategy.wiki.outside')
    : null
  const wikiUnchecked = row.field === 'wiki' && row.value !== null && !checkCurrent ? t('strategy.wiki.unchecked') : null
  const checkedAt = row.field === 'wiki' && checkCurrent && wikiCheck.checkedAt !== null
    ? t('strategy.wiki.checkedAt', { time: formatCheckedAt(wikiCheck.checkedAt, t('meta.language') === 'en' ? 'en' : 'zh') })
    : null
  const hasWikiMeta = wikiNote !== null || checkedAt !== null || wikiUnchecked !== null
  return (
    <div className={cx(s['wk-strategy-row'])} data-field={row.field}>
      <label id={labelId} className={cx(s['wk-strategy-row-label'])} htmlFor={inputId}>{label}</label>
      {row.field === 'wiki'
        ? (
          <>
            <div className={cx(s['wk-strategy-row-control'])}>
              <Input
                id={inputId}
                className={cx(s['wk-strategy-input'])}
                value={draft}
                placeholder={t('strategy.placeholder.wiki')}
                disabled={busy}
                onChange={(event) => { setDraft(event.currentTarget.value) }}
                onBlur={(event) => {
                  const target = event.relatedTarget
                  const resetSelector = [s['wk-strategy-clear'], s['wk-strategy-reset']]
                    .filter((cls): cls is string => cls !== undefined && cls !== '')
                    .map(cls => `.${cls}`)
                    .join(', ')
                  if (skipBlurRef.current || (resetSelector !== '' && target instanceof Element && target.closest(resetSelector) !== null)) {
                    skipBlurRef.current = false
                    return
                  }
                  const next = draft.trim()
                  // 与 store 相同就什么都不写——「碰一下再失焦」不能撤销重置（BUG-301）。
                  if ((next === '' ? null : next) === row.value) return
                  onWiki(next === '' ? null : next)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !isImeComposing(event)) {
                    event.currentTarget.blur()
                    return
                  }
                  if (event.key === 'Escape' && !isImeComposing(event)) {
                    event.preventDefault()
                    skipBlurRef.current = false
                    setDraft(row.value ?? '')
                  }
                }}
              />
              {row.value === null ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  className={cx(s['wk-strategy-clear'])}
                  disabled={busy}
                  {...skipBlurButtonHandlers(skipBlurRef)}
                  onClick={() => {
                    skipBlurRef.current = false
                    onWiki(null)
                  }}
                >
                  {t('strategy.auto')}
                </Button>
              )}
            </div>
            {hasWikiMeta ? (
              <div className={cx(s['wk-strategy-meta-row'])}>
                {wikiNote === null ? null : <span className={cx(s['wk-strategy-auto-tag'])}>{wikiNote}</span>}
                {checkedAt === null ? null : <span className={cx(s['wk-strategy-auto-tag'])}>{checkedAt}</span>}
                {wikiUnchecked === null ? null : <div className={cx(s['wk-strategy-row-warning'])}>{wikiUnchecked}</div>}
              </div>
            ) : null}
          </>
        )
        : (
          <div className={cx(s['wk-strategy-row-control'])}>
            <Menu
              open={menuOpen}
              onClose={() => { setMenuOpen(false) }}
              items={menuItems}
              selectedId={row.value ?? '__auto__'}
              onSelect={(picked) => {
                setMenuOpen(false)
                onPick(row.field, picked === '__auto__' ? null : picked)
              }}
              portal
              anchor={(
                <Button
                  id={inputId}
                  size="sm"
                  variant="outline"
                  className={cx(s['wk-strategy-select'])}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-labelledby={`${labelId} ${valueId}`}
                  data-strategy-select={row.field}
                  onClick={() => { setMenuOpen(prev => !prev) }}
                >
                  <span id={valueId} className={cx(s['wk-strategy-select-value'])}>
                    {row.value === null ? autoOptionLabel : formatStartupOptionLabel(row.value, t)}
                  </span>
                  <span className={cx(s['wk-strategy-select-caret'])} aria-hidden="true">▾</span>
                </Button>
              )}
            />
            {row.isAuto && compact !== true ? <span className={cx(s['wk-strategy-auto-tag'])}>{t('strategy.autoTag')}</span> : null}
          </div>
        )}
      {invalid === null ? null : <div className={cx(s['wk-strategy-row-warning'])}>{invalid}</div>}
    </div>
  )
}

function skipBlurButtonHandlers(skipBlurRef: RefObject<boolean>) {
  return {
    onMouseDown: () => { skipBlurRef.current = true },
    // BUG-1052：按下后拖出/取消释放（不触发 onClick）也必须复位 skipBlurRef，防静默丢弃下次 wiki 保存。
    onPointerUp: () => { skipBlurRef.current = false },
    onPointerCancel: () => { skipBlurRef.current = false },
    onMouseLeave: () => { skipBlurRef.current = false },
  }
}

/** 订阅单个会话对应的启动策略快照（Panel 与 Button 共用）。 */
export function useStartupFace(store: StartupStore, sessionId: SessionId): StartupFace {
  const [faceEntry, setFaceEntry] = useState(() => ({ sessionId, face: store.get(sessionId) }))
  useEffect(() => {
    setFaceEntry({ sessionId, face: store.get(sessionId) })
    return store.subscribe(() => { setFaceEntry({ sessionId, face: store.get(sessionId) }) })
  }, [store, sessionId])
  return faceEntry.sessionId === sessionId ? faceEntry.face : store.get(sessionId)
}

export function StrategyPanel(props: StrategyPanelProps): ReactNode {
  const { sessionId, load, save, reset, t } = props
  const [mutation, setMutation] = useState<StrategyMutationState<() => Promise<SaveResult>>>(() => initialStrategyMutationState())
  const [feedback, setFeedback] = useState<StrategyFeedbackState>(() => initialStrategyFeedbackState())
  const busy = isStrategyBusy(mutation)
  const error = feedbackForSession(feedback, sessionId)
  const mountedRef = useRef(true)
  const activeSessionRef = useRef(sessionId)
  activeSessionRef.current = sessionId
  const mutationRef = useRef<StrategyMutationState<() => Promise<SaveResult>>>(mutation)
  const reloadControllerRef = useRef<AbortController | null>(null)
  const skipBlurRef = useRef(false)
  const [resetNonce, setResetNonce] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)
  const handleRetry = useCallback((): void => {
    setLoadError(null)
    setReloadNonce(value => value + 1)
  }, [])

  const syncMutation = useCallback((next: StrategyMutationState<() => Promise<SaveResult>>): void => {
    mutationRef.current = next
    setMutation(next)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      reloadControllerRef.current?.abort()
    }
  }, [])

  const face = useStartupFace(props.store, sessionId)

  const reload = useCallback(async (signal: AbortSignal): Promise<void> => {
    await load(sessionId, signal)
  }, [load, sessionId])

  useEffect(() => {
    const controller = new AbortController()
    reloadControllerRef.current?.abort()
    reloadControllerRef.current = controller
    setLoadError(null)
    void reload(controller.signal).catch((cause: unknown) => {
      if (controller.signal.aborted || !mountedRef.current) return
      warnUnlessAbort('company:strategy-panel load', cause)
      setLoadError(errorMessage(cause))
    })
    return () => {
      controller.abort()
      if (reloadControllerRef.current === controller) reloadControllerRef.current = null
      skipBlurRef.current = false
      // BUG-1211：切走/重载即作废旧 epoch 的 finally 与排队动作（A→B→A 的旧 save 不得解新 save 的 busy）。
      syncMutation(invalidateStrategySession(mutationRef.current))
    }
  }, [reload, reloadNonce, syncMutation])

  const runCommit = useCallback(async (
    targetSession: SessionId,
    epoch: number,
    action: () => Promise<SaveResult>,
  ): Promise<void> => {
    setFeedback(initialStrategyFeedbackState())
    try {
      const result = await action()
      if (!mountedRef.current || !isCurrentStrategyEpoch(mutationRef.current, epoch)) return
      if (!result.ok) {
        // 盲审 blocker：保存失败时丢弃排队动作（不能让它自动执行并清掉失败提示）。
        syncMutation(discardStrategyQueue(mutationRef.current, epoch))
        setFeedback(setStrategyErrorFeedback(targetSession, result.message))
        return
      }
      reloadControllerRef.current?.abort()
      const controller = new AbortController()
      reloadControllerRef.current = controller
      await load(targetSession, controller.signal)
    } catch (cause) {
      if (!mountedRef.current || !isCurrentStrategyEpoch(mutationRef.current, epoch)) return
      syncMutation(discardStrategyQueue(mutationRef.current, epoch))
      setFeedback(setStrategyErrorFeedback(targetSession, errorMessage(cause)))
    } finally {
      if (mountedRef.current && isCurrentStrategyEpoch(mutationRef.current, epoch)) {
        const next = completeStrategyCommit(mutationRef.current, epoch, activeSessionRef.current)
        syncMutation(next.state)
        if (next.nextCommit !== null && next.state.kind === 'saving') {
          void runCommit(next.nextCommit.sessionId, next.state.epoch, next.nextCommit.action)
        }
      }
    }
  }, [load, syncMutation])

  const commit = useCallback((action: () => Promise<SaveResult>): void => {
    const transition = beginOrQueueStrategyCommit(mutationRef.current, sessionId, action)
    syncMutation(transition.state)
    if (transition.startedEpoch === null) {
      // BUG-1192/1234：在途保存期间改动进入 FIFO 队列，等当前保存结束再跑。
      return
    }
    void runCommit(sessionId, transition.startedEpoch, action)
  }, [runCommit, sessionId, syncMutation])

  const optionsUnreadable = face.optionsProblem === 'unreadable'
  // BUG-1235：options 读坏（EMPTY）不是「内容里没有这个值」——此时不判 invalid，只出 unreadable 横幅。
  const rawRows = startupRows(face.settings, face.options)
  const rows = optionsUnreadable
    ? rawRows.map(row => (row.field === 'wiki' ? row : { ...row, invalid: false }))
    : rawRows
  // 设置文件坏了/读不到必须说（BUG-297）：此前静默折成 auto，看起来像「你从来没设过」。
  const settingsProblem = face.settingsProblem ?? null
  const nothingToPick = !optionsUnreadable && face.options.productTypes.length === 0 && face.options.deliveryModes.length === 0
  // 检查对得上 current settings 且有时间戳，才允许把 wiki 结论说成「现在」。
  const checkCurrent = face.settings.wiki !== null
    && face.options.wikiCheck.value === face.settings.wiki
    && face.options.wikiCheck.checkedAt !== null

  if (!face.loaded) {
    // BUG-1236：首读前 store 的 EMPTY 不是「全自动 / 没有可选项」——只渲染阅读中，不冒充实值。
    return (
      <PanelFrame title={t('tabs.strategy.label')} tone="structure" tabProps={props} refreshLabel={t('strategy.refresh')} compact={props.compact === true}>
        <div className={cx(s['wk-strategy-panel'])}>
          <h2 className={cx(s['wk-strategy-heading'])}>{t('strategy.title')}</h2>
          <p className={cx(s['wk-strategy-sub'])}>{t('strategy.subtitle')}</p>
          {loadError !== null ? (
            <>
              <p className={cx(s['wk-strategy-error'])} role="alert" data-strategy-load-error="">
                {loadError}
              </p>
              <Button size="sm" variant="outline" data-strategy-retry="" onClick={handleRetry}>
                {t('common.retry')}
              </Button>
            </>
          ) : (
            <p className={cx(s['wk-strategy-empty'])} data-strategy-loading="">{t('strategy.loading')}</p>
          )}
        </div>
      </PanelFrame>
    )
  }

  return (
    <PanelFrame title={t('tabs.strategy.label')} tone="structure" tabProps={props} refreshLabel={t('strategy.refresh')} compact={props.compact === true}>
      <div className={cx(s['wk-strategy-panel'])}>
        <h2 className={cx(s['wk-strategy-heading'])}>{t('strategy.title')}</h2>
        <p className={cx(s['wk-strategy-sub'])}>{t('strategy.subtitle')}</p>
        {error === null ? null : <p className={cx(s['wk-strategy-error'])} role="status">{t('strategy.saveFailed', { message: error })}</p>}
        {optionsUnreadable ? <p className={cx(s['wk-strategy-error'])} role="status">{t('strategy.optionsUnreadable')}</p> : null}
        {settingsProblem === 'corrupt' ? (
          <p className={cx(s['wk-strategy-error'])} role="status">
            {face.settingsField === undefined
              ? t('strategy.settingsCorrupt')
              : t('strategy.settingsFieldCorrupt', {
                field: face.settingsField === 'productType'
                  ? t('strategy.field.productType')
                  : face.settingsField === 'deliveryMode'
                    ? t('strategy.field.deliveryMode')
                    : t('strategy.field.wiki'),
              })}
          </p>
        ) : null}
        {settingsProblem === 'unsupported' ? <p className={cx(s['wk-strategy-error'])} role="status">{t('strategy.settingsUnsupported')}</p> : null}
        {settingsProblem === 'unreadable' ? <p className={cx(s['wk-strategy-error'])} role="status">{t('strategy.settingsUnreadable')}</p> : null}
        {(optionsUnreadable || settingsProblem !== null) ? (
          <Button size="sm" variant="outline" data-strategy-retry="" disabled={busy} onClick={handleRetry}>
            {t('common.retry')}
          </Button>
        ) : null}
        {nothingToPick ? <p className={cx(s['wk-strategy-empty'])}>{t('strategy.noOptions')}</p> : null}
        <div className={cx(s['wk-strategy-rows'])} data-strategy-rows="">
          {rows.map(row => (
            <StrategyRow
              key={`${String(sessionId)}:${row.field}`}
              row={row}
              t={t}
              busy={busy}
              wikiCheck={face.options.wikiCheck}
              checkCurrent={checkCurrent}
              templatePath={face.options.wikiTemplate}
              skipBlurRef={skipBlurRef}
              resetNonce={resetNonce}
              defaultProductType={props.defaultProductType}
              compact={props.compact}
              onPick={(field, value) => { commit(() => save(sessionId, field, value)) }}
              onWiki={(value) => { commit(() => save(sessionId, 'wiki', value)) }}
            />
          ))}
        </div>
        <p className={cx(s['wk-strategy-hint'])}>{t('strategy.hint.noSave')}</p>
        {props.compact === true ? null : <p className={cx(s['wk-strategy-hint'])}>{t('strategy.hint.close')}</p>}
        <Button
          size="sm"
          variant="ghost"
          className={cx(s['wk-strategy-reset'])}
          disabled={busy}
          {...skipBlurButtonHandlers(skipBlurRef)}
          onClick={() => {
            skipBlurRef.current = false
            setResetNonce(value => value + 1)
            commit(() => reset(sessionId))
          }}
        >
          {t('strategy.reset')}
        </Button>
      </div>
    </PanelFrame>
  )
}
