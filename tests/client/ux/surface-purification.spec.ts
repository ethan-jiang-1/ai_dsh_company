// @vitest-environment happy-dom
/**
 * 证明什么（Failure Classes #2 / #9，keyless，DSH SlotTestRuntime）：
 * 1. `registerLayer0SurfaceShadows` 以 `priority: -1` 在 `settings.action`（open-document）、
 *    `settings.general.item`（developer-tools）、`conversation.session.header.utilities`（open-in-app）与
 *    `sidebar.workspaces.session.menu.item`（session-id）四处零 CSS 精准遮蔽 `priority: 0` 上游工程入口；
 * 2. 同槽与异槽邻居（如 `settings.general.item` 的 `current-version`、`sidebar.workspaces.session.menu.item` 的 `rename`、
 *    以及右栏文档打开入口 `sidebar.right.tab.document.actions` 的 `open-in-app`）完全不受误伤；
 * 3. 两半 HMR 安全：`dispose()` 卸载公司阴影插件后，四处公司条目清零且全部 `priority: 0` 上游入口立即恢复可见。
 *
 * 不证明什么：
 * - 真 `dsh-web-app` 多包整合由 `tests/client/company-client-lifecycle-and-surface.spec.ts` 证明；
 * - 真 Chromium 设置弹窗与会话顶栏/菜单视觉效果由 `checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` 证明。
 */
import { act, createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  LAYER0_SURFACE_SHADOWS,
  registerLayer0SurfaceShadows,
} from '../../../packages/company-pack/src/client/ux/surface-purification.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

async function flushMicrotasks(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('Layer 0 zero-CSS surface purification (priority: -1 slot shadows)', () => {
  it('suppresses the 4 upstream developer controls, preserves siblings & right-bar document open-in-app, and restores on HMR dispose', async () => {
    const harness = await createCompanySlotRuntime('zh')
    const shortcutsCatalog = {
      getSnapshot: () => [] as readonly never[],
      subscribe: () => () => {},
    }
    await harness.runtime.declare({
      'settings.action': { kind: 'list', scope: 'root' },
      'settings.general.item': { kind: 'list', scope: 'root' },
      'conversation.session.header.utilities': { kind: 'list', scope: 'session' },
      'sidebar.workspaces.session.menu.item': {
        kind: 'list',
        scope: 'root',
        inject: {
          hooks: {
            menuOpenState: () => () => [false, () => {}] as const,
            shortcuts: shortcutsCatalog,
          },
        },
      },
      'sidebar.right.tab.document.actions': { kind: 'list', scope: 'session' },
    })

    // Upstream priority-0 entries (4 shadowed targets + 3 preserved siblings)
    const upstreamHandle = await harness.mountPlugin({
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.action', () =>
          ctx.slots.register({ name: 'settings.action', id: 'open-document', order: 0, priority: 0 }, () =>
            createElement('button', { 'data-upstream': 'open-document' }, 'Open config file')))
        ctx.slots.inject('settings.general.item', () =>
          ctx.slots.register({ name: 'settings.general.item', id: 'developer-tools', order: 15, priority: 0 }, () =>
            createElement('div', { 'data-upstream': 'developer-tools' }, 'Show code work view')))
        ctx.slots.inject('settings.general.item', () =>
          ctx.slots.register({ name: 'settings.general.item', id: 'current-version', order: 100, priority: 0 }, () =>
            createElement('div', { 'data-sibling': 'current-version' }, 'Current version')))
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'open-in-app', order: -10, priority: 0 }, () =>
            createElement('button', { 'data-upstream': 'header-open-in-app' }, 'Open in app')))
        ctx.slots.inject('sidebar.right.tab.document.actions', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.document.actions', id: 'open-in-app', order: 0, priority: 0 }, () =>
            createElement('button', { 'data-sibling': 'doc-open-in-app' }, 'Open doc in app')))
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: 'session-id', order: 450, priority: 0 }, () =>
            createElement('button', { 'data-upstream': 'session-id' }, 'Copy session ID')))
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: 'rename', order: 100, priority: 0 }, () =>
            createElement('button', { 'data-sibling': 'rename' }, 'Rename session')))
      },
    })

    const sessionId = SessionId('sess-shadow-1')
    await harness.sessions.add({ id: sessionId, summary: { blank: false } })
    const sessionRef = harness.sessions.retain(sessionId, { source: 'mainView' })

    const settingsActionView = harness.runtime.renderSlot('settings.action', {})
    const settingsGeneralView = harness.runtime.renderSlot('settings.general.item', {})
    const headerUtilitiesView = harness.runtime.renderSlot('conversation.session.header.utilities', {}, { session: sessionRef })
    const docActionsView = harness.runtime.renderSlot(
      'sidebar.right.tab.document.actions',
      { absolutePath: '.dsh-company/deliverables/m1/final.md' },
      { session: sessionRef },
    )
    const sessionMenuView = harness.runtime.renderSlot(
      'sidebar.workspaces.session.menu.item',
      { sessionId, displayTitle: 'Test motion' },
      { hookContext: [false, () => {}] as const },
    )

    // Baseline before shadows: all 4 upstream controls are visible
    expect(settingsActionView.container.querySelector('[data-upstream="open-document"]')).not.toBeNull()
    expect(settingsGeneralView.container.querySelector('[data-upstream="developer-tools"]')).not.toBeNull()
    expect(headerUtilitiesView.container.querySelector('[data-upstream="header-open-in-app"]')).not.toBeNull()
    expect(sessionMenuView.container.querySelector('[data-upstream="session-id"]')).not.toBeNull()

    // Mount Layer 0 shadows (`priority: -1`)
    const shadowHandle = await harness.mountPlugin({
      inject: ['slots'],
      apply(ctx) {
        registerLayer0SurfaceShadows(ctx)
      },
    })
    await flushMicrotasks()

    // All 4 developer controls vanish; siblings & right-bar document open-in-app remain intact
    expect(LAYER0_SURFACE_SHADOWS).toHaveLength(4)
    expect(settingsActionView.container.querySelector('[data-upstream="open-document"]')).toBeNull()
    expect(settingsGeneralView.container.querySelector('[data-upstream="developer-tools"]')).toBeNull()
    expect(settingsGeneralView.container.querySelector('[data-sibling="current-version"]')).not.toBeNull()
    expect(headerUtilitiesView.container.querySelector('[data-upstream="header-open-in-app"]')).toBeNull()
    expect(docActionsView.container.querySelector('[data-sibling="doc-open-in-app"]')).not.toBeNull()
    expect(sessionMenuView.container.querySelector('[data-upstream="session-id"]')).toBeNull()
    expect(sessionMenuView.container.querySelector('[data-sibling="rename"]')).not.toBeNull()

    // Two-half HMR safety: dispose shadow plugin -> 0 company shadows remain AND upstream priority-0 entries return
    await act(async () => {
      await shadowHandle.dispose()
      await flushMicrotasks()
    })
    expect(settingsActionView.container.querySelector('[data-upstream="open-document"]')).not.toBeNull()
    expect(settingsGeneralView.container.querySelector('[data-upstream="developer-tools"]')).not.toBeNull()
    expect(headerUtilitiesView.container.querySelector('[data-upstream="header-open-in-app"]')).not.toBeNull()
    expect(sessionMenuView.container.querySelector('[data-upstream="session-id"]')).not.toBeNull()

    await upstreamHandle.dispose()
    await harness.dispose()
  })
})
