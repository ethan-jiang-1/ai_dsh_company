/** 动议/角色资源协议的读面 plumbing（W5 从 company-resources.tsx 抽出）。 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { encodeCheckCommand } from '../../lib/commands/check-command-codec.ts'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ReactNode } from 'react'
import { COMPANY_NS, type CompanyKey, type CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import tabIconsCss from '../contract/tab-icons.module.css'
import { parseCompanyMotionAddress, parseCompanyRoleAddress } from '../contract/resource-addresses.ts'
import { roleText } from '../roles.ts'
import { safeTypedArray } from '../../lib/shared/guards.ts'
import { MOTION_FINAL_CITATIONS_READ_LIMIT } from '../contract/read-limits.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import { isAbortError, warnUnlessAbort, warnUnlessMissingFile } from '../../lib/shared/error-message.ts'

export type ResourceFailure = NonNullable<ResourceSnapshot<unknown>['failure']>
import type { MotionCheckKind, MotionCheckOutcome, CompanyMotionDraftEntry, ResourceWarningToken } from '../contract/motion-resource-text.ts'
import type { MotionCheckIntentStore } from '../contract/motion-check-intent-store.ts'

export function renderPartialWarning(
  tokens: readonly ResourceWarningToken[] | undefined,
  fallback: string | null | undefined,
  t: CompanyT,
): string | null {
  if (tokens !== undefined && tokens.length > 0) {
    return tokens.map(token => t(token.key, token.params)).join(' ')
  }
  return fallback != null && fallback !== '' ? fallback : null
}

export function warnUnexpectedResourceError(
  scope: string,
  signal: AbortSignal,
  error: unknown,
  allowMissing = false,
): void {
  if (isSignalAborted(signal) || isAbortError(error)) return
  if (allowMissing) warnUnlessMissingFile(scope, error)
  else warnUnlessAbort(scope, error)
}

export function clipBoardOf(nav: { readonly clipboard?: Clipboard }): Clipboard | undefined {
  return nav.clipboard
}

export function isSignalAborted(signal: { readonly aborted: boolean }): boolean {
  return signal.aborted
}

export function makeResourceFailure(message: string, companyKey?: CompanyKey): ResourceFailure {
  return {
    isDSHRemoteError: true,
    name: 'RemoteError',
    code: 'invalid_argument',
    message,
    details: companyKey === undefined ? undefined : { companyKey },
  } as unknown as ResourceFailure
}

interface CompanyFailureDetails {
  readonly companyKey?: CompanyKey
}


/**
 * 失败态按当前语言重译（BUG-548）：资源注册只在 open() 时拿一次字典，失败文案若固化成
 * 字符串会冻结旧语言；provider 携带 CompanyKey，渲染层用实时 t 展开。
 */
export function translateResourceFailure(
  failure: ResourceFailure | undefined,
  t: CompanyT,
  fallback: CompanyKey,
): string {
  const details = failure?.details as CompanyFailureDetails | undefined
  const key = details !== undefined && typeof details.companyKey === 'string'
    ? details.companyKey
    : undefined
  return key === undefined ? (failure?.message ?? t(fallback)) : t(key)
}

export function MotionTabTitle({ useTabInfo, t }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<typeof COMPANY_NS>): ReactNode {
  const { tab } = useTabInfo()
  const parsed = parseCompanyMotionAddress(tab.contentId)
  return <span className={cx(tabIconsCss['wk-tab-title'])}>{parsed?.slug ?? t('resource.motion.title')}</span>
}

export function RoleTabTitle({ useTabInfo, t }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<typeof COMPANY_NS>): ReactNode {
  const { tab } = useTabInfo()
  const roleId = parseCompanyRoleAddress(tab.contentId)
  return <span className={cx(tabIconsCss['wk-tab-title'])}>{roleId === null ? t('resource.role.title') : roleText(roleId, 'label', t)}</span>
}

export interface CompanyResourcesDeps {
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readFilePreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>
  /** BUG-1204：完整 final 读面（可选；缺席时引用退回 preview，复用 WorkspaceTextRead）。 */
  readonly readFinalFull?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly listDrafts: (sessionId: SessionId, dirPath: string, signal: AbortSignal) => Promise<readonly CompanyMotionDraftEntry[]>
  readonly currentSessionId: () => SessionId | undefined
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openCultivation: (context?: { readonly filePath?: string; readonly roleId?: RoleId }) => void
  readonly startRoleSession: (roleId: RoleId, sessionId?: SessionId) => void
  readonly runCheck?: ((sessionId: SessionId, kind: MotionCheckKind, dir: string) => Promise<MotionCheckOutcome>) | undefined
  readonly requestRevision?: ((sessionId: SessionId, prompt: string) => void) | undefined
  readonly motionCheckIntentStore?: MotionCheckIntentStore | undefined
  readonly closeRightbar?: (() => void) | undefined
}

export interface MotionResourceWorkspaceFiles {
  readonly read: (
    sessionId: SessionId,
    path: string,
    options: { readonly limit: number },
    signal: AbortSignal,
  ) => Promise<{ readonly ok: true; readonly value: { readonly text: string; readonly eof?: boolean } } | { readonly ok: false }>
  readonly list: (
    sessionId: SessionId,
    dir: string,
    signal: AbortSignal,
  ) => Promise<
    | {
      readonly ok: true
      readonly value: { readonly entries: readonly { readonly kind?: string; readonly type?: string; readonly name: string }[] }
    }
    | { readonly ok: false }
  >
}

/** 构造动议卷宗的终稿预览与草稿列举读取器（显式消费 `eof`，不静默截断）。 */
export function makeMotionResourceReaders(
  workspaceFiles: MotionResourceWorkspaceFiles,
  leadOf: (sessionId: SessionId) => SessionId,
): Pick<CompanyResourcesDeps, 'readFilePreview' | 'readFinalFull' | 'listDrafts'> {
  return {
    readFilePreview: async (sessionId, path, signal) => {
      const res = await workspaceFiles.read(leadOf(sessionId), path, { limit: 240 }, signal)
      if (!res.ok) return null
      const text: string | undefined = res.value.text
      if (typeof text !== 'string') return null
      return res.value.eof === false ? `${text}\n\n…` : text
    },
    // BUG-1204：附卷溯源引用需要完整 final，不能从 240 行预览里抽（后文引用会被静默丢掉）。
    readFinalFull: async (sessionId, path, signal) => {
      const res = await workspaceFiles.read(leadOf(sessionId), path, { limit: MOTION_FINAL_CITATIONS_READ_LIMIT }, signal)
      if (!res.ok) return { ok: false, reason: 'read-failed' }
      const text: string | undefined = res.value.text
      if (typeof text !== 'string') return { ok: false, reason: 'read-failed' }
      // 显式消费 eof（边界纪律）：截断时仍以已读前缀抽引用，同时把 eof 带回给 loadMotionFrame 告警。
      return { ok: true, text, eof: res.value.eof !== false }
    },
    listDrafts: async (sessionId, dirPath, signal) => {
      const res = await workspaceFiles.list(leadOf(sessionId), dirPath, signal)
      if (!res.ok) return []
      type DraftEntriesHolder = {
        readonly entries?: readonly { readonly kind?: string; readonly type?: string; readonly name: string }[]
      }
      const entries = safeTypedArray((res.value as DraftEntriesHolder).entries)
      const drafts: CompanyMotionDraftEntry[] = []
      for (const item of entries) {
        const isFile = item.kind === 'file' || item.type === 'file'
        if (isFile && typeof item.name === 'string' && item.name.endsWith('.md')) {
          drafts.push({ name: item.name, path: `${dirPath}/${item.name}` })
        }
      }
      return drafts
    },
  }
}

export interface MotionCheckCommandsRemote {
  readonly execute: (
    sessionId: SessionId,
    line: string,
    attachments: readonly never[],
  ) => Promise<
    | {
      readonly ok: true
      readonly value?: {
        readonly result?: { readonly kind?: string; readonly text?: string | undefined } | undefined
      } | undefined
    }
    | { readonly ok: false; readonly error?: { readonly message?: string } | undefined }
  >
}

/** 构造动议卷宗的 `/req` / `/prd` / `/delivery` 规范检核执行器（直接消费 Host `kind: 'success' | 'error'`，命令未命中时 fail-closed）。 */
export function makeMotionCheckRunner(
  commands: MotionCheckCommandsRemote,
  leadOf: (sessionId: SessionId) => SessionId,
): NonNullable<CompanyResourcesDeps['runCheck']> {
  return async (sessionId, kind, dir) => {
    const safeDir = dir.trim()
    // BUG-1044：拒绝含空白、..、/、\、前导 - 或控制字符的 dir，防命令参数注入与路径穿越。
    if (
      safeDir === ''
      || safeDir === '.'
      || safeDir === '..'
      || safeDir.startsWith('-')
      || /[\s/\\]/.test(safeDir)
      || /[\u0000-\u001f\u007f]/.test(safeDir)
    ) {
      return { ok: false, text: '' }
    }
    const encoded = encodeCheckCommand({ kind: 'check', slug: safeDir })
    if (!encoded.ok) {
      return { ok: false, text: '' }
    }
    const res = await commands.execute(leadOf(sessionId), `/${kind} ${encoded.line}`, [])
    if (!res.ok) {
      return { ok: false, text: res.error?.message ?? '' }
    }
    const result = res.value?.result
    if (result === undefined) {
      return { ok: false, text: '' }
    }
    const text = typeof result.text === 'string' ? result.text.trim() : ''
    return { ok: result.kind === 'success', text }
  }
}

