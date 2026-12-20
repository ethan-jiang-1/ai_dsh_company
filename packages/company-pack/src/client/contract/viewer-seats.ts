/**
 * Client seat snapshot (S1): reads collaboration.json through the existing
 * remote.workspaceFiles channel and exposes viewerSeats/primarySeat to UI.
 */
import { useSyncExternalStore } from 'react'
import {
  LEGACY_VIEWER_SEATS,
  viewerSeatsFromCollaboration,
  type ViewerSeats,
} from '../../lib/company/viewer-seats.ts'
import { createScopedStore, type ClientScopeKeyInput } from './scoped-store.ts'

export interface ViewerSeatsStore {
  get(scope?: string | ClientScopeKeyInput): ViewerSeats
  subscribe(listener: () => void): () => void
  applyText(text: string | undefined | null, scope?: string | ClientScopeKeyInput): boolean
  reset(scope?: string | ClientScopeKeyInput): void
}

/** Apply parser result to the scoped store; invalid/corrupt input resets to legacy single-host (BUG-828). */
export function createViewerSeatsStore(): ViewerSeatsStore {
  const scoped = createScopedStore<ViewerSeats>(LEGACY_VIEWER_SEATS)
  return {
    get: scope => scoped.get(scope),
    subscribe: listener => scoped.subscribe(listener),
    applyText(text, scope) {
      const result = viewerSeatsFromCollaboration(text)
      if (!result.ok) {
        scoped.set(LEGACY_VIEWER_SEATS, scope)
        return false
      }
      scoped.set(result.value, scope)
      return true
    },
    reset(scope) {
      scoped.set(LEGACY_VIEWER_SEATS, scope)
    },
  }
}

/** Optional store: absent in old tests/callers reads the legacy single-host snapshot. */
export function useViewerSeats(store: ViewerSeatsStore | undefined): ViewerSeats {
  return useSyncExternalStore(
    listener => (store === undefined ? () => {} : store.subscribe(listener)),
    () => (store === undefined ? LEGACY_VIEWER_SEATS : store.get()),
    () => LEGACY_VIEWER_SEATS,
  )
}

export interface LateWorkspacesListLike {
  readonly subscribe?: ((listener: () => void) => () => void) | undefined
}

export interface LateWorkspacesScopeLike {
  get?(name: string): unknown
  inject?(deps: readonly string[], callback: (wsScoped: LateWorkspacesScopeLike) => void): unknown
  effect?(callback: () => () => void): unknown
}

/**
 * Subscribe to a late-arriving `workspaces` service with early-dispose and HMR re-injection safety (BUG-828).
 * Reads `workspaces.list` from the injected `wsScoped` rather than a stale outer `ctx`.
 */
export function attachLateWorkspacesSubscription<TList extends LateWorkspacesListLike>(
  scoped: LateWorkspacesScopeLike,
  readList: (scope: unknown) => TList | undefined,
  onList: (nextList: TList | undefined) => void,
  onChange: () => void,
  isDisposed: () => boolean,
): () => void {
  let offLate: (() => void) | undefined
  let currentList: TList | undefined
  if (typeof scoped.inject === 'function') {
    scoped.inject(['workspaces'], (wsScoped) => {
      if (isDisposed()) return
      const nextWsList = readList(wsScoped)
      if (typeof nextWsList?.subscribe !== 'function') return
      offLate?.()
      currentList = nextWsList
      onList(nextWsList)
      const off = nextWsList.subscribe(onChange)
      offLate = off
      onChange()
      if (typeof wsScoped.effect === 'function') {
        wsScoped.effect(() => () => {
          off()
          if (offLate === off) offLate = undefined
          if (currentList === nextWsList) {
            currentList = undefined
            onList(undefined)
          }
        })
      }
    })
  }
  return () => {
    offLate?.()
    offLate = undefined
    currentList = undefined
  }
}
