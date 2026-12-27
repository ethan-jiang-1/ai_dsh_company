// @vitest-environment happy-dom
/**
 * Curated preset picker 边界补测：
 * - 空/缺省 allowlist、无名行、默认回退；
 * - roster 错误只落一次（既有拒绝对象不覆盖）、busy 栅栏、异常（Error / string）与无 details.reason 的拒绝；
 * - settings controller 的 roster/update 错误、过期响应、并发 makeDefault、空默认与 sync 失败。
 */
import { describe, expect, it, vi } from 'vitest'
import {
  CuratedPresetSeatController,
  CuratedPresetSettingsController,
  filterCuratedOptions,
  presetOfSession,
} from '../../../packages/company-pack/src/client/preset-picker/picker-store.ts'
import type {
  AgentPresetRowLike,
  CuratedPresetPickerConfig,
  CuratedPresetSessionLike,
  PresetRosterRemoteLike,
  SettingsRemoteLike,
} from '../../../packages/company-pack/src/client/preset-picker/types.ts'

const CONFIG: CuratedPresetPickerConfig = {
  primaryIds: ['ceo'],
  secondaryIds: ['cfo'],
}

const ROWS: readonly AgentPresetRowLike[] = [
  { id: 'ceo', isDefault: true, name: 'CEO' },
  { id: 'cfo', isDefault: false, name: 'CFO' },
]

describe('filterCuratedOptions 边界', () => {
  it('省略 secondary allowlist、无名行与 default 回退（options[0] → presets[0] → 空串）', () => {
    const nameless = filterCuratedOptions([{ id: 'solo' }], { primaryIds: ['solo'] })
    expect(nameless.options).toEqual([{ id: 'solo', group: 'primary', isDefault: false }])
    expect('name' in nameless.options[0]!).toBe(false)
    expect('description' in nameless.options[0]!).toBe(false)
    expect(nameless.defaultId).toBe('solo')

    expect(filterCuratedOptions([], { primaryIds: [] }).defaultId).toBe('')

    const dedup = filterCuratedOptions(
      [{ id: 'a' }, { id: 'b', broken: 'missing' }],
      { primaryIds: ['ghost', 'a', 'a'], secondaryIds: ['b', 'a'] },
    )
    expect(dedup.options.map(option => option.id)).toEqual(['a'])
    expect(dedup.allById['b']?.broken).toBe('missing')
    expect(dedup.allById['ghost']).toBeUndefined()
  })

  it('presetOfSession 只接受非空字符串投影', () => {
    expect(presetOfSession({ id: 's', projectionValues: { agentPreset: 'ceo' } })).toBe('ceo')
    expect(presetOfSession({ id: 's', projectionValues: { agentPreset: '' } })).toBeUndefined()
    expect(presetOfSession({ id: 's', projectionValues: { agentPreset: 42 } })).toBeUndefined()
    expect(presetOfSession(undefined)).toBeUndefined()
  })
})

describe('CuratedPresetSeatController 错误/拒绝边界', () => {
  it('roster 失败只落一次；已有拒绝对象时后续失败/成功都保留该对象', async () => {
    let listResult: Awaited<ReturnType<PresetRosterRemoteLike['list']>> = {
      ok: false,
      error: { message: 'roster down' },
    }
    const sessionRef: { current: CuratedPresetSessionLike | undefined } = { current: undefined }
    const select = vi.fn<PresetRosterRemoteLike['select']>(async (_sid, _id) => ({
      ok: false as const,
      error: { message: 'bad preset', details: { reason: 'locked' } },
    }))
    const controller = new CuratedPresetSeatController(
      { list: async () => listResult, select },
      CONFIG,
      () => sessionRef.current,
    )

    await controller.load()
    expect(controller.store.getSnapshot().error).toBe('roster down')

    listResult = { ok: true, value: { presets: ROWS } }
    sessionRef.current = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
    await controller.load()
    expect(controller.store.getSnapshot().error).toBeNull()
    expect(controller.store.getSnapshot().current).toBe('ceo')

    expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'locked' })
    const refusal = controller.store.getSnapshot().error
    expect(refusal).toMatchObject({ reason: 'locked', preset: { id: 'cfo' } })

    listResult = { ok: false, error: { message: 'roster down again' } }
    await controller.load()
    expect(controller.store.getSnapshot().error).toBe(refusal)

    listResult = { ok: true, value: { presets: ROWS } }
    await controller.load()
    expect(controller.store.getSnapshot().error).toBe(refusal)
  })

  it('无 details.reason 用 error.message；未知 preset 用占位对象；成功但 value 不同返回 unchanged', async () => {
    let session: CuratedPresetSessionLike = {
      id: 's-blank',
      blank: true,
      projectionValues: { agentPreset: 'ceo' },
    }
    const select = vi.fn<PresetRosterRemoteLike['select']>()
      .mockResolvedValueOnce({ ok: false, error: { message: 'denied by host' } })
      .mockResolvedValueOnce({ ok: true, value: 'ceo' })
    const controller = new CuratedPresetSeatController(
      { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
      CONFIG,
      () => session,
    )
    await controller.load()

    expect(await controller.select('ghost')).toEqual({ kind: 'refused', reason: 'denied by host' })
    const refused = controller.store.getSnapshot().error
    expect(refused).toMatchObject({ reason: 'denied by host', preset: { id: 'ghost' } })
    expect(controller.store.getSnapshot().current).toBe('ceo')

    // staged=ceo，host 返回的 value=ceo（staged 在发 RPC 前已 clear，所以 current 落 result.value）
    expect(await controller.select('cfo')).toEqual({ kind: 'unchanged' })
    expect(controller.store.getSnapshot().current).toBe('ceo')

    // 会话没有 agentPreset 投影时 current 回退为空串
    session = { id: 's-blank', blank: true, projectionValues: {} }
    await controller.load()
    expect(controller.store.getSnapshot().current).toBe('')
  })

  // 负例留证 2026-12-23：BUG-1104 —— CuratedPresetSeatController.load 未捕获 remote.list() reject。
  it('BUG-1104：remote.list() reject 时不抛未捕获拒绝并写入 snapshot.error', async () => {
    const controller = new CuratedPresetSeatController(
      { list: async () => { throw new Error('roster transport failed') }, select: vi.fn() },
      CONFIG,
      () => undefined,
    )
    await expect(controller.load()).resolves.toBeUndefined()
    expect(controller.store.getSnapshot().error).toBe('roster transport failed')
  })

  it('select 抛 Error / 抛字符串都折成 refused；busy 时 select/apply 直接 unchanged', async () => {
    const session: CuratedPresetSessionLike = {
      id: 's-blank',
      blank: true,
      projectionValues: { agentPreset: 'ceo' },
    }
    let reject!: (reason: unknown) => void
    const gate = new Promise<never>((_resolve, rejectPromise) => { reject = rejectPromise })
    const select = vi.fn<PresetRosterRemoteLike['select']>()
      .mockImplementationOnce(() => gate)
      .mockRejectedValueOnce(new Error('select exploded'))
      .mockRejectedValueOnce('string exploded')
    const controller = new CuratedPresetSeatController(
      { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
      CONFIG,
      () => session,
    )
    await controller.load()

    const busySelect = controller.select('cfo')
    await Promise.resolve()
    expect(controller.store.getSnapshot().busy).toBe(true)
    expect(await controller.select('ceo')).toEqual({ kind: 'unchanged' })
    expect(await controller.apply()).toEqual({ kind: 'unchanged' })
    reject(new Error('first failure'))
    expect(await busySelect).toEqual({ kind: 'refused', reason: 'first failure' })
    expect(controller.store.getSnapshot().busy).toBe(false)

    expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'select exploded' })
    expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'string exploded' })
  })

  it('dismissRefusal 只认同一对象；blankSessionId 与 syncBlankSession 的守卫', async () => {
    let session: CuratedPresetSessionLike | undefined = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
    const select = vi.fn<PresetRosterRemoteLike['select']>(async (_sid, id) => ({ ok: true, value: id }))
    const controller = new CuratedPresetSeatController(
      { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
      CONFIG,
      () => session,
    )
    await controller.load()

    expect(controller.blankSessionId()).toBe('s-blank')
    session = { id: 's-started', blank: false }
    expect(controller.blankSessionId()).toBeUndefined()
    expect(await controller.syncBlankSession('s-blank', 'cfo')).toBeUndefined()
    expect(select).not.toHaveBeenCalled()

    // blank 但 sessionId 不匹配也拒绝
    session = { id: 's-other-blank', blank: true }
    expect(await controller.syncBlankSession('s-blank', 'cfo')).toBeUndefined()

    controller.dismissRefusal(null)
    controller.dismissRefusal('not-a-refusal-object')
    // 不在当前 error 上的对象不生效
    controller.dismissRefusal({ preset: { id: 'ceo' }, reason: 'stale' })

    // sync 命中 refusal 时把 reason 返回给调用方
    session = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
    select.mockResolvedValueOnce({ ok: false, error: { message: 'sync refused' } })
    expect(await controller.syncBlankSession('s-blank', 'cfo')).toBe('sync refused')
  })

  it('readComposed 失败时回调 onComposedError 并仍返回 undefined 不阻断 roster 展示', async () => {
    const boom = new Error('composed rpc down')
    const onComposedError = vi.fn<(error: unknown, sessionId: string) => void>()
    const session: CuratedPresetSessionLike = { id: 's-no-preset', blank: false }
    const controller = new CuratedPresetSeatController(
      {
        list: async () => ({ ok: true, value: { presets: ROWS } }),
        select: async (_sid, id) => ({ ok: true, value: id }),
        composed: async () => { throw boom },
      },
      CONFIG,
      () => session,
      { id: undefined },
      onComposedError,
    )
    await controller.load()
    expect(onComposedError).toHaveBeenCalledTimes(1)
    expect(onComposedError).toHaveBeenCalledWith(boom, 's-no-preset')
    expect(controller.store.getSnapshot().current).toBe('')
    expect(controller.store.getSnapshot().options.length).toBeGreaterThan(0)
  })
})

describe('CuratedPresetSettingsController 错误与并发边界', () => {
  it('roster 失败 / 抛 Error / 抛字符串都进 error；过期拒绝不覆盖新结果', async () => {
    let rejectStale!: (reason: unknown) => void
    const list = vi.fn<PresetRosterRemoteLike['list']>()
      .mockResolvedValueOnce({ ok: false, error: { message: 'roster denied' } })
      .mockRejectedValueOnce(new Error('list exploded'))
      .mockRejectedValueOnce('string list exploded')
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectStale = reject }))
      .mockResolvedValueOnce({ ok: true, value: { presets: ROWS } })
    const controller = new CuratedPresetSettingsController(
      { list, select: async (_sid, id) => ({ ok: true, value: id }) },
      CONFIG,
      () => undefined,
      () => 'unavailable',
    )

    await controller.load()
    expect(controller.store.getSnapshot().status).toBe('error')
    expect(controller.store.getSnapshot().error).toBe('roster denied')

    await controller.load()
    expect(controller.store.getSnapshot().error).toBe('list exploded')

    await controller.load()
    expect(controller.store.getSnapshot().error).toBe('string list exploded')

    const stale = controller.load()
    const fresh = controller.load({ force: true })
    await fresh
    expect(controller.store.getSnapshot().status).toBe('ready')
    rejectStale(new Error('stale boom'))
    await stale
    expect(controller.store.getSnapshot().status).toBe('ready')
    expect(controller.store.getSnapshot().error).toBeNull()
  })

  it('makeDefault：update 失败、同步失败、非 Error 抛出、空默认跳过 sync 与并发 saving 栅栏', async () => {
    let currentDefault = 'ceo'
    let roster: AgentPresetRowLike[] = ROWS.map(row => ({ ...row, isDefault: row.id === currentDefault }))
    let emptyRoster = false
    let updateOutcome: { readonly ok: boolean; readonly message?: string } = { ok: true }
    let rejectWith: unknown
    let releaseUpdate: (() => void) | undefined
    let blockUpdate = false
    const update = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
      if (blockUpdate) await new Promise<void>((resolve) => { releaseUpdate = resolve })
      if (rejectWith !== undefined) {
        const thrown = rejectWith
        rejectWith = undefined
        throw thrown
      }
      if (!updateOutcome.ok) return { ok: false as const, error: { message: updateOutcome.message ?? 'write denied' } }
      currentDefault = patch.selectedDefault
      roster = ROWS.map(row => ({ ...row, isDefault: row.id === currentDefault }))
      return { ok: true as const, value: { selectedDefault: currentDefault } }
    })
    const controller = new CuratedPresetSettingsController(
      {
        list: async () => ({ ok: true, value: { presets: emptyRoster ? [] : roster } }),
        select: async (_sid, id) => ({ ok: true, value: id }),
      },
      CONFIG,
      () => ({ update }),
      () => 'unavailable',
    )
    await controller.load()
    expect(controller.store.getSnapshot().defaultId).toBe('ceo')

    updateOutcome = { ok: false, message: 'write denied' }
    await controller.makeDefault('cfo')
    expect(controller.store.getSnapshot().error).toBe('write denied')
    expect(controller.store.getSnapshot().saving).toBe(false)
    updateOutcome = { ok: true }

    const sync = vi.fn(async () => 'sync failed')
    await controller.makeDefault('cfo', sync)
    expect(sync).toHaveBeenCalledWith('cfo')
    expect(controller.store.getSnapshot().error).toBe('sync failed')

    rejectWith = 'string update exploded'
    await controller.makeDefault('cfo')
    expect(controller.store.getSnapshot().error).toBe('string update exploded')

    // 并发第二次 makeDefault 被 saving 栅栏挡掉，update 只发一次
    blockUpdate = true
    const first = controller.makeDefault('cfo')
    await Promise.resolve()
    expect(controller.store.getSnapshot().saving).toBe(true)
    await controller.makeDefault('ceo')
    expect(update).toHaveBeenCalledTimes(4)
    blockUpdate = false
    releaseUpdate?.()
    await first
    expect(controller.store.getSnapshot().saving).toBe(false)

    // load 后 defaultId 为空 ⇒ 不调用 sync
    emptyRoster = true
    const emptySync = vi.fn(async () => undefined)
    await controller.makeDefault('cfo', emptySync)
    expect(emptySync).not.toHaveBeenCalled()
    expect(controller.store.getSnapshot().defaultId).toBe('')
    expect(controller.store.getSnapshot().error).toBeNull()
  })

  it('status=error 与 status=idle 下并发 makeDefault 仍走互斥锁且立即置 saving=true（W1-S4 判别联合）', async () => {
    let listOk = false
    let releaseUpdate: (() => void) | undefined
    const update = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
      await new Promise<void>((resolve) => { releaseUpdate = resolve })
      listOk = true
      return { ok: true as const, value: { selectedDefault: patch.selectedDefault } }
    })
    const controller = new CuratedPresetSettingsController(
      {
        list: async () => listOk
          ? { ok: true, value: { presets: ROWS } }
          : { ok: false, error: { message: 'transient roster failure' } },
        select: async (_sid, id) => ({ ok: true, value: id }),
      },
      CONFIG,
      () => ({ update }),
      () => 'unavailable',
    )

    // 先加载成功一次拿 options，再触发一次 reload 失败进入 status='error' 但仍展示列表的场景
    listOk = true
    await controller.load()
    expect(controller.store.getSnapshot().status).toBe('ready')
    listOk = false
    await controller.load({ force: true })
    const errSnap = controller.store.getSnapshot()
    expect(errSnap.status).toBe('error')
    expect(errSnap.error).toBe('transient roster failure')
    expect(errSnap.saving).toBe(false)
    expect(errSnap.options).toHaveLength(2)

    // 在 status='error' 下发起 makeDefault：立刻 saving=true 且第二次并发调用被互斥锁拦下
    const first = controller.makeDefault('cfo')
    await Promise.resolve()
    const inflight = controller.store.getSnapshot()
    expect(inflight.status).toBe('error')
    expect(inflight.saving).toBe(true)
    await controller.makeDefault('ceo')
    expect(update).toHaveBeenCalledTimes(1)
    releaseUpdate?.()
    await first
    const settled = controller.store.getSnapshot()
    expect(settled.status).toBe('ready')
    expect(settled.saving).toBe(false)
    expect(settled.error).toBeNull()

    // status='idle' 尚未 load 时也受 savingInFlight 互斥保护
    let releaseIdle: (() => void) | undefined
    const idleUpdate = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
      await new Promise<void>((resolve) => { releaseIdle = resolve })
      return { ok: true as const, value: { selectedDefault: patch.selectedDefault } }
    })
    const idleController = new CuratedPresetSettingsController(
      { list: async () => ({ ok: true, value: { presets: ROWS } }), select: async (_sid, id) => ({ ok: true, value: id }) },
      CONFIG,
      () => ({ update: idleUpdate }),
      () => 'unavailable',
    )
    expect(idleController.store.getSnapshot().status).toBe('idle')
    const idleFirst = idleController.makeDefault('cfo')
    await Promise.resolve()
    await idleController.makeDefault('ceo')
    expect(idleUpdate).toHaveBeenCalledTimes(1)
    releaseIdle?.()
    await idleFirst
    expect(idleController.store.getSnapshot().status).toBe('ready')
    expect(idleController.store.getSnapshot().saving).toBe(false)
  })
})
