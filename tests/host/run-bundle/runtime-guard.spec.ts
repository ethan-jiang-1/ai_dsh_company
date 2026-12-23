/**
 * 运行前提守卫（R5-07，2026-11-03 第五轮七维审计）。
 *
 * 为什么补：`host/runtime-guard.ts` 决定“公司数据可不可写”（无 workspace / manifest 坏 / lease 败），
 * 此前没有直接 spec，只经 `host-composition` 间接覆盖。写盘决策错了，所有面板/账本都会静默空。
 * 本档用临时 home/workspace 跑真实 `prepareCompanyRuntime`：正常、坏 manifest、被占 lease、落点不存在。
 * **不主张**真 profile 装配与 DSH 会话（归 release-smoke / preset-smoke）。
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { prepareCompanyRuntime } from '../../../packages/company-pack/src/host/run-bundle/runtime-guard.ts'
import { assertCompanyWritesAllowed, blockCompanyWrites, CompanyWriteBlockedError, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

let env: TempEnv
let disposers: Array<() => Promise<void>> = []

// 负例留证 2026-12-04：BUG-477 —— !lease.acquired 分支 cleanup 无条件 unblockCompanyWrites() 抹除已有的 writer 丢锁告警 ⇒ 新用例红；加 ownership token 后绿。
beforeEach(() => {
  unblockCompanyWrites()
  env = createTempEnv('runtime-guard-')
  mkdirSync(env.home, { recursive: true })
  mkdirSync(env.company, { recursive: true })
  env.set({ DSH_HOME: env.home, DSH_COMPANY_HOME: env.company })
  disposers = []
})

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
  env.cleanup()
})

function ctx() {
  const warn = vi.fn()
  const info = vi.fn()
  const debug = vi.fn()
  const value = new Context()
  Object.defineProperty(value, 'logger', {
    configurable: true,
    value: Object.assign(() => ({ warn, info, debug }), { warn, info, debug }),
  })
  disposers.push(() => value.fiber.dispose())
  return { warn, info, value }
}

function lockWith(pid: number): void {
  writeFileSync(join(env.home, 'company-pack.lock'), JSON.stringify({
    schema: 1,
    pid,
    token: 'other-writer',
    startedAt: new Date().toISOString(),
  }))
}

describe('运行前提守卫：写盘决策（R5-07）', () => {
  it('干净 workspace + 无 manifest：可写，bundleState=missing', () => {
    const { value } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.hasWorkspace).toBe(true)
    expect(runtime.dataBlocked).toBe(false)
    expect(runtime.bundleState?.status).toBe('missing')
    expect(runtime.workspace).toBe(realpathSync(env.company))
    // 2026-11-03 第六轮：文档承诺的「最近选择」tier 必须真的发生（此前生产只读不写）。
    const saved = JSON.parse(readFileSync(join(env.home, 'company/settings.json'), 'utf8')) as { workspace: string }
    expect(saved.workspace).toBe(realpathSync(env.company))
  })

  it('bundle.json 损坏：停写公司数据，但 workspace 仍解析出来（会话可用）', () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company/bundle.json'), '{not-json')
    const { value, warn } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.hasWorkspace).toBe(true)
    expect(runtime.dataBlocked).toBe(true)
    expect(runtime.bundleState?.status).toBe('corrupt')
    expect(runtime.blockedReason).toContain('bundle.json 损坏')
    expect(runtime.blockedReasonEn).toContain('bundle.json is corrupt')
    expect(runtime.blockedReasonEn).not.toMatch(/[\u4e00-\u9fff]/)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('bundle.json 损坏'))
  })

  it('lease 被另一个 live writer 占着：停写，并点名 holder', () => {
    lockWith(process.ppid)
    const { value, warn } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.hasWorkspace).toBe(true)
    expect(runtime.dataBlocked).toBe(true)
    expect(runtime.blockedReason).toContain('writer lease 被占用')
    expect(runtime.blockedReasonEn).toContain('Writer lease is held')
    expect(runtime.blockedReasonEn).not.toMatch(/[\u4e00-\u9fff]/)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('公司数据已停写'))
  })

  it('DSH_COMPANY_HOME 指向不存在的目录：无 workspace、停写、不创建它', () => {
    const missing = join(env.dir, 'missing-workspace')
    env.set({ DSH_COMPANY_HOME: missing })
    const { value } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.hasWorkspace).toBe(false)
    expect(runtime.dataBlocked).toBe(true)
    expect(runtime.blockedReason).toMatch(/未指定 workspace|DSH_COMPANY_HOME/)
    expect(runtime.blockedReasonEn).toBeDefined()
    expect(runtime.blockedReasonEn).not.toMatch(/[\u4e00-\u9fff]/)
    expect(runtime.workspace).toBe('')
    // 没有 workspace 就不写「最近选择」（零写在无 workspace 时仍成立）。
    expect(existsSync(join(env.home, 'company/settings.json'))).toBe(false)
    expect(existsSync(join(env.home, 'company-pack.lock')), '无 workspace 不取 lease（零写）').toBe(false)
  })

  it('fiber dispose 复位进程级 write-gate（无论 lease 获取失败还是运行中丢失）', async () => {
    // 1) !lease.acquired 分支：阻塞后 dispose 必须复位，不污染后续同进程加载。
    lockWith(process.ppid)
    const blocked = ctx()
    const runtimeBlocked = prepareCompanyRuntime(blocked.value)
    expect(runtimeBlocked.dataBlocked).toBe(true)
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    await blocked.value.fiber.dispose()
    expect(() =>{  assertCompanyWritesAllowed() }).not.toThrow()

    // 2) lease.acquired 分支：运行中 lease 丢失（与 fiber 同 owner）后 dispose 释放 lease 并复位 write-gate；
    //    而外部无主 block 不得被他方 fiber dispose 静默清空（BUG-1088）。
    const freshHome = join(env.dir, 'home-dispose-acquired')
    mkdirSync(freshHome, { recursive: true })
    env.set({ DSH_HOME: freshHome, DSH_COMPANY_HOME: env.company })
    const acquired = ctx()
    const runtimeOk = prepareCompanyRuntime(acquired.value)
    expect(runtimeOk.dataBlocked).toBe(false)
    blockCompanyWrites('simulated external ownerless block', 'Simulated external ownerless block')
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    await acquired.value.fiber.dispose()
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    unblockCompanyWrites()
    expect(() =>{  assertCompanyWritesAllowed() }).not.toThrow()
  })

  // 负例留证 2026-12-05：BUG-529 —— bundle.json 损坏或无 workspace 时 prepareCompanyRuntime 仅置 dataBlocked:true 却未调用 blockCompanyWrites() ⇒
  // 写守卫放行，本用例红；补齐激活与 dispose 释放后绿。
  it('BUG-529：bundle.json 损坏与无 workspace 分支激活进程级 write-gate，并在 fiber dispose 后复位', async () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company/bundle.json'), '{bad-json')
    const corrupt = ctx()
    const runtimeCorrupt = prepareCompanyRuntime(corrupt.value)
    expect(runtimeCorrupt.dataBlocked).toBe(true)
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    await corrupt.value.fiber.dispose()
    expect(() =>{  assertCompanyWritesAllowed() }).not.toThrow()

    const missing = join(env.dir, 'missing-ws')
    env.set({ DSH_COMPANY_HOME: missing })
    const noWs = ctx()
    const runtimeMissing = prepareCompanyRuntime(noWs.value)
    expect(runtimeMissing.dataBlocked).toBe(true)
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    await noWs.value.fiber.dispose()
    expect(() =>{  assertCompanyWritesAllowed() }).not.toThrow()
  })

  it('BUG-477：进程内已有写锁时，!lease.acquired fiber 卸载不得清除他人建立的全局停写锁', async () => {
    blockCompanyWrites('active writer lost lease', 'Active writer lost lease')
    lockWith(process.ppid)
    const lateFollower = ctx()
    const runtime = prepareCompanyRuntime(lateFollower.value)
    expect(runtime.dataBlocked).toBe(true)
    await lateFollower.value.fiber.dispose()
    expect(() =>{  assertCompanyWritesAllowed() }).toThrow(CompanyWriteBlockedError)
    unblockCompanyWrites()
  })

  it('损坏的 company/settings.json 发出告警而不崩溃', async () => {
    env.set({ DSH_COMPANY_HOME: '' })
    mkdirSync(join(env.home, 'company'), { recursive: true })
    writeFileSync(join(env.home, 'company/settings.json'), '{bad-json')
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(env.home)
    try {
      const { value, warn } = ctx()
      const runtime = prepareCompanyRuntime(value)
      expect(runtime.dataBlocked).toBe(true)
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('settings.json'))
      await value.fiber.dispose()
    } finally {
      cwdSpy.mockRestore()
    }
  })
})


// 负例留证 2026-12-21：BUG-854 —— dataBlocked 分支持 lease 不释、无主 unblock 清掉他人写锁。
describe('BUG-854：停写即释放 writer lease；跨 fiber 不误清写锁', () => {
  it('BUG-854：bundle 损坏停写后不继续持有 company-pack.lock', () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company/bundle.json'), '{bad-json')
    const { value } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.dataBlocked).toBe(true)
    expect(existsSync(join(env.home, 'company-pack.lock'))).toBe(false)
  })

  it('BUG-854：无主 unblockCompanyWrites 不清除他人 held block，带 owner 可清', async () => {
    const { blockCompanyWrites, unblockCompanyWrites, companyWriteBlockReason } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    const owner = Symbol('other-fiber')
    expect(blockCompanyWrites('other fiber block', 'other fiber block', owner)).toBe(true)
    unblockCompanyWrites()
    expect(companyWriteBlockReason()).toBe('other fiber block')
    unblockCompanyWrites(owner)
    expect(companyWriteBlockReason()).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1027 —— runtime-guard 在 validateCompanyHome / existsSync / bundle.json 校验前写入 settings.json。
  it('BUG-1027：corrupt / v99 工作区启动时不写入 company/settings.json', () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    const { value } = ctx()
    const runtime = prepareCompanyRuntime(value)
    expect(runtime.dataBlocked).toBe(true)
    expect(existsSync(join(env.home, 'company/settings.json'))).toBe(false)
  })
})
