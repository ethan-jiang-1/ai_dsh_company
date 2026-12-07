/**
 * 「打开成员」导航直测（2026-11-03 D2/D5 从 client/index 的 inject 闭包抽出）。
 *
 * 病类：lead / teammate 未 retain / refresh 失败三条现场只有 whole-client 间接覆盖；
 * 现在纯工厂 + 注入面，毫秒级断言。
 */
// 负例留证 2026-12-04：makeOpenMember 导航后未调用 returnToMain ⇒ BUG-464 从 HQ 浮窗跳转成员未退 HQ 遮罩红；接入后绿。BUG-464
import { describe, expect, it, vi } from 'vitest'
import { makeOpenMember, type OpenMemberTarget } from '../../../packages/company-pack/src/client/wiring/member-navigation.ts'

function deps(mainView = 1, returnToMain?: () => void) {
  const sessions = {
    retainInfo: vi.fn(() => ({ getSnapshot: () => ({ retainedBy: { mainView } }) })),
    refresh: vi.fn(async () => {}),
  }
  return {
    sessions,
    uiWorkspace: { openSession: vi.fn() },
    leadOf: vi.fn(() => 'lead-session'),
    ...(returnToMain === undefined ? {} : { returnToMain }),
  }
}

const open = (d: ReturnType<typeof deps>, sessionId: string, member: OpenMemberTarget) =>
  makeOpenMember(d as never)(sessionId as never, member)

describe('makeOpenMember', () => {
  it('lead → 直接打开 lead，不查 retain/不 refresh', async () => {
    const d = deps()
    await open(d, 'session-1', { id: 'lead-session', role: 'lead' })
    expect(d.leadOf).toHaveBeenCalledWith('session-1')
    expect(d.uiWorkspace.openSession).toHaveBeenCalledWith('lead-session')
    expect(d.sessions.retainInfo).not.toHaveBeenCalled()
    expect(d.sessions.refresh).not.toHaveBeenCalled()
  })

  it('teammate 未被 mainView retain → 静默返回，不 refresh/不导航', async () => {
    const d = deps(0)
    await open(d, 'session-1', { id: 'member-1', role: 'teammate' })
    expect(d.sessions.refresh).not.toHaveBeenCalled()
    expect(d.uiWorkspace.openSession).not.toHaveBeenCalled()
  })

  it('teammate 仍被 retain（显式 continuable） → refresh 后按 continuable child 打开', async () => {
    const d = deps(1)
    await open(d, 'session-1', { id: 'member-1', role: 'teammate', mode: 'continuable' })
    expect(d.sessions.refresh).toHaveBeenCalledTimes(1)
    expect(d.uiWorkspace.openSession).toHaveBeenCalledWith({
      parentSessionId: 'lead-session', childSessionId: 'member-1', mode: 'continuable',
    })
  })

  it('refresh 失败 → 拒绝原错误，不导航', async () => {
    const d = deps(1)
    d.sessions.refresh.mockRejectedValueOnce(new Error('refresh boom'))
    await expect(open(d, 'session-1', { id: 'member-1', role: 'teammate' })).rejects.toThrow('refresh boom')
    expect(d.uiWorkspace.openSession).not.toHaveBeenCalled()
  })

  it('BUG-464：打开 lead 或已 retain 的 teammate 后调用 returnToMain 关闭全局覆盖层；未导航时不调用', async () => {
    const returnToMainLead = vi.fn()
    await open(deps(1, returnToMainLead), 'session-1', { id: 'lead-session', role: 'lead' })
    expect(returnToMainLead).toHaveBeenCalledTimes(1)

    const returnToMainTeam = vi.fn()
    await open(deps(1, returnToMainTeam), 'session-1', { id: 'member-1', role: 'teammate' })
    expect(returnToMainTeam).toHaveBeenCalledTimes(1)

    const returnToMainSkipped = vi.fn()
    await open(deps(0, returnToMainSkipped), 'session-1', { id: 'member-1', role: 'teammate' })
    expect(returnToMainSkipped).not.toHaveBeenCalled()
  })

  // 负例留证 2026-12-07：BUG-602 —— makeOpenMember 忽略 mode/parentId 时，external 仍打开坏本地会话且 one-shot/depth-2 错转成 continuable+lead 红；补守卫与透传后绿。
  it('BUG-602：makeOpenMember 拒绝 external 子代理，并为 one-shot 与 depth-2 透传真实 mode 与 direct parentId', async () => {
    const extDeps = deps(1)
    await open(extDeps, 'session-1', { id: 'ext-1', role: 'teammate', mode: 'external', parentId: 'lead-session' })
    expect(extDeps.sessions.refresh).not.toHaveBeenCalled()
    expect(extDeps.uiWorkspace.openSession).not.toHaveBeenCalled()

    const oneShotDeps = deps(1)
    await open(oneShotDeps, 'session-1', { id: 'worker-1', role: 'teammate', mode: 'one-shot', parentId: 'vp-eng-1' })
    expect(oneShotDeps.uiWorkspace.openSession).toHaveBeenCalledWith({
      parentSessionId: 'vp-eng-1',
      childSessionId: 'worker-1',
      mode: 'one-shot',
    })
  })

  // 负例留证 2026-12-07：BUG-621 —— makeOpenMember 将未确认/遗留 mode（undefined / null / 'subagent'）
  // 默认回落 'continuable' ⇒ 冷态 one-shot 子代理打开报 subagent/unauthorized 红；改为回落 'unknown' 后绿。BUG-621
  it('BUG-621：未知模式（undefined / null / subagent）一律透传 unknown，不猜 continuable', async () => {
    for (const mode of [undefined, null, 'subagent'] as const) {
      const d = deps(1)
      await open(d, 'session-1', { id: 'worker-u', role: 'teammate', parentId: 'lead-session', mode })
      expect(d.uiWorkspace.openSession).toHaveBeenCalledWith({
        parentSessionId: 'lead-session',
        childSessionId: 'worker-u',
        mode: 'unknown',
      })
    }
  })
})
