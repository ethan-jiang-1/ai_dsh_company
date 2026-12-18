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

/** Apply parser result to the scoped store without clearing a previous valid snapshot on bad shape. */
export function createViewerSeatsStore(): ViewerSeatsStore {
  const scoped = createScopedStore<ViewerSeats>(LEGACY_VIEWER_SEATS)
  return {
    get: scope => scoped.get(scope),
    subscribe: listener => scoped.subscribe(listener),
    applyText(text, scope) {
      const result = viewerSeatsFromCollaboration(text)
      if (!result.ok) return false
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
