// @vitest-environment happy-dom
/** Wave S1：request_signoff 双签卡（toolview + conversation.composer chain 拦截与透传）。 */
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots/client'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { makeStartedToolCall, makeToolResultNode } from '../../support/typed-client-fixtures.ts'
import {
  isSignoffPendingInteraction,
  resolveSignoffReason,
  SignoffComposerCard,
  SignoffToolView,
  SIGNOFF_TOOL_KEY,
} from '../../../packages/company-pack/src/client/ux/signoff-card.tsx'
import uxSharedCss from '../../../packages/company-pack/src/client/ux/ux-shared.module.css'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<string, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key] ?? key
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as CompanyT

type SignoffComposerCardProps = ComponentProps<typeof SignoffComposerCard>
type SignoffToolViewProps = ComponentProps<typeof SignoffToolView>
const signoffComposerProps = (p: Partial<SignoffComposerCardProps>): SignoffComposerCardProps => p as SignoffComposerCardProps
const signoffToolProps = (p: Partial<SignoffToolViewProps>): SignoffToolViewProps => p as SignoffToolViewProps

type SignoffStartBlock = Extract<SignoffToolViewProps, { readonly phase: 'start' }>['block']
type SignoffResultBlock = Extract<SignoffToolViewProps, { readonly phase: 'result' }>['block']

function startedSignoffBlock(callId: string, args: Record<string, unknown>): SignoffStartBlock {
  return makeStartedToolCall({
    callId,
    name: SIGNOFF_TOOL_KEY,
    argsRaw: JSON.stringify(args),
    time: 1000,
    turn: 1,
    step: 1,
  })
}

function settledSignoffBlock(
  callId: string,
  args: Record<string, unknown>,
  opts: {
    readonly content: readonly { readonly type: 'text'; readonly text: string }[]
    readonly isError: boolean
    readonly error?: { readonly name: string; readonly code: string; readonly reason?: string }
  },
): SignoffResultBlock {
  return makeToolResultNode({
    callId,
    name: SIGNOFF_TOOL_KEY,
    argsRaw: JSON.stringify(args),
    seq: 2,
    time: 2000,
    callTime: 1000,
    content: opts.content,
    isError: opts.isError,
    ...(opts.error === undefined ? {} : { error: opts.error }),
  })
}

const mounted: Array<{ root: Root; container: HTMLDivElement }> = []

function mountDom(node: ReactNode) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => { root.render(node) })
  mounted.push({ root, container })
  return {
    container,
    rerender: (next: ReactNode) => {
      act(() => { root.render(next) })
    },
  }
}

afterEach(() => {
  while (mounted.length > 0) {
    const item = mounted.pop()!
    act(() => { item.root.unmount() })
    item.container.remove()
  }
})

describe('isSignoffPendingInteraction · 鸭子类型精确识别', () => {
  it('命中 request_signoff 审批对象，放行 bash 与残缺对象', () => {
    const signoff = { kind: 'approval', toolName: 'request_signoff', reason: '签批线：低于基线', answer: vi.fn() }
    const bash = { kind: 'approval', toolName: 'bash', reason: 'ls', answer: vi.fn() }
    expect(isSignoffPendingInteraction(signoff)).toBe(true)
    expect(isSignoffPendingInteraction(bash)).toBe(false)
    expect(isSignoffPendingInteraction(null)).toBe(false)
    expect(isSignoffPendingInteraction({ kind: 'approval', toolName: 'request_signoff' })).toBe(false)
  })
})

// 负例留证 2026-11-27：去掉 SignoffComposerCard 的 displayReason 解析优先级或将 parsed.detail 改为默认展开 ⇒ BUG-389 用例红；还原后绿。BUG-389
// 负例留证 2026-11-27：去掉 SignoffComposerCard 键盘 `<summary>`/`button`/修饰键/IME 护栏、waitingRef 锁或 `answerable === false` 禁用 ⇒ BUG-392 用例红；
// 还原后绿。BUG-392
// 负例留证 2026-11-27：SignoffToolView 在 decisionMeta===undefined 时一律渲染 signoff.pendingTag ⇒ state='error'/'stopped' 无 JSON
// 决策时仍显「待拍板」（BUG-401）；按终态分流后绿。BUG-401
describe('SignoffComposerCard · 链式双签决策卡', () => {
  it('解析签字线与备选上下文，点击批准 / 拒绝及 Enter / Esc 正常结算，失败后可恢复重试', async () => {
    const answer = vi.fn().mockRejectedValueOnce(new Error('network blip')).mockResolvedValueOnce(undefined)
    const pending = {
      kind: 'approval' as const,
      key: 'approval:1',
      toolName: 'request_signoff' as const,
      reason: '毛利线双签：示例报价触发复核（备选 A / 备选 B）',
      answerable: true,
      answer,
    }
    const baseProps = signoffComposerProps({
      matched: pending,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })

    const { container, rerender } = mountDom(createElement(SignoffComposerCard, baseProps))

    expect(container.textContent).toContain('毛利线双签')
    expect(container.textContent).toContain('示例报价触发复核')
    expect(container.textContent).toContain('备选 A / 备选 B')

    // First click rejects -> recovers and shows error alert
    const approveBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve']))!
    await act(async () => { approveBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('network blip')
    expect(approveBtn.disabled).toBe(false)

    // Keyboard Escape -> rejected
    const group = container.querySelector('[role="group"]')!
    await act(async () => {
      group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await Promise.resolve()
    })
    expect(answer).toHaveBeenCalledTimes(2)
    expect(answer).toHaveBeenLastCalledWith('rejected')

    // English locale has no CJK
    const answerEn = vi.fn().mockResolvedValue(undefined)
    const pendingEn = { ...pending, key: 'approval:2', reason: 'Margin line: quote check (opt B)', answer: answerEn }
    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: pendingEn,
      sessionId: 's-1' as SessionId,
      t: makeT(en),
    })))
    expect(container.textContent).toContain('Decision Needed')
    expect(container.textContent).not.toMatch(/[\u3400-\u9fff]/u)
    await act(async () => {
      container.querySelector('[role="group"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
    })
    expect(answerEn).toHaveBeenCalledWith('allowed-once')
  })

  it('优先消费 displayReason（resolveReason 注入 + 无注入时按公司语言回退）并默认折叠补充上下文（BUG-389）', () => {
    const pendingWithDisplay = {
      kind: 'approval' as const,
      key: 'approval:display',
      toolName: 'request_signoff' as const,
      reason: 'stale-raw-reason',
      displayReason: {
        zh: '折扣线双签：特批 75 折审批（备选 A / 备选 B）',
        en: 'Discount sign line: 25% discount override (Option A / Option B)',
      },
      answerable: true,
      answer: vi.fn().mockResolvedValue(undefined),
    }

    // 1. 注入 resolveReason 时优先使用它，不回退陈旧 reason，且 detail 默认折叠
    const { container, rerender } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: pendingWithDisplay,
      sessionId: 's-1' as SessionId,
      t: makeT(en),
      resolveReason: text => (typeof text === 'string' ? text : text.en),
    })))

    expect(container.textContent).toContain('Discount sign line')
    expect(container.textContent).toContain('25% discount override')
    expect(container.textContent).not.toContain('stale-raw-reason')
    const details = container.querySelector('details[data-signoff-detail-toggle]') as HTMLDetailsElement | null
    expect(details).not.toBeNull()
    expect(details?.open).toBe(false)
    expect(details?.querySelector('summary')?.textContent).toContain(en['signoff.detailToggle'])

    // 2. 未注入 resolveReason 时按 t('meta.language') 消费 displayReason
    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: pendingWithDisplay,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))

    expect(container.textContent).toContain('折扣线双签')
    expect(container.textContent).toContain('特批 75 折审批')
    expect(container.textContent).not.toContain('stale-raw-reason')
    expect(container.querySelector('details[data-signoff-detail-toggle]')?.querySelector('summary')?.textContent).toContain(zh['signoff.detailToggle'])

    // 3. resolveSignoffReason 各兜底分支：空回调穿透 / 字符串字面量 / 缺当前语言 key 回 fallback / 全空
    expect(resolveSignoffReason(pendingWithDisplay, makeT(en), () => '')).toBe('Discount sign line: 25% discount override (Option A / Option B)')
    expect(resolveSignoffReason({ displayReason: 'literal string reason', reason: 'ignored' }, makeT(zh))).toBe('literal string reason')
    expect(resolveSignoffReason({ displayReason: { en: 'Only EN line' } }, makeT(zh))).toBe('Only EN line')
    expect(resolveSignoffReason({}, makeT(zh))).toBe('')
  })

  it('焦点在 <summary> / 拒绝按钮 / 修饰键 / IME 时 Enter 不误批；answerable=false 禁按且防重入（BUG-392）', async () => {
    const answer = vi.fn(() => new Promise<void>(() => {}))
    const pending = {
      kind: 'approval' as const,
      key: 'approval:guards',
      toolName: 'request_signoff' as const,
      displayReason: { zh: '毛利红线：示例报价（补充详情正文）', en: 'Margin line: quote (detail body)' },
      answerable: true,
      answer,
    }
    const baseProps = signoffComposerProps({
      matched: pending,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })
    const { container, rerender } = mountDom(createElement(SignoffComposerCard, baseProps))
    const group = container.querySelector('[role="group"]') as HTMLElement
    const summary = container.querySelector('summary') as HTMLElement
    const rejectBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.reject']))!
    const approveBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve']))!

    // 1. 焦点在 <summary> 按 Enter 不触发 allowed-once
    summary.focus()
    act(() => { summary.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    expect(answer).not.toHaveBeenCalled()

    // 2. 焦点在 拒绝按钮 按 Enter 不触发 allowed-once
    rejectBtn.focus()
    act(() => { rejectBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    expect(answer).not.toHaveBeenCalled()

    // 3. Ctrl+Enter / Shift+Enter / Alt+Enter / Meta+Enter / repeat / IME 不触发
    group.focus()
    for (const init of [
      { key: 'Enter', ctrlKey: true },
      { key: 'Enter', shiftKey: true },
      { key: 'Enter', altKey: true },
      { key: 'Enter', metaKey: true },
      { key: 'Enter', repeat: true },
      { key: 'Enter', isComposing: true },
      // oxlint-disable-next-line typescript/no-deprecated -- intentionally verifies IME keyCode === 229 guard
      { key: 'Enter', keyCode: 229 },
    ] as KeyboardEventInit[]) {
      act(() => { group.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
    }
    expect(answer).not.toHaveBeenCalled()

    // 4. answerable === false 时双按钮禁用且快捷键不触发
    rerender(createElement(SignoffComposerCard, {
      ...baseProps,
      matched: { ...pending, answerable: false },
    }))
    expect(rejectBtn.disabled).toBe(true)
    expect(approveBtn.disabled).toBe(true)
    group.focus()
    act(() => { group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    expect(answer).not.toHaveBeenCalled()

    // 5. 同 tick 双击/连按只发一次 answer（切到新 key 后需重查已挂载 DOM 节点）
    const pendingSyncLock = { ...pending, key: 'approval:lock', answerable: true, answer }
    rerender(createElement(SignoffComposerCard, { ...baseProps, matched: pendingSyncLock }))
    const lockGroup = container.querySelector('[role="group"]') as HTMLElement
    const lockApproveBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve']))!
    act(() => {
      lockApproveBtn.click()
      lockApproveBtn.click()
      lockGroup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(answer).toHaveBeenCalledTimes(1)
  })
})

describe('SignoffToolView & SlotCore chain 透传整合', () => {
  it('渲染 running 与 settled 两态工具卡，且在 SlotCore chain 中 priority 0 仅拦 request_signoff', () => {
    const tZh = makeT(zh)
    const { container, rerender } = mountDom(createElement(SignoffToolView, signoffToolProps({
      phase: 'start',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-1',
      block: startedSignoffBlock('c-1', { line: '折扣线双签', summary: '特批折扣申请', detail: '含维保' }),
      t: tZh,
    })))
    expect(container.textContent).toContain('折扣线双签')
    expect(container.textContent).toContain(zh['signoff.pendingTag'])

    rerender(createElement(SignoffToolView, signoffToolProps({
      phase: 'result',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-1',
      block: settledSignoffBlock('c-1', { line: '折扣线双签', summary: '特批折扣申请' }, {
        content: [{ type: 'text', text: JSON.stringify({ decision: 'allowed-once', note: '已批准本次' }) }],
        isError: false,
      }),
      t: tZh,
    })))
    expect(container.textContent).toContain(zh['signoff.decision.allowed'])

    const core = new SlotCore()
    const Upstream = () => null
    const registerSlot = (def: object, comp: object) => {
      Reflect.apply(Reflect.get(core, 'register'), core, [def, comp])
    }
    registerSlot({ name: 'root', children: { 'conversation.composer': { kind: 'chain', scope: 'session' } } }, () => null)
    registerSlot({
      name: 'conversation.composer',
      priority: 1,
      select: ({ pendingInteraction }: { pendingInteraction: unknown }) => (pendingInteraction ?? null),
    }, Upstream)
    registerSlot({
      name: 'conversation.composer',
      priority: 0,
      select: ({ pendingInteraction }: { pendingInteraction: unknown }) => (
        isSignoffPendingInteraction(pendingInteraction) ? pendingInteraction : null
      ),
    }, SignoffComposerCard)

    const pSignoff = { kind: 'approval', toolName: 'request_signoff', answer: vi.fn() }
    const pBash = { kind: 'approval', toolName: 'bash', answer: vi.fn() }
    const pick = (p: unknown) => {
      for (const e of core.entriesOfSlot('conversation.composer')) {
        const matched = (e.select as ((o: { pendingInteraction: unknown }) => unknown))?.({ pendingInteraction: p })
        if (matched !== null && matched !== undefined) return e.component
      }
      return null
    }
    expect(pick(pSignoff)).toBe(SignoffComposerCard)
    expect(pick(pBash)).toBe(Upstream)
  })

  it('SignoffToolView 对非 JSON/缺字段回执安全退化；SignoffComposerCard 在 answer 拒收时展示重试错误并覆盖组合输入与拒绝按钮', async () => {
    const tZh = makeT(zh)
    const { container, rerender } = mountDom(createElement(SignoffToolView, signoffToolProps({
      phase: 'result',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-2',
      block: settledSignoffBlock('c-2', { line: '线A' }, {
        content: [{ type: 'text', text: 'plain non-json text' }],
        isError: false,
      }),
      t: tZh,
    })))
    expect(container.textContent).toContain('plain non-json text')

    rerender(createElement(SignoffToolView, signoffToolProps({
      phase: 'result',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-2',
      block: settledSignoffBlock('c-2', { line: '线A' }, {
        content: [{ type: 'text', text: JSON.stringify({ noteOnly: true }) }],
        isError: true,
      }),
      t: tZh,
    })))
    expect(container.textContent).toContain('noteOnly')

    const failingAnswer = vi.fn().mockRejectedValueOnce(new Error('network fail'))
    const { container: cCard } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      sessionId: 's1' as SessionId,
      matched: {
        kind: 'approval',
        key: 'approval:fail',
        toolName: 'request_signoff',
        answerable: true,
        reason: 'Line: test',
        answer: failingAnswer,
      },
      t: tZh,
    })))

    const group = cCard.querySelector('[data-company-signoff-composer]') as HTMLElement
    act(() => {
      group.dispatchEvent(new window.CompositionEvent('compositionstart', { bubbles: true }))
      group.dispatchEvent(new window.CompositionEvent('compositionend', { bubbles: true }))
      group.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    })
    const rejectBtn = [...cCard.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.reject']))!
    await act(async () => {
      rejectBtn.click()
      await Promise.resolve()
    })
    expect(cCard.querySelector('[role="alert"]')?.textContent).toContain('network fail')
  })

  it('BUG-401：SignoffToolView 对非决策 error/stopped 终态显示对应状态徽标而非「待拍板」', () => {
    const tZh = makeT(zh)
    const { container, rerender } = mountDom(createElement(SignoffToolView, signoffToolProps({
      phase: 'result',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-err',
      block: settledSignoffBlock('c-err', { line: '线E' }, {
        content: [{ type: 'text', text: 'Tool execution failed' }],
        isError: true,
      }),
      t: tZh,
    })))
    expect(container.querySelector('[data-company-signoff-tool]')?.getAttribute('data-state')).toBe('error')
    expect(container.textContent).toContain(zh['signoff.state.error'])
    expect(container.textContent).not.toContain(zh['signoff.pendingTag'])

    rerender(createElement(SignoffToolView, signoffToolProps({
      phase: 'result',
      toolName: SIGNOFF_TOOL_KEY,
      callId: 'c-stop',
      block: settledSignoffBlock('c-stop', { line: '线S' }, {
        content: [],
        isError: true,
        error: { name: 'AbortError', code: 'interrupted' },
      }),
      t: makeT(en),
    })))
    expect(container.textContent).toContain(en['signoff.state.stopped'])
    expect(container.textContent).not.toContain(en['signoff.pendingTag'])
  })

  // 负例留证 2026-11-28：去掉 SignoffComposerCardBody 的 key={matched.key} 隔离、挂载自动接管焦点或 !answerable 只读去快捷键文案 ⇒ 本用例红；修复后绿。BUG-419
  it('BUG-419：切 key 彻底复位 details 与并发异常、挂载自动聚焦使 Enter/Esc 即刻生效、只读态隐去快捷键', async () => {
    let rejectFirst!: (err: Error) => void
    const firstAnswer = vi.fn(() => new Promise<void>((_res, rej) => { rejectFirst = rej }))
    const secondAnswer = vi.fn().mockResolvedValue(undefined)
    const makePending = (key: string, answer: typeof firstAnswer, answerable = true) => ({
      kind: 'approval' as const,
      key,
      toolName: 'request_signoff' as const,
      displayReason: { zh: `线(${key})：决定事项（补充详细正文 ${key}）`, en: `Line(${key}): summary (detail ${key})` },
      answerable,
      answer,
    })

    // 1. 挂载且当前无焦点（activeElement === body）时自动聚焦卡片，不点卡片直接按 Esc 即可生效
    const escAnswer = vi.fn().mockResolvedValue(undefined)
    const { container, rerender } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makePending('approval:k1', firstAnswer),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    const card1 = container.querySelector('[data-company-signoff-composer]') as HTMLElement
    expect(document.activeElement).toBe(card1)

    // 展开 details 并触发一次在途 reject，然后切到新 key
    const details1 = container.querySelector('details[data-signoff-detail-toggle]') as HTMLDetailsElement
    details1.open = true
    const approve1 = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve']))!
    await act(async () => { approve1.click() })

    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makePending('approval:k2', escAnswer),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    const details2 = container.querySelector('details[data-signoff-detail-toggle]') as HTMLDetailsElement
    expect(details2.open).toBe(false)

    // 旧 approval:k1 晚到的 reject 不得污染新 approval:k2 的报错区
    await act(async () => {
      rejectFirst(new Error('stale error from k1'))
      await Promise.resolve()
    })
    expect(container.querySelector('[role="alert"]')).toBeNull()

    // 挂载后无需重新点卡，直接键盘 Esc 即命中 k2
    const card2 = container.querySelector('[data-company-signoff-composer]') as HTMLElement
    await act(async () => {
      card2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(escAnswer).toHaveBeenCalledWith('rejected')

    // 2. 若用户已聚焦外面的 input，切新 key 不强抢焦点
    const externalInput = document.createElement('input')
    document.body.appendChild(externalInput)
    externalInput.focus()
    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makePending('approval:k3', secondAnswer),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    expect(document.activeElement).toBe(externalInput)
    externalInput.remove()

    // 3. !answerable 只读态移除 (Enter)/(Esc) 后缀并展示只读说明
    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makePending('approval:ro', secondAnswer, false),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    const roText = container.textContent ?? ''
    expect(roText).not.toContain('(Enter)')
    expect(roText).not.toContain('(Esc)')
    expect(roText).toContain(zh['signoff.readonlyHint'])
  })

  // 负例留证 2026-12-04：BUG-516 —— SignoffComposerCardBody reset effect 依赖 [matched.key, matched.answer]，
  // 父组件重渲染更换 answer 函数引用即误解锁重复提交 ⇒ 本用例红；收敛为 [matched.key] 后绿。BUG-516
  it('BUG-516：同一 approval key 提交在途期间若 matched.answer 换新引用，不重置锁也不允许重复提交', async () => {
    let resolveAnswer!: () => void
    const answerCalls: Array<string> = []
    const makeMatched = (fn: (outcome: 'allowed-once' | 'rejected') => Promise<void>) => ({
      kind: 'approval' as const,
      key: 'approval:same-key',
      toolName: 'request_signoff' as const,
      reason: 'line=双签; summary=待定',
      answerable: true,
      answer: fn,
    })

    const { container, rerender } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makeMatched(async (o) => {
        answerCalls.push(o)
        return new Promise<void>((resolve) => { resolveAnswer = resolve })
      }),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))

    const approveBtn1 = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve'])) as HTMLButtonElement
    await act(async () => { approveBtn1.click() })
    expect(answerCalls).toHaveLength(1)

    // 父组件重渲染传入同 key 但新闭包的 matched.answer
    rerender(createElement(SignoffComposerCard, signoffComposerProps({
      matched: makeMatched(async (o) => { answerCalls.push(o) }),
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))

    const approveBtnAfterRerender = [...container.querySelectorAll('button')].find(b => b.disabled || b.textContent?.includes(zh['signoff.submitting']) || b.textContent?.includes(zh['signoff.approve'])) as HTMLButtonElement
    await act(async () => { approveBtnAfterRerender.click() })
    expect(answerCalls).toHaveLength(1)

    await act(async () => {
      resolveAnswer()
      await Promise.resolve()
    })
  })

  it('V6.5 Slice 3 闸门 B：红线标尺/高管立场展示、最小化折叠（最小化时屏蔽 Enter/Esc 误触）与「退回并说明条件」严格先审计后预填', async () => {
    const order: string[] = []
    const answer = vi.fn()
      .mockRejectedValueOnce(new Error('audit rpc offline'))
      .mockImplementationOnce(async (outcome: 'allowed-once' | 'rejected') => {
        order.push(`answer:${outcome}`)
      })
    const prefillAfterReject = vi.fn((text: string) => {
      order.push(`prefill:${text}`)
    })
    const pending = {
      kind: 'approval' as const,
      key: 'approval:s3-gate-b',
      toolName: 'request_signoff' as const,
      reason: [
        '毛利线双签：年度续约报价毛利 26%（已对比 2 方案）',
        '[metric] 毛利率 | 26% | 34%',
        '[stance] cfo | 反对 | 低于毛利红线 4 个百分点',
        '[stance] vp-sales | 支持 | 可拿下战略标杆客户',
      ].join('\n'),
      answerable: true,
      answer,
    }

    const { container } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: pending,
      prefillAfterReject,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))

    expect(container.querySelector('[data-signoff-metric]')?.textContent).toContain('26%')
    expect(container.querySelector('[data-signoff-metric]')?.textContent).toContain('34%')
    expect(container.querySelectorAll(`[data-signoff-stances] .${uxSharedCss['wk-decision-stance-card']}`).length).toBe(2)

    // Minimize -> Enter/Esc must NOT accidentally trigger approval/rejection while minimized
    const minBtn = container.querySelector('[data-signoff-minimize]') as HTMLButtonElement
    await act(async () => { minBtn.click() })
    expect(container.querySelector('[data-signoff-minimized="true"]')).not.toBeNull()
    await act(async () => {
      container.querySelector('[role="group"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(answer).not.toHaveBeenCalled()

    // Expand again
    const expandBtn = container.querySelector('[data-signoff-minimize]') as HTMLButtonElement
    await act(async () => { expandBtn.click() })
    expect(container.querySelector('[data-signoff-minimized="false"]')).not.toBeNull()

    // First click on "Reject with conditions" fails at answer('rejected') -> prefill MUST NOT run
    const rejectNoteBtn = container.querySelector('[data-signoff-reject-with-note]') as HTMLButtonElement
    await act(async () => { rejectNoteBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(prefillAfterReject).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('audit rpc offline')

    // Second click succeeds -> strictly answer('rejected') FIRST, THEN prefillAfterReject
    await act(async () => { rejectNoteBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(order).toEqual([
      'answer:rejected',
      `prefill:${zh['signoff.rejectConditionPrefill'].replace('{line}', '毛利线双签')}`,
    ])

    // Post-settlement isolation: if matched.answer('rejected') succeeds and prefillAfterReject throws,
    // buttons MUST stay locked and NO retry alert may appear on an already-settled irreversible approval.
    // Also verify English stance enums ('oppose'/'support') localize cleanly in zh mode.
    const settledAnswer = vi.fn(async () => {})
    const throwingPrefill = vi.fn(() => { throw new Error('composer unmounted') })
    const { container: isolated } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: {
        kind: 'approval' as const,
        key: 'approval:s3-post-settle',
        toolName: 'request_signoff' as const,
        reason: [
          '折扣线双签：年度续约特批',
          '[stance] cfo | oppose | 低于底线',
        ].join('\n'),
        answerable: true,
        answer: settledAnswer,
      },
      prefillAfterReject: throwingPrefill,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    expect(isolated.querySelector('[data-signoff-stances]')?.textContent).toContain(zh['boardDecision.stance.oppose'])
    const isoBtn = isolated.querySelector('[data-signoff-reject-with-note]') as HTMLButtonElement
    await act(async () => { isoBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(settledAnswer).toHaveBeenCalledTimes(1)
    expect(throwingPrefill).toHaveBeenCalledTimes(1)
    expect(isolated.querySelector('[role="alert"]')).toBeNull()
    expect(isoBtn.disabled).toBe(true)

    // Unmount race regression: ui-approval removes/unmounts card synchronously when matched.answer('rejected') settles;
    // prefillAfterReject MUST still fire.
    const unmountHook: { fn?: () => void } = {}
    const prefillAfterUnmount = vi.fn()
    const unmountingAnswer = vi.fn(async () => {
      unmountHook.fn?.()
    })
    const mountedUnmount = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: {
        kind: 'approval' as const,
        key: 'approval:s3-unmount-race',
        toolName: 'request_signoff' as const,
        reason: '毛利线双签：卸载竞态回归',
        answerable: true,
        answer: unmountingAnswer,
      },
      prefillAfterReject: prefillAfterUnmount,
      sessionId: 's-1' as SessionId,
      t: makeT(zh),
    })))
    unmountHook.fn = () => { mountedUnmount.rerender(null) }
    const raceBtn = mountedUnmount.container.querySelector('[data-signoff-reject-with-note]') as HTMLButtonElement
    await act(async () => { raceBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(unmountingAnswer).toHaveBeenCalledWith('rejected')
    expect(prefillAfterUnmount).toHaveBeenCalledTimes(1)
  })

  // 负例留证 2026-12-07：BUG-626 —— SignoffComposerCard 消费签字摘要末尾带括号（无 detail）时红线数字掉入折叠 <details> 红；结构化 [detail] 保留主视图全文且无冗余折叠后绿。BUG-626
  it('BUG-626：无 detail 但摘要末尾带括号时完整展示在主卡片摘要而非藏进折叠详情', async () => {
    const { signoffReason } = await import('../../../packages/company-pack/src/lib/accounting/signoff.ts')
    const reason = signoffReason({
      line: '折扣线双签',
      summary: '批准 8.8 折年付方案（毛利率 22%，低于 25% 红线）',
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(SignoffComposerCard, signoffComposerProps({
          matched: {
            kind: 'approval' as const,
            key: 'approval:bug-626',
            toolName: 'request_signoff' as const,
            reason,
            answerable: true,
            answer: vi.fn(async () => {}),
          },
          sessionId: 's-1' as SessionId,
          t: makeT(zh),
        })))
      })
      const values = [...host.querySelectorAll(`.${uxSharedCss['wk-signoff-value']}`)].map(el => el.textContent ?? '')
      expect(values.join(' ')).toContain('毛利率 22%，低于 25% 红线')
      expect(host.querySelector('[data-signoff-detail-toggle]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-22：BUG-985 —— SignoffToolView 用 `decision in DECISION_TAG` 命中原型链键 toString。
  it('BUG-985：SignoffToolView 拒绝原型链 decision 键（toString/constructor）', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(SignoffToolView, signoffToolProps({
          phase: 'result',
          block: settledSignoffBlock('c-985', { line: 'l', summary: 's' }, {
            isError: false,
            content: [{ type: 'text', text: JSON.stringify({ decision: 'toString', note: 'x' }) }],
          }),
          t: makeT(zh),
        })))
      })
      expect(host.querySelector('[data-company-signoff-tool]')).not.toBeNull()
      expect(host.textContent).not.toContain('undefined')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

// 负例留证 2026-12-27：resolveSignoffReason 的候选判据用 `!== undefined`，zh 空串被当命中 → 遮住 en fallback，BUG-1193 用例红；改非空 trim 判据后绿。BUG-1193
describe('BUG-1193：空本地化 displayReason 不遮住 en fallback', () => {
  it('displayReason.zh 为空串 / 纯空白时回退 en；zh 非空仍优先', () => {
    expect(resolveSignoffReason({ displayReason: { zh: '', en: 'Approve discount' } }, makeT(zh))).toBe('Approve discount')
    expect(resolveSignoffReason({ displayReason: { zh: '   ', en: 'Approve discount' } }, makeT(zh))).toBe('Approve discount')
    expect(resolveSignoffReason({ displayReason: { zh: '批准折扣', en: 'Approve discount' } }, makeT(zh))).toBe('批准折扣')
    expect(resolveSignoffReason({ displayReason: { en: 'Approve discount' } }, makeT(zh))).toBe('Approve discount')
    expect(resolveSignoffReason({ displayReason: '   ', reason: 'raw-fallback' }, makeT(zh))).toBe('raw-fallback')
    expect(resolveSignoffReason({ displayReason: '   ' }, makeT(zh))).toBe('')
  })

  it('SignoffToolView 渲染全部高管表态 verdict tone 与自定义角色/结论回退', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(SignoffToolView, signoffToolProps({
          phase: 'result',
          block: settledSignoffBlock('c-stances', {
            line: '预算双签',
            summary: '多角色表态回归',
            stances: [
              { role: 'vp-eng', verdict: 'support', summary: '技术风险可控' },
              { role: 'cfo', verdict: 'caution', summary: '关注现金流' },
              { role: 'coo', verdict: 'neutral', summary: '保持中立' },
              { role: 'cmo', verdict: 'oppose', summary: '不建议本季推进' },
              { role: 'external-advisor', verdict: 'custom-verdict', summary: '待补充外部数据' },
            ],
          }, {
            isError: false,
            content: [{ type: 'text', text: JSON.stringify({ decision: 'allowed-once', note: 'ok' }) }],
          }),
          t: makeT(zh),
        })))
      })
      const text = host.textContent ?? ''
      expect(text).toContain(zh['boardDecision.stance.support'])
      expect(text).toContain(zh['boardDecision.stance.caution'])
      expect(text).toContain(zh['boardDecision.stance.neutral'])
      expect(text).toContain(zh['boardDecision.stance.oppose'])
      expect(text).toContain('custom-verdict')
      expect(text).toContain('external-advisor')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('Wave 3 UI-26: Escape collapses open <details> or ignores button focus without rejecting approval', async () => {
    const answer = vi.fn(async () => {})
    const { container } = mountDom(createElement(SignoffComposerCard, signoffComposerProps({
      matched: {
        kind: 'approval' as const,
        key: 'approval:esc-details',
        toolName: 'request_signoff' as const,
        reason: '毛利线双签：年度续约（备选 A / 备选 B）',
        answerable: true,
        answer,
      },
      sessionId: 's-esc' as SessionId,
      t: makeT(zh),
    })))
    const details = container.querySelector('details') as HTMLDetailsElement
    const summary = details.querySelector('summary') as HTMLElement
    await act(async () => { details.open = true; summary.focus() })
    await act(async () => {
      summary.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(details.open).toBe(false)
    expect(answer).not.toHaveBeenCalled()

    const approveBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(zh['signoff.approve'])) as HTMLButtonElement
    await act(async () => { approveBtn.focus() })
    await act(async () => {
      approveBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(answer).not.toHaveBeenCalled()
  })
})
