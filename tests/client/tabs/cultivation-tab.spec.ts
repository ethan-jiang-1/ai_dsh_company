// @vitest-environment happy-dom
/**
 * 「培养」页签体的 keyless 渲染判据（R5-06，2026-11-03 第五轮七维审计）。
 *
 * 为什么补：`CultivationTab.tsx` 的行覆盖长期是 **0.0%**——它只在页签注册数组里被点名，
 * 从未真正渲染过。一个整页空白、roleSource 抛错、记录读不出来的培养页签，1048 例可以全绿。
 * 本档用 happy-dom + createRoot 真挂 `CultivationTab`：外壳标题、viewer 角色、真实记录行与空态。
 * **不主张**真浏览器渲染（归 client-load-smoke / ui-scene-smoke）。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CultivationTab } from '../../../packages/company-pack/src/client/tabs/CultivationTab.tsx'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { contextPayloadText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

const flush = async (): Promise<void> => {
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
}

const t = ((key: keyof typeof zh) => zh[key]) as CompanyT

function props(over: Record<string, unknown> = {}) {
  return {
    CultivationBoard,
    t,
    sessionId: 'session-lead',
    useSessions: (selector: (state: { byId: Record<string, unknown> }) => unknown) => selector({ byId: {} }),
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/cultivation' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    cultivationFiles: {
      listJournal: async () => [],
      readHead: async () => null,
      listRecords: async () => ({ ok: true, names: [] }),
      readRecordHead: async () => null,
      readRecord: async () => null,
    },
    cultivationActions: () => ({ run: async () => ({ kind: 'ok' as const }) }),
    followEvents: undefined,
    roleSource: {
      getSnapshot: () => ({ projectionsBySession: { 'session-lead': { values: { agentPreset: 'ceo' } } } }),
      subscribe: () => () => {},
    },
    contextSources: undefined,
    openContext: undefined,
    ...over,
  } as never
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  await flush()
  return host
}

describe('培养页签：外壳、viewer 角色与真实记录（R5-06）', () => {
  it('渲染面板外壳与 viewer 角色，而不是一张空白面板', async () => {
    const host = await mount(createElement(CultivationTab, props()))
    expect(host.querySelector('[data-company-tab-title="培养"]')).not.toBeNull()
    expect(host.textContent).toContain('我的分身：CEO · 首席执行官')
    expect(host.textContent).toContain('需要我处理')
    expect(host.textContent).toContain('我的分身还没有已采纳的方法')
  })

  it('记录目录返回一条 open 记录时，期望文案真的出现在面板里', async () => {
    const record = [
      '---',
      'kind: correction',
      'targetRole: ceo',
      'proposerRole: ceo',
      'proposerKind: human',
      'source: （会话内提交）',
      'expectation: 下次先列关键假设再给结论',
      'status: open',
      '---',
      '',
      '背景正文。',
      '',
    ].join('\n')
    const host = await mount(createElement(CultivationTab, props({
      cultivationFiles: {
        listJournal: async () => [],
        readHead: async () => null,
        listRecords: async () => ({ ok: true, names: ['r1.md'] }),
        readRecordHead: async () => record,
        readRecord: async () => record,
      },
    })))
    expect(host.textContent).toContain('下次先列关键假设再给结论')
  })

  it('记录目录不可达时给「不可达」而不是折成 0 条的空态', async () => {
    const host = await mount(createElement(CultivationTab, props({
      cultivationFiles: {
        listJournal: async () => [],
        readHead: async () => null,
        listRecords: async () => ({ ok: false, reason: 'unreachable' }),
        readRecordHead: async () => null,
        readRecord: async () => null,
      },
    })))
    expect(host.textContent).toContain('不可达')

    // Compact mode + English locale + openContext branch
    const tEn = ((key: keyof typeof zh) => (key === 'meta.language' ? 'en' : zh[key])) as CompanyT
    const openContext = async () => ({ ok: true as const })
    await act(async () => {
      mounted?.render(createElement(CultivationTab, props({
        compact: true,
        t: tEn,
        openContext,
        useSessions: (selector: (state: { byId: Record<string, { cwd?: string }> }) => unknown) =>
          selector({ byId: { 'session-lead': { cwd: '/tmp/company-demo' } } }),
      })))
    })
    expect(host.textContent).toContain('company-demo')

    // Null viewerRole branch
    await act(async () => {
      mounted?.render(createElement(CultivationTab, props({
        roleSource: { getSnapshot: () => ({ projectionsBySession: {} }), subscribe: () => () => {} },
      })))
    })
    expect(host.textContent).toContain('请选择负责的角色')
  })
})

describe('CultivationTab i18n（en 填充态 / 边界态 / 损坏诊断）', () => {
  const tEn = translateWith(en)

  it('en：journal、open+adopted 记录、feedback note 不漏中文', async () => {
    const openMd = [
      '---',
      'schema: 2',
      'kind: correction',
      'targetRole: ceo',
      'proposerRole: vp-eng',
      'proposerKind: agent',
      'work: Audit handoff',
      'expectation: Check all boundaries',
      'status: open',
      'source: （会话内提交）',
      '---',
      'Body details in plain English.',
    ].join('\n')
    const host = await mount(createElement(CultivationTab, props({
      t: tEn,
      useSessions: (selector: (state: { byId: Record<string, unknown> }) => unknown) =>
        selector({ byId: { 'session-lead': { origin: undefined, cwd: '/ws/company' } } }),
      cultivationActions: () => ({ run: async () => ({ ok: true, text: 'ok' }) }),
      cultivationFiles: {
        listJournal: async () => ['j1.md'],
        readHead: async () => '# Journal item one\nDetails',
        readJournalMore: async () => null,
        listRecords: async () => ({ ok: true as const, names: ['20261123-080000-r1.md', 'bad.md'] }),
        readRecordHead: async (_s: string, path: string) => (path.includes('bad') ? null : openMd),
        readRecord: async (_s: string, path: string) =>
          path.includes('bad') ? { ok: false as const, reason: 'read-denied: cultivation/records/bad.md' } : { ok: true as const, eof: true, text: openMd },
      },
    })))
    expect(host.textContent).toContain('Needs me')
    expect(host.textContent).toContain('source: submitted in-session')
    assertEnglishUiClean(host.textContent ?? '', 'CultivationTab populated en')
  })

  // 负例留证 2026-11-23：把损坏诊断改回 lib 中文串（或删掉 contextProblem 渲染）⇒ 本用例红（en 漏中文/背景静默消失）。BUG-334
  it('BUG-334：en 损坏 verificationHistory 与 contexts 都给英文告警，零中文', async () => {
    const openCorrupt = [
      '---', 'schema: 2', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo', 'proposerKind: agent',
      'work: Keep handoffs clean', 'expectation: check the boundary', 'status: open', 'contexts: %ZZ',
      '---', 'Body in English.',
    ].join('\n')
    const adoptedCorrupt = [
      '---', 'schema: 2', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo', 'proposerKind: agent',
      'work: Keep handoffs clean', 'expectation: check the boundary', 'status: adopted', 'methodSlug: retry-check',
      'verification: pass', 'verificationHistory: %E0%A4%A', 'decidedAt: 2026-11-23T08:00:00.000Z',
      '---', 'Body in English.',
    ].join('\n')
    const contents: Record<string, string> = { 'open.md': openCorrupt, 'adopted.md': adoptedCorrupt }
    const host = await mount(createElement(CultivationTab, props({
      t: tEn,
      useSessions: (selector: (state: { byId: Record<string, unknown> }) => unknown) =>
        selector({ byId: { 'session-lead': { origin: undefined, cwd: '/ws/company' } } }),
      cultivationActions: () => ({ run: async () => ({ ok: true, text: 'ok' }) }),
      cultivationFiles: {
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => ({ ok: true as const, names: ['open.md', 'adopted.md'] }),
        readRecordHead: async (_s: string, path: string) => contents[path.split('/').pop() ?? ''] ?? null,
        readRecord: async (_s: string, path: string) => {
          const text = contents[path.split('/').pop() ?? '']
          return text === undefined ? { ok: false as const, reason: 'missing' } : { ok: true as const, eof: true, text }
        },
      },
    })))
    expect(host.textContent).toContain('Verification history is malformed')
    expect(host.textContent).toContain('Background context is malformed')
    assertEnglishUiClean(host.textContent ?? '', 'CultivationTab corrupt records en')
  })

  it('openContext 透传当前会话 sessionId 给回调', async () => {
    const encoded = contextPayloadText([{ kind: 'session', ref: 's-ref', title: 'Ref Session', excerpt: 'excerpt' }])
    const record = [
      '---', 'schema: 2', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo', 'proposerKind: human',
      'expectation: verify context open', 'status: open', `contexts: ${encoded}`,
      '---', 'Body.',
    ].join('\n')
    const openContext = vi.fn(async () => ({ ok: true as const }))
    const host = await mount(createElement(CultivationTab, props({
      openContext,
      cultivationFiles: {
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => ({ ok: true as const, names: ['r1.md'] }),
        readRecordHead: async () => record,
        readRecord: async () => ({ ok: true as const, eof: true, text: record }),
      },
    })))
    const openBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent?.includes('打开会话'))
    expect(openBtn).toBeDefined()
    await act(async () => { openBtn?.click(); await Promise.resolve() })
    expect(openContext).toHaveBeenCalledWith('session-lead', expect.objectContaining({ ref: 's-ref' }))
  })
})
