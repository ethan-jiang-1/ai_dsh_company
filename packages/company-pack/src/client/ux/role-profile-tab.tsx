/** 高管档案右栏页签（W5 从 company-resources.tsx 抽出）。 */
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS, type CompanyKey } from '../locales.ts'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import { isFloatingPaneInfo } from '../contract/PanelFrame.tsx'
import { parseCompanyRoleTarget } from '../contract/resource-addresses.ts'
import { ledgerInline } from '../contract/ledger-helpers.tsx'
import primitivesCss from '../contract/primitives.module.css'
import uxSharedCss from './ux-shared.module.css'
import s from './company-resources.module.css'
import { renderPartialWarning, translateResourceFailure } from './company-resources-plumbing.tsx'
import { useRefreshableResource } from './company-resource-refresh.ts'
import type { CompanyRoleResourceData } from '../contract/motion-resource-text.ts'

export interface RoleProfileInjected {
  readonly startRoleSession: (roleId: RoleId, sessionId?: SessionId) => void
  readonly openCultivation: (roleId?: RoleId) => void
  readonly openMotion: (sessionId: SessionId, slug: string) => void
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<CompanyRoleResourceData>>) | undefined
  readonly closeRightbar?: (() => void) | undefined
}

export type RoleProfileTabProps =
  PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<RoleProfileInjected>

function roleCharterKey(roleId: RoleId): CompanyKey {
  return `roleProfile.${roleId}.charter`
}

function roleRedlineKey(roleId: RoleId): CompanyKey {
  return `roleProfile.${roleId}.redline`
}

/** 高管档案右栏页签体：职责宪章、红线边界、近期参与动议与一键发起会话/培养。 */
export function RoleProfileTab({
  sessionId,
  useTabInfo,
  useResource,
  startRoleSession,
  openCultivation,
  openMotion,
  reloadResource,
  closeRightbar,
  t,
}: RoleProfileTabProps): ReactNode {
  const info = useTabInfo()
  const address = info.tab.contentId
  const baseSnap = useResource<'company-role'>(address)
  const { snap } = useRefreshableResource({
    address,
    baseSnap,
    reloadResource,
    tabActions: info.tab.actions,
    warnScope: 'company:role-refresh',
  })
  const target = parseCompanyRoleTarget(address)
  const roleId = snap.value?.roleId ?? target?.roleId ?? null
  // BUG-547：按 provider 真正读台账的会话打开动议，而不是右栏宿主会话（跨盘/standard 时会找不到）。
  const scopedSessionId = snap.value?.sessionId ?? target?.sessionId ?? sessionId

  if (roleId === null) {
    return (
      <div className={cx(s['wk-resource-pane'])} data-company-resource="role">
        <div className={cx(primitivesCss['wk-error'])}>{t('resource.role.notFound')}</div>
      </div>
    )
  }

  const isLoading = snap.status === 'loading' && snap.value === undefined
  const roleFailure = snap.status === 'failed'
    ? translateResourceFailure(snap.failure, t, 'resource.role.notFound')
    : null
  const label = roleText(roleId, 'label', t)
  const full = roleText(roleId, 'full', t)
  const recentMotions = snap.value?.recentMotions ?? []
  const truncationTokens = (snap.value?.partialWarnings ?? []).filter(tok => tok.key === 'resource.role.recentTruncated')
  const errorTokens = (snap.value?.partialWarnings ?? []).filter(tok => tok.key !== 'resource.role.recentTruncated')
  const roleTruncatedNote = renderPartialWarning(truncationTokens, undefined, t)
  const roleErrorWarning = renderPartialWarning(errorTokens, truncationTokens.length > 0 ? undefined : snap.value?.partialWarning, t)
  return (
    <div className={cx(s['wk-resource-pane'])} data-company-resource="role" data-role={roleId}>
      <header className={cx(s['wk-resource-header'])}>
        <div className={cx(s['wk-resource-title-row'])}>
          <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={roleId}>{roleText(roleId, 'short', t)}</span>
          <div>
            <h3 className={cx(s['wk-resource-title'])}>{label}</h3>
            {full !== '' && !label.includes(full) ? (
              <div className={cx(primitivesCss['wk-meta'])}>{full}</div>
            ) : null}
          </div>
          {!isFloatingPaneInfo(info) && info.sidebar.fullscreen && closeRightbar !== undefined ? (
            <Button size="sm" variant="outline" data-company-narrow-close="" onClick={closeRightbar}>
              {t('layout.closeRightbar')}
            </Button>
          ) : null}
        </div>
        {roleFailure !== null ? <div className={cx(primitivesCss['wk-error'])} role="status">{roleFailure}</div> : null}
        <div className={cx(uxSharedCss['wk-resource-actions'])}>
          <Button
            size="sm"
            variant="primary"
            data-role-start-session=""
            onClick={() => { startRoleSession(roleId, scopedSessionId) }}
          >
            {t('resource.role.startSession')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-role-cultivate=""
            onClick={() => { openCultivation(roleId) }}
          >
            {t('resource.role.cultivate')}
          </Button>
        </div>
      </header>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.charterHeading')}</div>
        <p className={cx(uxSharedCss['wk-resource-summary'])}>{t(roleCharterKey(roleId))}</p>
      </section>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.redlineHeading')}</div>
        <p className={cx(uxSharedCss['wk-resource-summary'])}>{t(roleRedlineKey(roleId))}</p>
      </section>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.recentHeading')}</div>
        {roleErrorWarning !== null ? (
          <div className={cx(primitivesCss['wk-error'])} role="status">{roleErrorWarning}</div>
        ) : null}
        {roleTruncatedNote !== null ? (
          <div className={cx(primitivesCss['wk-meta'])} role="status" data-role-recent-truncated="">{roleTruncatedNote}</div>
        ) : null}
        {isLoading ? (
          <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-loading'])}>{t('resource.role.loading')}</div>
        ) : recentMotions.length === 0 ? (
          <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-empty'])}>{t('resource.role.recentEmpty')}</div>
        ) : (
          <div className={cx(primitivesCss['wk-list'], s['wk-role-motions'])}>
            {recentMotions.map(item => (
              <button
                key={item.slug}
                type="button"
                className={cx(primitivesCss['wk-row-button'], s['wk-role-motion-row'])}
                onClick={() => { openMotion(scopedSessionId, item.slug) }}
              >
                <span className={cx(s['wk-role-motion-head'])}>
                  <span className={cx(s['wk-role-motion-slug'])}>{item.slug}</span>
                  <span className={cx(primitivesCss['wk-meta'], s['wk-role-motion-meta'])}>{item.date}</span>
                </span>
                <span className={cx(primitivesCss['wk-row-task'])}>{ledgerInline(item.summary)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}


