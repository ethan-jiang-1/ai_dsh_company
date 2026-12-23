/**
 * 窗口标题 / 角色色条的纯计算（2026-11-03 D2/D5 从 registerTitle 抽出）。
 * 四个分支：无当前会话 / 有 preset / 未知 preset / 空标题；DOM 写入与订阅归 registerTitle 的 effect。
 */
import { describe, expect, it } from 'vitest'
import { applyTitleSnapshot, titleUpdateFor } from '../../../packages/company-pack/src/client/wiring/title-state.ts'
import { en } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean, translateWith } from '../../support/i18n-assertions.ts'

const roleShort = { ceo: 'CEO', 'vp-eng': 'E' }
const titleOf = (row: { title?: string }) => row.title

const row = (over = {}) => ({ id: 's1', retainedBy: { mainView: 1 }, title: '问候', ...over })

describe('titleUpdateFor', () => {
  it('无当前会话 → 不写 title，不写 role', () => {
    expect(titleUpdateFor({ current: undefined, preset: null, roleShort, titleOf })).toEqual({})
  })

  it('ceo + 标题 → 【CEO】问候 / role=ceo', () => {
    expect(titleUpdateFor({ current: row(), preset: 'ceo', roleShort, titleOf }))
      .toEqual({ title: '【CEO】问候', role: 'ceo' })
  })

  it('未知 preset → 保留原题，不写 role', () => {
    expect(titleUpdateFor({ current: row(), preset: 'mystery', roleShort, titleOf }))
      .toEqual({ title: '问候' })
  })

  it('ceo + 空/缺失标题 → 只写 role，不改 title', () => {
    expect(titleUpdateFor({ current: row({ title: '' }), preset: 'ceo', roleShort, titleOf }))
      .toEqual({ role: 'ceo' })
    expect(titleUpdateFor({ current: row({ title: undefined }), preset: 'ceo', roleShort, titleOf }))
      .toEqual({ role: 'ceo' })
  })

  it('preset=null + 标题 → 原题无 role', () => {
    expect(titleUpdateFor({ current: row(), preset: null, roleShort, titleOf }))
      .toEqual({ title: '问候' })
  })

  it('en：传入 en translator 时使用 [CEO] 而非【CEO】', () => {
    const updated = titleUpdateFor({ current: row({ title: 'Hello' }), preset: 'ceo', roleShort, titleOf, t: translateWith(en) })
    expect(updated).toEqual({ title: '[CEO] Hello', role: 'ceo' })
    assertEnglishUiClean(updated.title ?? '', 'titleUpdateFor en')
  })

  // 负例留证 2026-12-04：BUG-518 —— registerTitle 在离开公司会话（current 变 undefined / title 缺失）时不恢复 document.title ⇒ 浏览器标签页永久残留【CEO】标题，红；
  // 恢复 baseTitle 后绿。
  it('BUG-518：切离公司会话（current=undefined）时恢复初始应用标题而非滞留【CEO】标题', () => {
    const doc = { title: 'DeepSeek Harness', role: undefined as string | undefined }
    const tracker = applyTitleSnapshot('DeepSeek Harness')
    const setCeo = tracker.apply(titleUpdateFor({ current: row({ title: 'Roadmap' }), preset: 'ceo', roleShort, titleOf }))
    if (setCeo.title !== undefined) doc.title = setCeo.title
    expect(doc.title).toBe('【CEO】Roadmap')

    const leftSession = tracker.apply(titleUpdateFor({ current: undefined, preset: null, roleShort, titleOf }))
    expect(leftSession.title).toBe('DeepSeek Harness')
    expect(leftSession.role).toBeUndefined()
  })

  // 负例留证 2026-12-23：BUG-1107 —— titleUpdateFor 未做 Object.hasOwn 导致 constructor/toString 命中原型方法。
  it('BUG-1107：preset 为 constructor / toString 时不把原型函数插进标题或 role', () => {
    expect(titleUpdateFor({ current: row(), preset: 'constructor', roleShort, titleOf })).toEqual({ title: '问候' })
    expect(titleUpdateFor({ current: row(), preset: 'toString', roleShort, titleOf })).toEqual({ title: '问候' })
  })
})
