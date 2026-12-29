// @vitest-environment happy-dom
/** V6.5 Slice 3 闸门 A：BoardDecisionCard（conversation.composer priority: -1 接管、最小化保草稿、普通提问与 plan-review 100% 透传、HMR 清理）。 */
import { act, createElement, useEffect, useState, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { PendingQuestion } from '../../../vendor/dsh/packages/client/ui-user-questions/src/client/contract/slots.ts'
import { formatBoardDecisionDetail, formatBoardDecisionQuestion } from '../../../packages/company-pack/src/lib/accounting/board-decision.ts'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  BOARD_DECISION_COMPOSER_ID,
  BoardDecisionCard,
  matchBoardDecisionPending,
  type BoardDecisionAnswer,
  type BoardDecisionPendingInteraction,
} from '../../../packages/company-pack/src/client/ux/board-decision-card.tsx'
import boardDecisionCss from '../../../packages/company-pack/src/client/ux/board-decision-card.module.css'
import uxSharedCss from '../../../packages/company-pack/src/client/ux/ux-shared.module.css'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const raw = dict[key]
    return params === undefined
      ? raw
      : raw.replace(/\{(\w+)\}/g, (_m, k: string) => String(params[k] ?? ''))
  }) as CompanyT

function makeBoardPending(overrides: Partial<BoardDecisionPendingInteraction> = {}): BoardDecisionPendingInteraction {
  return {
    kind: 'question',
    key: 'question:s-1:call-bd-1',
    questions: [
      {
        id: 'decision-1',
        header: 'Pricing Decision',
        question: 'Select the pricing path for Enterprise Renewal',
        detail: formatBoardDecisionDetail({
          topic: 'Enterprise Renewal Pricing',
          metrics: [
            { label: 'Gross Margin', actual: '26%', threshold: '34%', tone: 'danger' },
            { label: 'ACV', actual: '$180k', tone: 'ok' },
          ],
          stances: [
            { role: 'cfo', stance: 'oppose', label: 'oppose', summary: '4pp below gross margin redline.' },
            { role: 'vp-sales', stance: 'support', label: 'support', summary: 'Locks in flagship logo for 2 years.' },
            { role: 'coo', stance: 'caution', label: 'caution', summary: 'Acceptable if onboarding scope is capped.' },
          ],
          notes: 'Decision expires Friday.',
        }),
        options: [
          { label: 'Option A: Keep list price', description: 'Preserves 31% margin' },
          { label: 'Option B: Approve 8.5x discount', description: 'Closes deal this week' },
        ],
      },
    ],
    answer: vi.fn(async () => {}),
    takeTime: vi.fn(),
    engage: vi.fn(),
    ...overrides,
  }
}

describe('V6.5 Slice 3 Gate A · BoardDecisionCard & conversation.composer priority -1 routing', () => {
  it('严格鸭子类型：仅接管含 board-decision 元数据的 question；普通提问、plan-review 与审批 100% 返回 null 透传', () => {
    const boardPending = makeBoardPending()
    expect(matchBoardDecisionPending(boardPending)).toBe(boardPending)

    // Plain ask_user_question -> MUST return null (passthrough to upstream QuestionComposer)
    expect(matchBoardDecisionPending({
      kind: 'question',
      key: 'question:s-1:plain-1',
      questions: [{ id: 'q1', question: 'Pick a language', options: [{ label: 'TS' }] }],
      answer: vi.fn(),
    })).toBeNull()

    // Upstream plan-review -> MUST return null
    expect(matchBoardDecisionPending({
      kind: 'plan-review',
      key: 'question:s-1:plan-1',
      questions: boardPending.questions,
      answer: vi.fn(),
    })).toBeNull()

    // Approval -> MUST return null
    expect(matchBoardDecisionPending({
      kind: 'approval',
      key: 'approval:1',
      toolName: 'request_signoff',
      answer: vi.fn(),
    })).toBeNull()

    // Malformed questions[1] -> MUST return null (prevent stepping crash)
    expect(matchBoardDecisionPending({
      ...boardPending,
      questions: [...boardPending.questions, { id: 123, question: null }],
    })).toBeNull()

    // Real DSH tool-ask-user shape (NO detail field; board-decision embedded in question) -> MUST match
    const realLivePending = makeBoardPending({
      questions: [{
        id: 'live-1',
        header: 'Pricing',
        question: formatBoardDecisionQuestion('Approve the renewal quote?', {
          topic: 'Renewal Quote',
          metrics: [{ label: 'Margin', actual: '26%', threshold: '34%', tone: 'danger' }],
          stances: [{ role: 'cfo', stance: 'oppose', summary: 'Below floor.' }],
        }),
        options: [{ label: 'Keep' }, { label: 'Approve' }],
      }],
    })
    expect(matchBoardDecisionPending(realLivePending)).toBe(realLivePending)
  })

  it('在真 DSH SlotTestRuntime 中以 priority -1 注册并支持选型 + custom 附条件批示 + takeTime + 最小化保草稿 + 失败重试 + 英文零残中 + HMR 卸载', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      const sid = await rt.sessions.add({ id: 's-slot-bd' })
      const sessionRef = rt.sessions.retain(sid, { source: 'testView' })
      let chainPending: PendingQuestion | undefined
      const chainListeners = new Set<() => void>()
      const setChainPending = (next: PendingQuestion | undefined): void => {
        chainPending = next
        for (const fn of chainListeners) fn()
      }
      await rt.runtime.root.declare(
        { 'conversation.composer': { kind: 'chain', scope: 'session' } },
        ({ renderSlotChain, SessionProvider }) => {
          const [, bump] = useState(0)
          useEffect(() => {
            const onUpdate = (): void => { bump(v => v + 1) }
            chainListeners.add(onUpdate)
            return () => { chainListeners.delete(onUpdate) }
          }, [])
          return createElement(
            SessionProvider,
            {
              session: sessionRef,
              children: renderSlotChain(
                'conversation.composer',
                { sessionId: sid, session: undefined, pendingInteraction: chainPending },
                { fallback: createElement('div', { 'data-fallback-composer': '' }, 'upstream-fallback') },
              ),
            },
          )
        },
      )
      const attention = createAttentionRegistry()
      const handle = await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention })
      })

      const entries = rt.slotEntries('conversation.composer')
      const boardEntry = entries.find(e => e.options.id === BOARD_DECISION_COMPOSER_ID)
      expect(boardEntry).toBeDefined()
      expect(boardEntry?.options.priority).toBe(-1)
      expect(boardEntry?.select?.({ pendingInteraction: makeBoardPending() })).not.toBeNull()
      expect(boardEntry?.select?.({
        pendingInteraction: { kind: 'question', key: 'q:plain', questions: [{ id: 'q1', question: 'Plain?' }], answer: vi.fn() },
      })).toBeNull()
      expect(boardEntry?.select?.({
        pendingInteraction: { kind: 'plan-review', key: 'q:plan', questions: makeBoardPending().questions, answer: vi.fn() },
      })).toBeNull()

      const submitted: BoardDecisionAnswer[] = []
      const answer = vi.fn()
        .mockRejectedValueOnce(new Error('temporary disconnect'))
        .mockImplementationOnce(async (payload: BoardDecisionAnswer) => { submitted.push(payload) })
      const takeTime = vi.fn()
      const engage = vi.fn()
      const pending = makeBoardPending({ answer, takeTime, engage })

      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      const renderCard = async (dict: Record<CompanyKey, string>, currentPending = pending) => {
        await act(async () => {
          root.render(createElement(BoardDecisionCard, {
            sessionId: 's-1' as SessionId,
            pendingInteraction: currentPending,
            matched: currentPending,
            t: makeT(dict),
          } as ComponentProps<typeof BoardDecisionCard>))
        })
      }

      await renderCard(en)
      expect(host.querySelector('[data-company-board-decision]')).not.toBeNull()
      expect(host.querySelector('[data-board-decision-metrics]')?.textContent).toContain('26%')
      expect(host.querySelectorAll(`.${uxSharedCss['wk-decision-stance-card']}`).length).toBe(3)
      assertEnglishUiClean(host.textContent ?? '', 'BoardDecisionCard en')

      // Select Option B + type conditional directive -> triggers engage()
      const optionBtns = [...host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      await act(async () => { optionBtns[1]!.click() })
      expect(engage).toHaveBeenCalled()

      const customArea = host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(customArea, 'Cap onboarding at 2 weeks')
        customArea.dispatchEvent(new Event('input', { bubbles: true }))
      })

      // Take time pauses countdown
      const takeTimeBtn = host.querySelector('[data-board-decision-take-time]') as HTMLButtonElement
      await act(async () => { takeTimeBtn.click() })
      expect(takeTime).toHaveBeenCalledTimes(1)

      // Minimize -> compact strip, then expand -> unsent selection & custom directive MUST survive intact!
      const minBtn = host.querySelector('[data-board-decision-minimize]') as HTMLButtonElement
      await act(async () => { minBtn.click() })
      expect(host.querySelector('[data-board-decision-minimized="true"]')).not.toBeNull()
      expect(host.querySelector('[data-board-decision-mini-draft]')?.textContent).toContain('Option B')

      const expandBtn = host.querySelector('[data-board-decision-minimize]') as HTMLButtonElement
      await act(async () => { expandBtn.click() })
      expect(host.querySelector('[data-board-decision-minimized="false"]')).not.toBeNull()
      expect((host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement).value).toBe('Cap onboarding at 2 weeks')
      expect(host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)[1]?.getAttribute('data-selected')).toBe('true')

      // First submit fails -> shows alert and unlocks; second submit succeeds with exact native QuestionAnswer payload
      const submitBtn = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('temporary disconnect')
      expect(submitBtn.disabled).toBe(false)

      await act(async () => { submitBtn.click(); await Promise.resolve() })
      expect(submitted).toEqual([
        {
          answers: [
            {
              id: 'decision-1',
              selected: ['Option B: Approve 8.5x discount'],
              custom: 'Cap onboarding at 2 weeks',
            },
          ],
        },
      ])

      // Read-only settled review card renders recorded selection WITHOUT submit button AND WITH Close button (zero composer lockout!)
      const dismissReview = vi.fn(async () => {})
      const reviewPending = makeBoardPending({
        key: 'question:s-1:review-1',
        review: [{ id: 'decision-1', selected: ['Option A: Keep list price'], custom: 'Keep redline' }],
        dismiss: dismissReview,
        dismissal: 'hide',
      })
      await renderCard(zh, reviewPending)
      expect(host.querySelector('[data-board-decision-submit]')).toBeNull()
      expect((host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement).value).toBe('Keep redline')
      const closeBtn = host.querySelector('[data-board-decision-dismiss]') as HTMLButtonElement | null
      expect(closeBtn).not.toBeNull()
      await act(async () => { closeBtn!.click(); await Promise.resolve() })
      expect(dismissReview).toHaveBeenCalledTimes(1)

      // Continued timed question (channel: 'rpc') MUST call answer() then reset & call dismiss() so card never hangs
      const rpcAnswer = vi.fn(async () => {})
      const rpcDismiss = vi.fn(async () => {})
      const rpcPending = makeBoardPending({
        key: 'question:s-1:rpc-1',
        questions: [{
          id: 'decision-rpc',
          question: formatBoardDecisionQuestion('Choose renewal pricing path', {
            topic: 'Renewal Pricing',
            metrics: [{ label: 'Gross Margin', actual: '26%', threshold: '34%', tone: 'danger' }],
            stances: [{ role: 'cfo', stance: 'oppose', summary: 'Below margin floor.' }],
          }),
          options: [{ label: 'Keep list' }, { label: 'Approve 8.5x' }],
        }],
        answer: rpcAnswer,
        dismiss: rpcDismiss,
        dismissal: 'hide',
        snapshot: () => ({ channel: 'rpc', waitState: 'continued', countdown: undefined }),
      })
      await renderCard(en, rpcPending)
      // Raw JSON fence MUST NOT leak into visible prompt, and takeTime hides when not counting
      expect(host.querySelector(`.${boardDecisionCss['wk-decision-question']}`)?.textContent).toBe('Choose renewal pricing path')
      expect(host.querySelector(`.${boardDecisionCss['wk-decision-question']}`)?.textContent).not.toContain('board-decision')
      expect(host.querySelector('[data-board-decision-take-time]')).toBeNull()
      const rpcOpt = host.querySelector(`.${boardDecisionCss['wk-decision-option-btn']}`) as HTMLButtonElement
      await act(async () => { rpcOpt.click() })
      const rpcSubmit = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => { rpcSubmit.click(); await Promise.resolve(); await Promise.resolve() })
      expect(rpcAnswer).toHaveBeenCalledTimes(1)
      expect(rpcDismiss).toHaveBeenCalledTimes(1)
      expect(rpcSubmit.disabled).toBe(false)

      // Multi-question batch: question 2 without board-decision meta MUST NOT leak question 1's stances
      const multiPending = makeBoardPending({
        key: 'question:s-1:multi-1',
        questions: [
          makeBoardPending().questions[0]!,
          { id: 'decision-2', question: 'Confirm launch date?', options: [{ label: 'Next Monday' }] },
        ],
      })
      await renderCard(en, multiPending)
      expect(host.querySelectorAll(`.${uxSharedCss['wk-decision-stance-card']}`).length).toBe(3)
      const nextBtn = [...host.querySelectorAll('button')].find(b => b.textContent === en['boardDecision.nextQuestion']) as HTMLButtonElement
      await act(async () => { nextBtn.click() })
      expect(host.querySelectorAll(`.${uxSharedCss['wk-decision-stance-card']}`).length).toBe(0)
      expect(host.querySelector(`.${boardDecisionCss['wk-decision-question']}`)?.textContent).toBe('Confirm launch date?')

      act(() => { root.unmount() })
      host.remove()

      // Real SlotTestRuntime renderSlotChain with REAL vendor PendingQuestion instance:
      // proves 100% real-class wire compatibility, SlotRenderer chain election + locale kit.t wiring, and fallback passthrough
      let realPending: PendingQuestion | undefined
      try {
        realPending = new PendingQuestion(sid, [{
          id: 'decision-real',
          header: 'Pricing',
          question: formatBoardDecisionQuestion('Choose renewal pricing path', {
            topic: 'Renewal Pricing',
            metrics: [{ label: 'Gross Margin', actual: '26%', threshold: '34%', tone: 'danger' }],
            stances: [{ role: 'cfo', stance: 'oppose', summary: 'Below margin floor.' }],
          }),
          options: [{ label: 'Keep list' }, { label: 'Approve 8.5x' }],
        }])
        setChainPending(realPending)
        const rootView = rt.runtime.renderRoot()
        expect(rootView.container.querySelector('[data-company-board-decision]')).not.toBeNull()
        expect(rootView.container.querySelector(`.${boardDecisionCss['wk-decision-question']}`)?.textContent).toBe('Choose renewal pricing path')
        expect(rootView.container.querySelector(`.${boardDecisionCss['wk-decision-question']}`)?.textContent).not.toContain('board-decision')
        expect(rootView.container.querySelector('[data-fallback-composer]')).toBeNull()
        // Before attachWaterfall, timed countdown is absent -> takeTime hidden; once attachWaterfall arrives, subscribe re-renders
        // takeTime!
        expect(rootView.container.querySelector('[data-board-decision-take-time]')).toBeNull()
        await act(async () => {
          realPending!.attachWaterfall({
            deadline: Date.now() + 60_000,
            resolve: vi.fn(),
            reject: vi.fn(),
            delegate: vi.fn(),
          })
        })
        expect(rootView.container.querySelector('[data-board-decision-take-time]')).not.toBeNull()

        // Metadata-only question (no outer prose) MUST NOT leak raw JSON fence into .wk-decision-question
        const metaOnlyPending = new PendingQuestion(sid, [{
          id: 'decision-meta-only',
          question: formatBoardDecisionQuestion('', {
            topic: 'Metadata Only Topic',
            metrics: [{ label: 'Margin', actual: '26%', threshold: '34%', tone: 'danger' }],
            stances: [{ role: 'cfo', stance: 'oppose', summary: 'Below floor.' }],
          }),
          options: [{ label: 'Keep list' }],
        }])
        await act(async () => { setChainPending(metaOnlyPending) })
        expect(rootView.container.querySelector(`.${boardDecisionCss['wk-decision-question']}`)).toBeNull()
        expect(rootView.container.textContent).not.toContain('```board-decision')

        // Real PendingQuestion with channel === 'none' (no waterfall/rpc channel attached) MUST disable Submit
        const boardQuestionText = formatBoardDecisionQuestion('Choose renewal pricing path', {
          topic: 'Renewal Pricing',
          metrics: [{ label: 'Gross Margin', actual: '26%', threshold: '34%', tone: 'danger' }],
          stances: [{ role: 'cfo', stance: 'oppose', summary: 'Below margin floor.' }],
        })
        const closedPending = new PendingQuestion(sid, [{
          id: 'q-none',
          question: boardQuestionText,
          options: [{ label: 'Option A' }],
        }])
        await act(async () => { setChainPending(closedPending) })
        const optDisabled = rootView.container.querySelector(`.${boardDecisionCss['wk-decision-option-btn']}`) as HTMLButtonElement | null
        const submitDisabled = rootView.container.querySelector('[data-board-decision-submit]') as HTMLButtonElement | null
        expect(optDisabled?.disabled).toBe(true)
        expect(submitDisabled?.disabled).toBe(true)
        closedPending.close()

        // Mixed batch containing plan-review MUST pass through to upstream fallback
        const mixedPlanPending = new PendingQuestion(sid, [
          { id: 'q-bd', question: boardQuestionText, options: [{ label: 'A' }] },
          { id: 'q-pr', question: 'Review plan', intent: { kind: 'plan-review', approve: 'Approve' } },
        ])
        await act(async () => { setChainPending(mixedPlanPending) })
        expect(rootView.container.querySelector('[data-company-board-decision]')).toBeNull()
        expect(rootView.container.querySelector('[data-fallback-composer]')).not.toBeNull()
        mixedPlanPending.close()

        // Plain real PendingQuestion MUST pass through to fallback (BoardDecisionCard returns null from select)
        const plainPending = new PendingQuestion(sid, [{
          id: 'plain-1',
          question: 'Which deployment region?',
          options: [{ label: 'US' }, { label: 'EU' }],
        }])
        await act(async () => { setChainPending(plainPending) })
        expect(rootView.container.querySelector('[data-company-board-decision]')).toBeNull()
        expect(rootView.container.querySelector('[data-fallback-composer]')).not.toBeNull()
      } finally {
        realPending?.close()
        sessionRef.release()
      }

      // HMR dispose removes slot cleanly
      await handle.dispose()
      expect(rt.slotEntries('conversation.composer').find(e => e.options.id === BOARD_DECISION_COMPOSER_ID)).toBeUndefined()
    } finally {
      await rt.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-604 —— BoardDecisionCard 仅存 useState 不持久化草稿时，卸载重挂后 aria-pressed 与批示丢失红；按 matched.key 持久化并在提交清除后绿。
  it('BUG-604：BoardDecisionCard 选型与附条件批示跨卸载/重挂持久恢复，提交后清除，只读回看态不读写持久化草稿', async () => {
    window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    const boardQuestionText = formatBoardDecisionQuestion('请拍板定价方案。', {
      topic: '定价路线',
      metrics: [{ label: '毛利', actual: '28%', threshold: '35%', tone: 'danger' }],
      stances: [{ role: 'cfo', stance: 'oppose', summary: '低于毛利底线' }],
    })
    const callId = 'call-persist-604' as NonNullable<ConstructorParameters<typeof PendingQuestion>[2]>
    const rt = await createCompanySlotRuntime('zh')
    const sid = await rt.sessions.add({ id: 's-persist-604' })
    const ref = rt.sessions.retain(sid, { source: 'testView' })
    let currentPending: PendingQuestion | undefined
    const listeners = new Set<() => void>()
    const setPending = (next: PendingQuestion | undefined): void => {
      currentPending = next
      for (const fn of listeners) fn()
    }
    const makeLivePending = () => {
      const submitted: unknown[] = []
      const pending = new PendingQuestion(sid, [{
        id: 'q1',
        header: '定价路线',
        question: boardQuestionText,
        options: [
          { label: '方案 A · 企业年付', description: '高毛利' },
          { label: '方案 B · 按量计费', description: '低门槛' },
        ],
      }], callId)
      pending.attachWaterfall({
        deadline: Date.now() + 60_000,
        resolve: (ans) => {
          submitted.push(ans)
          pending.close()
        },
        reject: vi.fn(),
        delegate: vi.fn(),
      })
      return { pending, submitted }
    }

    let p1: ReturnType<typeof makeLivePending> | undefined
    let p2: ReturnType<typeof makeLivePending> | undefined
    let p3: ReturnType<typeof makeLivePending> | undefined
    let pReview: PendingQuestion | undefined
    try {
      await rt.runtime.root.declare(
        { 'conversation.composer': { kind: 'chain', scope: 'session' } },
        ({ renderSlotChain, SessionProvider }) => {
          const [, bump] = useState(0)
          useEffect(() => {
            const onUpdate = (): void => { bump(v => v + 1) }
            listeners.add(onUpdate)
            return () => { listeners.delete(onUpdate) }
          }, [])
          return createElement(
            SessionProvider,
            {
              session: ref,
              children: renderSlotChain('conversation.composer', {
                sessionId: sid,
                session: rt.sessions.binding(sid)!.session.getSnapshot(),
                pendingInteraction: currentPending,
              }, { fallback: createElement('div', { 'data-fallback': '1' }) }),
            },
          )
        },
      )
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry() })
      })

      p1 = makeLivePending()
      setPending(p1.pending)
      const view = rt.runtime.renderRoot()
      const optBtns = [...view.container.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(optBtns.length).toBe(2)
      await act(async () => { optBtns[1]!.click() })
      const input = view.container.querySelector('input[type="text"], textarea') as HTMLInputElement | HTMLTextAreaElement | null
      expect(input).not.toBeNull()
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      await act(async () => {
        Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, '毛利不低于 35% 才放行')
        input!.dispatchEvent(new Event('input', { bubbles: true }))
        input!.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(window.localStorage.getItem('dsh.company.board-decision.drafts.v1')).toContain('毛利不低于 35% 才放行')

      // 模拟切会话 / 进 HQ：卸载 BoardDecisionCard
      await act(async () => { setPending(undefined) })
      expect(view.container.querySelector('[data-company-board-decision]')).toBeNull()
      p1.pending.close()

      // 只读回看态（review）绝不读取或覆盖持久化草稿
      pReview = new PendingQuestion(sid, p1.pending.questions, callId, undefined, [{ id: 'q1', selected: ['方案 A · 企业年付'] }])
      await act(async () => { setPending(pReview) })
      const reviewBtns = [...view.container.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(reviewBtns[0]?.getAttribute('aria-pressed')).toBe('true')
      expect(reviewBtns[1]?.getAttribute('aria-pressed')).toBe('false')
      await act(async () => { setPending(undefined) })

      // 切回活体决策卡（同 callId 生成同 matched.key）：选型与附条件批示完整恢复
      p2 = makeLivePending()
      await act(async () => { setPending(p2!.pending) })
      const restoredBtns = [...view.container.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(restoredBtns[1]?.getAttribute('aria-pressed')).toBe('true')
      const restoredInput = view.container.querySelector('input[type="text"], textarea') as HTMLInputElement | HTMLTextAreaElement | null
      expect(restoredInput?.value).toBe('毛利不低于 35% 才放行')

      // 提交后清除持久化草稿
      const submitBtn = view.container.querySelector('[data-board-decision-submit]') as HTMLButtonElement | null
      expect(submitBtn?.disabled).toBe(false)
      await act(async () => { submitBtn!.click() })
      await Promise.resolve()
      expect(p2.submitted).toHaveLength(1)
      expect(window.localStorage.getItem('dsh.company.board-decision.drafts.v1')).toBeNull()
      await act(async () => { setPending(undefined) })
      p2.pending.close()

      // 再次挂载同 callId 时草稿已清空
      p3 = makeLivePending()
      await act(async () => { setPending(p3!.pending) })
      const afterSubmitBtns = [...view.container.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(afterSubmitBtns[1]?.getAttribute('aria-pressed')).toBe('false')
    } finally {
      p1?.pending.close()
      p2?.pending.close()
      p3?.pending.close()
      pReview?.close()
      ref.release()
      await rt.dispose()
      window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    }
  })

  // 负例留证 2026-12-07：BUG-625 —— BoardDecisionCard 挂载无条件 holdFocus 冻结倒计时、waterfall 早清草稿、dismissal=hide 允许提交中关闭且多题批缺进度提示红；
  // 改为真聚焦才 holdFocus、closed 才清草稿、提交中禁闭并显示进度后绿。BUG-625
  it('BUG-625：按真聚焦持放倒计时、waterfall 转 continued 保留草稿、提交中禁隐且多题显进度', async () => {
    window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    const listeners = new Set<() => void>()
    let currentSnap: {
      channel: 'waterfall' | 'rpc' | 'none'
      state: 'asking' | 'continued'
      waitState: 'counting' | 'focused' | 'waiting'
      closed: boolean
      countdown?: { remainingMs: number }
    } = {
      channel: 'waterfall',
      state: 'asking',
      waitState: 'counting',
      closed: false,
      countdown: { remainingMs: 118_000 },
    }
    const holdFocus = vi.fn(() => {
      currentSnap = { ...currentSnap, waitState: 'focused' }
      for (const fn of listeners) fn()
    })
    const releaseFocus = vi.fn(() => {
      currentSnap = { ...currentSnap, waitState: 'counting' }
      for (const fn of listeners) fn()
    })
    let resolveAnswer!: () => void
    const answer = vi.fn(async () => new Promise<void>((r) => { resolveAnswer = r }))
    const dismiss = vi.fn(async () => {})
    const pending: BoardDecisionPendingInteraction = {
      kind: 'question',
      key: 'question:s-bd:call-625',
      questions: [
        {
          id: 'q-1',
          header: 'Q1 Pricing',
          question: 'Pick pricing option',
          options: [{ label: 'Plan A' }, { label: 'Plan B' }],
        },
        {
          id: 'q-2',
          header: 'Q2 Rollout',
          question: 'Pick rollout phase',
          options: [{ label: 'Phase 1' }, { label: 'Phase 2' }],
        },
      ],
      dismissal: 'hide',
      answer,
      dismiss,
      holdFocus,
      releaseFocus,
      subscribe: (fn) => {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
      snapshot: () => currentSnap,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(BoardDecisionCard, { matched: pending, t: makeT(zh) } as ComponentProps<typeof BoardDecisionCard>))
      })
      // 1) Mounting without focus MUST NOT call holdFocus()
      expect(holdFocus).not.toHaveBeenCalled()
      expect(host.querySelector('[data-board-decision-countdown]')?.textContent).toBe('118s')

      // Focusing inside card triggers holdFocus() and displays paused countdown tag
      const textarea = host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement
      await act(async () => {
        textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }))
        textarea.dispatchEvent(new FocusEvent('focus', { bubbles: true }))
      })
      expect(holdFocus).toHaveBeenCalled()
      expect(host.textContent).toContain(zh['boardDecision.pausedTag'])

      // Minimizing releases focus instead of starting background countdown only on minimize
      const minBtn = host.querySelector('[data-board-decision-minimize]') as HTMLButtonElement
      await act(async () => { minBtn.click() })
      expect(releaseFocus).toHaveBeenCalled()
      const expBtn = host.querySelector('[data-board-decision-minimize]') as HTMLButtonElement
      await act(async () => { expBtn.click() })

      // 2) Answer only Q1 -> shows batch progress (1/2) & explicit unanswered hint while submit disabled
      const planABtn = host.querySelector(`.${boardDecisionCss['wk-decision-option-btn']}`) as HTMLButtonElement
      await act(async () => { planABtn.click() })
      expect(host.querySelector('[data-board-decision-progress]')?.textContent).toContain('1/2')
      expect(host.textContent).toContain(zh['boardDecision.unansweredHint'])
      expect((host.querySelector('[data-board-decision-submit]') as HTMLButtonElement).disabled).toBe(true)

      // Move to Q2 and answer it
      const nextBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(zh['boardDecision.nextQuestion']))!
      await act(async () => { nextBtn.click() })
      const phase1Btn = host.querySelector(`.${boardDecisionCss['wk-decision-option-btn']}`) as HTMLButtonElement
      await act(async () => { phase1Btn.click() })

      // 3) Submit via waterfall -> dismiss button MUST be disabled during in-flight submit under dismissal='hide'
      const submitBtn = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => {
        submitBtn.click()
        await Promise.resolve()
      })
      const dismissBtn = host.querySelector('[data-board-decision-dismiss]') as HTMLButtonElement
      expect(dismissBtn.disabled).toBe(true)
      await act(async () => { dismissBtn.click() })
      expect(dismiss).not.toHaveBeenCalled()

      // Finish answer, then waterfall flips to continued -> localStorage draft MUST remain preserved!
      await act(async () => {
        resolveAnswer()
        await Promise.resolve()
      })
      await act(async () => {
        currentSnap = { ...currentSnap, channel: 'rpc', state: 'continued', waitState: 'counting' }
        for (const fn of listeners) fn()
      })
      expect(window.localStorage.getItem('dsh.company.board-decision.drafts.v1')).toContain('Plan A')
      expect(host.textContent).toContain(zh['boardDecision.continuedTag'])

      // Only once closed===true settles should draft clear
      await act(async () => {
        currentSnap = { ...currentSnap, closed: true }
        for (const fn of listeners) fn()
      })
      expect(window.localStorage.getItem('dsh.company.board-decision.drafts.v1')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    }
  })

  it('matchBoardDecisionPending 拒绝非对象、空 questions、含 plan-review 或缺 board metadata 的问询', () => {
    expect(matchBoardDecisionPending(null)).toBeNull()
    expect(matchBoardDecisionPending({ kind: 'approval', key: 'k', answer: () => {}, questions: [] })).toBeNull()
    expect(matchBoardDecisionPending({ kind: 'question', key: '', answer: () => {}, questions: [] })).toBeNull()
    expect(matchBoardDecisionPending({ kind: 'question', key: 'k', answer: 'nope', questions: [] })).toBeNull()
    expect(matchBoardDecisionPending({ kind: 'question', key: 'k', answer: () => {}, questions: [] })).toBeNull()
    expect(matchBoardDecisionPending({
      kind: 'question',
      key: 'k',
      answer: () => {},
      questions: [{ id: 'q1', question: 'Review plan', intent: { kind: 'plan-review' } }],
    })).toBeNull()
    expect(matchBoardDecisionPending({
      kind: 'question',
      key: 'k',
      answer: () => {},
      questions: [{ id: 'q1', question: 'Plain question' }],
    })).toBeNull()
  })
})

// 负例留证 2026-12-27：BoardDecisionCard 不预选 (Recommended)、提交带后缀、回看按 raw label 比不中，BUG-1201 用例红；对齐 vendor 三件套后绿。BUG-1201
// 负例留证 2026-12-27：多题批只能全答才 submit、没有 skip 路，BUG-1202 用例红；加 skipped 态 + 跳过控件后绿。BUG-1202
describe('BUG-1201 / BUG-1202：推荐选项契约与跳过路径', () => {
  it('BUG-1201：推荐项预选；提交 payload 剥掉（推荐）后缀；回看无后缀 selected 能高亮原 option', async () => {
    const submitted: BoardDecisionAnswer[] = []
    const pending = makeBoardPending({
      key: 'question:s-bd:call-1201',
      questions: [{
        id: 'decision-1',
        header: 'Pricing',
        question: 'Pick one',
        options: [
          { label: 'Approve 8.5x discount（推荐）' },
          { label: 'Keep list price' },
        ],
      }],
      answer: vi.fn(async (payload: BoardDecisionAnswer) => { submitted.push(payload) }),
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(BoardDecisionCard, { matched: pending, t: makeT(zh) } as ComponentProps<typeof BoardDecisionCard>))
      })
      const optionBtns = [...host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(optionBtns.map(btn => btn.getAttribute('aria-pressed'))).toEqual(['true', 'false'])

      const submitBtn = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => { submitBtn.click(); await Promise.resolve() })
      expect(submitted).toEqual([{ answers: [{ id: 'decision-1', selected: ['Approve 8.5x discount'] }] }])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }

    // 回看：recorded selected 无后缀 → 高亮原 option
    const reviewHost = document.createElement('div')
    document.body.append(reviewHost)
    const reviewRoot = createRoot(reviewHost)
    try {
      const reviewPending = makeBoardPending({
        key: 'question:s-bd:call-1201-review',
        questions: [{
          id: 'decision-1',
          header: 'Pricing',
          question: 'Pick one',
          options: [
            { label: 'Approve 8.5x discount（推荐）' },
            { label: 'Keep list price' },
          ],
        }],
        review: [{ id: 'decision-1', selected: ['Approve 8.5x discount'] }],
      })
      await act(async () => {
        reviewRoot.render(createElement(BoardDecisionCard, {
          matched: reviewPending,
          t: makeT(zh),
        } as ComponentProps<typeof BoardDecisionCard>))
      })
      const reviewBtns = [...reviewHost.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      expect(reviewBtns.map(btn => btn.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    } finally {
      await act(async () => { reviewRoot.unmount() })
      reviewHost.remove()
    }
  })

  it('BUG-1202：两题批只答一题时可跳过另一题，submit 可用且跳过项 payload 为 selected: [] 无 custom', async () => {
    const submitted: BoardDecisionAnswer[] = []
    const pending = makeBoardPending({
      key: 'question:s-bd:call-1202',
      questions: [
        { id: 'q-1', header: 'Q1', question: 'Pick pricing', options: [{ label: 'Plan A' }, { label: 'Plan B' }] },
        { id: 'q-2', header: 'Q2', question: 'Pick rollout', options: [{ label: 'Phase 1' }, { label: 'Phase 2' }] },
      ],
      answer: vi.fn(async (payload: BoardDecisionAnswer) => { submitted.push(payload) }),
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(BoardDecisionCard, { matched: pending, t: makeT(zh) } as ComponentProps<typeof BoardDecisionCard>))
      })
      const skipBtn = host.querySelector('[data-board-decision-skip]') as HTMLButtonElement
      expect(skipBtn).not.toBeNull()
      await act(async () => { skipBtn.click() })
      expect((host.querySelector('[data-board-decision-submit]') as HTMLButtonElement).disabled).toBe(true)

      const optionBtn = host.querySelector(`.${boardDecisionCss['wk-decision-option-btn']}`) as HTMLButtonElement
      await act(async () => { optionBtn.click() })
      const submitBtn = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      expect(submitBtn.disabled).toBe(false)
      await act(async () => { submitBtn.click(); await Promise.resolve() })
      expect(submitted).toEqual([{
        answers: [
          { id: 'q-1', selected: [] },
          { id: 'q-2', selected: ['Phase 1'] },
        ],
      }])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    }
  })
})

// B4 回归组：只读回看 skipped 标记 + 提交反馈随编辑清除。
// 负例留证 2026-12-27：review 展开态对被跳过的题无「已跳过本题」标记，BUG-1237 用例红；补 review.skipped 文案后绿。BUG-1237
// 负例留证 2026-12-27：updateCurrentDraft 不清 submission → 编辑后「请先答完」/失败提示仍挂着，BUG-1238 用例红；编辑清后绿。BUG-1238
describe('B4 · BoardDecisionCard 回看与反馈状态', () => {
  async function mountCard(pending: BoardDecisionPendingInteraction): Promise<{
    host: HTMLDivElement
    root: ReturnType<typeof createRoot>
  }> {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(BoardDecisionCard, {
        sessionId: 's-1' as SessionId,
        pendingInteraction: pending,
        matched: pending,
        t: makeT(zh),
      } as ComponentProps<typeof BoardDecisionCard>))
      await Promise.resolve()
    })
    return { host, root }
  }

  it('BUG-1237：只读回看里被跳过的题带「已跳过本题」标记', async () => {
    const reviewPending = makeBoardPending({
      key: 'question:s-1:review-skip-b4',
      review: [{ id: 'decision-1', selected: [], custom: '' }],
    })
    const { host, root } = await mountCard(reviewPending)
    try {
      const mark = host.querySelector('[data-board-decision-skipped]')
      expect(mark?.textContent).toContain(zh['boardDecision.skipped'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1238：未答完提示随答题清除；提交失败后编辑答案清掉 error', async () => {
    const answer = vi.fn().mockRejectedValueOnce(new Error('temporary disconnect'))
    const base = makeBoardPending({ key: 'question:s-1:live-b4', answer })
    const pending = makeBoardPending({
      key: 'question:s-1:live-b4',
      answer,
      questions: [
        base.questions[0]!,
        { id: 'decision-2', question: 'Confirm launch date?', options: [{ label: 'Next Monday' }, { label: 'Next Friday' }] },
      ],
    })
    const { host, root } = await mountCard(pending)
    try {
      const custom = host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement
      await act(async () => {
        custom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))
        await Promise.resolve()
      })
      expect(host.querySelector('[data-board-decision-unanswered-hint]')).not.toBeNull()

      const optionBtns = [...host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      await act(async () => { optionBtns[0]?.click() })
      const next = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['boardDecision.nextQuestion'])
      expect(next).toBeDefined()
      await act(async () => { next?.click() })
      const secondOptions = [...host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      await act(async () => { secondOptions[0]?.click() })
      expect(host.querySelector('[data-board-decision-unanswered-hint]')).toBeNull()

      const submit = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('temporary disconnect')
      await act(async () => { secondOptions[1]?.click() })
      expect(host.querySelector('[role="alert"]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('Wave 3 UI-26: non-waterfall answer/dismiss unlocks submitting immediately instead of hanging', async () => {
    window.localStorage.removeItem('dsh.company.board-decision.drafts.v1')
    const base = makeBoardPending()
    const answer = vi.fn(async () => {})
    const dismiss = vi.fn(async () => {})
    const pending = makeBoardPending({
      key: 'board:non-waterfall-unlock',
      answer,
      dismiss,
      dismissal: 'cancel',
      snapshot: () => ({ closed: false }),
      questions: base.questions,
    })
    const { host, root } = await mountCard(pending)
    try {
      const optionBtns = [...host.querySelectorAll(`.${boardDecisionCss['wk-decision-option-btn']}`)] as HTMLButtonElement[]
      await act(async () => { optionBtns[0]?.click() })
      const submitBtn = host.querySelector('[data-board-decision-submit]') as HTMLButtonElement
      await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(answer).toHaveBeenCalledTimes(1)
      expect(submitBtn.disabled).toBe(false)

      const dismissBtn = host.querySelector('[data-board-decision-dismiss]') as HTMLButtonElement
      await act(async () => { dismissBtn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(dismiss).toHaveBeenCalledTimes(1)
      expect(dismissBtn.disabled).toBe(false)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
