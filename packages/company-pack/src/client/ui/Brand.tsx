import { useSyncExternalStore, type ReactNode } from 'react'
import { FALLBACK_IDENTITY, type CompanyIdentityStore } from '../data/company-identity.ts'
import { zh, type CompanyT } from '../locales.ts'

const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const GET_FALLBACK_IDENTITY = () => FALLBACK_IDENTITY

function useBrandLabel(t?: CompanyT, identityStore?: CompanyIdentityStore): string {
  const subscribe = identityStore === undefined ? NOOP_SUBSCRIBE : identityStore.subscribe
  const getSnapshot = identityStore === undefined ? GET_FALLBACK_IDENTITY : identityStore.get
  const identity = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return identity.productName || (t === undefined ? zh['brand.name'] : t('brand.name'))
}

/** Sidebar & Hero brand occupants for the Dream Team deployment. */

/**
 * Render the sidebar brand name.
 *
 * 2026-11-09：从部署身份读 `productName`；读不到用 `company` 字典的出厂词标（zh/en）。
 * @param props - 槽注入的 `company` translator 与按插件实例隔离的 `identityStore`。
 * @returns the deployment wordmark.
 */
export function DreamTeamBrandName({ t, identityStore }: {
  readonly t: CompanyT
  readonly identityStore?: CompanyIdentityStore | undefined
}): ReactNode {
  const label = useBrandLabel(t, identityStore)
  return <span className="wk-sidebar-brand-name" title={label}>{label}</span>
}

function DreamTeamEmblemSvg({ size }: { readonly size: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none">
      <rect x="2" y="2" width="32" height="32" rx="10" fill="var(--dsw-alias-brand-primary)" />
      <path
        d="M18 8.5L25.8 13v9L18 26.5 10.2 22v-9L18 8.5Z"
        stroke="var(--dsw-alias-label-primary-inverted)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="17.5" r="2.6" fill="var(--dsw-alias-label-primary-inverted)" />
      <path
        d="M18 11.2v3.2M12.8 20.5l2.8-1.6M23.2 20.5l-2.8-1.6"
        stroke="var(--dsw-alias-label-primary-inverted)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Render the Dream Team geometric emblem and localized company title in `conversation.hero.brand.mark`.
 * Uses pure `--dsw-alias-*` tokens so Light and Dark themes invert cleanly, while pairing with
 * `styles.ts` (`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none }`) to hide the
 * unslotted upstream Hero headline without touching `vendor/dsh/`.
 */
export function DreamTeamHeroMark({ size = 34, className, t, identityStore }: {
  readonly size?: number | undefined
  readonly className?: string | undefined
  readonly t?: CompanyT | undefined
  readonly identityStore?: CompanyIdentityStore | undefined
}): ReactNode {
  const label = useBrandLabel(t, identityStore)
  return (
    <>
      <span
        className={className === undefined ? 'wk-hero-brand-mark' : `wk-hero-brand-mark ${className}`}
        data-company-hero-brand=""
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <DreamTeamEmblemSvg size={size} />
      </span>
      <span className="wk-hero-title-group" data-company-hero-title="">
        {label}
      </span>
    </>
  )
}

/**
 * Render the same Dream Team geometric emblem in `sidebar.brand.mark` (expanded header & collapsed rail).
 * Uses a distinct `data-company-sidebar-brand` marker so Hero probe selectors stay unambiguous.
 */
export function DreamTeamSidebarMark({ size = 24, className }: {
  readonly size?: number | undefined
  readonly className?: string | undefined
}): ReactNode {
  return (
    <span
      className={className === undefined ? 'wk-sidebar-brand-mark' : `wk-sidebar-brand-mark ${className}`}
      data-company-sidebar-brand=""
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <DreamTeamEmblemSvg size={size} />
    </span>
  )
}
