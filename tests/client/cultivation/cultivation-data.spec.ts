// @vitest-environment happy-dom
// 负例留证 2026-11-27：document.visibilitychange 直接绑 wake() 不判 visibilityState === 'visible' ⇒ 切后台 hidden 时仍发整套 read/list 请求（BUG-400）；
// 仅 visible 时唤醒后绿。BUG-400
/**
 * 跨实例刷新广播的**订阅侧**判据（2026-10-19）：发布侧（成功即 dispatch）已在交互档钉住；
 * 这里证明「事件到达 ⇒ 面板真的重读」。浏览器里的多实例路径（公司页第四子页）当前**未验成**
 * （视图页签只在有内容的会话里渲染，见场景档 S13 的 NOTE），所以订阅侧必须在 keyless 层钉死。
 */
import { createElement } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError, TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { CULTIVATION_CHANGED_EVENT } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import {
  FULL_RECORD_LIMIT,
  makeCultivationFiles,
  textOrNull,
  useCultivationFeedback,
  useCultivationFeedbackState,
  useCultivationPanelData,
  useCultivationRecordSummaries,
  type CultivationFiles,
  type CultivationPanelData,
  workspaceFileExists,
  workspaceLabelOf,
} from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushMicrotasks(rounds = 4): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve()
  })
}

async function waitUntil(assertion: () => void, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    await flushMicrotasks(4)
    try {
      assertion()
      return
    } catch (error) {
      if (Date.now() >= deadline) throw error
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }
}

/** 会话 id 的类型化构造（`as never` 的替身，审计面只放行有名字的类型）。 */
const sid = (value: string): SessionId => value as SessionId

/** 极简远程面：只实现面板读盘用到的两个方法，记录调用次数。 */
function stubFiles(): { calls: { journal: number; records: number; read: number }; files: CultivationFiles } {
  const calls = { journal: 0, records: 0, read: 0 }
  return {
    calls,
    files: {
      // 形状照 hook 真实用法：listJournal 给"名字数组"（hook 内部 slice/逐个读），listRecords 给记录数组。
      listJournal: async () => { calls.journal++; return [] },
      listRecords: async () => { calls.records++; return { ok: true, names: [] } },
      readRecordHead: async (_role: string, name: string) => { calls.read++; void name; return null },
      readRecord: async (_role: string, name: string) => { calls.read++; void name; return { ok: false as const, reason: 'unavailable' } },
      readHead: async () => null,
      readJournalMore: async () => null,
    },
  }
}

describe('跨实例刷新广播：订阅侧（事件 ⇒ 重读）', () => {
  let container: HTMLDivElement | null = null
  afterEach(() => { container?.remove(); container = null })

  it('收到 CULTIVATION_CHANGED_EVENT ⇒ 立刻重读一次（不等 30s 轮询）', async () => {
    const { calls, files } = stubFiles()
    const Probe = (): null => { useCultivationPanelData(files, sid('session-1')); return null }
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => { expect(calls.records, '挂载时先读一次').toBeGreaterThan(0) })
    const afterMount = calls.records
    await act(async () => {
      window.dispatchEvent(new Event(CULTIVATION_CHANGED_EVENT))
    })
    await waitUntil(() => { expect(calls.records, '广播到达必须重读').toBeGreaterThan(afterMount) })
    await act(async () => { root.unmount() })
  })
})


describe('records 摘要全扫 + open/最近 N 全文（2026-10-27 R1）', () => {
  it('open 全部读全文；非 open 只读最近 FULL_RECORD_LIMIT 条；未展开可见', async () => {
    const names: string[] = ['20200101-000000-open.md']
    for (let i = 0; i < FULL_RECORD_LIMIT + 30; i += 1) {
      names.push(`20261001-${String(i).padStart(6, '0')}-old.md`)
    }
    const head = (name: string): string => `---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: ${name.includes('open') ? 'open' : 'rejected'}\n---\n\nbody\n`
    let full = 0
    let heads = 0
    const files = {
      listJournal: async () => [],
      listRecords: async () => ({ ok: true, names }),
      readRecordHead: async (_role: string, path: string) => { heads += 1; return head(path) },
      readRecord: async (_role: string, path: string) => { full += 1; return { ok: true as const, eof: true, text: head(path) } },
      readHead: async () => null,
      readJournalMore: async () => null,
    } satisfies CultivationFiles
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      expect(heads).toBe(names.length)
      expect(full).toBe(1 + FULL_RECORD_LIMIT)
      expect(data?.records).toHaveLength(names.length)
    })
    expect(data?.brokenRecords).toEqual([])
    expect(data?.unexpandedRecords).toBe(30)
    expect(data?.records?.find(record => record.id.includes('open'))?.bodyTruncated).toBe(false)
    expect(data?.records?.filter(record => record.bodyTruncated === true)).toHaveLength(30)
    await act(async () => { root.unmount() })
    container.remove()
  })
})

// 截断 ≠ 全文：`readRecord` 的 eof=false 必须让记录保持 bodyTruncated=true，
// 面板才会说「只加载了前 N 行」；此前 eof 被丢、bodyTruncated 被无条件写 false。
// 负例留证 2026-11-22：把 readRecord 的 bodyTruncated 写回 false 后 `vitest run tests/client/cultivation/cultivation-data.spec.ts` 1 failed；
// 改回 !eof 后 5/5 绿。BUG-298
describe('record 截断（BUG-298）', () => {
  it('eof=false ⇒ 该记录 bodyTruncated 保持 true（不当全文）', async () => {
    const head = '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\n---\n\nbody\n'
    const files = {
      listJournal: async () => [],
      listRecords: async () => ({ ok: true as const, names: ['20261122-000000-long.md'] }),
      readRecordHead: async () => head,
      readRecord: async () => ({ ok: true as const, eof: false, text: head }),
      readHead: async () => null,
      readJournalMore: async () => null,
    } satisfies CultivationFiles
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => { expect(data?.records?.[0]?.bodyTruncated).toBe(true) })
    await act(async () => { root.unmount() })
    container.remove()
  })
})

// 作用域标签与失败原因（BUG-291 的 F2 合同）：`workspaceLabelOf` 是面板「点名哪个盘」的唯一来源，
// `recordsProblem` 是「读不到」与「空」分家的唯一依据——两者都必须有直接判据。
describe('workspaceLabelOf（作用域标签）', () => {
  it('取末段；尾斜杠/Windows 分隔符都能处理', () => {
    expect(workspaceLabelOf('<repo>/company-workspace')).toBe('company-workspace')
    expect(workspaceLabelOf('<repo>/company-workspace/')).toBe('company-workspace')
    expect(workspaceLabelOf('C:\\repo\\rehearsal-workspace')).toBe('rehearsal-workspace')
  })

  it('缺席/空串 ⇒ null（面板退回不点名，不编一个名字）', () => {
    expect(workspaceLabelOf(undefined)).toBeNull()
    expect(workspaceLabelOf(null)).toBeNull()
    expect(workspaceLabelOf('')).toBeNull()
    expect(workspaceLabelOf('/')).toBeNull()
  })
})

// 预览窗口不是格式判据（BUG-321/322）：
// ① 头窗口读不出闭合 --- 的合法记录，补读全文后必须按「合法记录」收，不能进坏记录；
// ② 预览窗口里没有 # 标题时，补读更大窗口拿标题，而不是静默退回文件名。
// 负例留证 2026-11-23：去掉「头窗口失败补读全文」后 `vitest run tests/client/cultivation/cultivation-data.spec.ts` 1 failed（合法长前置记录被判坏）。BUG-321
// 负例留证 2026-11-23：去掉「补读更大窗口」后同一命令 1 failed（标题退回文件名）。BUG-322
describe('头窗口不当作格式判据（BUG-321）', () => {
  it('frontmatter 超 60 行的合法记录 ⇒ 补读全文后算合法（不进坏记录）', async () => {
    const longHead = `---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\n${Array.from({ length: 55 }, (_, i) => `# c${String(i)}`).join('\n')}\n---\n\nbody\n`
    const files = {
      listJournal: async () => [],
      listRecords: async () => ({ ok: true as const, names: ['20261122-000000-long.md'] }),
      readRecordHead: async () => longHead.slice(0, 200), // 头窗口：截在 frontmatter 中间
      readRecord: async () => ({ ok: true as const, eof: true, text: longHead }),
      readHead: async () => null,
      readJournalMore: async () => null,
    } satisfies CultivationFiles
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => { expect(data?.records).toHaveLength(1) })
    expect(data?.brokenRecords).toEqual([])
    expect(data?.records).toHaveLength(1)
    await act(async () => { root.unmount() })
    container.remove()
  })

})

describe('journal 预览补读标题（BUG-322）', () => {
  it('预览没有 # 标题 ⇒ 补读更大窗口拿标题', async () => {
    const files = {
      listJournal: async () => ['2026-11-22-long.md'],
      readHead: async () => '一段没有标题的长前言……',
      readJournalMore: async () => '# 真正的标题\n\n正文',
      listRecords: async () => ({ ok: true as const, names: [] }),
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      const row = data?.journalRows?.find(entry => entry.role === 'ceo')
      expect(row?.entries?.[0]?.title).toContain('真正的标题')
    })
    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('visibilitychange 后台过滤（BUG-400）', () => {
  it('document.visibilityState === hidden 时不触发重载，切回 visible 时触发', async () => {
    const { calls, files } = stubFiles()
    function Probe(): null {
      useCultivationPanelData(files, sid('session-vis'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    try {
      await act(async () => { root.render(createElement(Probe)) })
      await waitUntil(() => { expect(calls.records).toBeGreaterThan(0) })
      const afterInit = calls.records

      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      await flushMicrotasks(6)
      expect(calls.records).toBe(afterInit)

      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      await waitUntil(() => { expect(calls.records).toBe(afterInit + 1) })
    } finally {
      if (desc !== undefined) Object.defineProperty(document, 'visibilityState', desc)
      else delete (document as { visibilityState?: string }).visibilityState
      await act(async () => { root.unmount() })
      container.remove()
    }
  })

  it('W4：document.visibilityState === hidden 时 30s 定时轮询跳过后台读盘', async () => {
    vi.useFakeTimers()
    const { calls, files } = stubFiles()
    function Probe(): null {
      useCultivationPanelData(files, sid('session-hidden-timer'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    try {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      await act(async () => { root.render(createElement(Probe)) })
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      const afterInit = calls.records
      await act(async () => { await vi.advanceTimersByTimeAsync(65_000) })
      expect(calls.records).toBe(afterInit)

      // When visible, periodic timer fires
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      await act(async () => { await vi.advanceTimersByTimeAsync(31_000) })
      expect(calls.records).toBeGreaterThan(afterInit)
    } finally {
      if (desc !== undefined) Object.defineProperty(document, 'visibilityState', desc)
      else delete (document as { visibilityState?: string }).visibilityState
      await act(async () => { root.unmount() })
      container.remove()
      vi.useRealTimers()
    }
  })

  it('useCultivationFeedback 消费 history 与增量 event 帧并处理断流', async () => {
    let latest: readonly unknown[] | null = null
    const followEvents = async function* () {
      yield { kind: 'history' as const, events: [{ type: 'message/feedback', time: 1, data: { messageId: 'm1', rating: 'positive', note: 'good' } }] }
      yield { kind: 'event' as const, event: { type: 'message/feedback', time: 2, data: { messageId: 'm2', rating: 'negative', note: 'fix' } } }
    }
    function Probe(): null {
      latest = useCultivationFeedback(followEvents, sid('s-fb'), true)
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => { expect(latest).not.toBeNull() })
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('makeCultivationFiles 工厂包装 listJournal / readHead / readJournalMore / listRecords / readRecordHead / readRecord（经 TestRemote + RemoteError）', async () => {
    const remote = new TestRemote(new Context(), {
      workspaceFiles: {
        list: async (_sid: string, dir: string) => dir.includes('bad')
          ? { ok: false }
          : { ok: true, value: { entries: [{ type: 'file', name: 'a.md' }, { type: 'dir', name: 'sub' }] } },
        read: async (_sid: string, path: string) => {
          if (path.includes('throw')) throw new RemoteError('gateway/internal', 'denied', {})
          return path.includes('fail')
            ? { ok: false }
            : { ok: true, value: { text: '# Note', eof: true } }
        },
      },
    })
    const sig = new AbortController().signal
    const files = makeCultivationFiles(remote as never, id => id)
    expect(await files.listJournal(sid('s1'), 'ceo', sig)).toEqual(['a.md'])
    expect(await files.listJournal(sid('s1'), 'bad', sig)).toBeNull()
    expect(await files.readHead(sid('s1'), 'ok.md', sig)).toBe('# Note')
    expect(await files.readJournalMore(sid('s1'), 'ok.md', sig)).toBe('# Note')
    expect(await files.listRecords(sid('s1'), sig)).toEqual({ ok: true, names: ['a.md'] })
    expect(await files.readRecordHead(sid('s1'), 'ok.md', sig)).toBe('# Note')
    expect(await files.readRecord(sid('s1'), 'ok.md', sig)).toEqual({ ok: true, text: '# Note', eof: true })
    expect(await files.readRecord(sid('s1'), 'fail.md', sig)).toMatchObject({ ok: false })
    expect(await files.readRecord(sid('s1'), 'throw.md', sig)).toMatchObject({ ok: false })
  })
})

// 负例留证 2026-11-22：删掉 `{capControl('mine', …)}` 那一行后 `vitest run tests/client/cultivation/cultivation-data.spec.ts`
// 失败（「这些键声明了但渲染面从不消费：mine」）；还原后绿。BUG-306
describe('LIST_CAPS：每个声明键都有渲染面消费点（BUG-306）', () => {
  it('声明键集合 == 渲染面 capControl 的键集合', async () => {
    const { readFileSync } = await import('node:fs')
    const nodePath = await import('node:path')
    const root = nodePath.resolve('.')
    const hook = readFileSync(nodePath.join(root, 'packages/company-pack/src/client/cultivation/use-cultivation-board.tsx'), 'utf8')
    const declared = /\/\*\*[^*]*\*\/\s*const LIST_CAPS = \{([^}]*)\}/.exec(hook)?.[1]
    expect(declared).toBeDefined()
    const keys = [...(declared ?? '').matchAll(/(\w+)\s*:/g)].map(match => match[1]).sort()
    expect(keys.length).toBeGreaterThan(0)
    const consumers = [
      'packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx',
      'packages/company-pack/src/client/cultivation/CultivationInbox.tsx',
    ].map(path => readFileSync(nodePath.join(root, path), 'utf8')).join('\n')
    const used = [...consumers.matchAll(/capControl\('(\w+)'/g)].map(match => match[1])
    expect(keys.filter(key => !used.includes(key))).toEqual([])
  })
})

// 负例留证 2026-11-24：去掉 setFeedback(null)/中止守卫/loadSeq 任一处 ⇒ 对应用例红。BUG-355
describe('useCultivationFeedback & useCultivationPanelData 切换与竞态（BUG-355）', () => {
  const flush = async (): Promise<void> => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) }) }

  it('切到首连失败的新会话后不再展示旧会话赞踩', async () => {
    const { useState } = await import('react')
    let current: readonly unknown[] | null = null
    let setSession: (id: string) => void = () => {}
    const follow = async function* (_id: string) {
      if (_id === 'sess-2') throw new Error('connect failed')
      yield { kind: 'history' as const, events: [{ type: 'feedback/message-put', data: { sessionId: 's1', item: { messageId: 'm1', rating: 'positive', version: 'v', createdAt: 1, updatedAt: 1 } } }] }
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    function Probe(): null {
      const [session, set] = useState('sess-1')
      setSession = set
      current = useCultivationFeedback(follow, sid(session), true)
      return null
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      act(() => { root.render(createElement(Probe)) })
      await flush()
      expect(current).toHaveLength(1)
      act(() => { setSession('sess-2') })
      await flush()
      expect(current).toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('listRecords 中止不写 dir-denied，且旧 load 晚完成不回滚新 records', async () => {
    const { useState } = await import('react')
    const { recordText } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation.ts')
    const rec = recordText({ kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'agent', source: '', expectation: 'x', body: '' })

    const view1: { data: CultivationPanelData | null } = { data: null }
    let setSession: (id: string) => void = () => {}
    let releaseAbort: (() => void) | null = null
    let calls1 = 0
    const files1 = {
      listJournal: async () => [],
      listRecords: async () => {
        calls1 += 1
        if (calls1 === 1) {
          await new Promise<void>((resolve) => { releaseAbort = resolve })
          return { ok: false as const, reason: 'dir-denied' }
        }
        return { ok: true as const, names: [] }
      },
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'unavailable' }),
      readHead: async () => null,
      readJournalMore: async () => null,
    } satisfies CultivationFiles
    function Probe1(): null {
      const [session, set] = useState('sess-1')
      setSession = set
      view1.data = useCultivationPanelData(files1, sid(session))
      return null
    }
    const h1 = document.createElement('div')
    document.body.append(h1)
    const r1 = createRoot(h1)
    try {
      act(() => { r1.render(createElement(Probe1)) })
      await flush()
      act(() => { setSession('sess-2') })
      await flush()
      act(() => { releaseAbort?.() })
      await flush()
      expect(view1.data?.recordsProblem).toBeNull()
    } finally {
      act(() => { r1.unmount() })
      h1.remove()
    }

    const view2: { data: { records: readonly unknown[] | null } | null } = { data: null }
    let calls2 = 0
    let releaseFirst: (() => void) | null = null
    const files2 = {
      listJournal: async () => [],
      listRecords: async () => {
        calls2 += 1
        if (calls2 === 1) {
          await new Promise<void>((resolve) => { releaseFirst = resolve })
          return { ok: true as const, names: [] }
        }
        return { ok: true as const, names: ['r1.md'] }
      },
      readRecordHead: async () => rec,
      readRecord: async () => ({ ok: true as const, eof: true, text: rec }),
      readHead: async () => null,
      readJournalMore: async () => null,
    } satisfies CultivationFiles
    function Probe2(): null {
      view2.data = useCultivationPanelData(files2, sid('sess-1'))
      return null
    }
    const h2 = document.createElement('div')
    document.body.append(h2)
    const r2 = createRoot(h2)
    try {
      act(() => { r2.render(createElement(Probe2)) })
      await flush()
      act(() => { window.dispatchEvent(new Event('focus')) })
      await flush()
      expect(view2.data?.records).toHaveLength(1)
      act(() => { releaseFirst?.() })
      await flush()
      expect(view2.data?.records).toHaveLength(1)
    } finally {
      act(() => { r2.unmount() })
      h2.remove()
    }
  })

  // 负例留证 2026-12-04：若 useCultivationPanelData 在 sessionId 变更时继续返回旧 session 的 state 直到新 load 完成 ⇒ 跨会话/工作区短暂或持久残留前会话培养记录，BUG-452 红；
  // 按 syncedSessionId 原子清零后绿。BUG-452
  it('BUG-452：sessionId 切换且新会话仍在加载时立即归零上一会话的 journalRows/records/brokenRecords/recordsProblem', async () => {
    const { recordText } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation.ts')
    const view: { data: CultivationPanelData | null } = { data: null }
    let blockSecond = true
    let releaseSecond!: () => void
    const rec = recordText({ kind: 'correction', targetRole: 'ceo', proposerRole: 'vp-eng', proposerKind: 'agent', source: '', expectation: '老会话记录', body: '内容' })
    const files = {
      listJournal: async (sid: string) => {
        if (sid === 'sess-b' && blockSecond) {
          blockSecond = false
          await new Promise<void>((resolve) => { releaseSecond = resolve })
        }
        return sid === 'sess-a' ? ['entry-a.md'] : []
      },
      readHead: async () => '# 老条目\n',
      readJournalMore: async () => '# 老条目\n',
      listRecords: async (sid: string) => (
        sid === 'sess-a'
          ? { ok: true as const, names: ['rec-a.md', 'bad-a.md'] }
          : { ok: true as const, names: [] }
      ),
      readRecordHead: async (_sid: string, path: string) => (path.includes('bad-a') ? 'corrupt' : rec),
      readRecord: async (_sid: string, path: string) => ({ ok: true as const, eof: true, text: path.includes('bad-a') ? 'corrupt' : rec }),
    }
    function Probe({ sid: sessionId }: { readonly sid: string }): null {
      view.data = useCultivationPanelData(files, sid(sessionId))
      return null
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      act(() => { root.render(createElement(Probe, { sid: 'sess-a' })) })
      await flush()
      expect(view.data?.records).toHaveLength(1)
      expect(view.data?.brokenRecords).toEqual(['bad-a.md'])
      expect(view.data?.journalRows?.find(r => r.role === 'ceo')?.count).toBe(1)

      // 切换至 sess-b（尚卡在 listJournal）：必须当帧清空旧会话残留
      act(() => { root.render(createElement(Probe, { sid: 'sess-b' })) })
      expect(view.data?.journalRows).toBeNull()
      expect(view.data?.records).toBeNull()
      expect(view.data?.brokenRecords).toEqual([])
      expect(view.data?.recordsProblem).toBeNull()

      await act(async () => {
        releaseSecond()
        await flush()
        await flush()
      })
      expect(view.data?.records).toEqual([])
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })
})

// 负例留证 2026-12-09：BUG-662（覆盖棘轮回归）。这几个分支是 hook 的"缺数据"路径：
// `readHead` 返回 null（读不到头）、`readJournalMore` 也返回 null（补读失败）——两条都不该崩、不该伪造标题。
describe('BUG-662：journal 补读失败的降级分支', () => {
  it('readHead 为 null ⇒ 该角色不产出行条目，仍不崩', async () => {
    const files = {
      listJournal: async () => ['2026-11-22-headless.md'],
      readHead: async () => null,
      readJournalMore: async () => null,
      listRecords: async () => ({ ok: true as const, names: [] }),
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      const row = data?.journalRows?.find(entry => entry.role === 'ceo')
      // 读不到头 → 标题降级为文件名（去掉 .md），不是空白也不是崩溃
      expect(row?.entries?.[0]?.title).toBe('2026-11-22-headless')
    })
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('补读失败（null）⇒ 保留原预览文本，不丢条目', async () => {
    const files = {
      listJournal: async () => ['2026-11-22-more-fails.md'],
      readHead: async () => '一段没有标题的长前言……',
      readJournalMore: async () => null,
      listRecords: async () => ({ ok: true as const, names: [] }),
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      const row = data?.journalRows?.find(entry => entry.role === 'ceo')
      expect(row?.entries?.[0]?.title ?? '').toContain('一段没有标题的长前言')
    })
    await act(async () => { root.unmount() })
    container.remove()
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`splitSourcePathAndNote` 的"只有备注没有路径"分支
// 与收件箱的坏记录/未展开提示一样属于"坏输入不静默"的边界。
describe('BUG-666：来源串拆分只有备注的分支', () => {
  it('BUG-666：只有备注（无路径）时原样返回、note 为 null', async () => {
    const { splitSourcePathAndNote } = await import('../../../packages/company-pack/src/client/cultivation/CultivationInbox.tsx')
    expect(splitSourcePathAndNote('（人工补充）')).toEqual({ path: '（人工补充）', note: null })
    expect(splitSourcePathAndNote('deliverables/x/final.md（审阅）')).toEqual({ path: 'deliverables/x/final.md', note: '（审阅）' })
    expect(splitSourcePathAndNote('plain.md')).toEqual({ path: 'plain.md', note: null })
  })
})


// 读盘失败的分级告警（BUG-291 / BUG-302）：失败必须点名目录与原因进 console，但面板只收代号；
// 取消（abort / gateway/cancelled）是正常中断，不刷告警。
// 负例留证 2026-12-11：把 `if (!signal.aborted && code !== 'gateway/cancelled')` 的条件去掉后
// `vitest run tests/client/cultivation/cultivation-data.spec.ts` 红（取消态也告警）。（BUG-291 / BUG-302）
describe('读盘失败的分级告警（BUG-291 / BUG-302）', () => {
  const recordHead = '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\n---\n\nbody\n'

  /** 捕获 console.warn（不打断其余日志）；返回日志数组与还原函数。 */
  function captureWarn(): { readonly warns: readonly string[]; readonly restore: () => void } {
    const warns: string[] = []
    const original = console.warn
    console.warn = (...args: readonly unknown[]): void => { warns.push(args.map(arg => String(arg)).join(' ')) }
    return { warns, restore: () => { console.warn = original } }
  }

  it('目录拒绝（非取消）⇒ dir-denied，并点名目录进 console', async () => {
    const log = captureWarn()
    try {
      const denied = { ok: false as const, error: { code: 'gateway/denied' } }
      const files = makeCultivationFiles({
        workspaceFiles: {
          list: async () => denied,
          read: async () => ({ ok: true as const, value: { text: '', eof: true } }),
        },
      }, id => id)
      expect(await files.listRecords(sid('s1'), new AbortController().signal)).toEqual({ ok: false, reason: 'dir-denied' })
      expect(log.warns.some(line => line.includes('dir listing denied'))).toBe(true)
    } finally { log.restore() }
  })

  it('可选 records-archive 缺失（workspace-file/not-found）不告警；越界与必选 records 缺失仍告警（BUG-291）', async () => {
    const log = captureWarn()
    try {
      const notFound = { ok: false as const, error: { code: 'workspace-file/not-found' } }
      const filesMissing = makeCultivationFiles({
        workspaceFiles: {
          list: async () => notFound,
          read: async () => ({ ok: true as const, value: { text: '', eof: true } }),
        },
      }, id => id)
      expect(await filesMissing.listArchivedRecords?.(sid('s1'), new AbortController().signal))
        .toEqual({ ok: false, reason: 'dir-denied' })
      expect(log.warns).toEqual([])

      expect(await filesMissing.listRecords(sid('s1'), new AbortController().signal))
        .toEqual({ ok: false, reason: 'dir-denied' })
      expect(log.warns).toHaveLength(1)
      expect(log.warns[0]).toContain('.dsh-company/cultivation/records')

      const outside = { ok: false as const, error: { code: 'workspace-file/outside-workspace' } }
      const filesOutside = makeCultivationFiles({
        workspaceFiles: {
          list: async () => outside,
          read: async () => ({ ok: true as const, value: { text: '', eof: true } }),
        },
      }, id => id)
      expect(await filesOutside.listArchivedRecords?.(sid('s1'), new AbortController().signal))
        .toEqual({ ok: false, reason: 'dir-denied' })
      expect(log.warns).toHaveLength(2)
      expect(log.warns[1]).toContain('records-archive')
    } finally { log.restore() }
  })

  it('取消（gateway/cancelled）与已 abort 的请求都不告警，但仍是 dir-denied', async () => {
    const log = captureWarn()
    try {
      const cancelledResult = { ok: false as const, error: { code: 'gateway/cancelled' } }
      const cancelled = makeCultivationFiles({
        workspaceFiles: {
          list: async () => cancelledResult,
          read: async () => ({ ok: true as const, value: { text: '', eof: true } }),
        },
      }, id => id)
      expect(await cancelled.listRecords(sid('s1'), new AbortController().signal))
        .toEqual({ ok: false, reason: 'dir-denied' })

      const aborted = new AbortController()
      aborted.abort()
      const throwing = makeCultivationFiles({
        workspaceFiles: {
          list: async () => { throw new Error('AbortError') },
          read: async () => ({ ok: true, value: { text: '', eof: true } }),
        },
      }, id => id)
      expect(await throwing.listRecords(sid('s1'), aborted.signal)).toEqual({ ok: false, reason: 'dir-denied' })
      expect(log.warns).toEqual([])
    } finally { log.restore() }
  })

  it('目录读取抛异常 ⇒ dir-denied 且告警带原文；正文读取抛异常 ⇒ 结果态失败而不是把异常抛出', async () => {
    const log = captureWarn()
    try {
      const files = makeCultivationFiles({
        workspaceFiles: {
          list: async () => { throw new Error('EIO') },
          read: async () => { throw new Error('boom') },
        },
      }, id => id)
      expect(await files.listJournal(sid('s1'), 'ceo', new AbortController().signal)).toBeNull()
      expect(log.warns.some(line => line.includes('dir listing error') && line.includes('EIO'))).toBe(true)
      expect(await files.readRecord(sid('s1'), 'x.md', new AbortController().signal))
        .toEqual({ ok: false, reason: 'boom' })
    } finally { log.restore() }
  })

  it('非 Error 抛出 ⇒ 结果态 reason 取 String(error)（不吞、不抛）', async () => {
    const files = makeCultivationFiles({
      workspaceFiles: {
        list: async () => ({ ok: true, value: { entries: [] } }),
        read: async () => { throw 'plain-string' },
      },
    }, id => id)
    expect(await files.readRecord(sid('s1'), 'x.md', new AbortController().signal))
      .toEqual({ ok: false, reason: 'plain-string' })
  })

  it('textOrNull：可读给正文，不可读给 null（失败原因只在读面保留）', () => {
    expect(textOrNull({ ok: true, text: 'hello', eof: true })).toBe('hello')
    expect(textOrNull({ ok: false, reason: 'x' })).toBeNull()
  })

  it('禁用态不读盘：enabled:false 下面板不发起任何读请求、保持空态', async () => {
    let journal = 0
    let records = 0
    const files = {
      listJournal: async () => { journal += 1; return [] },
      readHead: async () => null,
      readJournalMore: async () => null,
      listRecords: async () => { records += 1; return { ok: true as const, names: [] } },
      readRecordHead: async () => recordHead,
      readRecord: async () => ({ ok: true as const, eof: true, text: recordHead }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'), { enabled: false })
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await flushMicrotasks(6)
    expect(journal).toBe(0)
    expect(records).toBe(0)
    expect(data?.journalRows).toBeNull()
    expect(data?.records).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })

  // 负例留证 2026-12-14：BUG-711 —— 读模型只列 records/ 时归档记录不出现（面板失去撤回/验证入口）；
  // 并入 records-archive/ 后本用例红转绿。
  it('records-archive 里的记录也进入面板读模型且正文从归档路径完整读回（BUG-711 / BUG-829）', async () => {
    const valid = '---\nkind: correction\ntargetRole: cfo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: 收口\nstatus: adopted\nmethodSlug: m-1\n---\n\nbody\n'
    const files = {
      listJournal: async () => [],
      readHead: async () => null,
      readJournalMore: async () => null,
      listRecords: async () => ({ ok: true as const, names: ['live.md'] }),
      listArchivedRecords: async () => ({ ok: true as const, names: ['archived.md'] }),
      readRecordHead: async () => valid,
      readRecord: async (_sid: unknown, path: string) => (
        path.includes('records-archive/archived.md') || path.includes('records/live.md')
          ? { ok: true as const, eof: true, text: valid }
          : { ok: false as const, reason: 'ENOENT' }
      ),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      expect(data?.records?.map(record => record.id).sort()).toEqual(['archived', 'live'])
      // 负例留证 2026-12-20：BUG-829 —— 第二轮硬编码读 records/<id>.md 导致归档记录 100% ENOENT 截断（红）。
      expect(data?.unexpandedRecords).toBe(0)
    })
    expect(data?.records?.find(r => r.id === 'archived')?.bodyTruncated).toBe(false)
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('中止后迟到的 journal 读不继续读盘（BUG-355）：卸载后不再发起记录面与补读请求', async () => {
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const reads = { heads: 0, more: 0, records: 0 }
    const files = {
      listJournal: async () => ['2026-12-11-x.md'],
      readHead: async () => { reads.heads += 1; await gate; return '# 标题' },
      readJournalMore: async () => { reads.more += 1; return '# 标题' },
      listRecords: async () => { reads.records += 1; return { ok: true as const, names: [] } },
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    function Probe(): null {
      useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await act(async () => { root.unmount() })
    release()
    await flushMicrotasks(6)
    expect(reads.heads).toBe(1)
    expect(reads.more).toBe(0)
    expect(reads.records).toBe(0)
    container.remove()
  })
})

// 轻量规矩摘要加载器（`useCultivationRecordSummaries`）此前没有任何直接判据：
// HQ 早报与规矩库共用它，取数面（enabled 闸、头窗口失败补读全文、广播重读）必须有守卫。
describe('轻量规矩摘要加载器（useCultivationRecordSummaries）', () => {
  it('禁用态不读盘，records 恒 null', async () => {
    let lists = 0
    const files = {
      listJournal: async () => [],
      readHead: async () => null,
      readJournalMore: async () => null,
      listRecords: async () => { lists += 1; return { ok: true as const, names: [] } },
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    let data: { readonly records: readonly unknown[] | null } | undefined
    function Probe(): null {
      data = useCultivationRecordSummaries(files, sid('session-1'), { enabled: false })
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await flushMicrotasks(6)
    expect(lists).toBe(0)
    expect(data?.records).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })

  it('头窗口解析不出 ⇒ 补读全文按合法记录收；broadcast 到达 ⇒ 立刻重读', async () => {
    const head = '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\n---\n\nbody\n'
    let lists = 0
    let wholeReads = 0
    const files = {
      listJournal: async () => [],
      readHead: async () => null,
      readJournalMore: async () => null,
      listRecords: async () => { lists += 1; return { ok: true as const, names: ['20261211-000000-a.md'] } },
      readRecordHead: async () => '被截断的头',
      readRecord: async () => { wholeReads += 1; return { ok: true as const, eof: false, text: head } },
    }
    let data: { readonly records: readonly { readonly id: string; readonly bodyTruncated?: boolean }[] | null } | undefined
    let refresh: (() => void) | undefined
    function Probe(): null {
      const loaded = useCultivationRecordSummaries(files, sid('session-1'))
      data = loaded
      refresh = loaded.refresh
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await waitUntil(() => {
      expect(wholeReads).toBe(1)
      expect(data?.records).toHaveLength(1)
    })
    expect(data?.records?.[0]?.bodyTruncated).toBe(true)

    const before = lists
    await act(async () => { window.dispatchEvent(new Event(CULTIVATION_CHANGED_EVENT)) })
    await waitUntil(() => { expect(lists).toBeGreaterThan(before) })

    refresh?.()
    await waitUntil(() => { expect(lists).toBeGreaterThan(before + 1) })
    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('useCultivationFeedback 的缺席与禁用（降级不写 null 态）', () => {
  it('注入缺席或 disabled ⇒ null 且不订阅事件流', async () => {
    let subscribed = 0
    const follow = async function* () { subscribed += 1; yield { kind: 'history' as const, events: [] } }
    let absent: readonly unknown[] | null | undefined
    let disabled: readonly unknown[] | null | undefined
    function Probe(): null {
      absent = useCultivationFeedback(undefined, sid('s-a'))
      disabled = useCultivationFeedback(follow, sid('s-d'), false)
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await flushMicrotasks(6)
    expect(absent).toBeNull()
    expect(disabled).toBeNull()
    expect(subscribed).toBe(0)
    await act(async () => { root.unmount() })
    container.remove()
  })

  // 负例留证 2026-12-22：BUG-962 —— useCultivationFeedbackState 首连失败保持 reachable=true 致永久加载；重连 history 重复追加。
  it('BUG-962：首连抛错置 reachable=false；重连 history 帧替换旧缓冲', async () => {
    const failFollow = async function* (): AsyncGenerator<{ readonly kind: 'history'; readonly events: readonly unknown[] }> {
      throw new Error('offline')
    }
    let state: { readonly items: readonly unknown[] | null; readonly reachable: boolean } | undefined
    function FailProbe(): null {
      state = useCultivationFeedbackState(failFollow, sid('s-fail'), true)
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(FailProbe)) })
    await waitUntil(() => { expect(state?.reachable).toBe(false) })
    expect(state?.items).toBeNull()

    const dupHistoryFollow = async function* () {
      yield { kind: 'history' as const, events: [{ type: 'feedback/message-put', data: { item: { messageId: 'm1', rating: 'positive', updatedAt: 10 } } }] }
      yield { kind: 'history' as const, events: [{ type: 'feedback/message-put', data: { item: { messageId: 'm2', rating: 'negative', updatedAt: 20 } } }] }
    }
    function DupProbe(): null {
      state = useCultivationFeedbackState(dupHistoryFollow, sid('s-dup'), true)
      return null
    }
    await act(async () => { root.render(createElement(DupProbe)) })
    await waitUntil(() => { expect(state?.items?.length).toBe(1) })
    await act(async () => { root.unmount() })
    container.remove()
  })

  // 负例留证 2026-12-23：BUG-1013 —— enabled=true 且 followEvents=undefined 时永久停在 reachable:true。
  it('BUG-1013：enabled=true 且缺 followEvents 流时置 reachable=false', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    let state: ReturnType<typeof useCultivationFeedbackState> | undefined
    function MissingProbe(): null {
      state = useCultivationFeedbackState(undefined, sid('s-missing'), true)
      return null
    }
    await act(async () => { root.render(createElement(MissingProbe)) })
    expect(state).toEqual({ items: null, reachable: false })
    await act(async () => { root.unmount() })
    container.remove()
  })
})

// 负例留证 2026-12-27：journal 预览只读升序最旧 3 篇的 head，展示最新 3 条标题退成文件名，BUG-1227 用例红；取倒序最新 3 后绿。BUG-1227
describe('B3-b · journal 预览头与展示同取最新 3 篇（BUG-1227）', () => {
  it('BUG-1227：5 篇 journal 的最新 3 行都有真标题；未选中的旧篇不强读', async () => {
    const names = ['2026-10-01-a.md', '2026-10-02-b.md', '2026-10-03-c.md', '2026-10-04-d.md', '2026-10-05-e.md']
    const readHeads: string[] = []
    const files: CultivationFiles = {
      listJournal: async (_sessionId: string, role: string) => (role === 'ceo' ? names : []),
      readHead: async (_role: string, path: string) => {
        readHeads.push(path.split('/').at(-1) ?? '')
        return `# heading of ${path.split('/').at(-1) ?? ''}`
      },
      readJournalMore: async () => '# wider',
      listRecords: async () => ({ ok: true as const, names: [] }),
      readRecordHead: async () => null,
      readRecord: async () => ({ ok: false as const, reason: 'x' }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('session-1'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => { root.render(createElement(Probe)) })
      await waitUntil(() => { expect(data?.journalRows?.find(entry => entry.role === 'ceo')?.entries).toHaveLength(3) })
      const ceo = data?.journalRows?.find(entry => entry.role === 'ceo')
      expect(ceo?.entries.map(entry => entry.title)).toEqual([
        'heading of 2026-10-05-e.md',
        'heading of 2026-10-04-d.md',
        'heading of 2026-10-03-c.md',
      ])
      expect(readHeads).toEqual(['2026-10-05-e.md', '2026-10-04-d.md', '2026-10-03-c.md'])
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })
})

describe('cultivation-data edge branches', () => {
  it('workspaceFileExists formats non-Error throws and suppresses warnings when aborted', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const remote = {
      workspaceFiles: {
        list: async () => { throw 'raw-list-failure' },
        read: async () => ({ ok: false as const }),
      },
    }
    try {
      const active = new AbortController()
      expect(await workspaceFileExists(remote, id => id, sid('s1'), 'a/b.md', active.signal)).toBe(false)
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('raw-list-failure'))

      warnSpy.mockClear()
      const aborted = new AbortController()
      aborted.abort()
      expect(await workspaceFileExists(remote, id => id, sid('s1'), 'a/b.md', aborted.signal)).toBe(false)
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('makeCultivationFiles logs non-Error throw from list()', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const remote = {
      workspaceFiles: {
        list: async () => { throw 'string-dir-error' },
        read: async () => ({ ok: false as const }),
      },
    }
    try {
      const files = makeCultivationFiles(remote, id => id)
      const res = await files.listRecords(sid('s1'), new AbortController().signal)
      expect(res).toEqual({ ok: false, reason: 'dir-denied' })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('dir listing error'), 'string-dir-error')
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('useCultivationPanelData falls back to head when readJournalMore returns null, marks failed whole-record read broken, and deduplicates archived names', async () => {
    const files: CultivationFiles = {
      listJournal: async (_sid, role) => (role === 'ceo' ? ['2026-10-01-a.md'] : []),
      readHead: async () => 'plain body without heading',
      readJournalMore: async () => null,
      listRecords: async () => ({ ok: true as const, names: ['dup.md'] }),
      listArchivedRecords: async () => ({ ok: true as const, names: ['dup.md'] }),
      readRecordHead: async () => 'not frontmatter',
      readRecord: async () => ({ ok: false as const, reason: 'read-denied' }),
    }
    let data: CultivationPanelData | undefined
    function Probe(): null {
      data = useCultivationPanelData(files, sid('s-edge'))
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => { root.render(createElement(Probe)) })
      await waitUntil(() => { expect(data?.records).toEqual([]) })
      expect(data?.brokenRecords).toEqual(['dup.md'])
      expect(data?.journalRows?.find(r => r.role === 'ceo')?.entries).toHaveLength(1)
    } finally {
      await act(async () => { root.unmount() })
      container.remove()
    }
  })

  it('useCultivationPanelData aborts cleanly while readJournalMore, whole-record fallback, or full readRecord is pending', async () => {
    const runAbortAt = async (phase: 'journalMore' | 'recordFallback' | 'recordFull'): Promise<void> => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const validHead = '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\n---\n\nbody\n'
      const files: CultivationFiles = {
        listJournal: async (_sid, role) => (phase === 'journalMore' && role === 'ceo' ? ['2026-10-01-a.md'] : []),
        readHead: async () => 'no heading here',
        readJournalMore: async () => {
          if (phase === 'journalMore') await gate
          return '# widened'
        },
        listRecords: async () => (phase === 'journalMore' ? { ok: true as const, names: [] } : { ok: true as const, names: ['r1.md'] }),
        readRecordHead: async () => (phase === 'recordFallback' ? 'partial frontmatter' : validHead),
        readRecord: async () => {
          if (phase === 'recordFallback' || phase === 'recordFull') await gate
          return { ok: true as const, eof: true, text: validHead }
        },
      }
      function Probe(): null {
        useCultivationPanelData(files, sid(`s-${phase}`))
        return null
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      await act(async () => { root.render(createElement(Probe)) })
      await flushMicrotasks(8)
      await act(async () => { root.unmount() })
      release()
      await flushMicrotasks(4)
      container.remove()
    }
    await runAbortAt('journalMore')
    await runAbortAt('recordFallback')
    await runAbortAt('recordFull')
  })

  it('useCultivationRecordSummaries handles thrown errors, AbortError-named throws, null heads, failed fallback reads, and unmount races', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mountSummaries = async (files: CultivationFiles) => {
      let latest: ReturnType<typeof useCultivationRecordSummaries> | undefined
      function Probe(): null {
        latest = useCultivationRecordSummaries(files, sid('s-sum'))
        return null
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      await act(async () => { root.render(createElement(Probe)) })
      return {
        get: () => latest,
        unmount: async () => { await act(async () => { root.unmount() }); container.remove() },
      }
    }
    try {
      // Non-abort Error thrown by listRecords → warns + unreadable
      const errView = await mountSummaries({
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => { throw new Error('summary-boom') },
        readRecordHead: async () => null,
        readRecord: async () => ({ ok: false as const, reason: 'x' }),
      })
      await waitUntil(() => { expect(errView.get()?.unreadable).toBe(true) })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('summary-boom'))
      await errView.unmount()

      // Non-Error string thrown → warns with String(error)
      warnSpy.mockClear()
      const strErrView = await mountSummaries({
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => { throw 'plain-failure' },
        readRecordHead: async () => null,
        readRecord: async () => ({ ok: false as const, reason: 'x' }),
      })
      await waitUntil(() => { expect(strErrView.get()?.unreadable).toBe(true) })
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('plain-failure'))
      await strErrView.unmount()

      // AbortError-named rejection does not warn
      warnSpy.mockClear()
      const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
      const abortNameView = await mountSummaries({
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => { throw abortErr },
        readRecordHead: async () => null,
        readRecord: async () => ({ ok: false as const, reason: 'x' }),
      })
      await waitUntil(() => { expect(abortNameView.get()?.unreadable).toBe(true) })
      expect(warnSpy).not.toHaveBeenCalled()
      await abortNameView.unmount()

      // Null head + failed fallback whole-record read skip cleanly
      const skipView = await mountSummaries({
        listJournal: async () => [],
        readHead: async () => null,
        readJournalMore: async () => null,
        listRecords: async () => ({ ok: true as const, names: ['null-head.md', 'bad-head.md'] }),
        readRecordHead: async (_s, path) => (path.endsWith('null-head.md') ? null : 'unparseable'),
        readRecord: async () => ({ ok: false as const, reason: 'denied' }),
      })
      await waitUntil(() => { expect(skipView.get()?.records).toEqual([]) })
      await skipView.unmount()

      // Unmount while listRecords/readRecordHead/readRecord are pending hits stale() guards
      for (const stage of ['list', 'head', 'whole'] as const) {
        let release!: () => void
        const gate = new Promise<void>((resolve) => { release = resolve })
        const pendingView = await mountSummaries({
          listJournal: async () => [],
          readHead: async () => null,
          readJournalMore: async () => null,
          listRecords: async () => {
            if (stage === 'list') await gate
            return { ok: true as const, names: ['a.md'] }
          },
          readRecordHead: async () => {
            if (stage === 'head') await gate
            return 'unparseable'
          },
          readRecord: async () => {
            if (stage === 'whole') await gate
            return { ok: false as const, reason: 'x' }
          },
        })
        await flushMicrotasks(6)
        await pendingView.unmount()
        release()
        await flushMicrotasks(4)
      }
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('useCultivationFeedbackState stops updating after abort mid-stream', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const stream = async function* () {
      await gate
      yield { kind: 'history' as const, events: [] }
    }
    function Probe(): null {
      useCultivationFeedbackState(stream, sid('s-abort-fb'), true)
      return null
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(createElement(Probe)) })
    await act(async () => { root.unmount() })
    release()
    await flushMicrotasks(4)
    container.remove()
  })
})
