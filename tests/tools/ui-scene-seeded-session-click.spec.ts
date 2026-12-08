/**
 * 种盘子检查"点开会话卡"的形状守卫（BUG-643）。
 *
 * 判据：必须先走侧栏会话搜索框把目标筛出来（列表被 demo 会话拉长后会虚拟化，按标题直点拿不到元素），
 * 且 2c / 2d / 末尾"返回会话"三处都走同一个 `clickSeededSession(page, title)`；不许再出现
 * `getByText(world.titles.…).click(` 这类直点。
 *
 * 行为面由四档真浏览器车道覆盖（`--seeded --audit-layout` 合跑、zh/en 种盘、zh 审计）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'checks/lanes/ui-scene.entry.ts'), 'utf8')

describe('种盘子检查的会话卡点击（BUG-643）', () => {
  // 负例留证 2026-12-09：BUG-643。把 `clickSeededSession` 换回 `getByText(标题).click()` 后，
  // `--isolated --seeded --audit-layout` 会以 `locator.click: Timeout` 恒红（目标卡不在 DOM）；
  // 走搜索筛选后同档 ALL PASS。
  it('BUG-643：先按标题搜索筛选再点，且三处调用点统一走 helper', () => {
    expect(SOURCE).toContain('async function clickSeededSession(page: PlaywrightPage, title: string)')
    expect(SOURCE).toContain('input[placeholder*="搜索会话"]')
    const calls = SOURCE.match(/clickSeededSession\(seededPage,/g) ?? []
    expect(calls.length, '2c / 2d / 末尾返回会话 三处应统一走 helper').toBeGreaterThanOrEqual(3)
    expect(SOURCE, '不应用 getByText(world.titles.*).click 直点').not.toMatch(/getByText\(world\.titles\.[A-Za-z]+,[^)]*\)\.click\(/)
  })
})
