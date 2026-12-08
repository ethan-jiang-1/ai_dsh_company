/**
 * 种盘驱动的夹具保真守卫（BUG-630 / BUG-635）。
 *
 * 为什么是**源码形状**断言而不是 import 驱动：`tests/repo/structure/layering.spec.ts` 规定
 * `tests/**` 不得 import `tools/drivers/**`（只许 `tools/lib/` 纯逻辑）。种盘驱动的行为证据在真浏览器
 * 车道（`ui-scene --isolated --seeded`），这里钉住"曾经漏掉的两个字段/加载方式"不再回来。
 *
 * 证明：
 * 1. BUG-630：驱动不用 `createRequire` 载入 vendor 构建产物（tsx 下会被 tsconfig paths 换成 vendor TS 源
 *    并按 CJS 编译，`rrule` default 互操作直接崩 ⇒ `ui-scene` 导入期不可用）。
 * 2. BUG-635：四份真子代理规格都写 `origin: 'subagent'` 并挂 `withSubagentDescriptor(...)`；
 *    普通 fork 那份**不写** origin（它不是子代理）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'tools', 'drivers', 'seed-session.ts'), 'utf8')

/** 取一个具名 spec 常量到它下一个具名 spec 之间的源码片段。 */
function specBlock(name: string): string {
  const start = SOURCE.indexOf(`const ${name}`)
  expect(start, `${name} missing`).toBeGreaterThanOrEqual(0)
  const next = SOURCE.indexOf('\n  const ', start + 1)
  return SOURCE.slice(start, next === -1 ? undefined : next)
}

describe('种盘驱动夹具保真（BUG-630 / BUG-635）', () => {
  // 负例留证 2026-12-08：BUG-630。真树把 `loadVendorModules` 换回 `createRequire('../../vendor/…/lib/index.js')`
  // 后，`tsx checks/lanes/ui-scene.entry.ts --help` 在导入期抛 `Cannot destructure property 'Weekday' …`；
  // 还原动态 ESM import 后同命令 exit 0。
  it('BUG-630：种盘驱动不得用 createRequire 载入 vendor 构建产物（tsx 下会被换成 TS 源并按 CJS 编译）', () => {
    expect(SOURCE).not.toMatch(/createRequire\(/)
    expect(SOURCE).toMatch(/await import\(cordisUrl\)/)
    expect(SOURCE).toMatch(/await import\(persistenceUrl\)/)
  })

  // 负例留证 2026-12-08：BUG-635。真树删掉 `origin: 'subagent'` 后，种盘实例里子代理会话历史读取报
  // `subagent/unauthorized`；只补 origin 又暴露缺 `subagent/descriptor` → `descriptor is corrupt`；
  // 两处补齐后 `ui-scene --isolated --seeded` 复绿且作战室「有 N 个会话的历史读不到」消失。
  it('BUG-635：四份真子代理规格都写 origin 与 descriptor，普通 fork 不写 origin', () => {
    const subagentSpecs = ['vpEngChildSpec', 'oneShotChildSpec', 'grandchildSpec', 'cmoChildSpec']
    for (const name of subagentSpecs) {
      const block = specBlock(name)
      expect(block, `${name} must set origin: 'subagent'`).toMatch(/origin: 'subagent'/)
      expect(block, `${name} must carry a subagent descriptor`).toMatch(/withSubagentDescriptor\(/)
    }
    const fork = specBlock('ordinaryForkSpec')
    expect(fork).toMatch(/parentSession:/)
    expect(fork, 'ordinary forks are not subagents (BUG-621)').not.toMatch(/origin: 'subagent'/)
    expect(fork).not.toMatch(/withSubagentDescriptor\(/)
    // descriptor 自身必须是 v3（v1/v2 会被 projection 当作无值 → corrupt）
    expect(SOURCE).toMatch(/data: \{ version: 3, mode: descriptor\.mode/)
  })
})
