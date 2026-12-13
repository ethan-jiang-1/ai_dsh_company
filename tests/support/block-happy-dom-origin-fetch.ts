/**
 * Vitest setup guard forbidding real socket fetches to happy-dom's default origin (`*:3000`).
 *
 * Root reason (BUG-665): client plugins mounted in happy-dom resolve relative URLs
 * against `http://localhost:3000/`. Without a fetch stub, those requests fail asynchronously
 * with `ECONNREFUSED` during worker teardown and destabilize parallel `coverage:ratchet`.
 * Ephemeral loopback mock servers on non-3000 ports remain allowed.
 */
import { afterEach, beforeEach } from 'vitest'

const HAPPY_DOM_ORIGIN_PORT = '3000'
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const HTTP_PROTOCOLS = new Set(['http:', 'https:'])
const DEFAULT_BASE_URL = 'http://localhost:3000/'

export const HAPPY_DOM_FETCH_GUARD_SYMBOL = Symbol.for('ai_dsh_company.happy_dom_origin_fetch_guard')

export interface GuardedFetchOptions {
  readonly baseUrl?: string
  readonly onBlocked?: (resolvedUrl: string) => void
}

function hasStringHref(value: object): value is { readonly href: string } {
  return 'href' in value && typeof value.href === 'string'
}

function extractFetchUrlInput(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (hasStringHref(input)) return input.href
  if (input instanceof URL) return input.href
  return input.url
}

function resolveDefaultBaseUrl(explicitBase?: string): string {
  if (explicitBase !== undefined) return explicitBase
  const locationHref = (globalThis as { location?: { href?: unknown } }).location?.href
  return typeof locationHref === 'string' && locationHref.length > 0 ? locationHref : DEFAULT_BASE_URL
}

/** Resolve and return the blocked happy-dom default-origin URL, or `null` when allowed. */
export function resolveBlockedHappyDomOriginUrl(
  input: RequestInfo | URL,
  baseUrl?: string,
): string | null {
  let resolved: URL
  try {
    resolved = new URL(extractFetchUrlInput(input), resolveDefaultBaseUrl(baseUrl))
  } catch {
    return null
  }
  if (!HTTP_PROTOCOLS.has(resolved.protocol)) return null
  if (resolved.port !== HAPPY_DOM_ORIGIN_PORT) return null
  return LOOPBACK_HOSTS.has(resolved.hostname.toLowerCase()) ? resolved.href : null
}

/** Return `true` when `input` targets happy-dom's unmocked default origin (`*:3000`). */
export function isBlockedHappyDomOriginUrl(input: RequestInfo | URL, baseUrl?: string): boolean {
  return resolveBlockedHappyDomOriginUrl(input, baseUrl) !== null
}

/** Wrap `delegate` so unstubbed fetches targeting `*:3000` reject without opening a socket. */
export function createGuardedFetch(delegate: typeof fetch, options: GuardedFetchOptions = {}): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const blockedUrl = resolveBlockedHappyDomOriginUrl(input, options.baseUrl)
    if (blockedUrl !== null) {
      options.onBlocked?.(blockedUrl)
      return Promise.reject(new Error(`Blocked unmocked happy-dom origin fetch: ${blockedUrl}`))
    }
    return delegate(input, init)
  }
}

interface MarkedFetch {
  [HAPPY_DOM_FETCH_GUARD_SYMBOL]?: boolean
}

const blockedUrlsInTest: string[] = []

/** Idempotently install the origin-fetch guard onto `globalThis.fetch`. */
export function installHappyDomOriginFetchGuard(): void {
  const currentFetch = globalThis.fetch as (typeof fetch & MarkedFetch) | undefined
  if (currentFetch === undefined || currentFetch[HAPPY_DOM_FETCH_GUARD_SYMBOL] === true) return
  const guarded = createGuardedFetch(currentFetch.bind(globalThis), {
    onBlocked: (resolvedUrl) => {
      blockedUrlsInTest.push(resolvedUrl)
    },
  }) as typeof fetch & MarkedFetch
  guarded[HAPPY_DOM_FETCH_GUARD_SYMBOL] = true
  globalThis.fetch = guarded
}

installHappyDomOriginFetchGuard()

beforeEach(() => {
  blockedUrlsInTest.length = 0
})

afterEach(() => {
  if (blockedUrlsInTest.length === 0) return
  const urls = blockedUrlsInTest.splice(0)
  throw new Error(
    `Test triggered unmocked happy-dom origin fetch (${urls.join(', ')}). Stub globalThis.fetch in the test.`,
  )
})
