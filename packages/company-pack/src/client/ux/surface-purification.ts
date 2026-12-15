/**
 * Layer 0 zero-CSS surface purification (`V6.5 Slice 1`, calibrated in DSH 0.2.2 Slice 3 / D3).
 *
 * Uses DSH `ui-slots` `priority: -1` list-slot shadowing (`entriesOfSlot` keeps
 * the lowest-priority entry per `id`) to suppress two developer-facing upstream
 * controls without touching `vendor/dsh/` or resorting to CSS `display: none`:
 * 1. `settings.action` (`id: 'open-document'`) — hides "Open config file" in Settings header.
 * 2. `settings.general.group.display.item` (`id: 'developer-tools'`) — hides "Show code work view";
 *    DSH 0.3.0 moved the row into the Display group.
 *
 * Note (DSH 0.2.2 / D3): Upstream moved `open-in-app` (session header) and `session-id`
 * (sidebar session menu) from list slots into additive-only `ctx.contextMenus` (`MenuRegistry`,
 * no priority/shadowing). Both dead slot shadows were retired here to avoid silent no-op
 * registrations while preserving `ui-open-in-app` for right-bar deliverable document previews
 * and upholding the zero-CSS purification invariant.
 *
 * On HMR / plugin disposal, both shadow registrations tear down cleanly and
 * the upstream `priority: 0` entries immediately resurface.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'

export interface SurfaceShadowTarget {
  readonly slot: string
  readonly id: string
  readonly order: number
}

/** Exact upstream `list`-slot coordinates shadowed to `null` at `priority: -1`. */
export const LAYER0_SURFACE_SHADOWS: readonly SurfaceShadowTarget[] = [
  { slot: 'settings.action', id: 'open-document', order: 0 },
  { slot: 'settings.general.group.display.item', id: 'developer-tools', order: 15 },
] as const

function SuppressedUpstreamSlot(): ReactNode {
  return null
}

/** Mount all Layer 0 `priority: -1` zero-CSS slot shadows. */
export function registerLayer0SurfaceShadows(ctx: ClientContext): void {
  ctx.inject(['slots'], (scoped) => {
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    for (const target of LAYER0_SURFACE_SHADOWS) {
      registerCompanySlot(
        slotRegistry,
        {
          name: target.slot,
          id: target.id,
          order: target.order,
          priority: -1,
        },
        SuppressedUpstreamSlot,
      )
    }
  })
}
