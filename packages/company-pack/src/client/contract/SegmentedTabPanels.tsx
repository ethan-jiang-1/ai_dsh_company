/** 配对 `SegmentedControl` 的 ARIA `tabpanel` 容器（右栏 Hub 与总部 HQ 共用）。 */
import { useEffect, useState, type ReactNode } from 'react'

/** 渲染与 `SegmentedControl` 配对的 ARIA `tabpanel` 容器，避免悬空 `aria-controls`。 */
export function SegmentedTabPanels<T extends string>({
  controlId,
  active,
  keepAliveVisited = false,
  panels,
}: {
  readonly controlId: string
  readonly active: T
  readonly keepAliveVisited?: boolean
  readonly panels: ReadonlyArray<{
    readonly id: T
    readonly keepMounted?: boolean
    readonly keepAliveVisited?: boolean
    readonly render: () => ReactNode
  }>
}): ReactNode {
  const [visited, setVisited] = useState<ReadonlySet<T>>(() => new Set([active]))
  useEffect(() => {
    setVisited(prev => (prev.has(active) ? prev : new Set([...prev, active])))
  }, [active])
  return panels.map((panel) => {
    const isActive = active === panel.id
    const shouldMount = isActive
      || panel.keepMounted === true
      || ((keepAliveVisited || panel.keepAliveVisited === true) && visited.has(panel.id))
    return (
      <div
        key={panel.id}
        id={`${controlId}-${panel.id}-panel`}
        role="tabpanel"
        aria-labelledby={`${controlId}-${panel.id}`}
        hidden={!isActive}
      >
        {shouldMount ? panel.render() : null}
      </div>
    )
  })
}
