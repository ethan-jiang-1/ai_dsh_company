/**
 * StartupOptionsWatch 覆盖率补钉（2026-12-22，keyless 行为用例）。
 *
 * 只补既有 spec 没覆盖到、但真实会发生的新鲜度路径：
 * ① wiki 指针指到还不存在的嵌套目录 → 父哨布在最近已存在祖先上；无关文件名不触发重算；
 * ② 去抖：同一批事件只重算一次（重复事件会清掉上一次 timer）；
 * ③ dispose 之后旧 listener 的迟到事件是 no-op（不再重算）。
 * ④ 派生文件写不进去（startup-options.json 被目录占坑）只告警，不挡 sync 返回/布哨。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StartupOptionsWatch, type WatchHandle, type WatchPort } from '../../../packages/company-pack/src/host/startup/startup-watch.ts'
import { readStartupOptions, writeStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})

function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'startup-watch-cov-'))
  mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
  roots.push(root)
  return root
}

function fakePort(): { port: WatchPort; listeners: Map<string, (filename: string | null) => void>; watched: string[] } {
  const listeners = new Map<string, (filename: string | null) => void>()
  const watched: string[] = []
  return {
    port: {
      watch(path, listener): WatchHandle {
        watched.push(path)
        listeners.set(path, listener)
        return { close: () => { if (listeners.get(path) === listener) listeners.delete(path) } }
      },
    },
    listeners,
    watched,
  }
}

function settle(ms = 25): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function seed(root: string, wiki: string): void {
  writeStartupSettings(root, { ...EMPTY_STARTUP_SETTINGS, wiki, updatedAt: '2026-12-22T00:00:00.000Z' })
}

describe('StartupOptionsWatch 覆盖率补钉', () => {
  it('wiki 指到尚不存在的嵌套目录：父哨挂在最近已存在祖先；无关文件名忽略，目标名出现后重算', async () => {
    const root = temp()
    seed(root, 'ghost/wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port, debounceMs: 1 })
    try {
      const first = watch.sync(root)
      expect(first?.wikiCheck).toMatchObject({ value: 'ghost/wiki', ok: false, problem: 'missing' })
      // 最近的已存在祖先是 workspace 根 —— 只布这一个父哨（目标目录还不存在，没有 dir 哨）。
      expect(fake.watched).toEqual([root])
      const syncSpy = vi.spyOn(watch, 'sync')

      fake.listeners.get(root)?.('something-else')
      await settle(15)
      expect(syncSpy, '无关文件名不得触发重算').not.toHaveBeenCalled()

      mkdirSync(join(root, 'ghost', 'wiki'), { recursive: true })
      writeFileSync(join(root, 'ghost', 'wiki', 'index.md'), '# i\n')
      fake.listeners.get(root)?.('ghost')
      await settle()
      expect(syncSpy).toHaveBeenCalledTimes(1)
      expect(readStartupOptions(root).wikiCheck).toMatchObject({ ok: true, problem: null })
      // 重算后按新指针重布哨：父目录 ghost + 目标目录 wiki 都挂上。
      expect(fake.watched).toContain(join(root, 'ghost'))
      expect(fake.watched).toContain(join(root, 'ghost', 'wiki'))
    } finally { watch.dispose() }
  })

  it('同一批去抖事件只重算一次：重复事件清掉上一枚 timer', async () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port, debounceMs: 10 })
    try {
      watch.sync(root)
      const syncSpy = vi.spyOn(watch, 'sync')
      const listener = fake.listeners.get(join(root, 'wiki'))
      expect(listener).toBeDefined()
      listener?.('index.md')
      listener?.('index.md')
      await settle(50)
      expect(syncSpy).toHaveBeenCalledTimes(1)
    } finally { watch.dispose() }
  })

  it('dispose 后旧 listener 的迟到事件是 no-op；watcher 句柄已清', async () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port, debounceMs: 1 })
    watch.sync(root)
    const listener = fake.listeners.get(join(root, 'wiki'))
    expect(listener).toBeDefined()
    watch.dispose()
    expect(fake.listeners.size).toBe(0)
    expect(() => listener?.('index.md')).not.toThrow()
    await settle(15)
    // 迟到事件无副作用：没有重新布哨。
    expect(fake.listeners.size).toBe(0)
    expect(fake.watched).toEqual([root, join(root, 'wiki')])
  })

  it('派生文件写失败（startup-options.json 被目录占坑）只告警：sync 仍回选项并布哨', () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    mkdirSync(join(root, '.dsh-company', 'startup-options.json'), { recursive: true })
    const warnings: string[] = []
    const fake = fakePort()
    const watch = new StartupOptionsWatch({
      port: fake.port,
      logger: { warn: (message) => { warnings.push(message) } },
    })
    try {
      const next = watch.sync(root)
      expect(next?.wikiCheck).toMatchObject({ ok: true, problem: null })
      expect(warnings.some(message => message.includes('派生启动策略选项失败'))).toBe(true)
      expect(fake.watched.length).toBeGreaterThan(0)
    } finally { watch.dispose() }
  })
})
