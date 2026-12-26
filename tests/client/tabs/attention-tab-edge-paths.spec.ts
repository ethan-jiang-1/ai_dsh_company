// @vitest-environment happy-dom
/**
 * AttentionTab 边界分支补测：
 * 1. 分钟级相对时间走复数文案（2 分钟前）；
 * 2. follow 帧的 `hasMore` 截断信号与逐条 `event` 帧（非 history）都能消费；
 * 3. 卸载（abort）后到达的帧 / 抛出的错误不再更新面板；
 * 4. 两个会话的历史都读不到时走复数失败文案（不是只说 1 个）。
 */
import { act, createElement, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttentionTab } from '../../../packages/company-pack/src/client/tabs/AttentionTab.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import type { LivePending } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import type { TeamStreamFrame } from '../../../packages/company-pack/src/lib/presence/presence.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import { makeSessionSummary, makeSessionsHook } from '../../support/dsh-client-contract-fixtures.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type AttentionTabProps = ComponentProps<typeof AttentionTab>

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

function props(over: Partial<Omit<AttentionTabProps, 'sessionId' | 'leadOf'>> & { readonly sessionId?: string } = {}): AttentionTabProps {
  const { sessionId, ...rest } = over
  return {
    sessionId: asSessionId(sessionId ?? 'session-lead'),
    useSessions: makeSessionsHook([]),
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/attention' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    openSession: vi.fn(),
    leadOf: id => asSessionId(String(id)),
    follow: async function* (): AsyncIterable<TeamStreamFrame> { /* 空流 */ },
    getPending: () => [] as readonly LivePending[],
    ...rest,
  } as AttentionTabProps
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  return host
}

describe('AttentionTab 边界补测', () => {
  it('2 分钟前的挂起项走复数分钟文案；history.hasMore 触发截断提示，逐条 event 帧也能消费', async () => {
    const now = Date.now()
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield {
        kind: 'history',
        events: [{ type: 'turn/start', time: now - 5_000, data: {} }],
        hasMore: true,
      }
      yield { kind: 'event', event: { type: 'turn/start', time: now - 1_000, data: {} } }
    }
    const host = await mount(createElement(AttentionTab, props({
      follow,
      getPending: () => [{
        kind: 'approval',
        sessionId: 'session-lead',
        id: 'apr-two-min',
        what: '两分钟前的审批',
        since: now - 125_000,
      }],
    })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })

    expect(host.textContent).toContain('2 分钟前')
    expect(host.textContent).toContain(zh['attention.minutesAgo'].replace('{minutes}', '2'))
    // BUG-1187：hasMore 是 follow 快照的消息窗截断，不是「内存事件窗 1000 条」。
    expect(host.textContent).toContain(zh['attention.snapshotWindow'])
    expect(host.textContent).not.toContain(zh['attention.eventsWindow'].replace('{count}', '1000'))
    expect(host.textContent).not.toContain(zh['attention.emptyWaiting'])
  })

  it('卸载 abort 后从 follow 迭代到的帧不再写入状态（收尾守卫）', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    let reachedGate!: () => void
    const atGate = new Promise<void>((resolve) => { reachedGate = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: [] }
      reachedGate()
      await gate
      yield { kind: 'event', event: { type: 'turn/start', time: 1, data: {} } }
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await atGate
    await act(async () => { mounted?.unmount(); mounted = null })
    await act(async () => {
      release()
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(host.textContent).toBe('')
  })

  it('卸载 abort 后 follow 抛错不再写 streamError', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    let reachedGate!: () => void
    const atGate = new Promise<void>((resolve) => { reachedGate = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      reachedGate()
      await gate
      throw new Error('late transport failure')
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await atGate
    await act(async () => { mounted?.unmount(); mounted = null })
    await act(async () => {
      release()
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(host.textContent).not.toContain('late transport failure')
  })

  it('三个扫描目标（lead + 两个候选）都读失败 ⇒ 复数「有 3 个会话的历史读不到」文案', async () => {
    const useSessions = makeSessionsHook([
      makeSessionSummary({ id: 'session-lead', cwd: '/ws', updatedAt: 3 }),
      makeSessionSummary({ id: 'session-a', cwd: '/ws', updatedAt: 2 }),
      makeSessionSummary({ id: 'session-b', cwd: '/ws', updatedAt: 1 }),
    ])
    const pageHistory = vi.fn<SessionPageFace>(async () => ({
      ok: false as const,
      error: { message: 'gateway down' },
    }))
    const host = await mount(createElement(AttentionTab, props({ pageHistory, useSessions })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })

    expect(host.textContent).toContain(zh['attention.historyFailed'].replace('{count}', '3'))
    expect(host.textContent).not.toContain(zh['attention.historyFailedOne'])
  })

  // 负例留证 2026-12-23：BUG-1045 —— 单次 session/follow 重连再收完整 history（如 550 条）时
  // eventsSeen 累加到 1100 > MAX_EVENTS 且 snapshotTruncated 不复位 false，永久误报截断。
  it('BUG-1045：重连收到完整 550 条 history 帧后复位 eventsSeen 与 snapshotTruncated', async () => {
    const events550 = Array.from({ length: 550 }, (_, i) => ({ type: 'turn/start', time: i + 1, data: {} }))
    let pushNext!: () => void
    const waitSecond = new Promise<void>((resolve) => { pushNext = resolve })
    const follow = async function* (): AsyncIterable<TeamStreamFrame> {
      yield { kind: 'history', events: events550, hasMore: true }
      await waitSecond
      yield { kind: 'history', events: events550, hasMore: false }
    }
    const host = await mount(createElement(AttentionTab, props({ follow })))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(host.textContent).toContain(zh['attention.snapshotWindow'])
    await act(async () => {
      pushNext()
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(host.textContent).not.toContain(zh['attention.snapshotWindow'])
  })
})
