/** 项目策略面板与读写动作的 Layer 0 共享类型与标签格式化。 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { StartupField } from '../../lib/startup/startup-settings.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import type { workspaceFileExists, WorkspaceTextRead } from './cultivation-data.ts'
import type { FloatRectLike } from './float-geometry.ts'
import type { StartupStore } from './startup-store.ts'

/** 保存结果（host 回执原样带回）。 */
export type SaveResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

/** StrategyPanel 页签体注入面。 */
export interface StrategyPanelInjected {
  readonly store: StartupStore
  readonly load: (sessionId: SessionId, signal: AbortSignal) => Promise<void>
  readonly save: (sessionId: SessionId, field: StartupField, value: string | null) => Promise<SaveResult>
  readonly reset: (sessionId: SessionId) => Promise<SaveResult>
  readonly floatTab?: ((tabId: TabId, rect?: FloatRectLike) => void) | undefined
  readonly unfloatTab?: ((paneId: string) => void) | undefined
  readonly t: CompanyT
}

/** StrategyPanel 页签体 props = 槽运行时最小面 + 注入面（与 DeliverablesTabProps / LedgerTabProps 同构）。 */
export type StrategyPanelProps =
  Pick<PropsRuntime<'sidebar.right.pane.tab'>, 'sessionId' | 'useTabInfo'>
  & Partial<Pick<PropsRuntime<'sidebar.right.pane.tab'>, 'useProjection' | 'useSessions'>>
  & StrategyPanelInjected
  & {
    readonly compact?: boolean | undefined
    /** Company-level default productType (from company.md) so auto option displays inheritance clearly. */
    readonly defaultProductType?: string | undefined
  }

/** 已知启动策略枚举 → 双语人话文案 key（未知未来 id 自动原样回退，不破坏换产品类型扩展性）。 */
const STARTUP_OPTION_LABELS: Readonly<Record<string, CompanyKey>> = {
  productized: 'strategy.option.productized',
  'business-software': 'strategy.option.businessSoftware',
  'hardware-software': 'strategy.option.hardwareSoftware',
  'project-services': 'strategy.option.projectServices',
  'managed-service': 'strategy.option.managedService',
}

/** 将 `productType` / `deliveryMode` 真实枚举 id 译为中英文人话；未知新 id 原样回退。 */
export function formatStartupOptionLabel(value: string, t: CompanyT): string {
  if (!Object.hasOwn(STARTUP_OPTION_LABELS, value)) return value
  const key = STARTUP_OPTION_LABELS[value]
  return key === undefined ? value : t(key)
}

/** `createStartupHandlers` 需要的远端工作区读取与命令执行接口。 */
export type StartupHandlersRemote = Parameters<typeof workspaceFileExists>[0] & {
  readonly commands: {
    execute(
      sessionId: SessionId,
      line: string,
      attachments: readonly unknown[],
    ): Promise<
      | {
        readonly ok: true
        readonly value?: {
          readonly result?: { readonly kind: string; readonly text?: string | undefined } | undefined
        } | undefined
      }
      | { readonly ok: false; readonly error: { readonly message: string } }
    >
  }
}

export interface StartupHandlers {
  readonly loadStartup: (sessionId: SessionId, signal: AbortSignal) => Promise<void>
  readonly saveStartup: (sessionId: SessionId, field: StartupField, value: string | null) => Promise<SaveResult>
  readonly resetStartup: (sessionId: SessionId) => Promise<SaveResult>
}

export type CreateStartupHandlersFn = (deps: {
  readonly remote: StartupHandlersRemote
  readonly leadOf: (sessionId: SessionId) => SessionId
  readonly readWorkspaceText: (path: string, limit: number) => (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly startupStore: StartupStore
}) => StartupHandlers
