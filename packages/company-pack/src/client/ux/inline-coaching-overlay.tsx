/**
 * V6.5 Slice 4 · 原位「一句话立规矩」浮层（`shell.overlay` list 槽）。
 *
 * 董事长无需跳离当前会审对话进入重型多栏培养工坊：
 * - 默认选中当前回复高管，可一键切换 6 位高管；
 * - 输入一句话直调人侧 `/cultivation enact <role> ...`（零模型写权，完整落盘记录 + frontmatter 自检）；
 * - 生效后广播 `CULTIVATION_CHANGED_EVENT` 实时刷新 HQ，并通过 DSH 原生 Toast 给出 1-click「撤销」
 *   （直调 `/cultivation revoke --role=<role> <slug>` 原子回滚）。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, Input, Modal, Pill } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { isRoleId, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole, type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { resolveRootSessionId } from '../contract/workspace-text.ts'
import { isImeComposing } from '../contract/ime.ts'
import { WORK_TEXT_LIMIT } from '../../lib/cultivation/cultivation.ts'
import {
  correctLine,
  enactLine,
  parseEnactedSlug,
  resolveDraftProblem,
  revokeLine,
  suggestLine,
  type CultivationActionsFactory,
} from '../contract/cultivation-actions.ts'
import type { COMPANY_NS } from '../locales.ts'
import { roleText } from '../roles.ts'
import { RolePillContent } from '../contract/RoleBadge.tsx'
import type { CompanyToastSource } from './company-toast.tsx'
import { useViewerSeats, type ViewerSeatsStore } from '../contract/viewer-seats.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './inline-coaching-overlay.module.css'
import uxSharedCss from './ux-shared.module.css'

export const INLINE_COACHING_OVERLAY_ID = 'company-inline-coaching-overlay' as const

export interface InlineCoachingRequest {
  readonly sessionId: SessionId
  readonly defaultRole?: RoleId | undefined
  readonly contextToken?: string | undefined
  readonly work?: string | undefined
  readonly filePath?: string | undefined
  readonly messageId?: string | undefined
  /** 培养卡 2026-12-09 S3（事故现场）：划选 / 消息下入口带进来的现场引文；提交时作为 --work= 依据（优先于 messageId 出处）。 */
  readonly sceneText?: string | undefined
}

/** 选区现场的可提交摘录（BUG-692 / BUG-956）：按码点边界裁剪，绝不劈裂 UTF-16 代理对。 */
export function clipCoachingScene(text: string): string {
  const trimmed = text.trim()
  if (trimmed.length <= WORK_TEXT_LIMIT) return trimmed
  let end = WORK_TEXT_LIMIT
  const code = trimmed.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end -= 1
  return trimmed.slice(0, end)
}

export interface InlineCoachingStore {
  readonly store: ObservableSnapshot<InlineCoachingRequest | null>
  readonly open: (req: InlineCoachingRequest) => void
  readonly close: () => void
}

/** 创建原位一句话立规矩浮层仓（作用域归 `apply` 闭包，无模块全局单例）。 */
export function createInlineCoachingStore(): InlineCoachingStore {
  const store = createSnapshotStore<InlineCoachingRequest | null>(null)
  return {
    store,
    open(req) { store.set(req) },
    close() { store.set(null) },
  }
}

export interface InlineCoachingWorkshopDraft {
  readonly expectation?: string | undefined
  readonly body?: string | undefined
  readonly work?: string | undefined
  readonly sceneText?: string | undefined
  readonly filePath?: string | undefined
  readonly messageId?: string | undefined
  readonly sessionId?: SessionId | undefined
}

export interface InlineCoachingOverlayInjected {
  readonly hooks: { readonly coachingRequest: ObservableSnapshot<InlineCoachingRequest | null> }
  readonly close: () => void
  readonly cultivationActions: CultivationActionsFactory
  readonly toastSource: CompanyToastSource
  readonly openWorkshop?: ((roleId: RoleId, draft?: InlineCoachingWorkshopDraft) => void) | undefined
  readonly viewerSeatsStore?: ViewerSeatsStore | undefined
  readonly leadOf?: ((sessionId: SessionId) => SessionId) | undefined
}

export type InlineCoachingOverlayProps =
  PropsRuntime<'shell.overlay'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<InlineCoachingOverlayInjected>

/** 挂在 `shell.overlay` 的原位一句话立规矩浮层（DSH 原生 Modal）。 */
export function InlineCoachingOverlay({
  useCoachingRequest,
  close,
  cultivationActions,
  toastSource,
  openWorkshop,
  viewerSeatsStore,
  leadOf,
  useSessions,
  t,
}: InlineCoachingOverlayProps): ReactNode {
  const request = useCoachingRequest((state: InlineCoachingRequest | null) => state)
  const seqRef = useRef(0)
  const prevRequestRef = useRef<InlineCoachingRequest | null>(null)
  if (request !== prevRequestRef.current) {
    prevRequestRef.current = request
    if (request !== null) seqRef.current += 1
  }
  if (request === null) return null
  return (
    <InlineCoachingOverlayBody
      key={seqRef.current}
      request={request}
      close={close}
      cultivationActions={cultivationActions}
      toastSource={toastSource}
      openWorkshop={openWorkshop}
      viewerSeatsStore={viewerSeatsStore}
      leadOf={leadOf}
      useSessions={useSessions}
      t={t}
    />
  )
}

function InlineCoachingOverlayBody({
  request,
  close,
  cultivationActions,
  toastSource,
  openWorkshop,
  viewerSeatsStore,
  leadOf,
  useSessions,
  t,
}: Pick<
  InlineCoachingOverlayProps,
  'close' | 'cultivationActions' | 'toastSource' | 'openWorkshop' | 'viewerSeatsStore' | 'leadOf' | 'useSessions' | 't'
> & { readonly request: InlineCoachingRequest }): ReactNode {
  const viewerSeats = useViewerSeats(viewerSeatsStore)
  const initialRole: RoleId = request.defaultRole !== undefined && isRoleId(request.defaultRole)
    ? request.defaultRole
    : viewerSeats.primarySeat
  const [role, setRole] = useState<RoleId>(initialRole)
  const [expectation, setExpectation] = useState('')
  const [detail, setDetail] = useState('')
  const [scene, setScene] = useState<string | undefined>(request.sceneText)
  const [submitting, setSubmitting] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const mountedRef = useRef(true)
  const submittingRef = useRef(false)

  // BUG-673 / BUG-829：命令经 `leadOf` 归并到 Lead 根会话；判断 `isSelfRole` 必须比对实际执行会话（Lead）的角色，
  // 避免子代理 `child-cfo` 上点「先记一笔」发出不带目标角色的 `/cultivation correct` 而错投给 `lead-ceo`。
  const sessionRole = useSessions((state: DelegationSessionStoreLike) => {
    const byId = state.byId ?? {}
    const projectionsBySession = state.projectionsBySession ?? {}
    const commandSessionId = leadOf !== undefined
      ? leadOf(request.sessionId)
      : (resolveRootSessionId(byId, String(request.sessionId), projectionsBySession) ?? request.sessionId)
    return resolveSessionDisplayRole(commandSessionId, { byId, projectionsBySession })
  })

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const lang = t('meta.language') === 'en' ? 'en' : 'zh'
  const sessionId = request.sessionId
  const isRemoteColleague = viewerSeats.mode === 'multi-node'
    && viewerSeats.self !== undefined
    && role !== viewerSeats.self

  // 培养卡 S3：现场引文优先作为依据（选中的那几句就是事故点），无现场时回落既有的文件 / 消息出处。
  const derivedWork = (): string | undefined => {
    // BUG-692：宿主 --work= 上限 2000；长选区必须截断成可提交的摘录（完整现场仍留在 scene 里展示）。
    if (scene !== undefined && scene.trim() !== '') return clipCoachingScene(scene)
    return request.work
      ?? (typeof request.filePath === 'string' && request.filePath.trim() !== ''
        ? request.filePath.trim()
        : typeof request.messageId === 'string' && request.messageId.trim() !== ''
          ? `message:${request.messageId.trim()}`
          : undefined)
  }

  const composeBody = (): string => {
    const scenePart = scene !== undefined && scene.trim() !== ''
      ? `${t('coaching.sceneBodyPrefix')}${clipCoachingScene(scene)}`
      : ''
    const composed = [detail.trim(), scenePart].filter(part => part !== '').join('\n')
    return composed !== '' ? composed : expectation.trim()
  }

  const handleSubmit = async (): Promise<void> => {
    if (submittingRef.current || submitting) return
    const derivedWork0 = derivedWork()
    const draft = isRemoteColleague
      ? suggestLine(role, expectation, composeBody(), viewerSeats.self, request.contextToken, derivedWork0, lang)
      : enactLine(role, expectation, detail, request.contextToken, derivedWork0, lang)
    if (!draft.ok) {
      setErrorText(resolveDraftProblem(draft.problem, lang))
      return
    }
    submittingRef.current = true
    setSubmitting(true)
    setErrorText(null)
    try {
      const actions = cultivationActions(sessionId)
      const outcome = await actions.run(draft.line)
      if (!mountedRef.current) return
      if (!outcome.ok) {
        submittingRef.current = false
        setSubmitting(false)
        setErrorText(outcome.text)
        return
      }
      const enactedRole = role
      const roleDisplay = roleText(enactedRole, 'short', t)
      if (isRemoteColleague) {
        submittingRef.current = false
        setSubmitting(false)
        close()
        toastSource.notify(t('coaching.suggestedToast', { role: roleDisplay }), 'success')
        return
      }
      const enactedSlug = parseEnactedSlug(outcome.text)
      submittingRef.current = false
      setSubmitting(false)
      close()
      let undoing = false
      const toastSeq = toastSource.notify(t('coaching.enactedToast', { role: roleDisplay }), {
        tone: 'success',
        holdMs: 8000,
        ...(enactedSlug === null ? {} : {
          actions: [{
            label: t('coaching.undo'),
            prefix: ' · ',
            onClick: () => {
              if (undoing) return
              undoing = true
              toastSource.dismiss(toastSeq)
              const draft = revokeLine(enactedSlug, enactedRole, lang)
              if (!draft.ok) {
                undoing = false
                toastSource.notify(t('coaching.undoFailed', { message: resolveDraftProblem(draft.problem, lang) }))
                return
              }
              void cultivationActions(sessionId).run(draft.line).then((revoked) => {
                if (revoked.ok) {
                  toastSource.notify(t('coaching.undoneToast'), 'success')
                } else {
                  undoing = false
                  toastSource.notify(t('coaching.undoFailed', { message: revoked.text }))
                }
              }).catch((error: unknown) => {
                // BUG-1048：撤销 Promise 拒绝时复位 undoing 并弹失败 Toast，防永久锁死与 unhandled rejection。
                undoing = false
                toastSource.notify(t('coaching.undoFailed', { message: error instanceof Error ? error.message : String(error) }))
              })
            },
          }],
        }),
      })
    } catch (error) {
      if (!mountedRef.current) return
      submittingRef.current = false
      setSubmitting(false)
      setErrorText(error instanceof Error ? error.message : String(error))
    }
  }

  // 培养卡 2026-12-09 S3：「先记一笔，回头再定」——不当场生效，存为待批记录进培养专页。
  // 目标 = 所选角色；`correct`（目标 = 会话本人角色）与 `suggest`（指向别的角色）按会话角色择一，
  // 冷会话读不到角色时再按宿主双语拒绝文案降级（BUG-673）。无现场且未展开「可选」细节时，
  // 正文与 `/cultivation enact` 同口径回落期望句（BUG-670）——按钮可点就必须能提交。
  const handleDefer = async (): Promise<void> => {
    if (submittingRef.current || submitting) return
    submittingRef.current = true
    setSubmitting(true)
    setErrorText(null)
    try {
      const work = derivedWork()
      const scenePart = scene !== undefined && scene.trim() !== ''
        ? `${t('coaching.sceneBodyPrefix')}${clipCoachingScene(scene)}`
        : ''
      const composed = [detail.trim(), scenePart].filter(part => part !== '').join('\n')
      const body = composed !== '' ? composed : expectation.trim()
      const isSelfRole = sessionRole !== undefined && isRoleId(sessionRole) && sessionRole === role
      const primary = isSelfRole
        ? correctLine(expectation, body, request.contextToken, work, lang)
        : suggestLine(role, expectation, body, undefined, request.contextToken, work, lang)
      if (!primary.ok) {
        submittingRef.current = false
        setSubmitting(false)
        setErrorText(resolveDraftProblem(primary.problem, lang))
        return
      }
      const actions = cultivationActions(sessionId)
      let outcome = await actions.run(primary.line)
      if (!isSelfRole && !outcome.ok && /自己|your own role/i.test(outcome.text)) {
        const fallback = correctLine(expectation, body, request.contextToken, work, lang)
        if (fallback.ok) outcome = await actions.run(fallback.line)
      }
      if (!mountedRef.current) return
      if (!outcome.ok) {
        submittingRef.current = false
        setSubmitting(false)
        setErrorText(outcome.text)
        return
      }
      submittingRef.current = false
      setSubmitting(false)
      close()
      toastSource.notify(t('coaching.deferredToast', { role: roleText(role, 'short', t) }), 'success')
    } catch (error) {
      if (!mountedRef.current) return
      submittingRef.current = false
      setSubmitting(false)
      setErrorText(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div data-company-inline-coaching="">
      <Modal
        open
        className={cx(s['wk-coaching-modal'])}
        contentClassName={cx(s['wk-coaching-modal-content'])}
        onClose={() => { if (!submitting) close() }}
        title={t('coaching.title')}
        closeLabel={t('coaching.cancel')}
        footer={(
          <div className={cx(s['wk-coaching-footer'])}>
            <div className={cx(s['wk-coaching-footer-left'])}>
              {isRemoteColleague ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={submitting || expectation.trim() === ''}
                  data-coaching-defer=""
                  onClick={() => { void handleDefer() }}
                >
                  {t('coaching.defer')}
                </Button>
              )}
              {openWorkshop !== undefined ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={submitting}
                  data-coaching-open-workshop=""
                  onClick={() => {
                    const chosen = role
                    const draft: InlineCoachingWorkshopDraft = {
                      ...(expectation.trim() === '' ? {} : { expectation: expectation.trim() }),
                      ...(detail.trim() === '' ? {} : { body: detail.trim() }),
                      ...(scene !== undefined && scene.trim() !== '' ? { work: scene.trim(), sceneText: scene.trim() } : {}),
                      ...(request.filePath === undefined ? {} : { filePath: request.filePath }),
                      ...(request.messageId === undefined ? {} : { messageId: request.messageId }),
                      sessionId: request.sessionId,
                    }
                    close()
                    openWorkshop(chosen, draft)
                  }}
                >
                  {t('coaching.openWorkshop')}
                </Button>
              ) : null}
            </div>
            <div className={cx(s['wk-coaching-footer-right'])}>
              <Button size="sm" variant="ghost" disabled={submitting} onClick={close}>
                {t('coaching.cancel')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={submitting || expectation.trim() === ''}
                data-coaching-submit=""
                onClick={() => { void handleSubmit() }}
              >
                {submitting ? t('coaching.submitting') : isRemoteColleague ? t('coaching.suggestSubmit') : t('coaching.submit')}
              </Button>
            </div>
          </div>
        )}
      >
        <div className={cx(s['wk-coaching-body'])}>
          {scene !== undefined && scene.trim() !== '' ? (
            <div className={cx(s['wk-coaching-scene'])} data-coaching-scene="">
              <div className={cx(s['wk-coaching-scene-head'])}>
                <span className={cx(primitivesCss['wk-meta'])}>{t('coaching.sceneLabel')}</span>
                <Button size="sm" variant="ghost" disabled={submitting} data-coaching-scene-remove="" onClick={() => { setScene(undefined) }}>
                  {t('coaching.sceneRemove')}
                </Button>
              </div>
              <blockquote className={cx(s['wk-coaching-scene-quote'])}>{scene}</blockquote>
              {scene.length > WORK_TEXT_LIMIT ? (
                <div className={cx(primitivesCss['wk-meta'])} data-coaching-scene-clipped="">
                  {t('coaching.sceneClipped', { limit: WORK_TEXT_LIMIT })}
                </div>
              ) : null}
            </div>
          ) : null}
          <p className={cx(primitivesCss['wk-meta'])}>{t('coaching.subtitle')}</p>
          <div className={cx(s['wk-coaching-field'])}>
            <span className={cx(s['wk-coaching-label'])}>{t('coaching.targetRole')}</span>
            <div className={cx(uxSharedCss['wk-hq-role-switcher'])} role="group" aria-label={t('coaching.targetRole')}>
              {ROLE_IDS.map(roleId => (
                <Pill
                  key={roleId}
                  active={role === roleId}
                  aria-pressed={role === roleId}
                  disabled={submitting}
                  data-coaching-role={roleId}
                  onClick={() => { if (!submitting) setRole(roleId) }}
                >
                  <RolePillContent roleId={roleId} t={t} />
                </Pill>
              ))}
            </div>
          </div>
          <div className={cx(s['wk-coaching-field'])}>
            <label className={cx(s['wk-coaching-label'])} htmlFor="wk-inline-coaching-expectation">
              {t('coaching.expectationLabel')}
            </label>
            <Input
              id="wk-inline-coaching-expectation"
              value={expectation}
              disabled={submitting}
              placeholder={t('coaching.expectationPlaceholder')}
              data-coaching-expectation=""
              data-modal-autofocus=""
              onChange={(event) => {
                setExpectation(event.currentTarget.value)
                if (errorText !== null) setErrorText(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !isImeComposing(event) && expectation.trim() !== '') {
                  event.preventDefault()
                  void handleSubmit()
                }
              }}
            />
          </div>
          <details className={cx(s['wk-coaching-detail-wrap'])}>
            <summary className={cx(primitivesCss['wk-ops-details-summary'])}>{t('coaching.detailToggle')}</summary>
            <textarea
              className={cx(uxSharedCss['wk-decision-custom-input'])}
              rows={2}
              disabled={submitting}
              aria-label={t('coaching.detailToggle')}
              placeholder={t('coaching.detailPlaceholder')}
              data-coaching-detail=""
              value={detail}
              onChange={(event) => { setDetail(event.currentTarget.value) }}
            />
          </details>
          {errorText !== null ? (
            <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-coaching-error="">{errorText}</p>
          ) : null}
        </div>
      </Modal>
    </div>
  )
}
