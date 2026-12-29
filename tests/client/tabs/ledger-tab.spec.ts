// @vitest-environment happy-dom
/**
 * 台账页签 ready 路径的渲染判据（R5-09，2026-11-03）。
 *
 * 为什么补：`client-face.spec.ts` 此前用「源码里出现 parseMotionLedger」证明台账页签在解析，
 * 但没证明解析结果真的渲染出来。这里真挂 `LedgerTab`，喂一段合法台账，断言统计、行、成品标记。
 * **不主张**真文件读取/30s 轮询（`useWorkspaceText` 的时序归真页面）；只钉 ready 渲染。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LedgerSummary, LedgerTab, ledgerBannerOf } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { compareLedgerDateDesc } from '../../../packages/company-pack/src/client/contract/ledger-helpers.tsx'
import { en } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { translateWithLocaleRuntime as translateWith } from '../../support/company-slot-runtime.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}

const SAMPLE = [
  '| slug | date | type | participants | wallClock | deliverable | summary |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  '| 2026-10-30-demo | 2026-10-30 | decision | CEO/CFO | 12m | ✅ | 结论 A |',
].join('\n')

let mounted: Root | null = null
afterEach(() => {
  act(() => { mounted?.unmount() })
  mounted = null
  document.body.innerHTML = ''
})

function props(over: Record<string, unknown> = {}) {
  return {
    sessionId: 'session-test',
    readLedger: async () => ({ ok: true as const, eof: true, text: SAMPLE }),
    useTabInfo: () => ({ tab: { id: 'tab-1', contentId: 'dsh-company-pack/ledger' } }),
    floatTab: () => {},
    unfloatTab: () => {},
    ...over,
  } as never
}

async function mount(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.append(host)
  mounted = createRoot(host)
  await act(async () => { mounted?.render(element) })
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
  return host
}

describe('台账页签 ready 路径（R5-09）', () => {
  it('合法台账渲染统计、行与成品标记（不是只读源码断言）', async () => {
    const host = await mount(createElement(LedgerTab, props()))
    expect(host.textContent).toContain('共 1 场动议')
    expect(host.textContent).toContain('成品 1')
    expect(host.textContent).toContain('2026-10-30-demo')
    expect(host.textContent).toContain('2026-10-30 · 决策 · CEO/CFO')
    expect(host.textContent).toContain('结论 A')
    expect(host.textContent).toContain('成品')
  })

  it('读不到台账时明确不可读，不静默空面板', async () => {
    const host = await mount(createElement(LedgerTab, props({ readLedger: async () => ({ ok: false as const, reason: 'missing' }) })))
    expect(host.textContent).toContain('台账暂不可读')
  })
})

describe('ledger date ordering helpers', () => {
  it('invalid dates sort last and remain stable with each other', () => {
    expect(compareLedgerDateDesc({ date: 'n/a' }, { date: '2026-01-01' })).toBe(1)
    expect(compareLedgerDateDesc({ date: 'n/a' }, { date: 'n/a' })).toBe(0)
  })
})


// 截断 ≠ 完整：300 行台账只读 240 行时，面板必须自己说「只读了前 N 行」。
describe('ledgerBannerOf：不可读 / 截断 / 正常', () => {
  it('不可读 ⇒ ledger.unreadable', () => {
    expect(ledgerBannerOf({ status: 'unreadable' })).toEqual({ key: 'ledger.unreadable' })
  })

  it('读到但文件更长 ⇒ ledger.truncated 带上限', () => {
    expect(ledgerBannerOf({ status: 'ready', truncated: true })).toEqual({ key: 'ledger.truncated', params: { limit: 240 } })
  })

  it('读完 ⇒ 无提示（不制造噪声）', () => {
    expect(ledgerBannerOf({ status: 'ready', truncated: false })).toBeNull()
  })
})

// 坏行必须可见（BUG-303）：4 行动议里 2 行格式不符时，面板不能只报「共 2 场」而不说它跳过了什么。
// 负例留证 2026-11-22：把 parseMotionLedger 的坏行分支改回静默 continue 后 `vitest run tests/client/tabs/ledger-tab.spec.ts` 1 failed（面板不提示跳过）；
// 还原后 6/6 绿。BUG-303
describe('LedgerTab · 坏行提示（BUG-303）', () => {
  it('有坏行 ⇒ 出现「有 N 行格式不符已被跳过」', async () => {
    const text = [
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      '| a | 2026-11-22 | decision | CEO | 1h | ✅ | 结论一 |',
      '| 坏 | 少 | 列 |',
    ].join('\n')
    const host = await mount(createElement(LedgerTab, props({ readLedger: async () => ({ ok: true as const, eof: true, text }) })))
    expect(host.textContent).toContain('行格式不符已被跳过')
    expect(host.textContent).toContain('共 1 场动议')
  })
})

// 表头不符必须可见（BUG-311）：否则「共 0 场」会被读成「台账是空的」。
// 负例留证 2026-11-22：把 headerOk 恒置 true 后 `vitest run tests/client/tabs/ledger-tab.spec.ts` 1 failed（面板不提示表头不符）。BUG-311
describe('LedgerTab · 表头不符（BUG-311）', () => {
  it('表头写错一个词 ⇒ 出「表头与两种口径都对不上」', async () => {
    const text = [
      '| slug | date | type | 参与方 | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      '| a | 2026-11-22 | decision | CEO | 1h | ✅ | 结论一 |',
    ].join('\n')
    const host = await mount(createElement(LedgerTab, props({ readLedger: async () => ({ ok: true as const, eof: true, text }) })))
    expect(host.textContent).toContain('表头与两种口径都对不上')
  })

  it('W2：支持动议即时搜索与点击条目直达 company-motion 动议卷宗', async () => {
    const openMotion = vi.fn()
    const multi = [
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| alpha-pricing | 2026-11-28 | decision | CEO/CFO | 8m | ✅ | 确认毛利底线 |',
      '| beta-launch | 2026-11-27 | production | CEO/VP-Eng | 15m | ✅ | 完成上线方案 |',
    ].join('\n')
    const host = await mount(createElement(LedgerTab, props({
      readLedger: async () => ({ ok: true as const, eof: true, text: multi }),
      openMotion,
    })))
    const search = host.querySelector('[data-ledger-search]') as HTMLInputElement
    expect(search).not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'pricing')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('alpha-pricing')
    expect(host.textContent).not.toContain('beta-launch')

    const link = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('alpha-pricing')) as HTMLButtonElement
    await act(async () => { link.click() })
    expect(openMotion).toHaveBeenCalledWith('session-test', 'alpha-pricing')

    // 负例留证 2026-11-28：LedgerTab 零动议/搜索无命中白板且切 sessionId 残留旧 query（BUG-418）；补齐空态、清空按钮与切会话复位即绿。BUG-418
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'does-not-exist')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('没有匹配「does-not-exist」')
    const clearBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('清空搜索'))!
    expect(clearBtn).not.toBeUndefined()
    await act(async () => { clearBtn.click() })
    expect(search.value).toBe('')
    expect(host.textContent).toContain('beta-launch')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'pricing')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const hostSwitched = await mount(createElement(LedgerTab, props({
      sessionId: 'session-other',
      readLedger: async () => ({ ok: true as const, eof: true, text: multi }),
      openMotion,
    })))
    expect((hostSwitched.querySelector('[data-ledger-search]') as HTMLInputElement).value).toBe('')

    const emptyTable = '| slug | date | type | participants | wallClock | deliverable | summary |\n|---|---|---|---|---|---|---|\n'
    const emptyHost = await mount(createElement(LedgerTab, props({
      readLedger: async () => ({ ok: true as const, eof: true, text: emptyTable }),
    })))
    expect(emptyHost.textContent).toContain('还没有记录在案的动议')
  })
})

const LONG_FIXTURE = 'V4 达标，反事实未达标的原因是修复前的占位缺陷；真实缺陷已修复，结论保留对应来源与复核记录。'.repeat(3)
const SHORT_FIXTURE = '方向批做、只批只读窄口径（首月赠送、按日硬顶），owner 未指派不启动'

describe('LedgerSummary（长短摘要首屏、内联加粗与全文/收起交互）', () => {
  it('超长摘要：首帧就给可聚焦的全文入口，且摘要本体不挂 title', () => {
    expect(LONG_FIXTURE.length, 'fixture 必须超过 120 字首屏提示阈值').toBeGreaterThan(120)
    const html = renderToStaticMarkup(createElement(LedgerSummary, { summary: LONG_FIXTURE }))
    expect(html, '超长摘要没有全文入口 ⇒ 只能 hover，触屏/键盘读不全').toContain('查看完整结论')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toMatch(/<span[^>]*title=/)
  })

  it('短摘要：不预置入口；120 字阈值不预置、121 字起预置', () => {
    expect(SHORT_FIXTURE.length).toBeLessThanOrEqual(120)
    const html = renderToStaticMarkup(createElement(LedgerSummary, { summary: SHORT_FIXTURE }))
    expect(html).not.toContain('查看完整结论')
    expect(html).toContain(SHORT_FIXTURE)
    expect(renderToStaticMarkup(createElement(LedgerSummary, { summary: '结'.repeat(120) }))).not.toContain('查看完整结论')
    expect(renderToStaticMarkup(createElement(LedgerSummary, { summary: '结'.repeat(121) }))).toContain('查看完整结论')
  })

  it('成对的 ** 渲染成 <strong>，落单的 ** 不吞字', () => {
    const html = renderToStaticMarkup(createElement(LedgerSummary, {
      summary: '**今天不进**：不投一分钱、不增一人、不设一点、不对外承诺一个价一个日期',
    }))
    expect(html).not.toContain('**')
    expect(html).toContain('<strong>今天不进</strong>')
    expect(renderToStaticMarkup(createElement(LedgerSummary, { summary: '单边记号 ** 后面还有正文' }))).toContain('后面还有正文')
  })

  it('长摘要给「展开摘要」入口，点开变「收起摘要」并切换 aria-expanded；短摘要不给入口', async () => {
    const findToggle = (root: HTMLElement): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find(node => node.textContent?.includes('展开摘要') || node.textContent?.includes('收起摘要'))
    const host = await mount(createElement(LedgerSummary, { summary: '这是一条超过一百二十字的摘要。'.repeat(12) }))
    const open = findToggle(host)
    expect(open).toBeDefined()
    expect(open?.textContent).toContain('展开摘要')
    expect(open?.getAttribute('aria-expanded')).toBe('false')
    await act(async () => { open?.click() })
    const close = findToggle(host)
    expect(close?.textContent).toContain('收起摘要')
    expect(close?.getAttribute('aria-expanded')).toBe('true')

    const shortHost = await mount(createElement(LedgerSummary, { summary: '短摘要' }))
    expect(findToggle(shortHost)).toBeUndefined()
  })
})

describe('LedgerTab & LedgerSummary i18n', () => {
  const tEn = translateWith(en)

  it('en：LedgerSummary 长结论给 Full summary / View the full conclusion，零中文', () => {
    const html = renderToStaticMarkup(createElement(LedgerSummary, {
      summary: 'A long summary sentence to trigger expansion. '.repeat(8),
      t: tEn,
    }))
    expect(html).toContain('Full summary')
    expect(html).toContain('View the full conclusion')
    expect(html).not.toContain('收起')
    assertEnglishUiClean(html, 'LedgerSummary en')
  })

  it('en：填充旧盘中文类型/坏行/截断与不可读态均翻译为干净英文', async () => {
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| alpha-motion | 2026-11-20 | 决策 | CEO, CFO | 2m | ✅ | Approved plan |',
      '| bad-row-only-two-cells | 2026-11-21 |',
    ].join('\n')
    const host = await mount(createElement(LedgerTab, props({
      t: tEn,
      readLedger: async () => ({ ok: true as const, eof: false, text: ledgerMd }),
    })))
    expect(host.textContent).toContain('Decision')
    expect(host.textContent).toContain('rows were skipped as malformed')
    assertEnglishUiClean(host.textContent ?? '', 'LedgerTab populated+truncated+badRows en')

    const errHost = await mount(createElement(LedgerTab, props({
      t: tEn,
      readLedger: async () => ({ ok: false as const, reason: 'EACCES' }),
    })))
    expect(errHost.textContent).toContain('Ledger unavailable')
    assertEnglishUiClean(errHost.textContent ?? '', 'LedgerTab unreadable en')

    // 未知类型原样保留，缺 t 回调退默认译者
    const customHost = await mount(createElement(LedgerTab, props({
      t: undefined,
      readLedger: async () => ({
        ok: true as const,
        eof: true,
        text: '| slug | date | type | participants | wallClock | deliverable | summary |\n|---|---|---|---|---|---|---|\n| custom-m | 2026-11-22 | bespoke | CEO | 1m | — | note |\n',
      }),
    })))
    expect(customHost.textContent).toContain('bespoke')
  })

  it('UI-16 / UI-17 / UI-21：按日期倒序展示，顶栏不露墙钟未记（收进维护折叠），EN 单复数语法正确', async () => {
    const tEn = translateWith(en)
    const unsorted = [
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      '| old-m | 2026-09-01 | decision | CEO | — | — | Old |',
      '| new-m | 2026-12-28 | decision | CEO | 5m | ✅ | New |',
    ].join('\n')
    const hostZh = await mount(createElement(LedgerTab, props({
      readLedger: async () => ({ ok: true as const, eof: true, text: unsorted }),
    })))
    const textZh = hostZh.textContent ?? ''
    expect(textZh.indexOf('new-m')).toBeGreaterThanOrEqual(0)
    expect(textZh.indexOf('old-m')).toBeGreaterThan(textZh.indexOf('new-m'))
    const summaryText = hostZh.querySelector('[data-ledger-summary]')?.textContent ?? textZh
    expect(summaryText).not.toContain('墙钟未记')
    const detailsText = hostZh.querySelector('details')?.textContent ?? ''
    expect(detailsText).toContain('未记')

    const singleEn = [
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      '| solo-m | 2026-12-28 | decision | CEO | 5m | ✅ | Solo |',
    ].join('\n')
    const hostEn = await mount(createElement(LedgerTab, props({
      t: tEn,
      readLedger: async () => ({ ok: true as const, eof: true, text: singleEn }),
    })))
    expect(hostEn.textContent).toContain('1 motion')
    expect(hostEn.textContent).not.toContain('1 motions')
    expect(hostEn.textContent).toContain('1 deliverable')
    expect(hostEn.textContent).not.toContain('1 deliverables')
  })

  it('Wave 3 UI-31: unreadable banner renders a retry button that re-invokes readLedger', async () => {
    let calls = 0
    const host = await mount(createElement(LedgerTab, props({
      readLedger: async () => {
        calls += 1
        return calls === 1
          ? { ok: false as const, reason: 'EIO' }
          : {
            ok: true as const,
            eof: true,
            text: '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n|---|---|---|---|---|---|---|\n| recovered | 2026-12-29 | 决策 | CEO | 1m | ✅ | Recovered |',
          }
      },
    })))
    const retryBtn = host.querySelector('[data-ledger-retry]') as HTMLButtonElement | null
    expect(retryBtn).not.toBeNull()
    await act(async () => {
      retryBtn!.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(calls).toBe(2)
    expect(host.textContent).toContain('recovered')
  })
})
