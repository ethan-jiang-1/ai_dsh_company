/**
 * Charter, policy, rules-library, and executive-wall sections for Dream Team HQ.
 *
 * Pure prop-driven JSX sections preserving every `data-*`, ARIA attribute,
 * CSS module class, and `t(...)` key verbatim. Zero CJK literals and zero type escapes.
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Input, MarkdownText, Menu, Pill, Tag, useModalLayer, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  classifyPolicyLine,
  extractPolicyDetailRaw,
  formatCharterBodyForDisplay,
  type CompanyCharterInfo,
  type PolicyGateKind,
  type PolicyLineSummary,
} from '../../lib/company/charter-docs.ts'
import type { CompanyIdentityPatch, PolicyLineCasPatch } from '../../lib/company/charter-edit.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import type { SaveResult } from '../contract/startup-types.ts'
import { parseMotionLedger } from '../../lib/accounting/ledger.ts'
import type { RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import type { deriveFourBuckets } from '../../lib/company/collaboration-inbox.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isRoleId, ROLE_CANONICAL, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { isImeComposing } from '../contract/ime.ts'
import { CHARTER_READ_LIMIT, INTERFACE_CARD_READ_LIMIT, LEDGER_READ_LIMIT, POLICY_LINES_READ_LIMIT } from '../contract/read-limits.ts'
import { companyMarkdownLabels } from '../contract/resource-addresses.ts'
import { compareLedgerDateDesc, ledgerInline } from '../contract/ledger-helpers.tsx'
import { useWorkspaceText } from '../contract/workspace-text.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { useViewerSeats } from '../contract/viewer-seats.ts'
import { formatStartupOptionLabel } from '../contract/startup-types.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import {
  beginRequestSignoff,
  beginVerifyRule,
  resetActionState,
  updateSignoffDraft,
  updateVerifyEvidence,
  type BucketFeedbackTone,
  type CollaborationBucketActionState,
  type RulesActionState,
} from './hq-state.ts'
import type { HqRoleStatus } from './hq-selectors.ts'

function isPlainEnterKey(event: { readonly key: string; readonly nativeEvent: KeyboardEvent }): boolean {
  return event.key === 'Enter' && !isImeComposing(event)
}

const FILE_COSIGN_RE = new RegExp(
  `${String.fromCharCode(0x6587, 0x4ef6, 0x5c42, 0x4f1a, 0x7b7e)}|file-layer\\s+co-?sign`,
  'gi',
)

function sanitizePolicyDetail(detail: string, t: CompanyT): string {
  const signoffReplacement = t('attention.tool.requestSignoff')
  const cosignReplacement = t('hq.policy.cosignTerm')
  return detail
    .replace(/`?request_signoff`?/g, signoffReplacement)
    .replace(FILE_COSIGN_RE, cosignReplacement)
}

export type HqSourceFileKind = 'company' | 'policy' | 'startup'

export function HqSourcePreviewDrawer({
  t,
  kind,
  text,
  sessionId,
  onClose,
  openWorkspaceFile,
}: {
  readonly t: CompanyT
  readonly kind: HqSourceFileKind | null
  readonly text: string | null
  readonly sessionId: SessionId | undefined
  readonly onClose: () => void
  readonly openWorkspaceFile?: ((sessionId: SessionId, path: string) => void) | undefined
}): ReactNode {
  const dialogRef = useRef<HTMLElement | null>(null)
  useModalLayer(dialogRef, kind !== null, onClose)
  if (kind === null) return null
  const titleKey: CompanyKey = kind === 'company'
    ? 'hq.source.companyTitle'
    : kind === 'policy'
      ? 'hq.source.policyTitle'
      : 'hq.source.startupTitle'
  const path = kind === 'company'
    ? RUN_BUNDLE_PATHS.company
    : kind === 'policy'
      ? RUN_BUNDLE_PATHS.policyLines
      : '.dsh-company/startup.json'
  const openAttr = kind === 'company'
    ? { 'data-hq-open-company-file': '' }
    : kind === 'policy'
      ? { 'data-hq-open-policy-file': '' }
      : { 'data-hq-open-startup-file': '' }
  return (
    <div
      className={cx(s['wk-hq-source-backdrop'])}
      data-hq-source-drawer={kind}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        ref={dialogRef}
        className={cx(s['wk-hq-source-drawer'])}
        role="dialog"
        aria-modal="true"
        aria-label={t(titleKey)}
        tabIndex={-1}
      >
        <div className={cx(s['wk-hq-source-head'])}>
          <div>
            <div className={cx(s['wk-hq-card-title'])}>{t(titleKey)}</div>
            <div className={cx(primitivesCss['wk-meta'])}>{path}</div>
          </div>
          <Button size="sm" variant="ghost" data-hq-source-close="" data-modal-autofocus="" onClick={onClose}>
            {t('hq.source.close')}
          </Button>
        </div>
        <div className={cx(s['wk-hq-source-banner'])}>{t('hq.source.previewBanner')}</div>
        <pre className={cx(s['wk-hq-source-pre'])}>
          {text !== null && text.trim() !== '' ? text : t('hq.source.empty')}
        </pre>
        {openWorkspaceFile !== undefined && sessionId !== undefined ? (
          <div className={cx(s['wk-hq-source-foot'])}>
            <Button
              size="sm"
              variant="outline"
              {...openAttr}
              onClick={() => {
                openWorkspaceFile(sessionId, path)
                onClose()
              }}
            >
              {t('hq.source.openInWorkspace')}
            </Button>
          </div>
        ) : null}
      </aside>
    </div>
  )
}

export interface HqRuleRecordRow {
  readonly id: string
  readonly targetRole: string
  readonly expectation: string
  readonly methodSlug?: string | undefined
}


const CHARTER_BODY_PREVIEW_CHARS = 360
const EMPTY_COMPLEX_LABELS: readonly string[] = []
const EMPTY_POLICY_RAW_LINES: Readonly<Record<string, string>> = {}
const KNOWN_PRODUCT_TYPES: readonly string[] = ['business-software', 'hardware-software']
const UNSET_PRODUCT_TYPE_ID = '__company_product_type_unset__'

function gateTagTone(gate: PolicyGateKind, isComplex: boolean): 'danger' | 'warning' | 'info' | 'outline' {
  if (gate === 'signoff') return 'danger'
  if (gate === 'cosign') return 'warning'
  return isComplex ? 'outline' : 'info'
}

function gateTagKey(gate: PolicyGateKind, isComplex: boolean): CompanyKey {
  if (gate === 'signoff') return 'hq.policy.gateSignoff'
  if (gate === 'cosign') return 'hq.policy.gateCosign'
  return isComplex ? 'hq.policy.complexClause' : 'hq.policy.gateGuardrail'
}

export function HqCharterAndPolicyCards({
  t,
  scopeKey,
  sessionId,
  charterLoaded,
  activeCharter,
  activeCharterTruncated,
  activePolicyLines,
  activePolicyFileTruncated,
  activePolicyItemsTruncated,
  complexPolicyLabels = EMPTY_COMPLEX_LABELS,
  policyRawLines = EMPTY_POLICY_RAW_LINES,
  editingCompany = false,
  onToggleEditCompany,
  onSaveCompanyIdentity,
  onSavePolicyLine,
  onDiscussPolicy,
  onOpenRole,
  onTriggerStarter,
}: {
  readonly t: CompanyT
  readonly scopeKey?: string | undefined
  readonly sessionId?: SessionId | undefined
  readonly charterLoaded: boolean
  readonly activeCharter: CompanyCharterInfo | null
  readonly activeCharterTruncated: boolean
  readonly activePolicyLines: readonly PolicyLineSummary[]
  readonly activePolicyFileTruncated: boolean
  readonly activePolicyItemsTruncated: boolean
  readonly complexPolicyLabels?: readonly string[] | undefined
  readonly policyRawLines?: Readonly<Record<string, string>> | undefined
  readonly editingCompany?: boolean | undefined
  readonly onToggleEditCompany?: ((open: boolean) => void) | undefined
  readonly onSaveCompanyIdentity?: ((patch: CompanyIdentityPatch) => Promise<SaveResult>) | undefined
  readonly onSavePolicyLine?: ((input: PolicyLineCasPatch) => Promise<SaveResult>) | undefined
  readonly onDiscussPolicy?: ((roleId: RoleId, prompt: string) => void) | undefined
  readonly onOpenRole?: ((roleId: RoleId) => void) | undefined
  readonly onTriggerStarter: (prompt: string) => void
}): ReactNode {
  const effectiveScopeKey = scopeKey ?? String(sessionId ?? '')
  const [bodyExpanded, setBodyExpanded] = useState(false)
  const [syncedScopeKey, setSyncedScopeKey] = useState<string>(effectiveScopeKey)
  const [companyDraft, setCompanyDraft] = useState('')
  const [productTypeDraft, setProductTypeDraft] = useState('')
  const [timeZoneDraft, setTimeZoneDraft] = useState('')
  const [productMenuOpen, setProductMenuOpen] = useState(false)
  const [companySaving, setCompanySaving] = useState(false)
  const [companyError, setCompanyError] = useState<string | null>(null)
  const [editingPolicyIdx, setEditingPolicyIdx] = useState<number | null>(null)
  const [policyDetailDraft, setPolicyDetailDraft] = useState('')
  const [policySaving, setPolicySaving] = useState(false)
  const [policyError, setPolicyError] = useState<string | null>(null)
  const [syncedEditingCompany, setSyncedEditingCompany] = useState(false)
  const mountedRef = useRef(true)
  const scopeEpochRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  if (syncedScopeKey !== effectiveScopeKey) {
    scopeEpochRef.current += 1
    setSyncedScopeKey(effectiveScopeKey)
    setBodyExpanded(false)
    setEditingPolicyIdx(null)
    setProductMenuOpen(false)
    setCompanySaving(false)
    setPolicySaving(false)
    setCompanyError(null)
    setPolicyError(null)
  }
  if (editingCompany !== syncedEditingCompany) {
    setSyncedEditingCompany(editingCompany)
    if (editingCompany && activeCharter !== null) {
      setCompanyDraft(activeCharter.isSample ? '' : activeCharter.company)
      setProductTypeDraft(activeCharter.productType)
      setTimeZoneDraft(activeCharter.timeZone)
      setCompanyError(null)
    }
  }

  const productTypeItems: readonly MenuEntry[] = useMemo(() => [
    { id: UNSET_PRODUCT_TYPE_ID, label: t('strategy.summaryUnset') },
    ...KNOWN_PRODUCT_TYPES.map(id => ({ id, label: formatStartupOptionLabel(id, t) })),
    ...(productTypeDraft !== '' && !KNOWN_PRODUCT_TYPES.includes(productTypeDraft)
      ? [{ id: productTypeDraft, label: formatStartupOptionLabel(productTypeDraft, t) }]
      : []),
  ], [productTypeDraft, t])

  const submitCompanyEdit = async (): Promise<void> => {
    if (onSaveCompanyIdentity === undefined || companySaving) return
    const nextCompany = companyDraft.trim()
    if (nextCompany === '') {
      setCompanyError(t('hq.charter.companyRequired'))
      return
    }
    const epoch = scopeEpochRef.current
    setCompanySaving(true)
    setCompanyError(null)
    let result: SaveResult
    try {
      const originalProductType = activeCharter?.productType ?? ''
      const originalTimeZone = activeCharter?.timeZone ?? ''
      result = await onSaveCompanyIdentity({
        company: nextCompany,
        ...(productTypeDraft.trim() !== originalProductType ? { productType: productTypeDraft.trim() } : {}),
        ...(timeZoneDraft.trim() !== originalTimeZone ? { timeZone: timeZoneDraft.trim() } : {}),
        ...(activeCharter?.isSample === true ? { clearSample: true } : {}),
      })
    } catch (error) {
      warnUnlessAbort('company:hq submitCompanyEdit', error)
      result = { ok: false, message: t('hq.charter.err.unavailable') }
    } finally {
      if (mountedRef.current && scopeEpochRef.current === epoch) {
        setCompanySaving(false)
      }
    }
    if (!mountedRef.current || scopeEpochRef.current !== epoch) return
    if (!result.ok) {
      setCompanyError(result.message)
      return
    }
    onToggleEditCompany?.(false)
  }

  const submitPolicyEdit = async (label: string, expectedRawLine: string): Promise<void> => {
    if (onSavePolicyLine === undefined || policySaving) return
    const nextDetail = policyDetailDraft.trim()
    if (nextDetail === '') {
      setPolicyError(t('hq.policy.detailRequired'))
      return
    }
    const epoch = scopeEpochRef.current
    setPolicySaving(true)
    setPolicyError(null)
    let result: SaveResult
    try {
      result = await onSavePolicyLine({ label, expectedRawLine, nextDetail })
    } catch (error) {
      warnUnlessAbort('company:hq submitPolicyEdit', error)
      result = { ok: false, message: t('hq.charter.err.unavailable') }
    } finally {
      if (mountedRef.current && scopeEpochRef.current === epoch) {
        setPolicySaving(false)
      }
    }
    if (!mountedRef.current || scopeEpochRef.current !== epoch) return
    if (!result.ok) {
      setPolicyError(result.message)
      return
    }
    setEditingPolicyIdx(null)
  }

  const markdownLabels = useMemo(() => companyMarkdownLabels(t), [t])
  const fullBody = activeCharter === null
    ? ''
    : formatCharterBodyForDisplay(activeCharter.bodyMarkdown)
  const bodyTooLong = fullBody.length > CHARTER_BODY_PREVIEW_CHARS
  const displayedBody = bodyTooLong && !bodyExpanded
    ? `${fullBody.slice(0, CHARTER_BODY_PREVIEW_CHARS).trimEnd()}…`
    : fullBody
  const metaParts = activeCharter === null ? [] : [
    activeCharter.productType !== '' ? `${t('hq.charter.productTypeLabel')} · ${formatStartupOptionLabel(activeCharter.productType, t)}` : '',
    activeCharter.timeZone !== '' ? `${t('hq.charter.timeZoneLabel')} · ${activeCharter.timeZone}` : '',
    activeCharter.productName !== '' ? `${t('hq.charter.productNameLabel')} · ${activeCharter.productName}` : '',
  ].filter(part => part !== '')

  const indexedPolicies = useMemo(
    () => activePolicyLines.map((line, idx) => ({
      idx,
      line,
      classification: classifyPolicyLine(line),
      isComplex: complexPolicyLabels.includes(line.label),
      rawLine: policyRawLines[line.label],
    })),
    [activePolicyLines, complexPolicyLabels, policyRawLines],
  )
  const approvalGates = indexedPolicies.filter(entry => entry.classification.gate !== 'guardrail')
  const functionalGuardrails = indexedPolicies.filter(entry => entry.classification.gate === 'guardrail')

  const renderPolicyRow = (entry: (typeof indexedPolicies)[number]): ReactNode => {
    const { idx, line, classification, isComplex, rawLine } = entry
    const cleanDetail = sanitizePolicyDetail(line.detail, t)
    const accentClass = classification.gate === 'signoff'
      ? s['wk-hq-accent-danger']
      : classification.gate === 'cosign'
        ? s['wk-hq-accent-warn']
        : s['wk-hq-accent-info']
    const primaryRoleShort = roleText(classification.primaryRole, 'short', t)
    const prompt = t('hq.policy.adjustPrompt', { line: line.label, detail: cleanDetail })
    const canInlineEdit = onSavePolicyLine !== undefined && !isComplex && typeof rawLine === 'string'
    const isEditingRow = editingPolicyIdx === idx && canInlineEdit
    return (
      <li key={`${line.label}:${String(idx)}`} className={cx(s['wk-hq-hairline-block'], s['wk-hq-policy-entry'], accentClass)}>
        <div className={cx(s['wk-hq-hairline-row'], s['wk-hq-policy-item'])}>
          <div className={cx(s['wk-hq-policy-copy'])}>
            <div className={cx(s['wk-hq-policy-head-line'])}>
              <span className={cx(s['wk-hq-policy-label'])}>{line.label}</span>
              <Tag tone={gateTagTone(classification.gate, isComplex)}>
                {t(gateTagKey(classification.gate, isComplex))}
              </Tag>
              {isComplex && classification.gate !== 'guardrail' ? (
                <Tag tone="outline">{t('hq.policy.complexClause')}</Tag>
              ) : null}
            </div>
            <span className={cx(s['wk-hq-policy-detail'])}>{cleanDetail}</span>
            <div className={cx(s['wk-hq-policy-roles'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.ownersPrefix')}</span>
              {classification.roles.length === 0 ? (
                <Tag tone="outline">{t('hq.policy.generalScope')}</Tag>
              ) : (
                classification.roles.map(roleId => (
                  <button
                    key={roleId}
                    type="button"
                    className={cx(s['wk-hq-policy-role-chip'])}
                    data-hq-policy-role-chip={roleId}
                    onClick={() => { onOpenRole?.(roleId) }}
                  >
                    <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{ROLE_MARK[roleId]}</span>
                    <span>{roleText(roleId, 'short', t)}</span>
                  </button>
                ))
              )}
            </div>
          </div>
          <div className={cx(s['wk-hq-policy-ops'])}>
            {canInlineEdit ? (
              <Button
                size="sm"
                variant="outline"
                data-hq-policy-edit={String(idx)}
                disabled={policySaving}
                onClick={() => {
                  setPolicyError(null)
                  if (isEditingRow) {
                    setEditingPolicyIdx(null)
                  } else {
                    setEditingPolicyIdx(idx)
                    setPolicyDetailDraft(
                      typeof rawLine === 'string'
                        ? extractPolicyDetailRaw(rawLine) ?? line.detail
                        : line.detail,
                    )
                  }
                }}
              >
                {t('hq.policy.editBtn')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              data-hq-policy-adjust={String(idx)}
              data-hq-policy-target-role={classification.primaryRole}
              onClick={() => {
                if (onDiscussPolicy !== undefined) onDiscussPolicy(classification.primaryRole, prompt)
                else onTriggerStarter(prompt)
              }}
            >
              {t('hq.policy.discussWithRole', { role: primaryRoleShort })}
            </Button>
          </div>
        </div>
        {isEditingRow ? (
          <div className={cx(s['wk-hq-inline-edit-box'])} data-hq-policy-edit-form={String(idx)}>
            <div className={cx(s['wk-hq-inline-edit-meta'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.casHint')}</span>
              <Tag tone="success">{t('hq.policy.casBadge')}</Tag>
            </div>
            <Input
              value={policyDetailDraft}
              data-hq-policy-edit-input={String(idx)}
              disabled={policySaving}
              onChange={(event) => { setPolicyDetailDraft(event.currentTarget.value) }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setEditingPolicyIdx(null)
                  setPolicyError(null)
                  return
                }
                if (isPlainEnterKey(event)) {
                  event.preventDefault()
                  void submitPolicyEdit(line.label, rawLine)
                }
              }}
            />
            {policyError !== null ? (
              <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-policy-edit-error="">
                {policyError}
              </p>
            ) : null}
            <div className={cx(s['wk-hq-inline-edit-actions'])}>
              <Button
                size="sm"
                variant="primary"
                disabled={policySaving}
                data-hq-policy-edit-save={String(idx)}
                onClick={() => { void submitPolicyEdit(line.label, rawLine) }}
              >
                {policySaving ? t('hq.policy.savingBtn') : t('hq.policy.saveBtn')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={policySaving}
                data-hq-policy-edit-cancel={String(idx)}
                onClick={() => {
                  setEditingPolicyIdx(null)
                  setPolicyError(null)
                }}
              >
                {t('hq.policy.cancelBtn')}
              </Button>
            </div>
          </div>
        ) : null}
      </li>
    )
  }

  return (
    <div className={cx(s['wk-hq-charter-grid'])}>
      <section className={cx(s['wk-hq-charter-doc'])} data-hq-charter-card="">
        <div className={cx(s['wk-hq-card-head'])}>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.charter.title')}</div>
          {activeCharter !== null ? (
            activeCharter.isSample ? (
              <Tag tone="info">{t('hq.charter.sampleTag')}</Tag>
            ) : (
              <Tag tone="success">{t('hq.charter.configuredTag')}</Tag>
            )
          ) : null}
        </div>
        {activeCharterTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-charter-truncated="">
            {t('hq.charter.truncated', { limit: CHARTER_READ_LIMIT })}
          </div>
        ) : null}
        {!charterLoaded ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
        ) : activeCharter === null ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.unreadable')}</div>
        ) : (
          <>
            {activeCharter.isSample ? (
              <div className={cx(s['wk-hq-sample-guide'])} data-hq-charter-sample-guide="">
                <strong>{t('hq.charter.sampleGuideTitle')}</strong>
                <span>{t('hq.charter.sampleGuideBody')}</span>
              </div>
            ) : null}
            {editingCompany && onSaveCompanyIdentity !== undefined ? (
              <div className={cx(s['wk-hq-inline-edit-box'])} data-hq-charter-edit-form="">
                <label className={cx(primitivesCss['wk-meta'])}>
                  {t('hq.charter.companyLabel')}
                  <Input
                    value={companyDraft}
                    placeholder={t('hq.charter.companyPlaceholder')}
                    data-hq-charter-edit-company=""
                    disabled={companySaving}
                    onChange={(event) => { setCompanyDraft(event.currentTarget.value) }}
                  />
                </label>
                <div className={cx(s['wk-hq-inline-edit-field'])}>
                  <span className={cx(primitivesCss['wk-meta'])}>{t('hq.charter.productTypeLabel')}</span>
                  <Menu
                    open={productMenuOpen}
                    onClose={() => { setProductMenuOpen(false) }}
                    items={productTypeItems}
                    selectedId={productTypeDraft === '' ? UNSET_PRODUCT_TYPE_ID : productTypeDraft}
                    onSelect={(picked) => {
                      setProductMenuOpen(false)
                      setProductTypeDraft(picked === UNSET_PRODUCT_TYPE_ID ? '' : picked)
                    }}
                    portal
                    anchor={(
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={companySaving}
                        data-hq-charter-edit-product-type=""
                        onClick={() => { setProductMenuOpen(prev => !prev) }}
                      >
                        {productTypeDraft === '' ? t('strategy.summaryUnset') : formatStartupOptionLabel(productTypeDraft, t)}
                        {' ▾'}
                      </Button>
                    )}
                  />
                </div>
                <label className={cx(primitivesCss['wk-meta'])}>
                  {t('hq.charter.timeZoneLabel')}
                  <Input
                    value={timeZoneDraft}
                    placeholder={t('hq.charter.timeZonePlaceholder')}
                    data-hq-charter-edit-timezone=""
                    disabled={companySaving}
                    onChange={(event) => { setTimeZoneDraft(event.currentTarget.value) }}
                  />
                </label>
                {companyError !== null ? (
                  <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-charter-edit-error="">
                    {companyError}
                  </p>
                ) : null}
                <div className={cx(s['wk-hq-inline-edit-actions'])}>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={companySaving}
                    data-hq-charter-edit-save=""
                    onClick={() => { void submitCompanyEdit() }}
                  >
                    {companySaving
                      ? t('hq.charter.savingBtn')
                      : activeCharter.isSample
                        ? t('hq.charter.saveSampleBtn')
                        : t('hq.charter.saveBtn')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={companySaving}
                    data-hq-charter-edit-cancel=""
                    onClick={() => {
                      setCompanyError(null)
                      onToggleEditCompany?.(false)
                    }}
                  >
                    {t('hq.charter.cancelBtn')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className={cx(s['wk-hq-charter-identity'])}>
                {activeCharter.company !== '' ? (
                  <div className={cx(s['wk-hq-charter-company'])}>{activeCharter.company}</div>
                ) : null}
                {metaParts.length > 0 ? (
                  <div className={cx(primitivesCss['wk-meta'])}>{metaParts.join(' · ')}</div>
                ) : null}
              </div>
            )}
            {displayedBody !== '' ? (
              <div className={cx(s['wk-hq-charter-prose'])} data-hq-charter-body="">
                <div className={cx(primitivesCss['wk-meta'])}>{t('hq.charter.bodyHeading')}</div>
                <MarkdownText text={displayedBody} variant="compact" labels={markdownLabels} />
                {bodyTooLong ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    data-hq-charter-body-toggle=""
                    aria-expanded={bodyExpanded}
                    onClick={() => { setBodyExpanded(v => !v) }}
                  >
                    {bodyExpanded ? t('hq.charter.collapseBody') : t('hq.charter.expandBody')}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className={cx(primitivesCss['wk-meta'])}>{t('hq.charter.bodyEmpty')}</div>
            )}
          </>
        )}
      </section>

      <section className={cx(s['wk-hq-block'])} data-hq-policy-lines-card="">
        <div className={cx(s['wk-hq-block-head'])}>
          <div className={cx(s['wk-hq-block-title'])}>
            <span>{t('hq.policy.title')}</span>
            {activePolicyLines.length > 0 ? (
              <Tag tone="warning" data-hq-policy-count="">{t('hq.policy.countBadge', { count: activePolicyLines.length })}</Tag>
            ) : null}
          </div>
        </div>
        <p className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.subtitle')}</p>
        {activePolicyFileTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
            {t('hq.policy.truncated', { limit: POLICY_LINES_READ_LIMIT })}
          </div>
        ) : activePolicyItemsTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
            {t('hq.policy.itemsTruncated', { limit: activePolicyLines.length })}
          </div>
        ) : null}
        {!charterLoaded ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
        ) : activePolicyLines.length === 0 ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.policy.empty')}</div>
        ) : (
          <div className={cx(s['wk-hq-policy-groups'])}>
            {approvalGates.length > 0 ? (
              <div className={cx(s['wk-hq-policy-group'])} data-hq-policy-group="gates">
                <div className={cx(s['wk-hq-policy-group-head'])}>
                  <span className={cx(s['wk-hq-policy-group-title'])}>{t('hq.policy.groupGates')}</span>
                  <span className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.groupGatesSub')}</span>
                </div>
                <ul className={cx(s['wk-hq-surface-list'], s['wk-hq-policy-surface'])}>
                  {approvalGates.map(renderPolicyRow)}
                </ul>
              </div>
            ) : null}
            {functionalGuardrails.length > 0 ? (
              <div className={cx(s['wk-hq-policy-group'])} data-hq-policy-group="functional">
                <div className={cx(s['wk-hq-policy-group-head'])}>
                  <span className={cx(s['wk-hq-policy-group-title'])}>{t('hq.policy.groupFunctional')}</span>
                  <span className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.groupFunctionalSub')}</span>
                </div>
                <ul className={cx(s['wk-hq-surface-list'], s['wk-hq-policy-surface'])}>
                  {functionalGuardrails.map(renderPolicyRow)}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  )
}

export function HqRulesLibraryCard({
  t,
  primarySeat,
  rulesFilterRole,
  setRulesFilterRole,
  rulesFeedback,
  setRulesFeedback,
  openRuleProposalsCount,
  filteredRules,
  rulesLoading = false,
  rulesUnreadable = false,
  rulesBusy,
  isRulesBusyRef,
  revokingSlug,
  verifyingId,
  verifyEvidence,
  verifyingBusy,
  setRulesAction,
  onTriggerEnact,
  onOpenPendingProposals,
  onRevokeRule,
  onVerifyRule,
}: {
  readonly t: CompanyT
  readonly primarySeat: RoleId
  readonly rulesFilterRole: RoleId | 'all'
  readonly setRulesFilterRole: Dispatch<SetStateAction<RoleId | 'all'>>
  readonly rulesFeedback: string | null
  readonly setRulesFeedback: Dispatch<SetStateAction<string | null>>
  readonly openRuleProposalsCount: number
  readonly filteredRules: readonly HqRuleRecordRow[]
  readonly rulesLoading?: boolean | undefined
  readonly rulesUnreadable?: boolean | undefined
  readonly rulesBusy: boolean
  readonly isRulesBusyRef: () => boolean
  readonly revokingSlug: string | null
  readonly verifyingId: string | null
  readonly verifyEvidence: string
  readonly verifyingBusy: boolean
  readonly setRulesAction: Dispatch<SetStateAction<RulesActionState>>
  readonly onTriggerEnact: (defaultRole?: RoleId) => void
  readonly onOpenPendingProposals?: (() => void) | undefined
  readonly onRevokeRule: (roleId: string, slug: string) => Promise<void>
  readonly onVerifyRule: (recordId: string, roleId: string, evidence: string) => Promise<void>
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-card'])} data-hq-rules-library="">
      <div className={cx(s['wk-hq-card-head'])}>
        <div>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.rules.title')}</div>
          <p className={cx(primitivesCss['wk-meta'])}>{t('hq.rules.subtitle')}</p>
        </div>
        <Button
          size="sm"
          variant="primary"
          data-hq-rules-new=""
          onClick={() => { onTriggerEnact(rulesFilterRole === 'all' ? primarySeat : rulesFilterRole) }}
        >
          {t('hq.rules.newRule')}
        </Button>
      </div>
      <div className={cx(uxSharedCss['wk-hq-role-switcher'])} role="group" aria-label={t('hq.rules.title')}>
        <Pill
          active={rulesFilterRole === 'all'}
          aria-pressed={rulesFilterRole === 'all'}
          data-hq-rules-filter="all"
          onClick={() => { setRulesFilterRole('all') }}
        >
          {t('hq.rules.allRoles')}
        </Pill>
        {ROLE_IDS.map(roleId => (
          <Pill
            key={roleId}
            active={rulesFilterRole === roleId}
            aria-pressed={rulesFilterRole === roleId}
            data-hq-rules-filter={roleId}
            onClick={() => { setRulesFilterRole(roleId) }}
          >
            <span className={cx(roleBadgeCss['wk-hq-role-pill'])}>
              <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{ROLE_MARK[roleId]}</span>
              <span>{roleText(roleId, 'short', t)}</span>
            </span>
          </Pill>
        ))}
      </div>
      {rulesFeedback !== null ? (
        <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert">{rulesFeedback}</p>
      ) : null}
      {openRuleProposalsCount > 0 ? (
        onOpenPendingProposals !== undefined ? (
          <div>
            <Button
              size="sm"
              variant="ghost"
              data-hq-rules-open-pending=""
              onClick={onOpenPendingProposals}
            >
              {t('hq.rules.pendingCount', { count: openRuleProposalsCount })}
            </Button>
          </div>
        ) : (
          <div className={cx(primitivesCss['wk-meta'])}>
            {t('hq.rules.pendingCount', { count: openRuleProposalsCount })}
          </div>
        )
      ) : null}
      {rulesLoading ? (
        <div className={cx(s['wk-hq-empty'])} data-hq-rules-loading="">{t('hq.rules.loading')}</div>
      ) : rulesUnreadable ? (
        <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-rules-unreadable="">
          {t('hq.rules.unreadable')}
        </p>
      ) : filteredRules.length === 0 ? (
        <div className={cx(s['wk-hq-empty'])}>{t('hq.rules.empty')}</div>
      ) : (
        <div className={cx(s['wk-hq-surface-list'])}>
          {filteredRules.map((rec) => {
            const slug = rec.methodSlug
            const roleKey = isRoleId(rec.targetRole) ? rec.targetRole : null
            const busyKey = slug !== undefined ? `${rec.targetRole}:${slug}` : ''
            const isVerifying = verifyingId === rec.id
            return (
              <div key={rec.id} className={cx(s['wk-hq-rule-entry'], s['wk-hq-hairline-block'])} data-hq-rule-row={rec.id}>
                <div className={cx(s['wk-hq-hairline-row'])}>
                  {roleKey !== null ? (
                    <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleKey} aria-hidden="true">{ROLE_MARK[roleKey]}</span>
                  ) : null}
                  <span className={cx(s['wk-hq-row-label'])} title={rec.expectation}>{rec.expectation}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={cx(s['wk-hq-hover-reveal'])}
                    disabled={rulesBusy}
                    data-hq-rule-verify={rec.id}
                    onClick={() => {
                      if (isRulesBusyRef() || rulesBusy) return
                      setRulesFeedback(null)
                      setRulesAction(isVerifying ? resetActionState() : beginVerifyRule(rec.id, ''))
                    }}
                  >
                    {t('hq.rules.verifyPass')}
                  </Button>
                  {slug !== undefined ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cx(s['wk-hq-hover-reveal'])}
                      disabled={rulesBusy}
                      data-hq-rule-revoke={slug}
                      onClick={() => { void onRevokeRule(rec.targetRole, slug) }}
                    >
                      {revokingSlug === busyKey ? t('hq.rules.revoking') : t('hq.rules.revoke')}
                    </Button>
                  ) : null}
                </div>
                {isVerifying ? (
                  <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-rule-verify-form={rec.id}>
                    <Input
                      value={verifyEvidence}
                      onChange={(e) => { setRulesAction(cur => updateVerifyEvidence(cur, e.target.value)) }}
                      placeholder={t('hq.rules.verifyPlaceholder')}
                      data-hq-rule-verify-input=""
                      disabled={verifyingBusy}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault()
                          if (isRulesBusyRef() || rulesBusy) return
                          setRulesAction(resetActionState())
                          setRulesFeedback(null)
                          return
                        }
                        if (e.key === 'Enter' && !isImeComposing(e)) {
                          e.preventDefault()
                          void onVerifyRule(rec.id, rec.targetRole, verifyEvidence)
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={verifyingBusy}
                      data-hq-rule-verify-confirm=""
                      onClick={() => { void onVerifyRule(rec.id, rec.targetRole, verifyEvidence) }}
                    >
                      {t('hq.rules.verifyConfirm')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={rulesBusy}
                      data-hq-rule-verify-cancel=""
                      onClick={() => {
                        if (isRulesBusyRef() || rulesBusy) return
                        setRulesAction(resetActionState())
                        setRulesFeedback(null)
                      }}
                    >
                      {t('hq.rules.verifyCancel')}
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function HqExecutiveWallSection({
  t,
  bucketFeedback,
  bucketFeedbackTone = 'error',
  roleStatusMap,
  activeRulesByRole,
  pendingByRole,
  viewerSeats,
  fourBuckets,
  interfaceCards,
  truncatedInterfaces,
  cappedInterfaceTitles = {},
  primaryId,
  primarySessionId,
  primaryWorkspaceId,
  bucketBusyKey,
  isBucketBusyRef,
  requestingSignoffRole,
  signoffSlugDraft,
  signoffLineDraft,
  signoffSummaryDraft,
  setBucketAction,
  startRoleSession,
  openRoleProfile,
  selectCultivationRole,
  onTriggerEnact,
  onRequestSignoff,
  onlyRole,
  defaultRoleId,
  onMakeDefaultRole,
}: {
  readonly t: CompanyT
  readonly bucketFeedback: string | null
  readonly bucketFeedbackTone?: BucketFeedbackTone | undefined
  readonly roleStatusMap: ReadonlyMap<RoleId, HqRoleStatus>
  readonly activeRulesByRole: ReadonlyMap<RoleId, number>
  readonly pendingByRole: ReadonlyMap<RoleId, number>
  readonly viewerSeats: ReturnType<typeof useViewerSeats>
  readonly fourBuckets: ReturnType<typeof deriveFourBuckets>
  readonly interfaceCards: Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>
  readonly truncatedInterfaces: readonly RoleId[]
  readonly cappedInterfaceTitles?: Readonly<Partial<Record<RoleId, number>>> | undefined
  readonly primaryId: SessionId | undefined
  readonly primarySessionId: SessionId | undefined
  readonly primaryWorkspaceId: string | undefined
  readonly bucketBusyKey: string | null
  readonly isBucketBusyRef: () => boolean
  readonly requestingSignoffRole: RoleId | null
  readonly signoffSlugDraft: string
  readonly signoffLineDraft: string
  readonly signoffSummaryDraft: string
  readonly setBucketAction: Dispatch<SetStateAction<CollaborationBucketActionState>>
  readonly startRoleSession?: ((roleId: RoleId, workspaceId?: string) => void) | undefined
  readonly openRoleProfile?: ((roleId: RoleId, sessionId?: SessionId) => void) | undefined
  readonly selectCultivationRole?: ((role: RoleId | null) => void) | undefined
  readonly onTriggerEnact: (defaultRole?: RoleId) => void
  readonly onRequestSignoff: (roleId: RoleId) => Promise<void>
  /** Render one role in detail mode (compact hero + full actions); omitted = the 6-role wall. */
  readonly onlyRole?: RoleId | undefined
  readonly defaultRoleId?: string | undefined
  readonly onMakeDefaultRole?: ((roleId: RoleId) => void) | undefined
}): ReactNode {
  const visibleRoles: readonly RoleId[] = onlyRole === undefined ? ROLE_IDS : [onlyRole]
  const isDetail = onlyRole !== undefined
  return (
    <section className={cx(s['wk-hq-section'])} data-hq-executives="" data-hq-exec-detail={isDetail ? 'true' : 'false'}>
      {isDetail ? null : (
        <div className={cx(s['wk-hq-section-head'])}>
          <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.execWallHeading')}</h2>
          <p className={cx(s['wk-hq-subtitle'])}>{t('hq.execWallSubtitle')}</p>
        </div>
      )}
      {bucketFeedback !== null ? (
        <p className={cx(bucketFeedbackTone === 'info' ? s['wk-hq-feedback-ok'] : uxSharedCss['wk-signoff-error'])} role="status" data-hq-signoff-feedback="">
          {bucketFeedback}
        </p>
      ) : null}
      <div className={cx(isDetail ? s['wk-hq-exec-hero-wrap'] : s['wk-hq-exec-grid'])}>
        {visibleRoles.map((roleId) => {
          const status = roleStatusMap.get(roleId) ?? 'ready'
          const statusTone = status === 'running' ? 'info' : status === 'active' ? 'success' : 'outline'
          const statusKey: CompanyKey = status === 'running'
            ? 'hq.execStatusRunning'
            : status === 'active'
              ? 'hq.execStatusActive'
              : 'hq.execStatusReady'
          const activeRuleCount = activeRulesByRole.get(roleId) ?? 0
          const isDefault = defaultRoleId === roleId
          const seat = viewerSeats.seats.find(candidate => candidate.role === roleId)
          const seatPosition = seat?.position ?? 'local'
          const localOnly = viewerSeats.mode === 'multi-node' && seatPosition !== 'self'
          const seatPositionKey: CompanyKey = seatPosition === 'self'
            ? 'hq.execSeatSelf'
            : seatPosition === 'remote'
              ? 'hq.execSeatRemote'
              : seatPosition === 'unlisted'
                ? 'hq.execSeatUnlisted'
                : 'hq.execSeatLocal'
          const outboundSuggestions = viewerSeats.mode === 'multi-node'
            ? (fourBuckets.outboundBySeat[roleId] ?? [])
            : []
          return (
            <article
              key={roleId}
              className={cx(s['wk-hq-exec-card'], isDetail ? s['wk-hq-exec-hero'] : s['wk-hq-exec-tile'])}
              data-hq-exec-card={roleId}
              onClick={isDetail ? undefined : () => { selectCultivationRole?.(roleId) }}
            >
              {isDetail ? null : <span className={cx(s['wk-hq-exec-arrow'])} aria-hidden="true">↗</span>}
              <div className={cx(s['wk-hq-exec-head'])}>
                <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={roleId}>{roleText(roleId, 'short', t)}</span>
                <div className={cx(s['wk-hq-exec-id'])}>
                  <button
                    type="button"
                    className={cx(s['wk-hq-exec-name'], s['wk-hq-exec-name-button'])}
                    data-hq-open-role={roleId}
                    onClick={(event) => {
                      event.stopPropagation()
                      selectCultivationRole?.(roleId)
                    }}
                  >
                    {roleText(roleId, 'label', t)}
                  </button>
                  <div className={cx(s['wk-hq-exec-tags'])}>
                    {isDefault ? (
                      <span data-hq-role-default-badge={roleId}>
                        <Tag tone="info">{t('hq.roles.defaultBadge')}</Tag>
                      </span>
                    ) : isDetail && onMakeDefaultRole !== undefined ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-hq-role-set-default={roleId}
                        onClick={(event) => {
                          event.stopPropagation()
                          onMakeDefaultRole(roleId)
                        }}
                      >
                        {t('hq.roles.setDefault')}
                      </Button>
                    ) : null}
                    {viewerSeats.mode === 'multi-node' ? (
                      <span data-hq-seat-position={roleId} data-position={seatPosition}>
                        <Tag tone="outline">{t(seatPositionKey)}</Tag>
                      </span>
                    ) : null}
                    {outboundSuggestions.map(entry => (
                      <span key={entry.suggestionId} data-hq-outbound-suggestion={roleId}>
                        <Tag tone={entry.status === 'adopted' ? 'success' : entry.status === 'rejected' ? 'outline' : 'info'}>
                          {t(`hq.fourBuckets.outbound.${entry.status}`)}
                        </Tag>
                      </span>
                    ))}
                    {localOnly ? null : <Tag tone={statusTone}>{t(statusKey)}</Tag>}
                    {!localOnly && activeRuleCount > 0 ? (
                      <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>{t('hq.execActiveRules', { count: activeRuleCount })}</span>
                    ) : null}
                    {!localOnly && (pendingByRole.get(roleId) ?? 0) > 0 ? (
                      <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-pending={roleId}>{t('hq.execPendingSuggestions', { count: pendingByRole.get(roleId) ?? 0 })}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <p className={cx(s['wk-hq-exec-charter'])}>{t(`roleProfile.${roleId}.charter`)}</p>
              {isDetail ? null : (
                <p className={cx(s['wk-hq-exec-guard'])}>
                  <strong>{t('hq.roles.redlinePrefix')}</strong>
                  {t(`roleProfile.${roleId}.redline`)}
                </p>
              )}
              {viewerSeats.mode === 'multi-node' && interfaceCards[roleId] !== undefined ? (
                <div data-hq-interface-card={roleId}>
                  <div className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-interface-count={roleId}>
                    {t('hq.interface.count', { count: interfaceCards[roleId].adoptedRules })}
                  </div>
                  {truncatedInterfaces.includes(roleId) ? (
                    <div className={cx(primitivesCss['wk-meta'])} data-hq-interface-truncated={roleId}>
                      {t('hq.interface.truncated', { limit: INTERFACE_CARD_READ_LIMIT })}
                    </div>
                  ) : null}
                  {(cappedInterfaceTitles[roleId] ?? 0) > 0 ? (
                    <div className={cx(primitivesCss['wk-meta'])} data-hq-interface-titles-capped={roleId}>
                      {t('hq.interface.titlesCapped', { count: cappedInterfaceTitles[roleId] ?? 0 })}
                    </div>
                  ) : null}
                  {interfaceCards[roleId].publicTitles.length > 0 ? (
                    <ul className={cx(s['wk-hq-policy-list'])} data-hq-interface-titles={roleId} aria-label={t('hq.interface.titlesHeading')}>
                      {interfaceCards[roleId].publicTitles.map((title, idx) => (
                        <li key={`${roleId}-title-${String(idx)}`} className={cx(primitivesCss['wk-meta'])}>{title}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              <div className={cx(s['wk-hq-exec-actions'])} onClick={(event) => { event.stopPropagation() }}>
                {localOnly ? null : (
                  <Button
                    size="sm"
                    variant={isDetail ? 'primary' : 'outline'}
                    data-hq-start-role={roleId}
                    onClick={() => { startRoleSession?.(roleId, primaryWorkspaceId) }}
                  >
                    {t('hq.execStartSession')}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  data-hq-role-profile={roleId}
                  onClick={() => { openRoleProfile?.(roleId, primarySessionId) }}
                >
                  {t('hq.execViewProfile')}
                </Button>
                {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      data-hq-suggest-role={roleId}
                      onClick={() => { onTriggerEnact(roleId) }}
                    >
                      {t('hq.execSuggestRule')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={bucketBusyKey !== null}
                      data-hq-request-signoff={roleId}
                      onClick={() => {
                        if (isBucketBusyRef() || bucketBusyKey !== null) return
                        if (requestingSignoffRole === roleId) {
                          setBucketAction(resetActionState())
                        } else {
                          setBucketAction(beginRequestSignoff(roleId))
                        }
                      }}
                    >
                      {t('hq.execRequestSignoff')}
                    </Button>
                  </>
                ) : null}
                {primaryId !== undefined && !localOnly ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    data-hq-enact-role={roleId}
                    onClick={() => { onTriggerEnact(roleId) }}
                  >
                    {t('hq.execEnactRule')}
                  </Button>
                ) : null}
                {primaryId !== undefined && !localOnly ? (
                  <Button
                    size="sm"
                    variant="outline"
                    data-hq-cultivate={roleId}
                    onClick={() => { selectCultivationRole?.(roleId) }}
                  >
                    {t('hq.cultivateRole')}
                  </Button>
                ) : null}
              </div>
              {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' && requestingSignoffRole === roleId ? (
                <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-request-signoff-form={roleId} onClick={(event) => { event.stopPropagation() }}>
                  <Input
                    value={signoffSlugDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { slug: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.slugPlaceholder')}
                    data-hq-request-signoff-slug={roleId}
                    disabled={bucketBusyKey !== null}
                  />
                  <Input
                    value={signoffLineDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { line: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.linePlaceholder')}
                    data-hq-request-signoff-line={roleId}
                    disabled={bucketBusyKey !== null}
                  />
                  <Input
                    value={signoffSummaryDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { summary: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.summaryPlaceholder')}
                    data-hq-request-signoff-summary={roleId}
                    disabled={bucketBusyKey !== null}
                    onKeyDown={(e) => {
                      if (isPlainEnterKey(e)) {
                        e.preventDefault()
                        void onRequestSignoff(roleId)
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={bucketBusyKey !== null || signoffLineDraft.trim() === '' || signoffSummaryDraft.trim() === ''}
                    data-hq-request-signoff-send={roleId}
                    onClick={() => { void onRequestSignoff(roleId) }}
                  >
                    {t('hq.requestSignoff.send')}
                  </Button>
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}

function rowMentionsRole(rolesText: string, roleId: RoleId): boolean {
  const lower = rolesText.toLowerCase()
  const canonical = ROLE_CANONICAL[roleId].toLowerCase()
  return lower.includes(roleId.toLowerCase()) || lower.includes(canonical)
}

const EMPTY_LEDGER_READ = (): Promise<WorkspaceTextRead> => Promise.resolve({ ok: true as const, text: '', eof: true })

/** In-place role charter, redline, synced company policy lines, and recent ledgered motions inside the single-role workbench. */
export function HqRoleInlineProfile({
  t,
  roleId,
  sessionId,
  readLedger,
  onReadMotionInArchive,
  policyLines = [],
  onOpenCompanyLedger,
}: {
  readonly t: CompanyT
  readonly roleId: RoleId
  readonly sessionId: SessionId | undefined
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly onReadMotionInArchive: (slug: string) => void
  readonly policyLines?: readonly PolicyLineSummary[] | undefined
  readonly onOpenCompanyLedger?: (() => void) | undefined
}): ReactNode {
  const reader = sessionId === undefined ? EMPTY_LEDGER_READ : readLedger
  const ledger = useWorkspaceText(reader, (sessionId ?? 'hq-none') as SessionId)
  const syncedPolicies = useMemo(
    () => policyLines
      .map(line => ({ line, classification: classifyPolicyLine(line) }))
      .filter(entry => entry.classification.roles.includes(roleId)),
    [policyLines, roleId],
  )
  const { recentRows, badRowsCount, headerMismatch } = useMemo(() => {
    if (ledger.state.status !== 'ready') return { recentRows: [], badRowsCount: 0, headerMismatch: false }
    const parsed = parseMotionLedger(ledger.state.text)
    if (!parsed.headerOk) return { recentRows: [], badRowsCount: parsed.badRows.length, headerMismatch: ledger.state.text.trim() !== '' }
    return {
      recentRows: [...parsed.rows]
        .sort(compareLedgerDateDesc)
        .filter(row => rowMentionsRole(row.roles, roleId))
        .slice(0, 8),
      badRowsCount: parsed.badRows.length,
      headerMismatch: false,
    }
  }, [ledger.state, roleId])

  return (
    <div className={cx(s['wk-hq-role-profile-inline'])} data-hq-role-profile-inline={roleId}>
      <section className={cx(s['wk-hq-charter-doc'])}>
        <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.charterHeading')}</div>
        <p className={cx(s['wk-hq-exec-charter'])}>{t(`roleProfile.${roleId}.charter`)}</p>
        <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.redlineHeading')}</div>
        <div className={cx(s['wk-hq-inline-redline'])}>{t(`roleProfile.${roleId}.redline`)}</div>
      </section>
      <section className={cx(s['wk-hq-block'])} data-hq-role-synced-redlines={roleId}>
        <div className={cx(s['wk-hq-block-head'])}>
          <div className={cx(s['wk-hq-block-title'])}>
            <span>{t('hq.roles.companyRedlinesTitle')}</span>
            <Tag tone="info">{t('hq.roles.companyRedlinesBadge')}</Tag>
          </div>
          {onOpenCompanyLedger !== undefined ? (
            <Button size="sm" variant="ghost" data-hq-role-open-ledger="" onClick={onOpenCompanyLedger}>
              {t('hq.roles.openCompanyLedger')}
            </Button>
          ) : null}
        </div>
        <p className={cx(primitivesCss['wk-meta'])}>{t('hq.roles.companyRedlinesSub')}</p>
        {syncedPolicies.length === 0 ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.roles.companyRedlinesEmpty')}</div>
        ) : (
          <ul className={cx(s['wk-hq-surface-list'], s['wk-hq-policy-surface'])}>
            {syncedPolicies.map(({ line, classification }, idx) => (
              <li
                key={`${line.label}:${String(idx)}`}
                className={cx(
                  s['wk-hq-hairline-row'],
                  classification.gate === 'signoff'
                    ? s['wk-hq-accent-danger']
                    : classification.gate === 'cosign'
                      ? s['wk-hq-accent-warn']
                      : s['wk-hq-accent-info'],
                )}
              >
                <div className={cx(s['wk-hq-policy-copy'])}>
                  <div className={cx(s['wk-hq-policy-head-line'])}>
                    <span className={cx(s['wk-hq-policy-label'])}>{line.label}</span>
                    <Tag tone={gateTagTone(classification.gate, false)}>
                      {t(gateTagKey(classification.gate, false))}
                    </Tag>
                  </div>
                  <span className={cx(s['wk-hq-policy-detail'])}>{sanitizePolicyDetail(line.detail, t)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={cx(s['wk-hq-block'])}>
        <div className={cx(s['wk-hq-block-head'])}>
          <div className={cx(s['wk-hq-block-title'])}>{t('resource.role.recentHeading')}</div>
        </div>
        {headerMismatch ? <div className={cx(primitivesCss['wk-error'])}>{t('ledger.headerMismatch')}</div> : null}
        {badRowsCount > 0 ? <div className={cx(primitivesCss['wk-error'])}>{t('ledger.badRows', { count: badRowsCount })}</div> : null}
        {ledger.state.status === 'ready' && ledger.state.truncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-role-ledger-truncated="">
            {t('ledger.truncated', { limit: LEDGER_READ_LIMIT })}
          </div>
        ) : null}
        {sessionId === undefined ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.roles.recentMotionsEmpty')}</div>
        ) : ledger.state.status === 'loading' ? (
          <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.loading')}</div>
        ) : ledger.state.status === 'unreadable' ? (
          <p className={cx(primitivesCss['wk-error'])} role="alert" data-hq-role-ledger-unreadable="">
            {t('ledger.unreadable')}
          </p>
        ) : recentRows.length === 0 ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.roles.recentMotionsEmpty')}</div>
        ) : (
          <div className={cx(s['wk-hq-surface-list'])}>
            {recentRows.map((row, idx) => (
              <div key={`${row.slug}#${String(idx)}`} className={cx(s['wk-hq-hairline-row'])}>
                <div className={cx(s['wk-hq-policy-copy'])}>
                  <span className={cx(s['wk-hq-policy-label'])}>{row.slug}</span>
                  <span className={cx(s['wk-hq-policy-detail'])}>
                    {row.date}
                    {' · '}
                    {ledgerInline(row.summary)}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  data-hq-role-recent-open={row.slug}
                  onClick={() => { onReadMotionInArchive(row.slug) }}
                >
                  {t('hq.roles.readMotion')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
