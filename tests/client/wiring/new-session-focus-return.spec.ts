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
const tick = (): Promise<void> => new Promise((resolve) => { window.setTimeout(resolve, 0) })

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
    ;(document.body).focus()
    await tick()
    expect(focused).toEqual([])
    dispose()
  })

  // 负例留证 2026-12-07：BUG-606 —— 仅比对顶栏「新建会话」或冒泡期被 stopPropagation 截断时工作区 + 按钮焦点未归还红；capture 期监听 + workspaceNewSessionLabel 模板匹配后绿。
  it('BUG-606：工作区行内 + 按钮（「在“...”中新建会话」/「New session in ...」）空白 no-op 后同样归还焦点给 composer', async () => {
    const wsBtnZh = document.createElement('button')
    wsBtnZh.setAttribute('aria-label', '在“company-workspace”中新建会话')
    // 对齐上游 ui-workspace Rows.tsx:338 —— 工作区行内 `+` 按钮点击时调 stopPropagation()
    wsBtnZh.addEventListener('click', (e) => { e.stopPropagation() })
    const wsBtnEn = document.createElement('button')
    wsBtnEn.setAttribute('aria-label', 'New session in company-workspace')
    wsBtnEn.addEventListener('click', (e) => { e.stopPropagation() })
    document.body.append(wsBtnZh, wsBtnEn)

    const focused: string[] = []
    let template = '在“{name}”中新建会话'
    const dispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      workspaceNewSessionLabel: (name: string) => template.replace('{name}', name),
      currentSession: () => 's1',
      focusComposer: (sessionId) => { focused.push(sessionId); return true },
    })

    wsBtnZh.focus()
    wsBtnZh.click()
    await tick()
    expect(focused).toEqual(['s1'])

    template = 'New session in {name}'
    wsBtnEn.focus()
    wsBtnEn.click()
    await tick()
    expect(focused).toEqual(['s1', 's1'])
    dispose()
  })

  it('忽略空 aria-label / 非元素 / 非按钮 / 缺占位模板，且覆盖同步 settle、空会话退出与 dispose 清计时器', async () => {
    const plain = document.createElement('div')
    const emptyAria = document.createElement('button')
    emptyAria.setAttribute('aria-label', '')
    const nonTplBtn = document.createElement('button')
    nonTplBtn.setAttribute('aria-label', 'exact-match')
    document.body.append(plain, emptyAria, nonTplBtn)

    let pattern = 'exact-match'
    let curSession: string | undefined = undefined
    const syncFocused: string[] = []
    const origDefaultView = Object.getOwnPropertyDescriptor(document, 'defaultView')
    Object.defineProperty(document, 'defaultView', { value: null, configurable: true })
    let syncDispose = (): void => {}
    try {
      syncDispose = installNewSessionFocusReturn(document, {
        newSessionLabel: () => NEW_SESSION,
        workspaceNewSessionLabel: () => pattern,
        currentSession: () => curSession,
        focusComposer: (id) => { syncFocused.push(id); return true },
      })
      document.dispatchEvent(new Event('click'))
      plain.click()
      emptyAria.click()
      curSession = 's-sync'
      nonTplBtn.focus()
      nonTplBtn.click()
      expect(syncFocused).toEqual(['s-sync'])
      pattern = '{name}'
      curSession = undefined
      nonTplBtn.click()
    } finally {
      syncDispose()
      if (origDefaultView === undefined) Reflect.deleteProperty(document, 'defaultView')
      else Object.defineProperty(document, 'defaultView', origDefaultView)
    }

    const winBtn = button()
    let winSession: string | undefined = 's-live'
    const asyncFocused: string[] = []
    const asyncDispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => winSession,
      focusComposer: (id) => { asyncFocused.push(id); return true },
    })
    winBtn.focus()
    winBtn.click()
    winBtn.click()
    winSession = undefined
    await tick()
    winBtn.click()
    asyncDispose()
    await tick()
    expect(asyncFocused).toEqual([])
  })

  it('dispose suppresses later clicks and pending settle timers', async () => {
    const focused: string[] = []
    const clickDisposed = button()
    const dispose = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => 's1',
      focusComposer: (id) => { focused.push(id); return true },
    })
    clickDisposed.focus()
    dispose()
    clickDisposed.click()
    await tick()
    expect(focused).toEqual([])

    const settleDisposed = button()
    const dispose2 = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => NEW_SESSION,
      currentSession: () => 's1',
      focusComposer: (id) => { focused.push(id); return true },
    })
    settleDisposed.focus()
    settleDisposed.click()
    dispose2()
    await tick()
    expect(focused).toEqual([])
  })
})
