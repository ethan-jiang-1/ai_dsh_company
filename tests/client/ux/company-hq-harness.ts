// @vitest-environment happy-dom
/** company-hq.spec.ts 共享测试 harness（W5 测试瘦身：从 7,093 行巨无霸 spec 抽出）。 */
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { vi } from 'vitest'
import { type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { CompanyHqIcon, CompanyHqPage, HqArchiveFooterAction, HqCultivationConversationSlot } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { cultivationCopyFor } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { DeliverablesTab } from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { LedgerTab } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'

export const CULTIVATION_COPY = cultivationCopyFor('zh')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
  }) as CompanyT

export type HqIconProps = ComponentProps<typeof CompanyHqIcon>
export type HqFooterProps = ComponentProps<typeof HqArchiveFooterAction>
export type HqPageProps = ComponentProps<typeof CompanyHqPage>
export type HqSlotProps = ComponentProps<typeof HqCultivationConversationSlot>
export type HqLooseKeys =
  | 'useSessions'
  | 'useWorkspaces'
  | 'useHqSection'
  | 'useAttentionItems'
  | 'useCultivationRole'
  | 'sessions'
  | 'cultivationFiles'
  | 'readLedger'
  | 'readCatalog'
  | 'contextSources'
  | 'renderSlot'
  | 'pageHistory'
export type HqPageTestInput = { [K in keyof HqPageProps]?: K extends HqLooseKeys ? unknown : HqPageProps[K] }
export const HQ_VIEWS = { CultivationBoard, StrategyPanel, DeliverablesTab, LedgerTab }
export const hqIconProps = (p: Partial<HqIconProps>): HqIconProps => p as HqIconProps
export const hqFooterProps = (p: Partial<Omit<HqFooterProps, 'usePanelInfo'>> & {
  readonly usePanelInfo?: unknown
}): HqFooterProps => p as HqFooterProps
export const hqPageProps = (p: HqPageTestInput): HqPageProps => ({
  usePanelInfo: (selector: (state: { readonly activePanelId: null }) => unknown) => selector({ activePanelId: null }),
  useCompanyScope: (selector: (value: null) => unknown) => selector(null),
  selectCompanyScope: () => {},
  views: HQ_VIEWS,
  ...p,
}) as HqPageProps
export const hqSlotProps = (p: {
  readonly sessionId?: string
  readonly useSession?: unknown
  readonly useSessions?: unknown
  readonly useConversation?: unknown
  readonly renderFactorySlot: unknown
}): HqSlotProps => p as HqSlotProps
export const passthroughSessionProvider: HqPageProps['SessionProvider'] = ({ children }: { children?: ReactNode }) => children
export const emptyCultivationFiles = () => ({
  listJournal: vi.fn(async () => []),
  readHead: vi.fn(async () => null),
  listRecords: vi.fn(async () => ({ ok: true as const, names: [] })),
  readRecord: vi.fn(async () => null),
})
export const mountHq = async (
  element: ReturnType<typeof createElement>,
): Promise<{ host: HTMLDivElement; root: ReturnType<typeof createRoot> }> => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(element)
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  return { host, root }
}

export const emptyContextSources = () => ({
  listSessions: () => ({ ok: true as const, value: [] }),
  listDeliverables: async () => ({ ok: true as const, value: [] }),
  readPreview: async () => ({ ok: true as const }),
})
