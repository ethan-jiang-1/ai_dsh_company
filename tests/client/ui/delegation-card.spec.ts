// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DelegationCard, delegationCardModel, formatCompactDuration } from '../../../packages/company-pack/src/client/ui/DelegationCard.tsx'
import delegationCardsCss from '../../../packages/company-pack/src/client/ui/delegation-cards.module.css'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { makeStartedToolCall, makeToolResultNode } from '../../support/typed-client-fixtures.ts'

/**
 * 委派工具卡的 keyless 层（R3）。
 *
 * 为什么这层是主门禁：卡片是 **call/result 切片的纯函数**——不需要浏览器、不需要模型、
 * 毫秒级。真浏览器腿（`checks/lanes/ui-scene.entry.ts`）覆盖页签与错误环；真模型 + 真页面的
 * 委派卡端到端按受影响面另跑，不进回归（分钟级、还依赖模型配合；R3 实测 240s 都没等到）。
 */

/** wire 事实的构造：running = RunningToolCall；settled = ToolResultNode（只用到的子集）。 */
type Block = Parameters<typeof delegationCardModel>[1]
type CardProps = Parameters<typeof DelegationCard>[0]

const running = (argsRaw: string): Block =>
  makeStartedToolCall({ callId: 'call-1', name: 'vp_eng', argsRaw, turn: 1, step: 1, time: 0 })

const settled = (argsRaw: string, text: string, extra?: {
  readonly content?: readonly { readonly type: 'text'; readonly text: string }[]
  readonly isError?: boolean
  readonly callTime?: number
  readonly time?: number
  readonly error?: { readonly name: string; readonly code: string; readonly reason?: string }
  readonly meta?: unknown
}): Block =>
  makeToolResultNode({
    callId: 'call-1',
    name: 'vp_eng',
    argsRaw,
    seq: 1,
    time: extra?.time ?? 0,
    callTime: extra?.callTime ?? 0,
    content: extra?.content ?? [{ type: 'text', text }],
    isError: extra?.isError ?? false,
    ...(extra?.error === undefined ? {} : { error: extra.error }),
    ...(extra?.meta === undefined ? {} : { meta: extra.meta }),
  })

const withParams = (dict: Record<string, string>) => ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  const template = dict[key] ?? ''
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT
const t = withParams(zh)
const tEn = withParams(en)

const BRIEF = JSON.stringify({ description: '技术可行性评估', prompt: '评估可复制交付包的技术可行性，一页纸。' })

describe('委派工具卡（R3 keyless：纯函数视图模型）', () => {
  it('running：状态 running、汇报对象是显示名、brief 两段解析出来、还没有结果', () => {
    const model = delegationCardModel('vp_eng', running(BRIEF))
    expect(model.state).toBe('running')
    expect(model.roleId).toBe('vp-eng')
    expect(model.brief).toEqual({ title: '技术可行性评估', prompt: '评估可复制交付包的技术可行性，一页纸。' })
    expect(model.output).toBeNull()
  })

  it('settled 成功：状态 ok 且结果正文可读（VP 交回的稿子）', () => {
    const model = delegationCardModel('vp_sales', settled(BRIEF, '结论：可复制交付包成立。'))
    expect(model.state).toBe('ok')
    expect(model.roleId).toBe('vp-sales')
    expect(model.output).toBe('结论：可复制交付包成立。')
  })

  it('settled 失败 / 被中断：分别映射到 error 与 stopped', () => {
    expect(delegationCardModel('vp_eng', settled(BRIEF, 'boom', { isError: true })).state).toBe('error')
    expect(delegationCardModel('vp_eng', settled(BRIEF, 'stopped', { error: { name: 'interrupt', code: 'interrupted' } })).state).toBe('stopped')
  })

  it('错误结果没有 content 时，用 error.code 兜底成正文（卡片不留白）', () => {
    const block = settled(BRIEF, '', { isError: true, content: [], error: { name: 'ToolError', code: 'E_DELEGATE' } })
    expect(delegationCardModel('vp_eng', block).output).toBe('ToolError: E_DELEGATE')
  })

  it('argsRaw 是截断的 JSON 前缀时回退成原文（流式期间不许把卡片变空）', () => {
    const model = delegationCardModel('vp_eng', running('{"description":"半截'))
    expect(model.brief.title).toBe('')
    expect(model.brief.prompt).toBe('{"description":"半截')
  })

  it('未知工具名不炸：role 回退成工具名本身', () => {
    expect(delegationCardModel('vp_marketing', running(BRIEF)).roleId).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1107 —— DELEGATION_TOOL_ROLES 动态下标命中 Object.prototype 键（constructor/toString）。
  it('BUG-1107：constructor / toString 等原型键不命中 DELEGATION_TOOL_ROLES', () => {
    expect(delegationCardModel('constructor', running(BRIEF)).roleId).toBeNull()
    expect(delegationCardModel('toString', running(BRIEF)).roleId).toBeNull()
  })

  it('静态渲染出可断言的公司语义（data-tool / data-state / 汇报对象 / 状态文案）', () => {
    const html = renderToStaticMarkup(createElement(DelegationCard, {
      toolName: 'vp_eng',
      block: settled(BRIEF, '结论：可行。'),
      inspect: () => {},
      t,
    } as CardProps))
    expect(html).toContain('data-tool="vp_eng"')
    expect(html).toContain('data-state="ok"')
    expect(html).toContain('data-wk-role="vp-eng"')
    expect(html).toContain('委派')
    expect(html).toContain('VP-Eng · 研发')
    expect(html).toContain('已交稿')
    expect(html).toContain('查看轨迹')
    expect(html).toContain('技术可行性评估')
  })

  it('en 下委派对象用英文职能描述（无中文）', () => {
    const html = renderToStaticMarkup(createElement(DelegationCard, {
      toolName: 'vp_eng',
      block: settled(BRIEF, '结论：可行。'),
      t: tEn,
    } as CardProps))
    expect(html).toContain('VP-Eng · Engineering')
    expect(html).not.toContain('研发')
  })

  it('V6.5 Slice 2：默认收敛为 1 行事件胶囊（data-delegation-capsule="compact"）并在 settled 耗时 >=1s 时展示紧凑时长', () => {
    const props: CardProps = {
      toolName: 'vp_eng',
      block: settled(BRIEF, '结论：可行。', { callTime: 1_000, time: 136_000 }),
      inspect: () => {},
      t,
    } as CardProps
    const html = renderToStaticMarkup(createElement(DelegationCard, props))
    expect(html).toContain('data-delegation-capsule="compact"')
    expect(html).toContain('2m15s')
    expect(html).not.toContain('data-role="delegation-result"')
    expect(formatCompactDuration(500)).toBeNull()
    expect(formatCompactDuration(12_000)).toBe('12s')
    expect(formatCompactDuration(135_000)).toBe('2m15s')
  })

  // 负例留证 2026-12-07：BUG-616 —— cardStateOf 把 DSH 0.2.2 异步激活回执（meta.kind === 'activation' 或 'started subagent ...'）当成绿色 'ok'（已交稿）
  // 并展开吐出英文原串 ⇒ 本用例红；识别为 'dispatched'（已派发）并渲染双语后台跟踪提示后绿。BUG-616
  it('BUG-616：识别 DSH 0.2.2 异步委派激活回执为 dispatched（已派发）且展开不再冒充交稿或裸露英文协议串', async () => {
    const activationBlock = settled(BRIEF, 'started subagent vp-eng', {
      meta: { kind: 'activation', name: 'vp-eng', subagentId: 'sub-1' },
    })
    const legacyActivationBlock = settled(BRIEF, 'started background subagent job job-9')

    expect(delegationCardModel('vp_eng', activationBlock).state).toBe('dispatched')
    expect(delegationCardModel('vp_eng', legacyActivationBlock).state).toBe('dispatched')
    expect(delegationCardModel('vp_eng', settled(BRIEF, '最终技术论证已就绪。')).state).toBe('ok')

    const compactZh = renderToStaticMarkup(createElement(DelegationCard, {
      toolName: 'vp_eng',
      block: activationBlock,
      t,
    } as CardProps))
    expect(compactZh).toContain('data-state="dispatched"')
    expect(compactZh).toContain('已派发')
    expect(compactZh).not.toContain('已交稿')

    const compactEn = renderToStaticMarkup(createElement(DelegationCard, {
      toolName: 'vp_eng',
      block: activationBlock,
      t: tEn,
    } as CardProps))
    expect(compactEn).toContain('data-state="dispatched"')
    expect(compactEn).toContain('Dispatched')
    expect(compactEn).not.toContain('Draft delivered')

    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(DelegationCard, {
          toolName: 'vp_eng',
          block: activationBlock,
          t,
        } as CardProps))
      })
      const trigger = host.querySelector(`.${delegationCardsCss['wk-delegation-trigger']}`) as HTMLElement | null
      expect(trigger).not.toBeNull()
      await act(async () => { trigger!.click() })
      expect(host.textContent).not.toContain('职能交回的稿子')
      expect(host.textContent).not.toContain('started subagent vp-eng')
      expect(host.querySelector('[data-role="delegation-dispatched-hint"]')?.textContent).toContain('本案现场')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
