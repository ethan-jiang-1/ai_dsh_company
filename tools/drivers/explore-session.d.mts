import type { RpcBudgetConfig, RpcBudgetResult } from '../lib/probe/browser-audit.ts'
import type { PlaywrightBrowser, PlaywrightPage, PlaywrightViewportSize } from '../lib/probe/playwright-types.d.ts'

export interface DismissOverlaysOptions {
  readonly maxRounds?: number
  readonly settleMs?: number
}

export interface PageTripwireHandle {
  readonly tripwires: string[]
  readonly allowConsoleTemporarily: (re: RegExp) => void
  readonly detach: () => void
}

export interface RpcBudgetCallRecord {
  readonly method: string
  readonly endpoint: string
  readonly url: string
}

export interface RpcBudgetTrackerHandle {
  readonly reset: () => void
  readonly snapshot: () => RpcBudgetCallRecord[]
  readonly evaluate: (budget?: RpcBudgetConfig) => RpcBudgetResult
  readonly detach: () => void
}

export interface VerticalScrollTrap {
  readonly kind: string
  readonly selector: string
  readonly className: string
  readonly overflowY?: string
  readonly scrollHeight?: number
  readonly clientHeight?: number
  readonly overflowPx?: number
  readonly topClipPx?: number
}

export interface VerticalScrollTrapAuditResult {
  readonly checkedCount: number
  readonly scrollableVerifiedCount: number
  readonly traps: readonly VerticalScrollTrap[]
}

export interface ContainerClipIssue {
  readonly reason: string
  readonly label: string
  readonly width?: number
  readonly height?: number
  readonly left?: number
  readonly right?: number
  readonly viewportWidth?: number
  readonly ancestorLeft?: number
  readonly ancestorRight?: number
  readonly hitTag?: string
  readonly hitClass?: string
}

export interface ContainerClipAuditResult {
  readonly checkedCount: number
  readonly clipped: readonly ContainerClipIssue[]
}

export interface ContrastIssue {
  readonly selector: string
  readonly className: string
  readonly theme: string
  readonly contrast: number
  readonly fg: string
  readonly bg: string
  readonly text: string
}

export interface UpstreamTagContrastIssue {
  readonly tone: string
  readonly theme: string
  readonly contrast: number
  readonly fg: string
  readonly bg: string
  readonly text: string
}

export interface UnparsedColorIssue {
  readonly selector: string
  readonly color: string
  readonly text: string
}

export interface VisibleContrastAuditResult {
  readonly checkedCount: number
  readonly issues: readonly ContrastIssue[]
  readonly upstreamTagTelemetry: readonly UpstreamTagContrastIssue[]
  readonly unparsed: readonly UnparsedColorIssue[]
}

export interface OverflowClippedElement {
  readonly className: string
  readonly left: number
  readonly right: number
  readonly viewportWidth: number
}

export interface HorizontalOverflowAuditResult {
  readonly docOverflowPx: number
  readonly viewportWidth: number
  readonly docScrollWidth: number
  readonly clippedElements: readonly OverflowClippedElement[]
}

export interface ExplorationSessionHandle {
  readonly browser: PlaywrightBrowser
  readonly page: PlaywrightPage
  readonly url: string
  readonly tripwires: string[]
  readonly dismissOverlays: () => Promise<boolean>
  readonly scanContrast: (opts?: {
    readonly themeName?: 'light' | 'dark'
    readonly minRatio?: number
    readonly rootSelectors?: readonly string[]
  }) => Promise<VisibleContrastAuditResult>
  readonly scanOverflow: (opts?: { readonly tolerancePx?: number }) => Promise<HorizontalOverflowAuditResult>
  readonly close: () => Promise<void>
}

export function dismissOnboardingOverlays(page: PlaywrightPage, options?: DismissOverlaysOptions): Promise<boolean>

export function attachPageTripwires(
  page: PlaywrightPage,
  options?: { readonly ignoreHttpPatterns?: readonly RegExp[]; readonly ignoreConsolePatterns?: readonly RegExp[] },
): PageTripwireHandle

export function pinBrowserClock(page: PlaywrightPage, epochMs?: number): Promise<void>

export function attachRpcBudgetTracker(page: PlaywrightPage): RpcBudgetTrackerHandle

export function withPageStyle<T>(page: PlaywrightPage, cssText: string, fn: () => Promise<T>): Promise<T>

export function scanVerticalScrollTraps(
  page: PlaywrightPage,
  options?: { readonly containerSelectors?: readonly string[]; readonly minOverflowPx?: number },
): Promise<VerticalScrollTrapAuditResult>

export function scanContainerClipping(
  page: PlaywrightPage,
  options?: { readonly tolerancePx?: number; readonly checkHitTarget?: boolean },
): Promise<ContainerClipAuditResult>

export function scanVisibleCompanyContrast(
  page: PlaywrightPage,
  options?: { readonly themeName?: 'light' | 'dark'; readonly minRatio?: number; readonly rootSelectors?: readonly string[] },
): Promise<VisibleContrastAuditResult>

export function scanHorizontalOverflow(
  page: PlaywrightPage,
  options?: { readonly tolerancePx?: number },
): Promise<HorizontalOverflowAuditResult>

export function openExplorationSession(options?: {
  readonly root?: string
  readonly dshHome?: string
  readonly url?: string
  readonly viewport?: PlaywrightViewportSize
  readonly ignoreHttpPatterns?: readonly RegExp[]
}): Promise<ExplorationSessionHandle>
