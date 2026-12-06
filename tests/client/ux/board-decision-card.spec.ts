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
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/wiring/attention-registry.ts'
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
      expect(host.querySelectorAll('.wk-decision-stance-card').length).toBe(3)
      assertEnglishUiClean(host.textContent ?? '', 'BoardDecisionCard en')

      // Select Option B + type conditional directive -> triggers engage()
      const optionBtns = [...host.querySelectorAll('.wk-decision-option-btn')] as HTMLButtonElement[]
      await act(async () => { optionBtns[1]!.click() })
      expect(engage).toHaveBeenCalled()

      const customArea = host.querySelector('[data-board-decision-custom]') as HTMLTextAreaElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
        setter?.call(customArea, 'Cap onboarding at 2 weeks')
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
      expect(host.querySelectorAll('.wk-decision-option-btn')[1]?.getAttribute('data-selected')).toBe('true')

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
      expect(host.querySelector('.wk-decision-question')?.textContent).toBe('Choose renewal pricing path')
      expect(host.querySelector('.wk-decision-question')?.textContent).not.toContain('board-decision')
      expect(host.querySelector('[data-board-decision-take-time]')).toBeNull()
      const rpcOpt = host.querySelector('.wk-decision-option-btn') as HTMLButtonElement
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
      expect(host.querySelectorAll('.wk-decision-stance-card').length).toBe(3)
      const nextBtn = [...host.querySelectorAll('button')].find(b => b.textContent === en['boardDecision.nextQuestion']) as HTMLButtonElement
      await act(async () => { nextBtn.click() })
      expect(host.querySelectorAll('.wk-decision-stance-card').length).toBe(0)
      expect(host.querySelector('.wk-decision-question')?.textContent).toBe('Confirm launch date?')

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
        expect(rootView.container.querySelector('.wk-decision-question')?.textContent).toBe('Choose renewal pricing path')
        expect(rootView.container.querySelector('.wk-decision-question')?.textContent).not.toContain('board-decision')
        expect(rootView.container.querySelector('[data-fallback-composer]')).toBeNull()
        // Before attachWaterfall, timed countdown is absent -> takeTime hidden; once attachWaterfall arrives, subscribe re-renders takeTime!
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
        expect(rootView.container.querySelector('.wk-decision-question')).toBeNull()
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
        const optDisabled = rootView.container.querySelector('.wk-decision-option-btn') as HTMLButtonElement | null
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
})
