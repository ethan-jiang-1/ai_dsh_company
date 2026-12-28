/**
 * wiki 指针新鲜度 watcher 的 keyless 判据（2026-11-12，新鲜度）。
 *
 * 判据：
 * ① 指针有效时派生文件带 `checkedAt`；重复 sync 在语义无变化时不重写（不喂自己的事件）；
 * ② 目标目录/index 被删 → 事件去抖后派生文件变成 `missing` / `no-index`，`checkedAt` 更新；
 * ③ watcher 布不上（权限/平台）时 sync 仍写派生文件，面板靠 `checkedAt` 退化为「上次检查」；
 * ④ 指针清空 → 派生文件回空检查。
 *
 * 红配方：把 `schedule` 里的 `this.sync(workspace)` 还原成空操作 → 删除事件后用例红；
 * 把 `sameOptions` 的比较去掉 → 第二次 sync 的 `checkedAt` 变新，`不重写` 用例红。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StartupOptionsWatch, type WatchHandle, type WatchPort } from '../../../packages/company-pack/src/host/startup/startup-watch.ts'
import { readStartupOptions, writeStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'startup-watch-'))
  roots.push(root)
  return root
}

/** 假 watcher：记下每个路径当前的 listener，测试直接点火。 */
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

/** 让去抖 timer 跑完。 */
function settle(ms = 25): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function seed(root: string, wiki: string): void {
  writeStartupSettings(root, { ...EMPTY_STARTUP_SETTINGS, wiki, updatedAt: '2026-11-12T00:00:00.000Z' })
}

describe('StartupOptionsWatch', () => {
  it('有效指针：派生文件带 checkedAt；语义不变时重复 sync 不重写', () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port })
    try {
      const first = watch.sync(root)
      expect(first?.wikiCheck).toMatchObject({ value: 'wiki', ok: true, problem: null, location: 'inside' })
      expect(first?.wikiCheck.checkedAt).toEqual(expect.any(String))
      const before = readStartupOptions(root).wikiCheck.checkedAt
      watch.sync(root)
      expect(readStartupOptions(root).wikiCheck.checkedAt).toBe(before)
    } finally { watch.dispose() }
  })

  it('删 index.md → 事件后派生文件变 no-index，checkedAt 更新', async () => {
    const root = temp()
    const wiki = join(root, 'wiki')
    mkdirSync(wiki, { recursive: true })
    writeFileSync(join(wiki, 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port, debounceMs: 1 })
    try {
      watch.sync(root)
      const before = readStartupOptions(root).wikiCheck.checkedAt
      await settle(5)
      rmSync(join(wiki, 'index.md'))
      fake.listeners.get(wiki)?.('index.md')
      await settle()
      const after = readStartupOptions(root).wikiCheck
      expect(after.ok).toBe(false)
      expect(after.problem).toBe('no-index')
      expect(after.checkedAt).not.toBe(before)
    } finally { watch.dispose() }
  })

  it('删整个 wiki 目录 → 事件后派生文件变 missing（父哨）', async () => {
    const root = temp()
    const wiki = join(root, 'wiki')
    mkdirSync(wiki, { recursive: true })
    writeFileSync(join(wiki, 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port, debounceMs: 1 })
    try {
      watch.sync(root)
      rmSync(wiki, { recursive: true, force: true })
      fake.listeners.get(root)?.('wiki')
      await settle()
      expect(readStartupOptions(root).wikiCheck).toMatchObject({ ok: false, problem: 'missing' })
    } finally { watch.dispose() }
  })

  it('watcher 布不上时仍写派生文件（退化为时间戳，不挡主流程）', () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const watch = new StartupOptionsWatch({
      port: { watch: () => { throw new Error('EPERM') } },
      logger: { warn: () => {} },
    })
    try {
      expect(watch.sync(root)?.wikiCheck.ok).toBe(true)
      expect(readStartupOptions(root).wikiCheck.checkedAt).toEqual(expect.any(String))
    } finally { watch.dispose() }
  })

  it('清空指针 → 派生检查回空，watcher 全关', () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port })
    try {
      watch.sync(root)
      // wiki 置空
      writeStartupSettings(root, { ...EMPTY_STARTUP_SETTINGS, wiki: null, updatedAt: '2026-11-12T00:00:00.000Z' })
      const next = watch.sync(root)
      expect(next?.wikiCheck.value).toBeNull()
      expect(readStartupOptions(root).wikiCheck.value).toBeNull()
      expect(fake.listeners.size).toBe(0)
    } finally { watch.dispose() }
  })

  // 负例留证 2026-12-05：BUG-532 —— StartupOptionsWatch.sync 未检验工作区是否已有合法公司根就直接写 startup-options.json ⇒ 非公司目录被动建出 .dsh-company；跳过非公司根后绿。
  it('BUG-532：StartupOptionsWatch.sync 对未初始化的非公司目录跳过，不建 .dsh-company/', () => {
    const plain = temp()
    const watch = new StartupOptionsWatch()
    try {
      expect(watch.sync(plain)).toBeNull()
      expect(readStartupOptions(plain).productTypes).toEqual([])
      const { existsSync } = process.getBuiltinModule('node:fs')
      expect(existsSync(join(plain, '.dsh-company'))).toBe(false)
    } finally { watch.dispose() }
  })
})

// 负例留证 2026-12-14：BUG-687 —— 去掉 `StartupOptionsWatch.sync` 的停写检查 ⇒ v99 盘写出
// `startup-options.json` 并布 watcher，本用例红；接回后绿。
describe('v99/损坏盘不派生启动策略', () => {
  it('sync 直接返回 null，且不写派生文件、不布哨', () => {
    const root = temp()
    mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(root, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port })
    try {
      expect(watch.sync(root)).toBeNull()
      expect(existsSync(join(root, '.dsh-company/startup-options.json'))).toBe(false)
      expect(fake.watched).toHaveLength(0)
    } finally { watch.dispose() }
  })
})

// 负例留证 2026-12-21：BUG-912 —— StartupOptionsWatch.sync 不可同步时 early return 不 forget 已布 watcher。
describe('BUG-912：不可同步时 forget watcher', () => {
  it('BUG-912：sync 后删除 .dsh-company → 再 sync 关闭已布 watcher', () => {
    const root = temp()
    mkdirSync(join(root, 'wiki'), { recursive: true })
    writeFileSync(join(root, 'wiki', 'index.md'), '# i\n')
    seed(root, 'wiki')
    const fake = fakePort()
    const watch = new StartupOptionsWatch({ port: fake.port })
    try {
      watch.sync(root)
      expect(fake.watched.length).toBeGreaterThan(0)
      rmSync(join(root, '.dsh-company'), { recursive: true, force: true })
      watch.sync(root)
      expect(fake.listeners.size).toBe(0)
    } finally { watch.dispose() }
  })
})

// 负例留证 2026-12-23：BUG-1086 —— 多层缺失 wiki 目录忽略中间目录事件且 sameOptions 漏比 wikiTemplate。
describe('BUG-1086：嵌套缺失 wiki 目录恢复与 wikiTemplate 变更检测', () => {
  it('BUG-1086：a/b/wiki 逐级创建触发父哨后状态转为 ok，且变更 contentDir 重写 wikiTemplate', async () => {
    const root = temp()
    const c1 = temp()
    const c2 = temp()
    seed(root, 'a/b/wiki')
    const fake = fakePort()
    const watch1 = new StartupOptionsWatch({ port: fake.port, debounceMs: 1, contentDir: c1 })
    try {
      watch1.sync(root)
      expect(readStartupOptions(root).wikiCheck).toMatchObject({ ok: false, problem: 'missing' })
      mkdirSync(join(root, 'a'), { recursive: true })
      fake.listeners.get(root)?.('a')
      await settle()
      mkdirSync(join(root, 'a', 'b', 'wiki'), { recursive: true })
      writeFileSync(join(root, 'a', 'b', 'wiki', 'index.md'), '# nested\n')
      fake.listeners.get(join(root, 'a'))?.('b')
      await settle()
      expect(readStartupOptions(root).wikiCheck).toMatchObject({ ok: true, problem: null })
      const beforeTpl = readStartupOptions(root).wikiTemplate
      const watch2 = new StartupOptionsWatch({ port: fake.port, debounceMs: 1, contentDir: c2 })
      try {
        watch2.sync(root)
        const afterTpl = readStartupOptions(root).wikiTemplate
        expect(afterTpl).not.toBe(beforeTpl)
        expect(afterTpl).toBe(join(c2, 'wiki-template'))
      } finally { watch2.dispose() }
    } finally { watch1.dispose() }
  })
})

/**
 * StartupOptionsWatch 覆盖率补钉（2026-12-22，keyless 行为用例）。
 *
 * 只补既有 spec 没覆盖到、但真实会发生的新鲜度路径：
 * ① wiki 指针指到还不存在的嵌套目录 → 父哨布在最近已存在祖先上；无关文件名不触发重算；
 * ② 去抖：同一批事件只重算一次（重复事件会清掉上一次 timer）；
 * ③ dispose 之后旧 listener 的迟到事件是 no-op（不再重算）。
 * ④ 派生文件写不进去（startup-options.json 被目录占坑）只告警，不挡 sync 返回/布哨。
 */
describe('StartupOptionsWatch 覆盖率补钉', () => {
  afterEach(() => { vi.restoreAllMocks() })

  function temp(): string {
    const root = mkdtempSync(join(tmpdir(), 'startup-watch-cov-'))
    mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
    roots.push(root)
    return root
  }

  function seed(root: string, wiki: string): void {
    writeStartupSettings(root, { ...EMPTY_STARTUP_SETTINGS, wiki, updatedAt: '2026-12-22T00:00:00.000Z' })
  }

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
