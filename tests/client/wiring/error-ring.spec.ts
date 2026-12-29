/**
 * 浏览器侧错误环（R3-03）的 keyless 判据：捕获三类错误、有界去重、卸载还原。
 * 真页面侧的消费（cdp-probe / ui-scene-smoke 读 `window.__DSH_COMPANY_ERRORS__`）归浏览器车道。
 */
import { describe, expect, it, vi } from 'vitest'
import {
  createErrorRing,
  ERROR_RING_KEY,
  ERROR_RING_PERSIST_KEY,
  installErrorCapture,
  type ErrorCaptureTarget,
  type ErrorRing,
} from '../../../packages/company-pack/src/client/wiring/error-ring.ts'

type FakeTarget = ErrorCaptureTarget & {
  sessionStorage?: {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
  }
  [key: string]: unknown
}

/** 假 window：只有 error-ring 用到的四个面。 */
function fakeTarget(): {
  target: FakeTarget
  emit: (type: string, event: unknown) => void
  consoleError: ReturnType<typeof vi.fn>
  listeners: Map<string, Set<(event: never) => void>>
} {
  const listeners = new Map<string, Set<(event: never) => void>>()
  const consoleError = vi.fn()
  const target: FakeTarget = {
    addEventListener: (type: string, listener: (event: never) => void) => {
      const set = listeners.get(type) ?? new Set()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener: (type: string, listener: (event: never) => void) => {
      listeners.get(type)?.delete(listener)
    },
    console: { error: consoleError },
    location: { href: 'http://127.0.0.1:1/?token=x' },
  }
  return {
    target,
    listeners,
    consoleError,
    emit: (type, event) => { for (const listener of listeners.get(type) ?? []) Reflect.apply(listener, undefined, [event]) },
  }
}

describe('客户端错误环（R3-03）', () => {
  it('捕获 error / unhandledrejection / console.error，并原样转发 console', () => {
    const ring = createErrorRing()
    const { target, emit, consoleError } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)

    emit('error', { error: new Error('boom'), message: 'boom' })
    emit('unhandledrejection', { reason: 'promise said no' })
    ;(target.console as { error: (...args: unknown[]) => void }).error('render failed', 42)

    expect(ring.list().map(entry => entry.kind)).toEqual(['error', 'rejection', 'console'])
    expect(ring.list()[0]!.message).toContain('boom')
    expect(ring.list()[0]!.stack).toContain('Error: boom')
    expect(ring.list()[1]!.message).toContain('promise said no')
    expect(ring.list()[2]!.message).toContain('render failed 42')
    expect(consoleError).toHaveBeenCalledWith('render failed', 42)   // 不吞原输出
    uninstall()
  })

  it('error 为 null 的 error 事件用 message，不记成 "null"（2026-11-13 假红教训）', () => {
    const ring = createErrorRing()
    const { target, emit } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    emit('error', { error: null, message: 'Script error.' })
    expect(ring.list().map(entry => entry.message)).toEqual(['Script error.'])
    uninstall()
  })

  it('非 Error 的 error 对象不吞 event.message（{} / 跨 realm Error 两形状）', () => {
    const ring = createErrorRing()
    const { target, emit } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    emit('error', { error: {}, message: 'real cross-realm message' })
    expect(ring.list().map(entry => entry.message)).toEqual(['real cross-realm message'])
    // 跨 realm 的 Error：instanceof Error 为 false，但 name/message 字段可读。
    emit('error', { error: { name: 'TypeError', message: 'cross realm' }, message: 'TypeError: cross realm' })
    expect(ring.list().map(entry => entry.message)).toEqual(['real cross-realm message', 'TypeError: cross realm'])
    // 没有 message 的对象取 reason / name；两者都没有才落到「未知」。
    emit('error', { error: { reason: 'promise said no' } })
    emit('error', { error: {} })
    expect(ring.list().map(entry => entry.message)).toEqual([
      'real cross-realm message', 'TypeError: cross realm', 'promise said no', '(unknown page error)',
    ])
    uninstall()
  })

  it('ResizeObserver 循环通知是浏览器提示、不是页面异常：不入环', () => {
    const ring = createErrorRing()
    const { target, emit } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    emit('error', { error: null, message: 'ResizeObserver loop completed with undelivered notifications.' })
    emit('error', { message: 'ResizeObserver loop limit exceeded' })
    expect(ring.list()).toEqual([])
    uninstall()
  })

  it('reporter 收到条目且 token 已脱敏；reporter 抛错不影响环', () => {
    const seen: Array<{ message: string; href?: string }> = []
    const ring = createErrorRing(10, (entry) => { seen.push(entry) })
    const { target, emit } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    emit('error', { error: new Error('boom https://example.invalid/?token=SECRET') })
    expect(seen).toHaveLength(1)
    expect(seen[0]!.message).toContain('boom')
    expect(seen[0]!.message).not.toContain('SECRET')
    expect(seen[0]!.href).not.toContain('SECRET')
    uninstall()

    const throwing = createErrorRing(10, () => { throw new Error('reporter down') })
    const second = fakeTarget()
    const uninstallSecond = installErrorCapture(second.target, throwing)
    second.emit('error', { error: new Error('still captured') })
    expect(throwing.list()).toHaveLength(1)
    uninstallSecond()
  })

  it('同一错误连续刷屏只留一条；环有界（旧条目被挤掉）', () => {
    const ring = createErrorRing(3)
    const { target, emit } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    emit('error', { error: new Error('loop') })
    emit('error', { error: new Error('loop') })
    emit('error', { error: new Error('a') })
    emit('error', { error: new Error('b') })
    emit('error', { error: new Error('c') })
    expect(ring.list()).toHaveLength(3)
    expect(ring.list().map(entry => entry.message)).toEqual(['Error: a', 'Error: b', 'Error: c'])
    uninstall()
  })

  it('sessionStorage 恢复：刷新后最近一页错误仍在，且不回放 reporter（R5-31）', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string): string | null => store.get(key) ?? null,
      setItem: (key: string, value: string): void => { store.set(key, value) },
    }
    const first = fakeTarget()
    first.target.sessionStorage = storage
    const uninstallFirst = installErrorCapture(first.target)
    first.emit('error', { error: new Error('persist me') })
    const firstRing = first.target[ERROR_RING_KEY] as ErrorRing
    expect(firstRing.list().map(entry => entry.message)).toEqual(['Error: persist me'])
    expect(store.get(ERROR_RING_PERSIST_KEY)).toContain('persist me')
    uninstallFirst()

    // 新页面：同一 sessionStorage，新的环；历史条目恢复但不重新上报。
    const second = fakeTarget()
    second.target.sessionStorage = storage
    const seen: string[] = []
    const uninstallSecond = installErrorCapture(second.target, undefined, (entry) => { seen.push(entry.message) })
    const secondRing = second.target[ERROR_RING_KEY] as ErrorRing
    expect(secondRing.list().map(entry => entry.message)).toEqual(['Error: persist me'])
    expect(seen).toEqual([])
    uninstallSecond()
  })

  it('卸载后不再捕获、console.error 还原；全局引用回到安装前', () => {
    const ring = createErrorRing()
    const { target, emit, consoleError, listeners } = fakeTarget()
    const before = target[ERROR_RING_KEY]
    const uninstall = installErrorCapture(target, ring)
    expect(target[ERROR_RING_KEY]).toBe(ring)
    uninstall()
    emit('error', { error: new Error('late') })
    expect(ring.list()).toEqual([])
    expect(listeners.get('error')?.size).toBe(0)
    expect(target[ERROR_RING_KEY]).toBe(before)
    expect((target.console as { error: unknown }).error).toBe(consoleError)
  })
})

// 负例留证 2026-11-24：console.error 包装改回每次安装叠加 ⇒ 本组红（一条错误进两个环、卸载后旧环仍增长）。BUG-363
// 负例留证 2026-11-27：installErrorCapture 返回闭包无条件写 global[ERROR_RING_KEY] = previous ⇒ d1 晚于 d2 安装前却先卸载时清空存活的 d2 句柄（BUG-401）；改按栈恢复后绿。BUG-401
describe('console.error 安装幂等（BUG-363）', () => {
  it('重复安装只有栈顶环收条目；逐层卸载后恢复原始函数', () => {
    const { target, consoleError } = fakeTarget()
    const face = target.console as { error: (...args: unknown[]) => void }
    const original = face.error
    const ring1 = createErrorRing()
    const ring2 = createErrorRing()
    const off1 = installErrorCapture(target, ring1)
    const off2 = installErrorCapture(target, ring2)

    face.error('boom')
    expect(ring1.list()).toHaveLength(0)
    expect(ring2.list()).toHaveLength(1)
    expect(consoleError).toHaveBeenCalledWith('boom')

    off2()
    face.error('after off2')
    expect(ring1.list()).toHaveLength(1)

    off1()
    off1() // 幂等：重复卸载不能再改函数
    expect(face.error).toBe(original)
    face.error('after off1')
    expect(ring1.list()).toHaveLength(1)
    expect(ring2.list()).toHaveLength(1)
  })

  it('BUG-401：乱序卸载 d1 后仍保留存活 d2 的全局错误环句柄，d2 卸载后恢复原始值', () => {
    const { target } = fakeTarget()
    expect(target[ERROR_RING_KEY]).toBeUndefined()
    const r1 = createErrorRing()
    const r2 = createErrorRing()
    const d1 = installErrorCapture(target, r1)
    const d2 = installErrorCapture(target, r2)
    expect(target[ERROR_RING_KEY]).toBe(r2)

    d1()
    expect(target[ERROR_RING_KEY]).toBe(r2)
    d2()
    expect(target[ERROR_RING_KEY]).toBeUndefined()
  })

  it('ring.clear、textOf 多形态回退与无 sessionStorage 降级均不崩溃', () => {
    const ring = createErrorRing()
    const { target, emit } = fakeTarget()
    const circular: Record<string, unknown> = {}
    circular.self = circular
    function namedFn() {}
    const off = installErrorCapture(target, ring)
    emit('error', { error: { name: 'OnlyName' } })
    emit('error', { error: circular })
    emit('error', { error: Symbol('sym-desc') })
    emit('error', { error: Symbol() })
    emit('error', { error: namedFn })
    emit('error', { error: [() => {}][0] })
    emit('error', { error: 42n })
    emit('error', { error: undefined, message: '' })
    const msgs = ring.list().map(e => e.message)
    expect(msgs).toContain('OnlyName')
    expect(msgs).toContain('[unserializable error]')
    expect(msgs).toContain('sym-desc')
    expect(msgs).toContain('symbol')
    expect(msgs.some(m => m.includes('namedFn'))).toBe(true)
    expect(msgs.some(m => m.includes('anonymous'))).toBe(true)
    expect(msgs).toContain('42')
    ring.clear()
    expect(ring.list()).toEqual([])
    off()
  })

  it('skips persistence when sessionStorage is blocked by a getter', () => {
    const { target, emit } = fakeTarget()
    Object.defineProperty(target, 'sessionStorage', {
      get: () => { throw new Error('storage blocked') },
      configurable: true,
    })
    const off = installErrorCapture(target)
    emit('error', { error: new Error('captured without storage') })
    expect((target[ERROR_RING_KEY] as ErrorRing | undefined)?.list().some(entry => entry.message.includes('captured without storage'))).toBe(true)
    off()
  })

  it('onChange 抛错与 sessionStorage 非预期异常记录告警但不破坏错误环', () => {
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      const ring = createErrorRing(5, undefined, () => { throw new Error('persist boom') })
      ring.push({ kind: 'error', message: 'first', at: 1 })
      expect(ring.list()).toHaveLength(1)
      expect(warnings.some(msg => msg.includes('error-ring persist') && msg.includes('persist boom'))).toBe(true)

      warnings.length = 0
      const { target } = fakeTarget()
      Object.defineProperty(target, 'sessionStorage', {
        value: {
          getItem: () => { throw new Error('restore boom') },
          setItem: () => { throw new Error('write boom') },
        },
        configurable: true,
      })
      const off = installErrorCapture(target, createErrorRing(5))
      expect(warnings.some(msg => msg.includes('error-ring restore') && msg.includes('restore boom'))).toBe(true)
      off()

      // UI-06: throwing sessionStorage getter (privacy mode / sandboxed iframe) must not break installErrorCapture
      const blockedTarget = fakeTarget()
      Object.defineProperty(blockedTarget.target, 'sessionStorage', {
        get() { throw new DOMException('denied', 'SecurityError') },
        configurable: true,
      })
      const blockedRing = createErrorRing(5)
      expect(() => {
        const offBlocked = installErrorCapture(blockedTarget.target, blockedRing)
        blockedTarget.emit('error', { error: new Error('still works') })
        offBlocked()
      }).not.toThrow()
      expect(blockedRing.list().map(e => e.message)).toContain('Error: still works')

      // Malformed / non-array and mixed sessionStorage payload fails closed without throwing
      const badStore = new Map<string, string>([[ERROR_RING_PERSIST_KEY, '{"not":"array"}']])
      const badTarget = fakeTarget()
      badTarget.target.sessionStorage = {
        getItem: key => badStore.get(key) ?? null,
        setItem: (key, val) => { badStore.set(key, val) },
      }
      const badRing = createErrorRing(5)
      const badOff = installErrorCapture(badTarget.target, badRing)
      expect(badRing.list()).toEqual([])
      badOff()

      const mixedStore = new Map<string, string>([[ERROR_RING_PERSIST_KEY, JSON.stringify([{ kind: 'error', message: 'good', at: 1 }, { bad: true }])]])
      const mixedTarget = fakeTarget()
      mixedTarget.target.sessionStorage = {
        getItem: key => mixedStore.get(key) ?? null,
        setItem: () => { throw new Error('quota exceeded') },
      }
      const mixedOff = installErrorCapture(mixedTarget.target)
      const mixedRing = mixedTarget.target[ERROR_RING_KEY] as ErrorRing
      expect(mixedRing.list().map(e => e.message)).toEqual(['good'])
      mixedTarget.emit('error', { error: new Error('after-restore') })
      expect(warnings.some(msg => msg.includes('error-ring persist'))).toBe(true)
      mixedOff()

      const noLoc = fakeTarget()
      delete (noLoc.target as { location?: unknown }).location
      const noLocRing = createErrorRing(5)
      const noLocOff = installErrorCapture(noLoc.target, noLocRing)
      noLoc.emit('error', { error: new Error('no-loc-err') })
      noLoc.emit('unhandledrejection', { reason: new Error('rej-stack') })
      noLoc.emit('unhandledrejection', { reason: '' })
      expect(noLocRing.list().map(e => e.message)).toContain('(unknown unhandled rejection)')
      expect(noLocRing.list().some(e => e.stack?.includes('rej-stack'))).toBe(true)
      noLocOff()
    } finally {
      console.warn = origWarn
    }
  })

  it('Wave 3 UI-39: filters benign upstream released session reference noise from ring while forwarding console.error', () => {
    const ring = createErrorRing()
    const { target, consoleError } = fakeTarget()
    const uninstall = installErrorCapture(target, ring)
    const msg = 'Sidebar Session opening failed: Error: Session reference "s-fast-switch" is released'
    ;(target.console as { error: (...args: unknown[]) => void }).error(msg)
    ;(target.console as { error: (...args: unknown[]) => void }).error('Real sidebar failure: boom')
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(ring.list().map(entry => entry.message)).toEqual(['Real sidebar failure: boom'])
    uninstall()
  })
})
