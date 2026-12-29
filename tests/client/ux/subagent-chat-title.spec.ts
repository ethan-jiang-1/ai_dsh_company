// @vitest-environment happy-dom
/**
 * 子代理对话页签标题回退守卫（BUG-636）。
 *
 * 证明 `subagentChatTitle` 的四级回退顺序：子会话投影 label → 父会话 catalog label → 子会话行标题 →
 * 字典中性词；任何一级缺失都**不会**把裸 session id 当标题（上游原始实现是
 * `projectionValues.subagent.label ?? childSessionId`，冷启时页签标题会永久变成裸 id）。
 *
 * 不证明：真浏览器里页签最终渲染文本（`ui-scene --isolated --seeded --keep` 后由 `推门直聊` 实测）。
 */
import { describe, expect, it } from 'vitest'
import { defaultCompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { subagentChatChildId, subagentChatTitle } from '../../../packages/company-pack/src/client/ux/subagent-chat-title.tsx'

import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

/** `sidebar.right.pane.tab(.title)` 座位注入面替身（体组件/标题组件共用）。 */
const tabInfoStub = (contentId: string): SidebarRightTabInfo => ({
  tab: { id: 'tab-x', contentId },
  panel: { id: 'sidebar-right' },
  sidebar: { fullscreen: false },
}) as SidebarRightTabInfo

const CHILD = 'child-1'
const PARENT = 'parent-1'
const ADDRESS = `dsh-resource://subagentchat/session/${CHILD}?parent=${PARENT}&mode=continuable`

/** 组一份最小会话列表快照（结构对得上 `getSnapshot()` 的实际形状）。 */
const snapshot = (options: {
  readonly ownLabel?: string
  readonly catalogLabel?: string
  readonly rowTitle?: string
}): { getSnapshot: () => unknown } => ({
  getSnapshot: () => ({
    byId: {
      [CHILD]: {
        ...(options.rowTitle === undefined ? {} : { title: options.rowTitle }),
        projectionValues: {
          ...(options.ownLabel === undefined ? {} : { subagent: { label: options.ownLabel } }),
        },
      },
    },
    projectionsBySession: {
      [PARENT]: {
        values: {
          subagentCatalog: options.catalogLabel === undefined ? [] : [{ id: CHILD, label: options.catalogLabel }],
        },
      },
    },
  }),
})

describe('subagentchat 页签标题回退（BUG-636）', () => {
  // 负例留证 2026-12-08：BUG-636。真树不注册标题接管时，种盘实例里 `推门直聊` 打开的页签标题是
  // `9bae5478-…`（裸 session id，等 10s 不收敛）；注册接管后同一步显示 `VP-Eng Follow-up Audit`。
  it('BUG-636：四级回退（投影 → catalog → 行标题 → 中性词）且永不返回裸 session id', () => {
    expect(subagentChatChildId(ADDRESS)).toBe(CHILD)
    expect(subagentChatChildId('dsh-resource://file/session/x/a.md')).toBeUndefined()

    expect(subagentChatTitle(ADDRESS, snapshot({ ownLabel: 'Own Label', catalogLabel: 'Cat Label', rowTitle: 'Row' }), defaultCompanyT)).toBe('Own Label')
    expect(subagentChatTitle(ADDRESS, snapshot({ catalogLabel: 'Cat Label', rowTitle: 'Row' }), defaultCompanyT)).toBe('Cat Label')
    expect(subagentChatTitle(ADDRESS, snapshot({ rowTitle: 'Row' }), defaultCompanyT)).toBe('Row')
    const neutral = subagentChatTitle(ADDRESS, snapshot({}), defaultCompanyT)
    expect(neutral).toBe('成员对话')
    expect(neutral).not.toContain(CHILD)

    // 畸形地址 / 空快照：中性词兜底，绝不回退到 id
    expect(subagentChatTitle('dsh-resource://file/nope', snapshot({}), defaultCompanyT)).toBe('成员对话')
    expect(subagentChatTitle(ADDRESS, { getSnapshot: () => null }, defaultCompanyT)).toBe('成员对话')
    // 坏 percent 编码、无 ?parent、以及冷父会话 byId.projectionValues.subagentCatalog 回退
    expect(subagentChatChildId('dsh-resource://subagentchat/session/%E0%A4%A')).toBeUndefined()
    expect(subagentChatChildId('dsh-resource://subagentchat/')).toBeUndefined()
    expect(subagentChatTitle('dsh-resource://subagentchat/session/c-cold?parent=p-cold', {
      getSnapshot: () => ({
        byId: {
          'p-cold': { projectionValues: { subagentCatalog: [{ id: 123, label: 'Ignored' }, { id: 'c-cold', label: 'Cold Parent Label' }] } },
        },
        projectionsBySession: {},
      }),
    }, defaultCompanyT)).toBe('Cold Parent Label')
    expect(subagentChatTitle('dsh-resource://subagentchat/session/c-noparent?mode=continuable', {
      getSnapshot: () => ({
        byId: {},
        projectionsBySession: {
          'any-parent': { values: { subagentCatalog: [{ id: 'c-noparent', label: 'Scanned Parent Label' }] } },
        },
      }),
    }, defaultCompanyT)).toBe('Scanned Parent Label')
  })
})

// ── BUG-668：标题修法不得吃掉 body ─────────────────────────────────────────────
// 负例留证 2026-12-10：早先的标题接管用 `sidebarRightTabs.register({ kind:'subagentchat',
// priority:'extension' })`。上游契约 = extension **整体接管**（claims/get/guide/**body**/title 全部
// 按 `definition.id` 取 entry，见 `tab-registry.ts` L18-21 与 `SidebarRight.tsx` TabSlot
// `renderSlot(seat, {}, { entryKey: definition?.id ?? tab.kind })`）。本包只注册 title 不注册 body
// ⇒ body 座位按本包 id 找 entry 落空 ⇒「推门直聊」页签正文空白（用户症状）。
// 现行修法 = 不碰 kind，只在 title 座位按上游 builtin id 注册标题组件。本用例按上游派发口径复刻。（BUG-668）
describe('BUG-668：subagentchat 标题修法不得接管 kind（否则 body 座位落空）', () => {
  const UPSTREAM_ID = '@deepseek-ai/dsh-client-ui-subagent'

  it('接管后 kind 的 in-force 定义仍是上游 builtin ⇒ body 座位按上游 id 派发到真实 body 组件', async () => {
    const { createElement } = await import('react')
    const { createCompanySlotRuntime } = await import('../../support/company-slot-runtime.ts')
    const { registerSubagentChatTitle } = await import('../../../packages/company-pack/src/client/ux/subagent-chat-title.tsx')
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: () => () => tabInfoStub(ADDRESS) } } },
        'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: () => () => tabInfoStub(ADDRESS) } } },
      })
      const sid = await harness.sessions.add({ id: 's-parent-1' })
      const ref = harness.sessions.retain(sid, { source: 'testView' })

      // 上游 body 槽（key = 上游定义 id）：真组件依赖会话链，这里以可断言标记替身复刻「落点」。
      harness.slots.inject('sidebar.right.pane.tab', () => harness.slots.register(
        { name: 'sidebar.right.pane.tab', key: UPSTREAM_ID }, () => createElement('div', { 'data-upstream-body': '' }),
      ))

      // 上游 registry 的最小复刻：extension 与 builtin 同 kind 时 **extension 是 in-force**，
      // 其 id 即 body/title 座位的 entryKey（契约原文见用例头注释）。
      const kindDefs: Array<{ readonly id: string; readonly kind: string; readonly priority?: string }> = [
        { id: UPSTREAM_ID, kind: 'subagentchat', priority: 'builtin' },
      ]
      harness.ctx.provide('sidebarRightTabs', {
        register(def: { id: string; kind: string; priority?: string }) {
          kindDefs.push(def)
          return () => {}
        },
      })
      harness.ctx.provide('sidebarRight' as string, {})

      registerSubagentChatTitle(harness)

      const inForce = kindDefs.find(d => d.priority === 'extension') ?? kindDefs.find(d => d.priority === 'builtin')
      expect(
        inForce?.id,
        '标题修法不得以 extension 接管 subagentchat kind（接管后 body 座位按本包 id 派发 ⇒ 空白 = BUG-668）',
      ).toBe(UPSTREAM_ID)

      const view = harness.runtime.renderSlot(
        'sidebar.right.pane.tab',
        {},
        { entryKey: inForce!.id, session: ref, hookContext: tabInfoStub(ADDRESS) },
      )
      expect(view.container.querySelector('[data-upstream-body]')).not.toBeNull()
      ref.release()
    } finally {
      await harness.dispose()
    }
  })

  it('标题仍由本包渲染（title 座位按上游 id 注册）：不显示裸 session id', async () => {
    const { createCompanySlotRuntime } = await import('../../support/company-slot-runtime.ts')
    const { registerSubagentChatTitle } = await import('../../../packages/company-pack/src/client/ux/subagent-chat-title.tsx')
    const harness = await createCompanySlotRuntime('zh')
    try {
      await harness.runtime.declare({
        'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: () => () => tabInfoStub(ADDRESS) } } },
      })
      const sid = await harness.sessions.add({ id: PARENT })
      const ref = harness.sessions.retain(sid, { source: 'testView' })
      await harness.sessions.add({ id: CHILD })
      harness.ctx.provide('sidebarRightTabs' as string, { register: () => () => {} })
      harness.ctx.provide('sidebarRight' as string, {})
      // 快照带 catalog label（父侧目录在，冷会话也读得到）——标题应显示它而不是 child id
      await harness.setSessionProjection(PARENT, { subagentCatalog: [{ id: CHILD, label: 'VP-Eng Follow-up Audit' }] })
      registerSubagentChatTitle(harness)
      const entries = harness.slotEntries('sidebar.right.pane.tab.title')
      expect(entries.some(e => e.options.key === '@deepseek-ai/dsh-client-ui-subagent')).toBe(true)
      const view = harness.runtime.renderSlot(
        'sidebar.right.pane.tab.title',
        {},
        {
          entryKey: '@deepseek-ai/dsh-client-ui-subagent',
          session: ref,
          hookContext: tabInfoStub(ADDRESS),
        },
      )
      const title = view.container.querySelector('[data-subagent-chat-title]')?.textContent ?? ''
      expect(title).toBe('VP-Eng Follow-up Audit')
      expect(title).not.toContain(CHILD)
      ref.release()
    } finally {
      await harness.dispose()
    }
  })

  // 负例留证 2026-12-13：BUG-679 —— 座位读一次性 `getSnapshot()` 闭包时，投影/标题晚到后页签永久冻结在中性词；
  // 外层再套一层 `scoped.slots.inject` 时右栏折叠重声明会叠加内层控制器并抛 already-has-entry。
  it('BUG-679：投影晚到后标题自动刷新，且槽位折叠重声明后登记条数恒为 1', async () => {
    const { act } = await import('react')
    const { createCompanySlotRuntime } = await import('../../support/company-slot-runtime.ts')
    const { registerSubagentChatTitle } = await import('../../../packages/company-pack/src/client/ux/subagent-chat-title.tsx')
    const harness = await createCompanySlotRuntime('zh')
    const declareTitle = () => harness.runtime.declare({
      'sidebar.right.pane.tab.title': {
        kind: 'keyed',
        scope: 'session',
        inject: { hooks: { tabInfo: () => () => tabInfoStub(ADDRESS) } },
      },
    })
    try {
      await declareTitle()
      const sid = await harness.sessions.add({ id: PARENT })
      const ref = harness.sessions.retain(sid, { source: 'testView' })
      await harness.sessions.add({ id: CHILD })
      registerSubagentChatTitle(harness)
      expect(harness.slotEntries('sidebar.right.pane.tab.title')).toHaveLength(1)

      const view = harness.runtime.renderSlot(
        'sidebar.right.pane.tab.title',
        {},
        { entryKey: '@deepseek-ai/dsh-client-ui-subagent', session: ref, hookContext: tabInfoStub(ADDRESS) },
      )
      const titleText = () => view.container.querySelector('[data-subagent-chat-title]')?.textContent ?? ''
      // 冷启无标签 ⇒ 中性词（不是裸 session id）
      expect(titleText()).toBe('成员对话')
      // 异步投影晚到 ⇒ 不重开页签即自动刷新
      await harness.setSessionProjection(CHILD, { subagent: { label: 'VP-Eng Follow-up Audit' } }, { cold: true })
      await act(async () => { await Promise.resolve() })
      expect(titleText()).toBe('VP-Eng Follow-up Audit')
      // 父侧 catalog 晚到（清掉自身 label 后）同样能刷到
      await harness.setSessionProjection(CHILD, { subagent: undefined }, { cold: true })
      await harness.setSessionProjection(PARENT, { subagentCatalog: [{ id: CHILD, label: 'Q3 Audit Follow-up' }] })
      await act(async () => { await Promise.resolve() })
      expect(titleText()).toBe('Q3 Audit Follow-up')

      // 右栏折叠 + 重声明两轮：登记条数恒为 1，零 already-has-entry 未捕获异常
      harness.runtime.root.release()
      expect(harness.slotEntries('sidebar.right.pane.tab.title')).toHaveLength(0)
      await declareTitle()
      expect(harness.slotEntries('sidebar.right.pane.tab.title')).toHaveLength(1)
      harness.runtime.root.release()
      await declareTitle()
      expect(harness.slotEntries('sidebar.right.pane.tab.title')).toHaveLength(1)
      await act(async () => { await Promise.resolve() })
      ref.release()
    } finally {
      await harness.dispose()
    }
  })
})

// 负例留证 2026-12-23：BUG-1109 —— subagentChatTitleFromSnapshot 忽略 ?parent= 查询参数、跨父抢先匹配且跳过冷父会话 catalog。
describe('BUG-1109：subagentChatTitleFromSnapshot 尊重 ?parent= 与冷父会话 catalog', () => {
  it('BUG-1109：多父会话重名 childId 时优先匹配 ?parent= 且支持冷 byId[parent].projectionValues.subagentCatalog', () => {
    const addr = 'dsh-resource://subagentchat/session/agent-1?parent=p2&mode=continuable'
    const multiParent = {
      getSnapshot: () => ({
        byId: {
          p2: { projectionValues: { subagentCatalog: [{ id: 'agent-1', label: 'P2 Cold Label' }] } },
        },
        projectionsBySession: {
          p1: { values: { subagentCatalog: [{ id: 'agent-1', label: 'P1 Wrong Label' }] } },
        },
      }),
    }
    expect(subagentChatTitle(addr, multiParent, defaultCompanyT)).toBe('P2 Cold Label')

    const protoAddr = 'dsh-resource://subagentchat/session/constructor?parent=toString&mode=continuable'
    expect(subagentChatTitle(protoAddr, multiParent, defaultCompanyT)).toBe('成员对话')
  })
})

// 负例留证 2026-12-27：root sessionChatAddress 的标题走子代理链 → byId 只有 displayTitle 时显示「成员对话」，BUG-1252 用例红；根地址/缺 title 回退 displayTitle 后绿。BUG-1252
describe('BUG-1252：根会话地址按 displayTitle 显示，不冒充成员对话', () => {
  it('BUG-1252：无 ?query 的根会话地址 + displayTitle → 显示 session 标题；子代理缺 label/title 也回退 displayTitle', () => {
    const rootAddress = 'dsh-resource://subagentchat/session/s-root'
    const rootSnap = {
      getSnapshot: () => ({
        byId: { 's-root': { displayTitle: 'company-workspace' } },
        projectionsBySession: {},
      }),
    }
    expect(subagentChatTitle(rootAddress, rootSnap, defaultCompanyT)).toBe('company-workspace')

    const childAddress = 'dsh-resource://subagentchat/session/child-dt?parent=p1&mode=continuable'
    const childSnap = {
      getSnapshot: () => ({
        byId: { 'child-dt': { displayTitle: 'Child Display' } },
        projectionsBySession: { p1: { values: { subagentCatalog: [] } } },
      }),
    }
    expect(subagentChatTitle(childAddress, childSnap, defaultCompanyT)).toBe('Child Display')
  })

  it('Wave 3 UI-28: prefers hot projectionsBySession[childId].values.subagent.label over cold row metadata', () => {
    const addr = 'dsh-resource://subagentchat/session/child-hot?parent=p1&mode=continuable'
    const snap = {
      getSnapshot: () => ({
        byId: { 'child-hot': { title: 'Cold Row', projectionValues: { subagent: { label: 'Cold Subagent Label' } } } },
        projectionsBySession: {
          'child-hot': { values: { subagent: { label: 'Hot Subagent Label' } } },
          p1: { values: { subagentCatalog: [{ id: 'child-hot', label: 'Parent Catalog Label' }] } },
        },
      }),
    }
    expect(subagentChatTitle(addr, snap, defaultCompanyT)).toBe('Hot Subagent Label')
  })
})
