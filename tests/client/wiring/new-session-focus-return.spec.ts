// @vitest-environment happy-dom
// 负例留证 2026-12-05：把 `shouldReturnComposerFocus` 的「会话未变」判据去掉（或摘掉安装器）⇒ 本文件 BUG-572 的用例红。BUG-572
/** 「新会话」no-op 之后把焦点还给 composer（包内降级，vendor 零改动）。 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  installNewSessionFocusReturn,
  shouldReturnComposerFocus,
} from '../../../packages/company-pack/src/client/wiring/new-session-focus-return.ts'

const NEW_SESSION = '新建会话'

/** 造一个与 vendor 同形的「新建会话」按钮。 */
function button(): HTMLButtonElement {
  const element = document.createElement('button')
  element.setAttribute('aria-label', NEW_SESSION)
  document.body.append(element)
  return element
}

/** 等一个宏任务（安装器在 setTimeout(0) 后判定）。 */
const tick = (): Promise<void> => new Promise(resolve => { window.setTimeout(resolve, 0) })

describe('shouldReturnComposerFocus（BUG-572）', () => {
  it('会话没变 + 焦点仍在按钮 ⇒ 归还焦点', () => {
    expect(shouldReturnComposerFocus({ sessionBefore: 's1', sessionAfter: 's1', activeElementIsTrigger: true })).toBe(true)
  })

  it('会话变了（上游已自行聚焦）/ 焦点已离开按钮 / 原本无会话 ⇒ 不插手', () => {
    expect(shouldReturnComposerFocus({ sessionBefore: 's1', sessionAfter: 's2', activeElementIsTrigger: true })).toBe(false)
    expect(shouldReturnComposerFocus({ sessionBefore: 's1', sessionAfter: 's1', activeElementIsTrigger: false })).toBe(false)
    expect(shouldReturnComposerFocus({ sessionBefore: undefined, sessionAfter: undefined, activeElementIsTrigger: true })).toBe(false)
  })
})

describe('installNewSessionFocusReturn（BUG-572）', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('空白会话上再点「新建会话」⇒ 焦点交给 composer', async () => {
    const trigger = button()
    const focused: string[] = []
    const dispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => 's1',
      focusComposer: (sessionId) => { focused.push(sessionId); return true },
    })
    trigger.focus()
    trigger.click()
    await tick()
    expect(focused).toEqual(['s1'])
    dispose()
  })

  it('会话已切换（activeElement 停在新按钮上但 id 变了）⇒ 不抢上游焦点', async () => {
    const trigger = button()
    let session = 's1'
    const focused: string[] = []
    const dispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => session,
      focusComposer: (sessionId) => { focused.push(sessionId); return true },
    })
    trigger.focus()
    trigger.click()
    session = 's2'
    await tick()
    expect(focused).toEqual([])
    dispose()
  })

  it('其他按钮 / 焦点已离开按钮 ⇒ 不动', async () => {
    const other = document.createElement('button')
    other.setAttribute('aria-label', '打开右侧边栏')
    document.body.append(other)
    const focused: string[] = []
    const dispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => 's1',
      focusComposer: (sessionId) => { focused.push(sessionId); return true },
    })
    other.focus()
    other.click()
    await tick()
    expect(focused).toEqual([])

    const trigger = button()
    trigger.focus()
    trigger.click()
    ;(document.body as HTMLElement).focus()
    await tick()
    expect(focused).toEqual([])
    dispose()
  })
})
