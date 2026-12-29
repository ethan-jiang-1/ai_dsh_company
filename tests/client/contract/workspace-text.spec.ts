// @vitest-environment happy-dom
// 负例留证 2026-11-27：去掉 useWorkspaceText 按 sessionId 切换立即重置 state 为 loading 的逻辑 ⇒ 切会话未完前仍显示上一盘文本（BUG-394）；还原后绿。BUG-394
/**
 * `useWorkspaceText` 的加载状态机（R4-05，2026-10-28 第四轮六维审计）。
 *
 * 为什么补：台账/成品/身份条三个用户可见面都靠这台状态机；此前 0 用例。
 * 一个“永远 loading”、null 被吞成空白、卸载后仍 setState 的回归，954 例全绿。
 */
import { act, createElement, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  collectNonCompanySessionIds,
  filterLivePendingByWorkspace,
  hasActiveCompanySession,
  mergeSessionProjectionValues,
  pickCompanySessionTarget,
  pickSelfSeatSession,
  safeCompanyWorkspaceId,
  useLeadCompanySessionPulse,
  useSessionProjectionValues,
  useWorkspaceText,
  type WorkspaceTextLoader,
} from '../../../packages/company-pack/src/client/contract/workspace-text.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

function Probe({
  load,
  refreshMs,
  invalidationKey,
  sessionId = 'session-lead',
}: {
  readonly load: WorkspaceTextLoader
  readonly refreshMs?: number
  readonly invalidationKey?: string | number
  readonly sessionId?: string
}) {
  const { state, reload } = useWorkspaceText(load, asSessionId(sessionId ?? 's-default'), {
    ...(refreshMs === undefined ? {} : { refreshMs }),
    ...(invalidationKey === undefined ? {} : { invalidationKey }),
  })
  return createElement('div', null,
    createElement('span', { 'data-status': state.status }, state.status),
    createElement('span', { 'data-text': '' }, state.status === 'ready' ? state.text : ''),
    createElement('span', { 'data-truncated': '' }, state.status === 'ready' ? String(state.truncated) : ''),
    createElement('button', { onClick: reload }, 'reload'),
  )
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  return host
}

const status = (host: HTMLElement): string | null => host.querySelector('[data-status]')?.textContent ?? null

describe('useWorkspaceText：loading → ready / null → unreadable / 卸载中止', () => {
  it('读取成功进入 ready，正文可见', async () => {
    const load = vi.fn(async () => ({ ok: true as const, eof: true, text: '台账正文' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('台账正文')
  })

  it('读完但文件更长（eof=false）⇒ ready + truncated，面板能说「只读了前 N 行」', async () => {
    const load = vi.fn(async () => ({ ok: true as const, eof: false, text: '前半段' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('前半段')
    expect(host.querySelector('[data-truncated]')?.textContent).toBe('true')
  })

  it('读取失败（null）进入 unreadable，不静默成空白', async () => {
    const load = vi.fn(async () => ({ ok: false as const, reason: 'unreadable' }))
    const host = await mount(createElement(Probe, { load }))
    expect(status(host)).toBe('unreadable')
    expect(host.querySelector('[data-text]')?.textContent).toBe('')
  })

  it('卸载会 abort 读取信号，晚到结果不再 setState', async () => {
    let signal: AbortSignal | undefined
    const load: WorkspaceTextLoader = (_sessionId, nextSignal) => {
      signal = nextSignal
      return new Promise(() => { /* never resolves */ })
    }
    await mount(createElement(Probe, { load }))
    expect(signal?.aborted).toBe(false)
    await act(async () => { mounted?.unmount() })
    mounted = null
    expect(signal?.aborted).toBe(true)
  })

  it('reload 触发重读，展示最新正文；loader 抛错安全切回 unreadable', async () => {
    let value = '第一版'
    const load = vi.fn(async () => ({ ok: true as const, eof: true, text: value }))
    const host = await mount(createElement(Probe, { load }))
    expect(host.textContent).toContain('第一版')
    value = '第二版'
    const button = [...host.querySelectorAll('button')].find(node => node.textContent === 'reload')
    await act(async () => { button?.click() })
    expect(load).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('第二版')

    const boom: WorkspaceTextLoader = async () => { throw new Error('network boom') }
    const errHost = await mount(createElement(Probe, { load: boom }))
    expect(status(errHost)).toBe('unreadable')
  })

  it('切换 sessionId 时在新会话异步加载完成前立刻回到 loading 并清空前盘正文（BUG-394）', async () => {
    let resolveB!: (v: { readonly ok: true; readonly eof: true; readonly text: string }) => void
    const load: WorkspaceTextLoader = sessionId => (
      sessionId === asSessionId('sA')
        ? Promise.resolve({ ok: true as const, eof: true, text: 'WORKSPACE_A_TEXT' })
        : new Promise((resolve) => { resolveB = resolve })
    )
    const host = document.createElement('div')
    document.body.append(host)
    mounted = createRoot(host)
    await act(async () => { mounted?.render(createElement(Probe, { load, sessionId: 'sA' })) })
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('WORKSPACE_A_TEXT')

    await act(async () => { mounted?.render(createElement(Probe, { load, sessionId: 'sB' })) })
    expect(status(host)).toBe('loading')
    expect(host.querySelector('[data-text]')?.textContent).toBe('')

    await act(async () => { resolveB({ ok: true, eof: true, text: 'WORKSPACE_B_TEXT' }) })
    expect(status(host)).toBe('ready')
    expect(host.textContent).toContain('WORKSPACE_B_TEXT')
  })

  it('invalidationKey 变化时立即重读，且隐藏页签跳过后台定时轮询、恢复可见后立即补读（W4）', async () => {
    vi.useFakeTimers()
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    try {
      let version = 1
      const load = vi.fn(async () => ({ ok: true as const, eof: true, text: `V${String(version)}` }))
      const host = document.createElement('div')
      document.body.append(host)
      mounted = createRoot(host)
      await act(async () => { mounted?.render(createElement(Probe, { load, refreshMs: 10_000, invalidationKey: 0 })) })
      expect(load).toHaveBeenCalledTimes(1)

      // Hidden tab: periodic refresh must NOT fire blind background RPCs
      await act(async () => { vi.advanceTimersByTime(35_000) })
      expect(load).toHaveBeenCalledTimes(1)

      // Host projection revision changes → immediate reactive reload
      version = 2
      await act(async () => { mounted?.render(createElement(Probe, { load, refreshMs: 10_000, invalidationKey: 1 })) })
      expect(load).toHaveBeenCalledTimes(2)
      expect(host.textContent).toContain('V2')

      // Tab returns to visible → immediate catch-up reload
      version = 3
      visibility = 'visible'
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(load).toHaveBeenCalledTimes(3)
      expect(host.textContent).toContain('V3')
    } finally {
      if (origVisibility !== undefined) Object.defineProperty(document, 'visibilityState', origVisibility)
      else Reflect.deleteProperty(document, 'visibilityState')
      vi.useRealTimers()
    }
  })
})

// 负例留证 2026-11-22：把 makeWorkspaceTextReader 改回「只返回 text」后 `vitest run tests/client/contract/workspace-text.spec.ts` 失败（eof 无法区分，
// limit-1 档把截断当完整）；还原后绿。BUG-297 / BUG-298
describe('workspaceFileExists & makeWorkspaceTextReader / asWindowReader（BUG-297 / BUG-298）', () => {
  it('workspaceFileExists 区分文件存在/缺失/列目录失败与根路径', async () => {
    const { workspaceFileExists } = await import('../../../packages/company-pack/src/client/contract/cultivation-data.ts')
    const makeFace = (behaviour: 'list' | 'fail' | 'throw', entries: readonly string[] = []) => ({
      workspaceFiles: {
        list: async () => {
          if (behaviour === 'throw') throw new Error('boom')
          if (behaviour === 'fail') return { ok: false as const }
          return { ok: true as const, value: { entries: entries.map(name => ({ type: 'file', name })) } }
        },
        read: async () => ({ ok: false as const }),
      },
    })
    const sig = new AbortController().signal
    expect(await workspaceFileExists(makeFace('list', ['startup.json', 'other.md']), id => id, asSessionId('s1'), '.dsh-company/startup.json', sig)).toBe(true)
    expect(await workspaceFileExists(makeFace('list', ['other.md']), id => id, asSessionId('s1'), '.dsh-company/startup.json', sig)).toBe(false)
    expect(await workspaceFileExists(makeFace('fail'), id => id, asSessionId('s1'), '.dsh-company/startup.json', sig)).toBe(false)
    expect(await workspaceFileExists(makeFace('throw'), id => id, asSessionId('s1'), '.dsh-company/startup.json', sig)).toBe(false)
    expect(await workspaceFileExists(makeFace('list', ['board.json']), id => id, asSessionId('s1'), 'board.json', sig)).toBe(true)
  })

  it('makeWorkspaceTextReader 区分 limit-1/limit/limit+1 截断与失败原因；asWindowReader 失败折 null（BUG-298）', async () => {
    const { asWindowReader, makeWorkspaceTextReader } = await import('../../../packages/company-pack/src/client/contract/cultivation-data.ts')
    const lines = Array.from({ length: 10 }, (_, i) => `line-${String(i + 1)}`)
    const makeRemote = (fail = false) => ({
      workspaceFiles: {
        list: async () => ({ ok: true as const, value: { entries: [] } }),
        read: async (_sid: unknown, _path: unknown, options: { limit: number }) => {
          if (fail) return { ok: false as const }
          const taken = lines.slice(0, options.limit)
          return { ok: true as const, value: { text: taken.join('\n'), eof: taken.length === lines.length } }
        },
      },
    })
    const r9 = await makeWorkspaceTextReader(makeRemote(), id => id)('kb/x.md', 9)(asSessionId('s1'), new AbortController().signal)
    expect(r9.ok && !r9.eof && r9.text.split('\n').length === 9).toBe(true)
    const r10 = await makeWorkspaceTextReader(makeRemote(), id => id)('kb/x.md', 10)(asSessionId('s1'), new AbortController().signal)
    expect(r10.ok && r10.eof).toBe(true)
    const r11 = await makeWorkspaceTextReader(makeRemote(), id => id)('kb/x.md', 11)(asSessionId('s1'), new AbortController().signal)
    expect(r11.ok && r11.eof).toBe(true)
    const rFail = await makeWorkspaceTextReader(makeRemote(true), id => id)('kb/x.md', 10)(asSessionId('s1'), new AbortController().signal)
    expect(!rFail.ok && rFail.reason.includes('kb/x.md')).toBe(true)

    expect(await asWindowReader(async () => ({ ok: true, eof: false, text: 'head' }))(asSessionId('s'), new AbortController().signal)).toBe('head')
    expect(await asWindowReader(async () => ({ ok: false, reason: 'x' }))(asSessionId('s'), new AbortController().signal)).toBeNull()
  })

  // 负例留证 2026-12-04：BUG-473 & BUG-518 —— collectNonCompanySessionIds 读不存在的 parentSessionId 漏过 DSH 真实字段 parentId；
  // pickCompanySessionTarget 缺位且原 pickTarget 无工作区亲和性且不过滤归档/工坊/standard 会话 ⇒ 以下两用例红；修复后绿。
  it('BUG-473：collectNonCompanySessionIds 读取客户端真实字段 parentId，排除 standard 会话的 worker/空预设子代理', () => {
    const byId = {
      'std-root': { id: 'std-root', projectionValues: { agentPreset: 'standard' } },
      'std-worker': { id: 'std-worker', origin: 'subagent', parentId: 'std-root', projectionValues: { agentPreset: 'worker' } },
      'std-nopreset': { id: 'std-nopreset', origin: 'subagent', parentId: 'std-root' },
      'ceo-root': { id: 'ceo-root', projectionValues: { agentPreset: 'ceo' } },
      'ceo-worker': { id: 'ceo-worker', origin: 'subagent', parentId: 'ceo-root', projectionValues: { agentPreset: 'worker' } },
    }
    const excluded = collectNonCompanySessionIds(byId)
    expect(excluded.has('std-root')).toBe(true)
    expect(excluded.has('std-worker')).toBe(true)
    expect(excluded.has('std-nopreset')).toBe(true)
    expect(excluded.has('ceo-root')).toBe(false)
    expect(excluded.has('ceo-worker')).toBe(false)
  })

  // 负例留证 2026-12-05：BUG-558 —— collectNonCompanySessionIds 只按子代理自身 preset 判定 ⇒ 公司父会话下 agentPreset:'subagent' 的子代理被排除、待办隐身；本用例红；按父链公司根判定后绿。
  it('BUG-558：公司父会话下的 subagent/standard 子代理保留，非公司父链整链排除', () => {
    const byId = {
      lead: { id: 'lead', projectionValues: { agentPreset: 'ceo' } },
      sub: { id: 'sub', origin: 'subagent', parentId: 'lead', projectionValues: { agentPreset: 'subagent' } },
      'std-child': { id: 'std-child', origin: 'subagent', parentId: 'lead', projectionValues: { agentPreset: 'standard' } },
      nested: { id: 'nested', origin: 'subagent', parentId: 'sub', projectionValues: { agentPreset: 'subagent' } },
      'std-root': { id: 'std-root', projectionValues: { agentPreset: 'standard' } },
      'std-sub': { id: 'std-sub', origin: 'subagent', parentId: 'std-root', projectionValues: { agentPreset: 'subagent' } },
    }
    const excluded = collectNonCompanySessionIds(byId)
    expect(excluded.has('lead')).toBe(false)
    expect(excluded.has('sub')).toBe(false)
    expect(excluded.has('std-child')).toBe(false)
    expect(excluded.has('nested')).toBe(false)
    expect(excluded.has('std-root')).toBe(true)
    expect(excluded.has('std-sub')).toBe(true)
  })

  // 负例留证 2026-12-05：BUG-563 —— 活体待办不按工作区过滤、工作区未知时 fail-open 全量展示 ⇒ 异盘待办泄进 HQ；本用例红；收口 helper 后绿。
  it('BUG-563：活体待办按工作区收口，工作区未知 fail-closed，子代理沿父链取 cwd', () => {
    const byId = {
      'ceo-a': { id: 'ceo-a', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' } },
      'sub-a': { id: 'sub-a', parentId: 'ceo-a', origin: 'subagent' },
      'ceo-b': { id: 'ceo-b', cwd: '/ws-b' },
    }
    const items = [
      { sessionId: 'ceo-a' },
      { sessionId: 'sub-a' },
      { sessionId: 'ceo-b' },
      { sessionId: 'ghost', cwd: '/ws-b' },
    ]
    expect(filterLivePendingByWorkspace(items, byId, '/ws-a').map(item => item.sessionId)).toEqual(['ceo-a', 'sub-a'])
    expect(filterLivePendingByWorkspace(items, byId, undefined)).toEqual([])
    expect(filterLivePendingByWorkspace(items, byId, undefined, { failClosedOnUnknown: false })).toHaveLength(4)
  })

  it('BUG-518：pickCompanySessionTarget 跳过归档/工坊/非公司/空白会话并优先默认工作区，不跨工作区错抓 Beta', () => {
    const byId = {
      'beta-1': { id: 'beta-1', cwd: '/ws-beta', updatedAt: 500, projectionValues: { agentPreset: 'ceo' } },
      'alpha-archived': { id: 'alpha-archived', cwd: '/ws-alpha', updatedAt: 400, projectionValues: { agentPreset: 'ceo' } },
      'alpha-workshop': { id: 'alpha-workshop', cwd: '/ws-alpha', title: '[培养工坊] ceo', updatedAt: 450, projectionValues: { agentPreset: 'ceo' } },
      'alpha-live': { id: 'alpha-live', cwd: '/ws-alpha', updatedAt: 100, projectionValues: { agentPreset: 'ceo' } },
    }
    const target = pickCompanySessionTarget(
      { byId },
      {
        archivedSessionIds: ['alpha-archived'],
        items: [
          { workspaceId: 'ws-alpha', path: '/ws-alpha', sessionIds: ['alpha-archived', 'alpha-workshop', 'alpha-live'] },
          { workspaceId: 'ws-beta', path: '/ws-beta', sessionIds: ['beta-1'] },
        ],
      },
    )
    expect(target?.id).toBe('alpha-live')
  })

  // 负例留证 2026-12-04：BUG-490 —— hasActiveCompanySession 用 !isNonCompanyPreset 反向放行 agentPreset 为 undefined/空串 的未就绪会话 ⇒ 本用例红；
  // 改为要求 isRoleId(preset) 后绿。BUG-490
  it('BUG-490：hasActiveCompanySession 拒绝无 agentPreset 或空预设的会话，仅承认有效公司角色会话', () => {
    expect(hasActiveCompanySession({
      byId: {
        'no-preset': { id: 'no-preset', projectionValues: {} },
        'empty-preset': { id: 'empty-preset', projectionValues: { agentPreset: '' } },
        'std': { id: 'std', projectionValues: { agentPreset: 'standard' } },
      },
    })).toBe(false)
    expect(hasActiveCompanySession({
      byId: {
        'no-preset': { id: 'no-preset', projectionValues: {} },
        'ceo-live': { id: 'ceo-live', projectionValues: { agentPreset: 'ceo' } },
      },
    })).toBe(true)
  })

  // 负例留证 2026-12-20：BUG-812 —— pickCompanySessionTarget 未排除 duty-*，冷启动或点开 duty-* 即劫持主会话并退回单机（红）；
  //   BUG-828 —— filterLivePendingByWorkspace 过滤掉独立 duty-ws 上的 duty-* 升级提问（红）。
  it('BUG-812 / BUG-828：pickCompanySessionTarget 排除 duty-*，filterLivePendingByWorkspace 豁免 duty-*', () => {
    const snap = {
      byId: {
        'owner-cfo': { id: 'owner-cfo', cwd: '/ws', updatedAt: 100, retainedBy: {} },
        'duty-abc-g1': { id: 'duty-abc-g1', cwd: '/duty-ws', updatedAt: 200, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        'owner-cfo': { values: { agentPreset: 'cfo' } },
        'duty-abc-g1': { values: { agentPreset: 'cfo' } },
      },
    }
    expect(pickCompanySessionTarget(snap)?.id).toBe('owner-cfo')
    snap.byId['duty-abc-g1'].retainedBy = {} as { mainView: number }
    expect(pickCompanySessionTarget(snap)?.id).toBe('owner-cfo')

    const live = [{ sessionId: 'duty-abc-g1', cwd: '/duty-ws' }]
    expect(filterLivePendingByWorkspace(live, snap.byId, '/ws')).toHaveLength(1)
  })
})


// 负例留证 2026-12-21：BUG-844 —— standard mainView 在过滤前被选中，且 duty 会话误报 hasActiveCompanySession。
describe('BUG-844：公司会话目标先过滤再选 mainView', () => {
  it('BUG-844：standard mainView 与 cfo 共存时返回 cfo；仅 duty 不算活跃公司会话', () => {
    const snap = {
      byId: {
        std: { id: 'std', cwd: '/tmp/scratch', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'standard' } },
        cfo: { id: 'cfo', cwd: '/cfo', projectionValues: { agentPreset: 'cfo' } },
      },
    }
    expect(pickCompanySessionTarget(snap)?.id).toBe('cfo')
    expect(hasActiveCompanySession({
      byId: { 'duty-cfo-ceo-1': { id: 'duty-cfo-ceo-1', projectionValues: { agentPreset: 'cfo' } } },
    })).toBe(false)
  })
})

// 负例留证 2026-12-21：BUG-845 —— 新建会话回落到 duty-workspace；safeCompanyWorkspaceId 必须排除它。
describe('BUG-845：安全 owner 工作区选择', () => {
  it('BUG-845：跳过 duty-workspace，优先真实工作区', () => {
    expect(safeCompanyWorkspaceId([
      { workspaceId: 'duty-ws', path: '/home/.dsh/duty-workspace' },
      { workspaceId: 'owner-ws', path: '/home/company' },
    ])).toBe('owner-ws')
    expect(safeCompanyWorkspaceId([{ workspaceId: 'duty-ws', path: '/home/.dsh/duty-workspace' }])).toBeUndefined()
  })
})

// 负例留证 2026-12-21：BUG-892 —— HQ Bucket 3 的 selfSessionId 回退 matches[0]，primaryCwd 已知时跨工作区投递命令。
describe('BUG-892：self 席位会话必须与主会话同工作区', () => {
  it('BUG-892：primaryCwd 已知时 pickSelfSeatSession 只接受同 cwd，未知时才 fallback', () => {
    const matches = [
      { id: 's-ceo-b', cwd: '/ws-b' },
      { id: 's-ceo-a', cwd: '/ws-a' },
    ]
    expect(pickSelfSeatSession(matches, '/ws-a')?.id).toBe('s-ceo-a')
    expect(pickSelfSeatSession(matches, '/ws-c')).toBeUndefined()
    expect(pickSelfSeatSession(matches, undefined)?.id).toBe('s-ceo-b')
  })
})

// 负例留证 2026-12-21：BUG-924 —— safeCompanyWorkspaceId 的 preferred 分支不按 workspaceId 回查 path（duty-workspace 的 workspaceId 被放行）。
describe('BUG-924：safeCompanyWorkspaceId 按 workspaceId 回查 duty path', () => {
  it('BUG-924：duty-workspace 的 workspaceId 被拒，回退 owner workspace', () => {
    const items = [
      { workspaceId: 'ws-duty-1', path: '/opt/company/duty-workspace' },
      { workspaceId: 'ws-owner-1', path: '/opt/company/owner' },
    ]
    expect(safeCompanyWorkspaceId(items, 'ws-duty-1')).toBe('ws-owner-1')
    expect(safeCompanyWorkspaceId(items, '/opt/company/duty-workspace')).toBe('ws-owner-1')
  })
})

// 负例留证 2026-12-21：BUG-898 —— useLeadCompanySessionPulse 的 live 投影缺 companySessionPulse 时不回落 summary。
describe('BUG-898：lead pulse 的 live 投影要 merge summary', () => {
  it('BUG-898：live 只有 agentPreset 时仍从 summary 取到 pulse', () => {
    const lead = 'lead-session'
    const state = {
      projectionsBySession: { [lead]: { values: { agentPreset: 'ceo' } } },
      byId: { [lead]: { projectionValues: { companySessionPulse: { presentedCount: 3, revision: 7 } } } },
    }
    const pulse = useLeadCompanySessionPulse(
      lead as SessionId,
      undefined,
      (sel: (s: unknown) => unknown) => sel(state),
      id => id,
    )
    expect(pulse).toEqual({ presentedCount: 3, revision: 7 })
  })
})

// 负例留证 2026-12-21：BUG-905 —— pickSelfSeatSession 在 self 行 cwd 缺失时返回 undefined。
describe('BUG-905：pickSelfSeatSession 对 cwd 缺失的 self 行', () => {
  it('BUG-905：cwd 缺失的 self 行仍可选；跨 cwd 的仍被挡住', () => {
    expect(pickSelfSeatSession([{ id: 's1' }], '/ws/a')?.id).toBe('s1')
    expect(pickSelfSeatSession([{ id: 's1', cwd: '/ws/b' }], '/ws/a')).toBeUndefined()
  })
})

// 负例留证 2026-12-22：BUG-943 —— cwd 缺失的较新 self 行排在前面时，精确同 cwd 的 self 行被 find 跳过 → 跨区错投。
describe('BUG-943：pickSelfSeatSession 精确 cwd 优先', () => {
  it('BUG-943：后置的同 cwd 精确行胜过前置的 cwd 缺失行', () => {
    const matches = [
      { id: 'self-new-cwdless', updatedAt: 200 },
      { id: 'self-old-samecwd', cwd: '/ws/current', updatedAt: 100 },
    ]
    expect(pickSelfSeatSession(matches, '/ws/current')?.id).toBe('self-old-samecwd')
    expect(pickSelfSeatSession(matches, '/ws/other')?.id).toBe('self-new-cwdless')
  })
})

// 负例留证 2026-12-21：BUG-906 —— blank mainView 被候选过滤后 pickCompanySessionTarget 回落到另一工作区的公司会话。
describe('BUG-906：blank mainView 的 cwd 锚点', () => {
  it('BUG-906：blank mainView 所在工作区无候选 → undefined（不跨区回落）', () => {
    const snap = { byId: {
      a: { id: 'a', cwd: '/ws1', projectionValues: { agentPreset: 'ceo' }, updatedAt: 1 },
      b: { id: 'b', cwd: '/ws2', blank: true, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' }, updatedAt: 2 },
    }, projectionsBySession: {} }
    const ws = { defaultWorkspaceId: 'w1', items: [
      { workspaceId: 'w1', path: '/ws1', sessionIds: ['a'] }, { workspaceId: 'w2', path: '/ws2', sessionIds: ['b'] },
    ] }
    expect(pickCompanySessionTarget(snap, ws)).toBeUndefined()
  })
})

describe('First-Shot 不变量 · safeCompanyWorkspaceId 隔离与 mergeSessionProjectionValues 单调性', () => {
  it('safeCompanyWorkspaceId 在任意 preferred 与 duty/owner 组合下永不返回指向 duty-workspace 的 id', () => {
    const dutyPaths = [
      'duty-workspace',
      '/tmp/company/duty-workspace',
      '/tmp/company/duty-workspace/',
      'C:\\company\\duty-workspace\\',
    ]
    const ownerItems = [{ workspaceId: 'ws-owner', path: '/tmp/company/owner-ws' }]
    for (const dutyPath of dutyPaths) {
      const items = [
        { workspaceId: 'ws-duty', path: dutyPath },
        ...ownerItems,
      ]
      expect(safeCompanyWorkspaceId(items, 'ws-duty')).toBe('ws-owner')
      expect(safeCompanyWorkspaceId(items, dutyPath)).toBe('ws-owner')
      expect(safeCompanyWorkspaceId([{ workspaceId: 'ws-duty', path: dutyPath }], 'ws-duty')).toBeUndefined()
      expect(safeCompanyWorkspaceId(items, 'ws-owner')).toBe('ws-owner')
    }
    expect(safeCompanyWorkspaceId([
      null,
      ...ownerItems,
    ])).toBe('ws-owner')
  })

  it('mergeSessionProjectionValues 永不丢失仅在 live 或仅在 summary 中存在的键，且同名键 live 优先', () => {
    const cases = [
      { live: { a: 1 }, summary: { b: 2 }, expected: { a: 1, b: 2 } },
      { live: { a: 1, b: 20 }, summary: { b: 2, c: 3 }, expected: { a: 1, b: 20, c: 3 } },
      { live: { a: undefined }, summary: { a: 'from-summary', b: 1 }, expected: { a: 'from-summary', b: 1 } },
      { live: undefined, summary: { a: 1 }, expected: { a: 1 } },
      { live: { a: 1 }, summary: undefined, expected: { a: 1 } },
    ]
    for (const { live, summary, expected } of cases) {
      expect(mergeSessionProjectionValues(live, summary)).toEqual(expected)
    }
  })

  // 负例留证 2026-12-23：BUG-1049 —— collectNonCompanySessionIds 与 hasActiveCompanySession
  // 仅检查 entry.origin === 'subagent'，漏认仅在 subagentCatalog 登记的 DSH 0.2.2+ 子会话。
  it('BUG-1049：无 origin 的 subagentCatalog 子会话在排除集与活跃公司会话判定中均被识别为子会话，普通分叉不被误判', () => {
    const byId = {
      'std-root': { id: 'std-root', projectionValues: { agentPreset: 'standard', subagentCatalog: [null, { id: 'ext-1', external: true }, { id: 'ext-2', mode: 'external' }, { id: 'cat-child' }] } },
      'ext-1': { id: 'ext-1', parentId: 'std-root', projectionValues: { agentPreset: 'cfo' } },
      'ext-2': { id: 'ext-2', parentId: 'std-root', projectionValues: { agentPreset: 'cfo' } },
      'cat-child': { id: 'cat-child', parentId: 'std-root', projectionValues: { agentPreset: 'ceo' } },
      'plain-fork': { id: 'plain-fork', parentId: 'std-root', projectionValues: { agentPreset: 'cfo' } },
    }
    const excluded = collectNonCompanySessionIds(byId)
    expect(excluded.has('cat-child')).toBe(true)
    expect(excluded.has('ext-1')).toBe(false)
    expect(excluded.has('ext-2')).toBe(false)
    expect(excluded.has('plain-fork')).toBe(false)
    // live projectionsBySession 中的 subagentCatalog 同样生效
    const byIdLive = {
      'std-root': { id: 'std-root', projectionValues: { agentPreset: 'standard' } },
      'live-child': { id: 'live-child', parentId: 'std-root', projectionValues: { agentPreset: 'ceo' } },
    }
    const liveProj = {
      'std-root': { values: { agentPreset: 'standard', subagentCatalog: [{ id: 'live-child' }] } },
    }
    expect(collectNonCompanySessionIds(byIdLive, liveProj).has('live-child')).toBe(true)
    expect(hasActiveCompanySession({ byId: byIdLive, projectionsBySession: liveProj })).toBe(false)
  })
})

// 负例留证 2026-12-25：byId 不含该会话且 LivePending.cwd 未知时 filterLivePendingByWorkspace 仍放行 → BUG-1147 修复前红，修复后绿。
describe('R8-F9 BUG-1147 filterLivePendingByWorkspace fail-closed on unknown cwd', () => {
  it('BUG-1147：byId 缺席且 item.cwd 未知时不得放行跨工作区活体待办', () => {
    const items = [{ sessionId: 'ghost' }, { sessionId: 'ghost-foreign', cwd: '/ws-b' }, { sessionId: 'ceo-a' }]
    const byId = { 'ceo-a': { id: 'ceo-a', cwd: '/ws-a' } }
    expect(filterLivePendingByWorkspace(items, byId, '/ws-a').map(item => item.sessionId)).toEqual(['ceo-a'])
  })
})

describe('readCompanyPulse 边界强校验（W1-S1）', () => {
  it('拒绝数组、空对象、负数与错类型字段的 companySessionPulse 载荷，放行合法快照', async () => {
    const { readCompanyPulse } = await import('../../../packages/company-pack/src/client/contract/workspace-text.ts')
    expect(readCompanyPulse({ companySessionPulse: [] })).toBeUndefined()
    expect(readCompanyPulse({ companySessionPulse: {} })).toBeUndefined()
    expect(readCompanyPulse({ companySessionPulse: { presentedCount: 'oops', seats: 123 } })).toBeUndefined()
    expect(readCompanyPulse({ companySessionPulse: { revision: -1 } })).toBeUndefined()
    expect(readCompanyPulse({ companySessionPulse: { revision: 1, seats: [{ id: 's1', status: 'bogus', mode: 'one-shot' }] } })).toBeUndefined()
    expect(readCompanyPulse({ presentedCount: 1.5 })).toBeUndefined()
    expect(readCompanyPulse({ companySessionPulse: { revision: 2, presentedCount: 1, seats: [{ id: 's1', status: 'running', mode: 'continuable' }] } }))
      .toEqual({ revision: 2, presentedCount: 1, seats: [{ id: 's1', status: 'running', mode: 'continuable' }] })
  })
})

describe('useSessionProjectionValues · W1A 稳定选择与合并', () => {
  it('合并 live 与 summary 投影，支持订阅更新与 sessionId 切换，并在 useSessions 缺失时安全返回 undefined', async () => {
    const sidA = asSessionId('proj-a')
    const sidB = asSessionId('proj-b')
    let state: {
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
      byId: Record<string, { projectionValues: Record<string, unknown> }>
    } = {
      projectionsBySession: { [sidA]: { values: { agentPreset: 'ceo', extra: undefined } } },
      byId: {
        [sidA]: { projectionValues: { extra: 'from-summary', companySessionPulse: { revision: 3 } } },
        [sidB]: { projectionValues: { agentPreset: 'cfo', companySessionPulse: { revision: 9 } } },
      },
    }
    const listeners = new Set<() => void>()
    const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
    const getSnapshot = () => state
    const useSessions = <S>(sel: (s: typeof state) => S): S => useSyncExternalStore(subscribe, () => sel(getSnapshot()))

    const snapshots: Array<unknown> = []
    function HookProbe({ sessionsHook, sessionId }: { readonly sessionsHook: unknown; readonly sessionId: SessionId }) {
      const merged = useSessionProjectionValues(sessionsHook, sessionId)
      snapshots.push(merged)
      return createElement('span', { 'data-merged': '' }, JSON.stringify(merged ?? null))
    }
    const host = await mount(createElement(HookProbe, { sessionsHook: useSessions, sessionId: sidA }))
    expect(host.textContent).toBe(JSON.stringify({ agentPreset: 'ceo', extra: 'from-summary', companySessionPulse: { revision: 3 } }))
    await act(async () => { mounted?.render(createElement(HookProbe, { sessionsHook: useSessions, sessionId: sidA })) })
    expect(snapshots[0]).toBe(snapshots[1])

    await act(async () => {
      state = {
        ...state,
        projectionsBySession: { [sidA]: { values: { agentPreset: 'ceo', extra: 'from-live' } } },
      }
      for (const listener of listeners) listener()
    })
    expect(host.textContent).toBe(JSON.stringify({ agentPreset: 'ceo', extra: 'from-live', companySessionPulse: { revision: 3 } }))

    await act(async () => { mounted?.render(createElement(HookProbe, { sessionsHook: useSessions, sessionId: sidB })) })
    expect(host.textContent).toBe(JSON.stringify({ agentPreset: 'cfo', companySessionPulse: { revision: 9 } }))

    const emptyHost = await mount(createElement(HookProbe, { sessionsHook: undefined, sessionId: sidA }))
    expect(emptyHost.textContent).toBe('null')

    function UndefinedSessionProbe() {
      const merged = useSessionProjectionValues(useSessions, undefined)
      return createElement('span', { 'data-undef': '' }, JSON.stringify(merged ?? null))
    }
    const undefHost = await mount(createElement(UndefinedSessionProbe))
    expect(undefHost.textContent).toBe('null')
    expect(useLeadCompanySessionPulse(undefined, undefined, (sel: (s: unknown) => unknown) => sel(state))).toBeUndefined()
    expect(useLeadCompanySessionPulse('' as SessionId, undefined, (sel: (s: unknown) => unknown) => sel(state))).toBeUndefined()
  })
})
