/**
 * Layer 0 zero-CSS surface purification (`V6.5 Slice 1`).
 *
 * Uses DSH `ui-slots` `priority: -1` list-slot shadowing (`entriesOfSlot` keeps
 * the lowest-priority entry per `id`) to suppress four developer-facing upstream
 * controls without touching `vendor/dsh/` or resorting to CSS `display: none`:
 * 1. `settings.action` (`id: 'open-document'`) — hides "Open config file" in Settings header.
 * 2. `settings.general.item` (`id: 'developer-tools'`) — hides "Show code work view" in General settings.
 * 3. `conversation.session.header.utilities` (`id: 'open-in-app'`) — hides redundant session-header open-in-app
 *    while preserving `sidebar.right.tab.document.actions` (`open-in-app`) for deliverables/documents.
 * 4. `sidebar.workspaces.session.menu.item` (`id: 'session-id'`) — hides "Copy session ID" in sidebar menu.
 *
 * On HMR / plugin disposal, all four shadow registrations tear down cleanly and
 * the upstream `priority: 0` entries immediately resurface.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../wiring/company-slot-register.ts'

export interface SurfaceShadowTarget {
  readonly slot: string
  readonly id: string
  readonly order: number
}

/** Exact upstream `list`-slot coordinates shadowed to `null` at `priority: -1`. */
export const LAYER0_SURFACE_SHADOWS: readonly SurfaceShadowTarget[] = [
  { slot: 'settings.action', id: 'open-document', order: 0 },
  { slot: 'settings.general.item', id: 'developer-tools', order: 15 },
  { slot: 'conversation.session.header.utilities', id: 'open-in-app', order: -10 },
  { slot: 'sidebar.workspaces.session.menu.item', id: 'session-id', order: 450 },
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
