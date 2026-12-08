/**
 * Chrome 拉起重试的形状守卫（BUG-645）。
 *
 * 症状：连跑多档真浏览器车道时偶发 `DevToolsActivePort never appeared`，整档红在启动阶段（与产品无关）。
 * 判据：驱动必须把"拉起 + 等端口"做成可重试的一步（换一次性 profile 重试一次），且失败错误里带
 * Chrome 的退出码/信号——只剩一句"没出现"没法定位是启动失败还是沙箱拒绝。
 *
 * 行为面：真浏览器四档车道（`--seeded` 等）覆盖启动路径；本 spec 只钉源码形状，避免用真 Chrome 跑单测。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'tools/drivers/cdp-driver.ts'), 'utf8')

describe('CDP 驱动拉起重试（BUG-645）', () => {
  // 负例留证 2026-12-09：BUG-645。把 `startChrome` 的重试去掉（退回单次 spawn）后，连跑四档车道时
  // 一次 `DevToolsActivePort never appeared` 就会让整档红在启动阶段；加一次换 profile 重试后同序列稳定。
  it('BUG-645：拉起失败可重试一次，且错误里带 Chrome 退出信息', () => {
    expect(SOURCE).toContain('const startChrome = async (profileDir: string)')
    expect(SOURCE).toContain('started = await startChrome(profileDir)')
    expect(SOURCE).toMatch(/catch \{\s*await sleep\(600\)\s*started = await startChrome\(profileDir\)/)
    expect(SOURCE).toContain('chrome exit=${JSON.stringify(exitInfo)}')
    expect(SOURCE).toContain("chrome.once('exit'")
  })
})
