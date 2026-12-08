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
import { buildSeededCompanyKb } from '../../tools/lib/session/seeded-company-kb.ts'

const SOURCE = readFileSync(join(ROOT, 'tools', 'drivers', 'seed-session.ts'), 'utf8')

/** 取一个具名 spec 常量到它下一个具名 spec 之间的源码片段。 */
function specBlock(name: string): string {
  const start = SOURCE.indexOf(`const ${name}`)
  expect(start, `${name} missing`).toBeGreaterThanOrEqual(0)
  const next = SOURCE.indexOf('\n  const ', start + 1)
  return SOURCE.slice(start, next === -1 ? undefined : next)
}

// 负例留证 2026-12-09：BUG-641。把 `buildSeededCompanyKb('en')` 改回中文底牌 ⇒ 本用例红（CJK 泄漏），
// 且 `--isolated --seeded --lang en` 会把 HQ 四空间的中文带进 EN 清洁度判据。
describe('种盘底牌按语言（BUG-641）', () => {
  it('BUG-641：EN 底牌零中文且键位可被 charter 解析；zh 保留旧中文键', () => {
    const en = buildSeededCompanyKb('en')
    expect(en.companyMd).not.toMatch(/[\u3400-\u9fff]/u)
    expect(en.policyLinesMd).not.toMatch(/[\u3400-\u9fff]/u)
    // 键位可被 charter 解析（`company` 与 `sample`），不写死公司名（tests-literals 门禁）。
    expect(en.companyMd).toMatch(/^company: .+$/m)
    expect(en.companyMd).toMatch(/^sample: true$/m)
    expect(en.policyLinesMd.split('\n').filter(line => line.startsWith('- **Red line ')).length).toBe(28)

    const zh = buildSeededCompanyKb('zh')
    // zh 档保留旧版中文键（BUG-592 兼容实跑）；同样不写死公司名。
    expect(zh.companyMd).toMatch(/^公司名: .+$/m)
    expect(zh.companyMd).toMatch(/^样例: true$/m)
    expect(zh.policyLinesMd.split('\n').filter(line => line.startsWith('- **红线 ')).length).toBe(28)
  })
})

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
