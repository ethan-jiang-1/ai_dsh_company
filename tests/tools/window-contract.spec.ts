/**
 * 观察窗交付合同的 keyless 判据（2026-11-30）。
 *
 * 为什么测这里：`pnpm window` 承诺能从启动输出认出带 token 的环回 URL、交付行恰为
 * `READY <url>`，并且交付前必须带 0.3.0 的交付提醒（同 host 直接可点，异 host 才复制；
 * 页面级来源校验拒绝跨站点开）。
 * 横幅/输出漂移时这里先红，不用起进程。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  WINDOW_BUDGETS,
  WINDOW_HANDOFF_NOTICE,
  asRecord,
  deliveryOutput,
  errorMessage,
  inventoryProblems,
  parseBanner,
  parseJsonRecord,
  readyLine,
  rosterProblems,
  unknownText,
} from '../../tools/lib/core/window-contract.ts'

const TOKEN = ['test', 'token', 'sample'].join('-')

describe('window 交付合同', () => {
  it('从混杂启动输出里认带 token 的环回 URL', () => {
    const output = [
      'company(dev): 安装副本已是最新（file:…/dsh-company-pack-0.11.12.tgz）',
      'company(dev): 启动日志 → /tmp/company.log（含运行输出，token 已脱敏）',
      'dsh: company-pack：同一个 home 里有 3 个 profile 装了本包（company、hb、web）',
      `dsh web: http://127.0.0.1:64743/?token=${TOKEN}`,
      '[llm-deepseek-api-key] model listing … loaded 2 model(s)',
    ].join('\n')
    expect(parseBanner(output)).toEqual({
      url: `http://127.0.0.1:64743/?token=${TOKEN}`,
      port: 64743,
      token: TOKEN,
    })
  })

  it('缺 token 或非环回地址不认（宁可认不出，也不交付打不开的地址）', () => {
    expect(parseBanner('dsh web: http://127.0.0.1:64743/')).toBeUndefined()
    expect(parseBanner('dsh web: http://0.0.0.0:64743/?token=abc')).toBeUndefined()
    expect(parseBanner('')).toBeUndefined()
    expect(parseBanner(undefined)).toBeUndefined()
  })

  it('交付行是 agent 的唯一锚点：READY + URL 单行', () => {
    expect(readyLine('http://127.0.0.1:1/?token=t')).toBe('READY http://127.0.0.1:1/?token=t')
    expect(readyLine('x').split('\n')).toHaveLength(1)
  })

  it('交付输出：READY 前带固定交付提醒，最后一行仍是 READY', () => {
    const output = deliveryOutput('http://127.0.0.1:1/?token=t')
    expect(output.split('\n')).toEqual([WINDOW_HANDOFF_NOTICE, 'READY http://127.0.0.1:1/?token=t'])
    expect(WINDOW_HANDOFF_NOTICE).toContain('可点击的 Markdown 链接')
    expect(WINDOW_HANDOFF_NOTICE).toContain('localhost')
    expect(WINDOW_HANDOFF_NOTICE).toContain('禁放代码块')
    expect(WINDOW_HANDOFF_NOTICE).toContain('复制到地址栏')
    expect(WINDOW_HANDOFF_NOTICE).toContain('403')
  })

  it('skill、AGENTS 与 runbook 守卫默认可点击双链与 403 兜底口径', () => {
    const skill = readFileSync(join(ROOT, '.agents/skills/web-window-ops/SKILL.md'), 'utf8')
    expect(skill).toContain('可点击的 Markdown 链接')
    expect(skill).toContain('localhost')
    expect(skill).toContain('不要放代码块')
    expect(skill).toContain('forbidden')
    const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
    expect(agents).toContain('可点击 Markdown 链接')
    expect(agents).toContain('localhost')
    const demo = readFileSync(join(ROOT, 'docs/guides/demo-scenes.md'), 'utf8')
    expect(demo).toContain('可点击链接')
    expect(demo).toContain('localhost')
    expect(demo).toContain('复制到地址栏')
    const runOps = readFileSync(join(ROOT, 'docs/guides/run-ops.md'), 'utf8')
    expect(runOps).toContain('forbidden')
    expect(runOps).toContain('复制')
  })

  // 负例留证 2026-12-19：删掉 AGENTS.md 或 skill description 的「启动一下这个插件」触发词 → 本用例红；接回 → 绿。BUG-759
  it('观察窗零审批（BUG-759）：skill/agents/runbook 禁止启动前摸底与截断 READY', () => {
    const skill = readFileSync(join(ROOT, '.agents/skills/web-window-ops/SKILL.md'), 'utf8')
    const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
    const demo = readFileSync(join(ROOT, 'docs/guides/demo-scenes.md'), 'utf8')
    expect(skill).toMatch(/重新启动/)
    expect(skill).toContain('--restart --detach')
    expect(skill).toMatch(/不.*调用 `plugin_manager`/)
    expect(skill).toContain('sandbox_permissions')
    expect(skill).toMatch(/截断 token/)
    expect(agents).toContain('web-window-ops')
    expect(demo).toContain('零审批')
    expect(demo).toContain('READY ')
    const description = skill.split('---')[1] ?? ''
    for (const text of [description, agents]) {
      expect(text).toContain('启动一下这个插件')
      expect(text).toContain('零审批')
      expect(text).toContain('plugin_manager')
    }
    expect(description).toContain('pnpm window --detach')
    expect(description).toContain('dsh-doc')
    expect(agents).toContain('pnpm window --detach')
    expect(agents).toContain('--restart --detach')
    expect(agents.indexOf('启动口令（零审批）')).toBeLessThan(agents.indexOf('## 开工最小路径'))
  })

  it('roster：缺项与 broken 都点名，全在场才空', () => {
    const presets = [{ id: 'ceo' }, { id: 'vp-eng', broken: 'config invalid' }]
    expect(rosterProblems(presets, ['ceo'])).toEqual([])
    expect(rosterProblems(presets, ['ceo', 'coo'])).toEqual(['coo: roster 里没有（共 2 条）'])
    expect(rosterProblems(presets, ['vp-eng'])).toEqual(['vp-eng: broken（config invalid）'])
    expect(rosterProblems(undefined, ['ceo'])).toEqual(['ceo: roster 里没有（共 0 条）'])
  })

  it('预算是一把共享的尺（入口与文档引用同一组上限）', () => {
    expect(WINDOW_BUDGETS.bootMs).toBeLessThanOrEqual(240_000)
    expect(WINDOW_BUDGETS.probeMs).toBeLessThanOrEqual(240_000)
    expect(WINDOW_BUDGETS.rosterMs).toBeLessThanOrEqual(15_000)
  })

  it('inventoryProblems：fail-closed 拦截空清单、failed fiber、meta.error 与缺席/未 active 宿主包', () => {
    expect(inventoryProblems({}, 'dsh-company-pack')).toEqual(['pluginInventory/list 返回空清单（fail-closed）'])
    expect(inventoryProblems({
      entries: [
        { entryId: 'pack', moduleName: 'dsh-company-pack', enabled: true, fiberPhase: 'active' },
      ],
    }, 'dsh-company-pack')).toEqual([])
    const bad = inventoryProblems({
      entries: [
        { entryId: 'bad', moduleName: 'other', enabled: true, fiberPhase: 'failed', diagnostic: 'boom', meta: { error: 'bad meta' } },
        { fiberPhase: 'failed' },
        { entryId: 'pack', moduleName: 'dsh-company-pack', enabled: true, fiberPhase: 'pending' },
      ],
    }, 'dsh-company-pack')
    expect(bad).toHaveLength(4)
    expect(bad[0]).toContain('failed fiber')
    expect(bad[1]).toContain('meta.error')
    expect(bad[2]).toContain('unknown(unknown)')
    expect(bad[3]).toContain('未 active')
    expect(inventoryProblems({
      entries: [{ entryId: 'other', moduleName: 'other', enabled: true, fiberPhase: 'active' }],
    }, 'dsh-company-pack')).toEqual(['清单里找不到本包 dsh-company-pack'])
  })

  it('unknownText：把 unknown 安全转成字符串并支持 null/undefined 回退', () => {
    expect(unknownText('abc')).toBe('abc')
    expect(unknownText(42)).toBe('42')
    expect(unknownText(false)).toBe('false')
    expect(unknownText(null, 'none')).toBe('none')
    expect(unknownText(undefined, 'empty')).toBe('empty')
    expect(unknownText({ ok: true })).toBe('{"ok":true}')
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('raw')).toBe('raw')
  })

  it('asRecord / parseJsonRecord：纯对象窄化与安全 JSON 记录解析', () => {
    expect(asRecord({ a: 1 })).toEqual({ a: 1 })
    expect(asRecord(null)).toBeNull()
    expect(asRecord([1, 2])).toBeNull()
    expect(asRecord('str')).toBeNull()
    expect(parseJsonRecord('{"ok":true}')).toEqual({ ok: true })
    expect(parseJsonRecord('[1,2]')).toBeNull()
    expect(parseJsonRecord('{bad-json')).toBeNull()
  })
})
