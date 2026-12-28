/** company 资源页签共享 refreshable-snapshot hook（W5 从 company-resources.tsx 抽出）。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'

function bindTabCommandsEffect(
  actions: { readonly bindCommands?: (handlers: { readonly refresh: () => void }) => () => void } | undefined,
  refresh: () => void,
): (() => void) | undefined {
  return actions?.bindCommands?.({ refresh })
}

/** 仅当宿主 baseSnap 内容未变化时沿用手动刷新快照；一旦实时数据变化立即让位给 baseSnap（BUG-990）。 */
function pickFreshSnap<T>(
  refreshedSnap: { readonly address: string; readonly baseKey: string; readonly snap: T } | null,
  address: string,
  baseKey: string,
  baseSnap: T,
): T {
  return refreshedSnap !== null && refreshedSnap.address === address && refreshedSnap.baseKey === baseKey
    ? refreshedSnap.snap
    : baseSnap
}

/** Shared refreshable-snapshot hook for company resource tabs (preserves BUG-990 live-snap precedence). */
export function useRefreshableResource<T>({
  address,
  baseSnap,
  reloadResource,
  tabActions,
  warnScope,
  onAddressChange,
  onBeforeRefresh,
}: {
  readonly address: string
  readonly baseSnap: ResourceSnapshot<T>
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<T>>) | undefined
  readonly tabActions: Parameters<typeof bindTabCommandsEffect>[0]
  readonly warnScope: string
  readonly onAddressChange?: (() => void) | undefined
  readonly onBeforeRefresh?: (() => void) | undefined
}): {
  readonly snap: ResourceSnapshot<T>
  readonly refreshTick: number
  readonly mountedRef: { readonly current: boolean }
} {
  const baseKey = useMemo(() => JSON.stringify(baseSnap), [baseSnap])
  const [refreshedSnap, setRefreshedSnap] = useState<{
    readonly address: string
    readonly snap: ResourceSnapshot<T>
    readonly baseKey: string
  } | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const mountedRef = useRef(true)
  const refreshAbortRef = useRef<AbortController | null>(null)
  const onAddressChangeRef = useRef(onAddressChange)
  const onBeforeRefreshRef = useRef(onBeforeRefresh)
  onAddressChangeRef.current = onAddressChange
  onBeforeRefreshRef.current = onBeforeRefresh
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      refreshAbortRef.current?.abort()
    }
  }, [])
  useEffect(() => {
    refreshAbortRef.current?.abort()
    refreshAbortRef.current = null
    setRefreshedSnap(null)
    onAddressChangeRef.current?.()
  }, [address])
  const handleRefresh = useCallback(() => {
    refreshAbortRef.current?.abort()
    refreshAbortRef.current = null
    onBeforeRefreshRef.current?.()
    setRefreshTick(v => v + 1)
    if (typeof reloadResource !== 'function') return
    const controller = new AbortController()
    refreshAbortRef.current = controller
    void reloadResource(address, controller.signal)
      .then((nextSnap) => {
        if (controller.signal.aborted || !mountedRef.current) return
        setRefreshedSnap({ address, snap: nextSnap, baseKey })
      })
      .catch((error: unknown) => {
        // intentional-fallback: manual refresh failure preserves last live resource snapshot.
        warnUnlessAbort(warnScope, error)
      })
  }, [address, reloadResource, baseKey, warnScope])
  useEffect(() => bindTabCommandsEffect(tabActions, handleRefresh), [tabActions, handleRefresh])
  return { snap: pickFreshSnap(refreshedSnap, address, baseKey, baseSnap), refreshTick, mountedRef }
}

