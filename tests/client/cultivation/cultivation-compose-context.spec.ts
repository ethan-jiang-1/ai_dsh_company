// 负例留证 2026-11-27：去掉 CultivationCompose 触发 ref 恢复焦点 ⇒ 背景选择器按 Escape 取消后焦点跌回 document.body（BUG-396）；还原后绿。BUG-396
// 负例留证 2026-11-27：CultivationCompose / CultivationInbox 直接存翻译字符串与裸 role ⇒ 热切 en 滞留中文且背景卡露裸 vp_eng（BUG-397）；还原后绿。BUG-397
// @vitest-environment happy-dom
/**
 * 创作面可选背景的 keyless 交互判据（D1=A / D2=A）：
 * 默认带本次最近一轮、移除后正文必填、手选成品进 token、teammate 明说、预览失败可继续手写。
 * 真浏览器渲染归 client-load-smoke / browser-visual probe；本档只断言 DOM 与发出的命令线。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { CultivationCompose } from '../../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx'
import cultivationCss from '../../../packages/company-pack/src/client/cultivation/cultivation.module.css'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { cultivationCopyFor, type ActionOutcome, type CultivationActions } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { decodeContextToken } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { createComposeIntentStore } from '../../../packages/company-pack/src/client/contract/compose-intent-store.ts'
import type {
  ContextSessionRow,
  CultivationContextSources,
} from '../../../packages/company-pack/src/client/contract/cultivation-context-data.ts'

const CULTIVATION_COPY = cultivationCopyFor('zh')
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mounted: { root: Root; container: HTMLElement }[] = []
afterEach(() => {
  for (const entry of mounted.splice(0)) {
    act(() => { entry.root.unmount() })
    entry.container.remove()
  }
})

const currentRow: ContextSessionRow = {
  sessionId: 'session-1',
  title: '收口检查',
  role: 'ceo',
  member: false,
  at: 1,
  current: true,
  ref: { kind: 'session', ref: 'session-1', label: '收口检查', role: 'ceo' },
}

function stubSources(over: Partial<CultivationContextSources> = {}): CultivationContextSources {
  return {
    listSessions: () => ({ ok: true, value: [currentRow] }),
    listDeliverables: async () => ({
      ok: true,
      value: [{ slug: 'budget-review', result: 'accepted', kickoff: '2026-10-22', path: 'deliverables/budget-review/final.md', summary: '结论：先列假设。' }],
    }),
    readPreview: async () => ({ ok: true, turn: { turn: 1, text: '用户：收口前把未决项列一下\n分身：已收口' } }),
    ...over,
  }
}

function stubActions(answer: ActionOutcome = { ok: true, text: '已提交培养记录 20261023-140200-abcd（纠正，待你采纳）。培养页可查收件箱。' }): { actions: CultivationActions; lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    actions: { run: async (line) => { lines.push(line); return answer } },
  }
}

function mount(props: Record<string, unknown>): HTMLElement {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  act(() => {
    root.render(createElement(CultivationCompose, {
      viewerRole: 'ceo',
      actions: stubActions().actions,
      ...props,
    }))
  })
  mounted.push({ root, container })
  return container
}

const button = (container: HTMLElement, label: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll('button')].find(node => (node.textContent ?? '').trim() === label)
  if (found === undefined) throw new Error(`找不到按钮：${label}（现有：${[...container.querySelectorAll('button')].map(node => node.textContent).join(' | ')}）`)
  return found
}

const buttonContaining = (container: HTMLElement, label: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll('button')].find(node => (node.textContent ?? '').includes(label))
  if (found === undefined) throw new Error(`找不到含「${label}」的按钮`)
  return found
}

const click = async (target: HTMLElement): Promise<void> => {
  await act(async () => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

const openCorrection = async (container: HTMLElement): Promise<void> => {
  // 2026-10-30 工作优先切片：单表单，没有纠正/建议二选一了。
  await click(button(container, CULTIVATION_COPY.composeOpen))
}

const flush = async (): Promise<void> => {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

const type = async (input: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> => {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('可选背景：默认值 / 移除 / 手选 / 明说', () => {
  it('背景含密钥样式 ⇒ 在写入前明示警告', async () => {
    const { actions } = stubActions()
    const syntheticSk = ['sk-', 'abcdefghijklmnop1234'].join('')
    const sources = stubSources({ readPreview: async () => ({ ok: true, turn: { turn: 1, text: `api_key = ${syntheticSk}` } }) })
    const container = mount({ actions, sources, currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    expect(container.textContent).toContain(CULTIVATION_COPY.contextSecretWarning)
  })

  it('correct 默认带本次最近一轮；正文可空；命令线带 --context=', async () => {
    const { actions, lines } = stubActions()
    const container = mount({ actions, sources: stubSources(), currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    expect(container.textContent).toContain('收口检查')
    expect(container.textContent).toContain('用户：收口前把未决项列一下')
    expect(container.textContent).toContain(CULTIVATION_COPY.bodyOptionalHint)
    await type(container.querySelector('input') as HTMLInputElement, '收口前逐项列出未决项')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^\/cultivation correct --context=\S+ 收口前逐项列出未决项 :: $/)
    const token = /--context=(\S+)/.exec(lines[0] ?? '')?.[1]
    expect(token).toBeDefined()
    expect(decodeContextToken(token!)).toMatchObject({ ok: true, command: { mode: 'correct', items: [{ kind: 'session', ref: 'session-1' }] } })
  })

  // 负例留证 2026-12-05：BUG-562 —— cardFromSession 只把 turn 放卡片、不进 ref ⇒ 提交 token 丢 turn，Host 落最后一轮；本用例红；turn 写入 ref 后绿。
  it('BUG-562：预览第 N 轮时提交的 --context 携带同一 turn', async () => {
    const { actions, lines } = stubActions()
    const container = mount({ actions, sources: stubSources(), currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    await type(container.querySelector('input') as HTMLInputElement, '收口前逐项列出未决项')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    const token = /--context=(\S+)/.exec(lines[0] ?? '')?.[1]
    expect(token).toBeDefined()
    expect(decodeContextToken(token!)).toMatchObject({
      ok: true,
      command: { items: [{ kind: 'session', ref: 'session-1', turn: 1 }] },
    })
  })

  it('移除背景 → 正文必填；提交被拦且不发命令', async () => {
    const { actions, lines } = stubActions()
    const container = mount({ actions, sources: stubSources(), currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.contextRemove))
    await type(container.querySelector('input') as HTMLInputElement, '收口前逐项列出未决项')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(lines).toHaveLength(0)
    expect(container.textContent).toContain(CULTIVATION_COPY.problemBodyEmpty)
  })

  it('手选成品 → 卡片显示结果，命令 token 带 deliverable ref', async () => {
    const { actions, lines } = stubActions()
    const container = mount({ actions, sources: stubSources(), currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.contextChange))
    await flush()
    await click(buttonContaining(container, 'budget-review'))
    await type(container.querySelector('input') as HTMLInputElement, '结论先列假设')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(lines[0]).toContain('--context=')
    const token = /--context=(\S+)/.exec(lines[0] ?? '')?.[1]
    expect(decodeContextToken(token!)).toMatchObject({ ok: true, command: { items: [{ kind: 'deliverable', ref: 'deliverables/budget-review/final.md' }] } })
  })

  it('委派子会话显示明说（按当前子会话角色记账）', () => {
    const container = mount({ sources: stubSources(), currentSessionId: 'session-1', teammate: true })
    expect(container.textContent).toContain(CULTIVATION_COPY.teammateBanner)
  })

  it('默认预览失败 = 静默不附带；仍可手写（正文必填）', async () => {
    const { actions, lines } = stubActions()
    const container = mount({
      actions,
      sources: stubSources({ readPreview: async () => ({ ok: false, problem: '读不到' }) }),
      currentSessionId: 'session-1',
    })
    await openCorrection(container)
    await flush()
    expect(container.textContent).not.toContain('读不到')
    await type(container.querySelector('input') as HTMLInputElement, '收口前逐项列出未决项')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(lines).toHaveLength(0)
    expect(container.textContent).toContain(CULTIVATION_COPY.problemBodyEmpty)
  })

  it('手动选择会话预览失败时显式报原因（不静默吞错）', async () => {
    let calls = 0
    const container = mount({
      sources: stubSources({
        readPreview: async () => {
          calls += 1
          return calls === 1 ? { ok: true, turn: { turn: 1, text: '首轮摘要' } } : { ok: false, problem: '手动预览不可用' }
        },
      }),
      currentSessionId: 'session-1',
    })
    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.contextChange))
    await flush()
    await click(buttonContaining(container, '收口检查'))
    await flush()
    expect(container.textContent).toContain('手动预览不可用')
  })

  // 负例留证 2026-12-23：BUG-1103 —— pickSession 漏 try/catch/finally 致 readPreview reject 时产生未捕获拒绝并锁死状态。
  it('BUG-1103：readPreview reject 时无未捕获拒绝且退出 loading 并显示错误', async () => {
    const container = mount({
      sources: stubSources({
        readPreview: async () => { throw new Error('preview boom') },
      }),
      currentSessionId: 'session-1',
    })
    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.contextAdd))
    await flush()
    await click(buttonContaining(container, '收口检查'))
    await flush()
    expect(container.textContent).toContain('preview boom')
    expect(container.textContent).not.toContain(CULTIVATION_COPY.contextLoading)
  })
})

// 负例留证 2026-11-23：去掉 CultivationBoard 上 CultivationCompose 的 key ⇒ 本用例红（切换视角后仍显示「这是给 CEO 的建议」）。BUG-350
describe('跨会话/视角切换的表单隔离（BUG-350）', () => {
  it('同一挂载切换 viewerRole ⇒ 表单重建，不把自我纠正翻成跨角色建议', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const base = {
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      journalRows: [],
      records: [],
      feedback: null,
      feedbackReachable: false,
      actions: stubActions().actions,
      currentSessionId: 'session-1',
    }
    act(() => { root.render(createElement(CultivationBoard, base)) })
    mounted.push({ root, container })

    await openCorrection(container)
    expect(container.textContent).toContain(CULTIVATION_COPY.selfNote('CEO'))

    act(() => { root.render(createElement(CultivationBoard, { ...base, viewerRole: 'vp-eng', viewerLabel: 'VP-Eng' })) })
    expect(container.textContent).not.toContain('这是给 CEO 的建议')
    expect(container.textContent).toContain(CULTIVATION_COPY.composeOpen)
  })

  it('BUG-396：背景选择器按 Escape 取消后将焦点归还触发按钮', async () => {
    const container = mount({ sources: stubSources(), currentSessionId: 'session-1' })
    await openCorrection(container)
    await flush()
    const changeBtn = button(container, CULTIVATION_COPY.contextChange)
    changeBtn.focus()
    await click(changeBtn)
    await flush()

    const pickerHost = container.querySelector(`[role="group"][aria-label="${CULTIVATION_COPY.contextPickTitle}"]`) as HTMLElement | null
    expect(pickerHost).not.toBeNull()
    const pickerInput = pickerHost!.querySelector('input')
    expect(pickerInput).not.toBeNull()
    pickerInput!.focus()
    expect(document.activeElement).toBe(pickerInput)
    await act(async () => {
      pickerInput!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush()
    const restoredBtn = button(container, CULTIVATION_COPY.contextChange)
    expect(document.activeElement).toBe(restoredBtn)
  })

  it('BUG-397：创作校验报错在热切 en 后即时重译且背景角色经过 roleLabel 映射', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const sourcesWithEng = stubSources({
      listSessions: () => ({
        ok: true,
        value: [{
          ...currentRow,
          ref: { kind: 'session', ref: 'session-1', label: '工程复盘', role: 'vp_eng' },
          title: '工程复盘',
          role: 'vp_eng',
        }],
      }),
    })
    const base = {
      language: 'zh' as const,
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      roleLabel: (r: string) => (r === 'vp_eng' ? 'VP-Eng' : r.toUpperCase()),
      journalRows: [],
      records: [{
        id: 'r-eng',
        kind: 'suggestion' as const,
        targetRole: 'ceo',
        proposerRole: 'vp_eng',
        proposerKind: 'agent' as const,
        source: 'session-1',
        expectation: 'Check interfaces',
        status: 'open' as const,
        title: 'Title',
        body: 'Body',
        contexts: [{
          kind: 'session' as const,
          ref: 'session-1',
          title: '工程复盘',
          role: 'vp_eng',
          excerpt: 'excerpt text',
        }],
      }],
      feedback: null,
      feedbackReachable: false,
      actions: stubActions().actions,
      contextSources: sourcesWithEng,
      currentSessionId: 'session-1',
    }
    act(() => { root.render(createElement(CultivationBoard, base)) })
    mounted.push({ root, container })

    expect(container.textContent).toContain('工程复盘')
    expect(container.textContent).toContain('VP-Eng')
    expect(container.textContent).not.toContain('vp_eng')

    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.submit))
    expect(container.textContent).toContain('先写一句「期望它怎么做」。')

    act(() => { root.render(createElement(CultivationBoard, { ...base, language: 'en' as const })) })
    expect(container.textContent).toContain('Write one sentence: what should it do.')
    expect(container.textContent).not.toContain('先写一句「期望它怎么做」。')
  })

  it('覆盖背景展开/收起切换、预览失败后重试打开选择器及超大 token 提交拦截', async () => {
    const oversizedRow = {
      slug: '超大交付物',
      result: 'accepted',
      kickoff: '2026-10-22',
      path: `deliverables/${'x'.repeat(2100)}/final.md`,
      summary: '超大摘要',
    }
    const sources = stubSources({
      readPreview: async () => ({ ok: false, problem: '首轮失败' }),
      listDeliverables: async () => ({ ok: true as const, value: [oversizedRow] }),
    })
    // First trigger problem card via failing pick
    let callIdx = 0
    const flakeySources = {
      ...sources,
      readPreview: async () => {
        callIdx += 1
        return callIdx === 1
          ? { ok: true as const, turn: { turn: 1, text: 'a\nb\nc\nd' } }
          : { ok: false as const, problem: '重试预览失败' }
      },
    }
    const intentStore = createComposeIntentStore()
    const container = mount({ sources: flakeySources, currentSessionId: 'session-1', intentStore })
    await openCorrection(container)
    await flush()

    // Expand & collapse long excerpt (line 384)
    const expandBtn = button(container, CULTIVATION_COPY.contextExpand)
    await click(expandBtn)
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    await click(expandBtn)
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // Trigger manual session pick error -> renders contextProblem retry button (lines 351-360)
    await click(button(container, CULTIVATION_COPY.contextChange))
    await flush()
    await click(buttonContaining(container, '收口检查'))
    await flush()
    expect(container.textContent).toContain('重试预览失败')
    await click(button(container, CULTIVATION_COPY.contextAdd))
    await flush()

    // Pick oversized deliverable -> encodeContextToken fails on submit (lines 253-254)
    await click(buttonContaining(container, '超大交付物'))
    await type(container.querySelector('input') as HTMLInputElement, '测试提交期望')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(container.textContent).toContain('安全的工作区相对路径')

    // 触发 HQ composeIntentStore：非交付路径 filePath 重置背景、messageId 预选当前会话最近一轮
    await act(async () => {
      intentStore.publish({ filePath: '/outside/README.md', target: 'hq' })
      await Promise.resolve()
    })
    await act(async () => {
      intentStore.publish({ messageId: 'm-1', target: 'hq' })
      await Promise.resolve()
    })
    await flush()
  })

  // 负例留证 2026-12-04：若 CultivationCompose 消费 intent 后不把 intent.messageId 透传给 sources.readPreview ⇒ 永远拉取最新轮，BUG-468 红；透传 messageId 后绿。BUG-468
  it('BUG-468：CultivationCompose 消费 messageId intent 时向 sources.readPreview 传入 { messageId }', async () => {
    const intentStore = createComposeIntentStore()
    const readPreviewCalls: Array<unknown> = []
    const container = mount({
      intentStore,
      intentScope: 'hq',
      currentSessionId: 'session-1',
      actions: stubActions().actions,
      sources: stubSources({
        readPreview: (async (_row: ContextSessionRow, _signal: AbortSignal, options?: { readonly messageId?: string }) => {
          readPreviewCalls.push(options)
          return { ok: true, turn: { turn: 1, text: options?.messageId === 'm-old-1' ? '历史轮摘录' : '最新轮摘录' } }
        }) as unknown as CultivationContextSources['readPreview'],
      }),
    })
    await act(async () => {
      intentStore.publish({ messageId: 'm-old-1', target: 'hq' })
      await Promise.resolve()
    })
    await flush()
    expect(readPreviewCalls).toContainEqual({ messageId: 'm-old-1' })
    expect(container.textContent).toContain('历史轮摘录')
  })

  // 负例留证 2026-12-04：BUG-485 & BUG-490 —— listSessions 返回 capped > 0 时丢弃 intent.messageId 上下文（BUG-485）；
  // contextProblem 重试按钮直接 setPickerOpen(true) 绕过 togglePicker 导致 Escape 不回焦（BUG-490）⇒ 本组用例红；修复后绿。BUG-485 BUG-490
  it('BUG-485：同工作区超过 8 个会话（capped > 0）时，点击回复的 messageId intent 仍绑定当前会话与消息预览', async () => {
    const intentStore = createComposeIntentStore()
    const readPreviewCalls: Array<unknown> = []
    const container = mount({
      intentStore,
      intentScope: 'hq',
      currentSessionId: 'session-1',
      actions: stubActions().actions,
      sources: stubSources({
        listSessions: () => ({
          ok: true,
          capped: 3,
          value: [
            { sessionId: 'session-1', title: '当前对话', member: false, at: 100, current: true, ref: { kind: 'session', ref: 'session-1', role: 'ceo' } },
          ],
        }),
        readPreview: (async (_row: ContextSessionRow, _signal: AbortSignal, options?: { readonly messageId?: string }) => {
          readPreviewCalls.push(options)
          return { ok: true, turn: { turn: 2, text: '超限后的精准消息摘录' } }
        }) as unknown as CultivationContextSources['readPreview'],
      }),
    })
    await act(async () => {
      intentStore.publish({ messageId: 'm-capped-1', target: 'hq' })
      await Promise.resolve()
    })
    await flush()
    expect(readPreviewCalls).toContainEqual({ messageId: 'm-capped-1' })
    expect(container.textContent).toContain('超限后的精准消息摘录')
  })

  it('BUG-490：预览报错行「添加上下文」重试按钮记录焦点锚点，Escape 关闭弹窗后焦点回到该重试按钮', async () => {
    let callIdx = 0
    const container = mount({
      currentSessionId: 'session-1',
      sources: stubSources({
        readPreview: async () => {
          callIdx += 1
          return callIdx === 1
            ? { ok: true as const, turn: { turn: 1, text: '首轮OK' } }
            : { ok: false as const, problem: '预览拉取失败' }
        },
      }),
    })
    await openCorrection(container)
    await flush()
    await click(button(container, CULTIVATION_COPY.contextChange))
    await flush()
    await click(buttonContaining(container, '收口检查'))
    await flush()

    const retryBtn = container.querySelector(`.${cultivationCss['wk-cultivation-problem']} button`) as HTMLButtonElement | null
    expect(retryBtn).not.toBeNull()
    await act(async () => {
      retryBtn!.focus()
      retryBtn!.click()
      await Promise.resolve()
    })
    await flush()
    const pickerHost = container.querySelector(`[role="group"][aria-label="${CULTIVATION_COPY.contextPickTitle}"]`) as HTMLElement | null
    const pickerInput = pickerHost?.querySelector('input') as HTMLInputElement | null
    expect(pickerInput).not.toBeNull()
    pickerInput!.focus()
    expect(document.activeElement).toBe(pickerInput)
    await act(async () => {
      pickerInput!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await Promise.resolve()
    })
    await flush()
    expect(document.activeElement).toBe(retryBtn)
  })

  // 负例留证 2026-12-05：BUG-541 —— CultivationCompose 仅按 props.currentSessionId 查主会话且 auto 失败静默吞错 ⇒ 子会话消息上下文丢失且不报错，红；
  // 按 intent.sessionId + parentSessionId 拉取、切换目标角色 Pill 并在失败时显式报 contextProblem 后绿。
  it('BUG-541：从 subagent @vp-eng 带 sessionId/roleId/messageId 打开时读取子会话上下文、选中 VP-Eng 并显式报告拉取失败', async () => {
    const intentStore = createComposeIntentStore()
    const readPreviewCalls: Array<{ row: ContextSessionRow; options?: { readonly messageId?: string } | undefined }> = []
    let failRead = false
    const container = mount({
      viewerRole: 'ceo',
      currentSessionId: 'lead-ceo',
      intentScope: 'hq',
      intentStore,
      sources: stubSources({
        listSessions: (sid: string) => ({
          ok: true as const,
          value: [
            {
              sessionId: sid,
              title: 'VP-Eng 子会话',
              member: true,
              role: 'vp-eng',
              at: 100,
              current: true,
              ref: { kind: 'session', ref: sid, parentSessionId: 'lead-ceo', mode: 'continuable', role: 'vp-eng' },
            },
          ],
        }),
        readPreview: (async (row: ContextSessionRow, _signal: AbortSignal, options?: { readonly messageId?: string }) => {
          readPreviewCalls.push({ row, options })
          if (failRead) return { ok: false as const, problem: '消息不存在' }
          return { ok: true as const, turn: { turn: 3, text: '子会话关键设计结论' } }
        }) as unknown as CultivationContextSources['readPreview'],
      }),
    })

    const outcomes: Array<Record<string, unknown>> = []
    intentStore.subscribeOutcome?.((o) => { outcomes.push(o) })

    await act(async () => {
      intentStore.publish({
        sessionId: 'sub-vp',
        parentSessionId: 'lead-ceo',
        mode: 'continuable',
        roleId: 'vp-eng',
        messageId: 'msg-vp-1',
        target: 'hq',
      })
      await Promise.resolve()
    })
    await flush()

    expect(readPreviewCalls[0]?.row.ref).toMatchObject({ ref: 'sub-vp', parentSessionId: 'lead-ceo', mode: 'continuable' })
    expect(readPreviewCalls[0]?.options).toEqual({ messageId: 'msg-vp-1' })
    expect(container.textContent).toContain('子会话关键设计结论')
    expect(outcomes.at(-1)).toMatchObject({ ok: true, messageId: 'msg-vp-1' })

    const activePill = [...container.querySelectorAll(`.${cultivationCss['wk-cultivation-roles']} button[aria-pressed="true"]`)].map(el => el.textContent)
    expect(activePill[0]).toContain('VP-Eng')

    failRead = true
    await act(async () => {
      intentStore.publish({
        sessionId: 'sub-vp',
        parentSessionId: 'lead-ceo',
        mode: 'continuable',
        roleId: 'vp-eng',
        messageId: 'msg-missing',
        target: 'hq',
      })
      await Promise.resolve()
    })
    await flush()
    expect(container.querySelector(`.${cultivationCss['wk-cultivation-problem']}`)?.textContent).toContain('消息不存在')
    expect(outcomes.at(-1)).toMatchObject({ ok: false, messageId: 'msg-missing', problem: '消息不存在' })
  })

  it('intent 边界分支：非交付 filePath、缺 sources、listSessions 失败带 parentSessionId 或空错误均安全报错并回执', async () => {
    const intentStore = createComposeIntentStore()
    const outcomes: Array<Record<string, unknown>> = []
    intentStore.subscribeOutcome?.((o) => { outcomes.push(o) })

    const noSourcesBox = mount({ viewerRole: 'ceo', intentStore })
    await act(async () => {
      intentStore.publish({ sessionId: 's-1', roleId: 'cfo', messageId: 'm-nosrc' })
      await Promise.resolve()
    })
    await flush()
    expect(outcomes.at(-1)).toMatchObject({ ok: false, messageId: 'm-nosrc' })

    const failListStore = createComposeIntentStore()
    const listOutcomes: Array<Record<string, unknown>> = []
    failListStore.subscribeOutcome?.((o) => { listOutcomes.push(o) })
    const withParentBox = mount({
      viewerRole: 'ceo',
      currentSessionId: 'lead-1',
      intentStore: failListStore,
      sources: stubSources({
        listSessions: () => ({ ok: false as const, problem: '' }),
        readPreview: async () => ({ ok: false as const, problem: '' }),
      }),
    })
    await act(async () => {
      failListStore.publish({ filePath: 'outside/plain.md', roleId: 'ceo' })
      await Promise.resolve()
    })
    await act(async () => {
      failListStore.publish({ sessionId: 'sub-1', parentSessionId: 'lead-1', messageId: 'm-par' })
      await Promise.resolve()
    })
    await flush()
    expect(listOutcomes.at(-1)).toMatchObject({ ok: false, messageId: 'm-par' })

    await act(async () => {
      failListStore.publish({ sessionId: 'lead-1', messageId: 'm-emptyerr' })
      await Promise.resolve()
    })
    await flush()
    expect(listOutcomes.at(-1)).toMatchObject({ ok: false, messageId: 'm-emptyerr' })
    void noSourcesBox
    void withParentBox
  })
})

// 负例留证 2026-12-22：BUG-958 —— CultivationCompose submit 抛错后 pending 永不复位；
// 负例留证 2026-12-22：BUG-959 —— openContextOf 抛错未收口并共享状态锁。
describe('BUG-958 & BUG-959：CultivationCompose 提交异常复位与 openContext 异常释放', () => {
  it('BUG-958：actions.run 抛错后表单解除 pending 可再次提交', async () => {
    let calls = 0
    const container = mount({
      actions: {
        run: async () => {
          calls += 1
          if (calls === 1) throw new Error('boom-958')
          return { ok: true, text: 'ok' }
        },
      },
      sources: stubSources(),
      currentSessionId: 'session-1',
    })
    await openCorrection(container)
    await flush()
    await type(container.querySelector('input') as HTMLInputElement, '异常后可重试')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(container.textContent).toContain('boom-958')
    await click(button(container, CULTIVATION_COPY.submit))
    await flush()
    expect(calls).toBe(2)
  })

  it('BUG-959：openContext 抛错后正确显示错误并可再次触发（不卡死）', async () => {
    let openCalls = 0
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    act(() => {
      root.render(createElement(CultivationBoard, {
        viewerRole: 'ceo',
        viewerLabel: 'CEO',
        journalRows: [],
        records: [{
          id: 'r-959',
          title: 'S959',
          kind: 'correction',
          targetRole: 'ceo',
          proposerRole: 'ceo',
          proposerKind: 'human',
          source: 'test',
          expectation: 'exp',
          body: '',
          status: 'open',
          contexts: [{ kind: 'session', ref: 's-959', title: 'S959', subtitle: 'CEO', excerpt: 'x', truncated: false }],
        }],
        feedback: null,
        feedbackReachable: false,
        actions: stubActions().actions,
        currentSessionId: 'session-1',
        openContext: async () => {
          openCalls += 1
          if (openCalls === 1) throw new Error('open-boom-959')
          return { ok: true as const }
        },
      }))
    })
    mounted.push({ root, container })
    await flush()
    await click(buttonContaining(container, '打开会话'))
    await flush()
    expect(container.textContent).toContain('open-boom-959')
    await click(buttonContaining(container, '打开会话'))
    await flush()
    expect(openCalls).toBe(2)
  })
})
