// @vitest-environment happy-dom
/** V6.5 Slice 4：原位 `shell.overlay` 一句话立规矩浮层 + DSH 原生 Toast 一键撤回 + 英文零残中 + HMR 卸载。 */
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { CULTIVATION_CHANGED_EVENT } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import {
  clipCoachingScene,
  createInlineCoachingStore,
  INLINE_COACHING_OVERLAY_ID,
} from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import inlineCoachingCss from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.module.css'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

describe('V6.5 Slice 4 · InlineCoachingOverlay (shell.overlay 一句话立规矩 + Toast 一键撤销)', () => {
  it('在真 SlotTestRuntime 挂载 shell.overlay，切角直立规矩、广播刷新、Toast 一键撤回、错误不假成功、en 零残中与 HMR 卸载', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
      })
      const executed: string[] = []
      let failNext = true
      const commandsRemote = {
        execute: vi.fn(async (_sid: SessionId, line: string) => {
          executed.push(line)
          if (failNext) {
            failNext = false
            return { ok: true as const, value: { result: { kind: 'error' as const, text: 'temporary busy' } } }
          }
          if (line.startsWith('/cultivation enact')) {
            return {
              ok: true as const,
              value: {
                result: {
                  kind: 'success' as const,
                  text: '已为 CFO 立下规矩 r-1（方法 method-r-1 已生效；随时可撤回：/cultivation revoke --role=cfo method-r-1）。',
                },
              },
            }
          }
          return { ok: true as const, value: { result: { kind: 'success' as const, text: '已撤回' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)

      const coachingStore = createInlineCoachingStore()
      const toastSource = createCompanyToastSource()
      const openHq = vi.fn()
      const handle = await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource,
          openHq,
        })
      })

      expect(rt.slotEntries('shell.overlay').some(e => e.options.id === INLINE_COACHING_OVERLAY_ID)).toBe(true)

      const view = rt.runtime.renderSlot('shell.overlay', {})
      expect(view.container.querySelector('[data-company-inline-coaching]')).toBeNull()

      // Open overlay defaulting to VP-Sales with messageId provenance
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'vp-sales', messageId: 'msg-42' })
      })
      expect(document.body.querySelector('[data-coaching-role="vp-sales"]')?.getAttribute('aria-pressed')).toBe('true')
      // 负例留证 2026-12-07：BUG-615 —— Modal 未传 wk-coaching-modal 与 wk-coaching-modal-content 类 ⇒ 矮视口按钮裁出屏幕，红；传入后绿。
      expect(document.body.querySelector(`[role="dialog"].${inlineCoachingCss['wk-coaching-modal']}`)).not.toBeNull()
      expect(document.body.querySelector(`[role="dialog"].${inlineCoachingCss['wk-coaching-modal']} .${inlineCoachingCss['wk-coaching-modal-content']}`)).not.toBeNull()

      // Switch to English -> zero Chinese residue
      await rt.setLocale('en')
      assertEnglishUiClean(document.body.textContent ?? '', 'InlineCoachingOverlay en')
      await rt.setLocale('zh')

      // Switch target executive to CFO in 1 click
      const cfoPill = document.body.querySelector('[data-coaching-role="cfo"]') as HTMLButtonElement
      await act(async () => { cfoPill.click() })
      expect(cfoPill.getAttribute('aria-pressed')).toBe('true')

      // Type one-line rule (and verify data-modal-autofocus is placed on expectation input so Modal focuses it instead of Close button)
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      expect(input.hasAttribute('data-modal-autofocus')).toBe(true)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '报价前先核对现金流')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })

      const changedEvents: number[] = []
      const onChanged = (): void => { changedEvents.push(1) }
      window.addEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      try {
        // First submit fails -> shows honest error, keeps modal open, does NOT fire Toast or changed event
        const submitBtn = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
        await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
        expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('temporary busy')
        expect(changedEvents).toHaveLength(0)

        // Second submit succeeds -> closes modal, forwards messageId into --work=, broadcasts changed event, shows Toast with Undo action
        await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
        expect(executed.at(-1)).toBe('/cultivation enact cfo --work=message%3Amsg-42 报价前先核对现金流')
        expect(changedEvents).toHaveLength(1)
        expect(coachingStore.store.getSnapshot()).toBeNull()

        const toast = toastSource.store.getSnapshot()
        expect(toast?.tone).toBe('success')
        expect(toast?.actions).toHaveLength(1)
        expect(toast?.actions?.[0]?.prefix).toBe(' · ')

        // Double-clicking Toast Undo action -> calls /cultivation revoke --role=cfo method-r-1 ONLY once and dismisses original toast
        const callsBeforeUndo = executed.length
        await act(async () => {
          toast!.actions![0]!.onClick()
          toast!.actions![0]!.onClick()
          await Promise.resolve()
          await Promise.resolve()
        })
        expect(executed.length).toBe(callsBeforeUndo + 1)
        expect(executed.at(-1)).toBe('/cultivation revoke --role=cfo method-r-1')
        expect(changedEvents).toHaveLength(2)
      } finally {
        window.removeEventListener(CULTIVATION_CHANGED_EVENT, onChanged)
      }

      // HMR dispose cleans up overlay slot
      await handle.dispose()
      expect(rt.slotEntries('shell.overlay').some(e => e.options.id === INLINE_COACHING_OVERLAY_ID)).toBe(false)
    } finally {
      await rt.dispose()
    }
  })

  // 负例留证 2026-12-07：BUG-628 —— CompanyToastSource.dismiss() 缺 seq 守卫 ⇒ 旧 Toast onDone/撤回晚到抹掉新 Toast 红；带 expectedSeq 守卫后绿。BUG-628
  it('BUG-628：CompanyToastSource.dismiss(seq) 不误杀后续新通知，无参 dismiss 仍清空', () => {
    const source = createCompanyToastSource()
    const seq1 = source.notify('第一条提示', { holdMs: 4000 })
    const seq2 = source.notify('第二条新提示', { tone: 'success' })
    expect(typeof seq1).toBe('number')
    expect(typeof seq2).toBe('number')
    expect(seq2).toBeGreaterThan(seq1)

    source.dismiss(seq1)
    expect(source.store.getSnapshot()?.seq).toBe(seq2)
    expect(source.store.getSnapshot()?.text).toBe('第二条新提示')

    source.dismiss(seq2)
    expect(source.store.getSnapshot()).toBeNull()

    source.notify('第三条提示')
    source.dismiss()
    expect(source.store.getSnapshot()).toBeNull()
  })

  // 培养卡 2026-12-09 S3：事故现场 —— 划选 / 消息下入口带现场进浮层，现场卡可移除、随 enact 一起递交（--work=），浮层内可「去培养页深入」。
  // 负例留证 2026-12-13：BUG-670 —— `handleDefer` 只拼 `detail + 现场`，无现场且未展开「可选」时正文为空 ⇒
  // 浮层报「正文不能为空」且零命令发出；正文回落 `expectation.trim()` 后绿。
  // 负例留证 2026-12-13：BUG-673 —— 降级判据只认中文 `/自己/`，`en` 宿主拒绝文本不匹配 ⇒ 浮层停在
  // `Use correct for your own role; ...`；`useSessions` 认出本人角色直派 `correct` + 双语正则后绿。
  it('BUG-670 / BUG-673：S3 事故现场 defer 与双语自角色降级、enact 递交选中文本、去培养页深入透传角色', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({
        'shell.overlay': { kind: 'list', scope: 'root' },
      })
      const executed: string[] = []
      const commandsRemote = {
        execute: vi.fn(async (_sid: SessionId, line: string) => {
          executed.push(line)
          if (line.startsWith('/cultivation enact')) {
            return {
              ok: true as const,
              value: {
                result: {
                  kind: 'success' as const,
                  text: '已为 CMO 立下规矩 r-9（方法 method-r-9 已生效；随时可撤回：/cultivation revoke --role=cmo method-r-9）。',
                },
              },
            }
          }
          return { ok: true as const, value: { result: { kind: 'success' as const, text: '已撤回' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)

      const coachingStore = createInlineCoachingStore()
      const toastSource = createCompanyToastSource()
      const openHq = vi.fn()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource,
          openHq,
        })
      })

      rt.runtime.renderSlot('shell.overlay', {})
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', messageId: 'msg-7', sceneText: '目标市场规模约 300 亿（无来源）' })
      })

      // 现场卡：显示引文，可移除
      const sceneCard = document.body.querySelector('[data-coaching-scene]')
      expect(sceneCard, 'scene card must render when sceneText is provided').not.toBeNull()
      expect(sceneCard!.textContent).toContain('目标市场规模约 300 亿')
      const removeBtn = document.body.querySelector('[data-coaching-scene-remove]') as HTMLButtonElement
      expect(removeBtn).not.toBeNull()
      await act(async () => { removeBtn.click() })
      expect(document.body.querySelector('[data-coaching-scene]')).toBeNull()

      // 移除后递交：不带选中文本，--work= 仍带 messageId 出处
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '写 MRD 前先做竞品对比')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submitBtn = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
      await act(async () => { submitBtn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(executed.at(-1)).toBe('/cultivation enact cmo --work=message%3Amsg-7 写 MRD 前先做竞品对比')

      // 重新打开带现场：递交把选中文本作为依据（sceneText 优先于 messageId 出处）
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', messageId: 'msg-7', sceneText: '目标市场规模约 300 亿（无来源）' })
      })
      const input2 = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input2, '市场数据必须标注来源与日期')
        input2.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submit2 = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
      await act(async () => { submit2.click(); await Promise.resolve(); await Promise.resolve() })
      expect(executed.at(-1)).toBe(`/cultivation enact cmo --work=${encodeURIComponent('目标市场规模约 300 亿（无来源）')} 市场数据必须标注来源与日期`)

      // 「先记一笔，回头再定」：跨角色 suggest 进待批（不当场生效），现场引文随正文递交
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', sceneText: '目标市场规模约 300 亿（无来源）' })
      })
      const input3 = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input3, '市场数据必须标注来源与日期')
        input3.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      expect(deferBtn).not.toBeNull()
      const callsBeforeDefer = executed.length
      await act(async () => { deferBtn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(executed.length).toBe(callsBeforeDefer + 1)
      expect(executed.at(-1)).toBe(`/cultivation suggest cmo --work=${encodeURIComponent('目标市场规模约 300 亿（无来源）')} 市场数据必须标注来源与日期 :: 现场：目标市场规模约 300 亿（无来源）`)
      expect(coachingStore.store.getSnapshot()).toBeNull()
      expect(toastSource.store.getSnapshot()?.text).toContain('等你批的建议')

      // defer 降级：suggest 被 host 拒（「自己」）→ 自动降级 correct 成功
      executed.length = 0
      let callSeq = 0
      const scripted = vi.fn(async (_sid: SessionId, line: string) => {
        executed.push(line)
        callSeq += 1
        if (line.startsWith('/cultivation suggest')) return { ok: true as const, value: { result: { kind: 'error' as const, text: '不能建议自己（target = face.role）' } } }
        return { ok: true as const, value: { result: { kind: 'success' as const, text: '已记录，等你在专页采纳。' } } }
      })
      Reflect.set(rt.remote, 'commands', { execute: scripted })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', sceneText: '现场引文一段' })
      })
      const inputD = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputD, '先记着回头再定')
        inputD.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn2 = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      await act(async () => { deferBtn2.click(); await Promise.resolve(); await Promise.resolve() })
      expect(executed.filter(l => l.startsWith('/cultivation suggest'))).toHaveLength(1)
      expect(executed.filter(l => l.startsWith('/cultivation correct'))).toHaveLength(1)
      expect(toastSource.store.getSnapshot()?.text).toContain('等你批的建议')

      // 无现场、无可选正文 ⇒ 「先记一笔」必须能提交：正文回落期望句，不再报 `正文不能为空`（BUG-670）
      executed.length = 0
      Reflect.set(rt.remote, 'commands', { execute: vi.fn(async (_sid: SessionId, line: string) => {
        executed.push(line)
        return { ok: true as const, value: { result: { kind: 'success' as const, text: '已记录，等你在专页采纳。' } } }
      }) })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo' })
      })
      const inputE = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputE, '再记一笔')
        inputE.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn3 = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      expect(deferBtn3.disabled).toBe(false)
      await act(async () => { deferBtn3.click(); await Promise.resolve(); await Promise.resolve() })
      expect(document.body.querySelector('[data-coaching-error]')).toBeNull()
      expect(executed).toHaveLength(1)
      expect(executed.at(-1)).toBe('/cultivation suggest cmo 再记一笔 :: 再记一笔')
      expect(coachingStore.store.getSnapshot()).toBeNull()
      expect(toastSource.store.getSnapshot()?.text).toContain('等你批的建议')

      // en 自角色 defer：会话本人角色 = 目标角色 ⇒ 直接走 correct，不再靠 /自己/ 中文正则降级（BUG-673）
      await rt.setLocale('en')
      await rt.setSessionProjection('s-1', { agentPreset: 'ceo' })
      executed.length = 0
      Reflect.set(rt.remote, 'commands', { execute: vi.fn(async (_sid: SessionId, line: string) => {
        executed.push(line)
        if (line.startsWith('/cultivation suggest')) {
          return { ok: true as const, value: { result: { kind: 'error' as const, text: 'Use correct for your own role; suggest points at another role.' } } }
        }
        return { ok: true as const, value: { result: { kind: 'success' as const, text: 'Recorded; adopt it on the cultivation page.' } } }
      }) })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'ceo' })
      })
      const inputEn = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputEn, 'List three options first')
        inputEn.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferEn = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      await act(async () => { deferEn.click(); await Promise.resolve(); await Promise.resolve() })
      expect(document.body.querySelector('[data-coaching-error]')).toBeNull()
      expect(executed.filter(line => line.startsWith('/cultivation suggest'))).toHaveLength(0)
      expect(executed.at(-1)).toBe('/cultivation correct List three options first :: List three options first')
      expect(coachingStore.store.getSnapshot()).toBeNull()
      await rt.setLocale('zh')
      expect(document.body.querySelector('[data-coaching-error]')).toBeNull()

      // defer 失败（宿主真错）：错误文本进浮层，不假成功
      executed.length = 0
      Reflect.set(rt.remote, 'commands', { execute: vi.fn(async (_sid: SessionId, line: string) => {
        executed.push(line)
        return { ok: true as const, value: { result: { kind: 'error' as const, text: 'storage unavailable' } } }
      }) })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo' })
      })
      const inputE2 = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputE2, '再记一笔也失败')
        inputE2.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn3b = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      await act(async () => { deferBtn3b.click(); await Promise.resolve(); await Promise.resolve() })
      expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('storage unavailable')

      // 运行期失败（suggest 已过草稿校验但 host 报错）→ 错误文本进浮层
      executed.length = 0
      Reflect.set(rt.remote, 'commands', { execute: vi.fn(async (_sid: SessionId, line: string) => {
        executed.push(line)
        return { ok: true as const, value: { result: { kind: 'error' as const, text: 'storage unavailable' } } }
      }) })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', messageId: 'msg-8' })
      })
      const inputG = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputG, '运行期失败也记')
        inputG.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn5 = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      await act(async () => { deferBtn5.click(); await Promise.resolve(); await Promise.resolve() })
      expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('storage unavailable')

      // defer 执行抛错 → catch 兜底，不假成功
      executed.length = 0
      Reflect.set(rt.remote, 'commands', { execute: vi.fn(async () => { throw new Error('wire down') }) })
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo', messageId: 'msg-9' })
      })
      const inputF = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(inputF, '抛错也记')
        inputF.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn4 = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      await act(async () => { deferBtn4.click(); await Promise.resolve(); await Promise.resolve() })
      expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('wire down')

      // 「去培养页深入」：关闭浮层并带所选角色深链进 HQ 培养专页
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cmo' })
      })
      const deepBtn = document.body.querySelector('[data-coaching-open-workshop]') as HTMLButtonElement
      expect(deepBtn).not.toBeNull()
      expect(openHq).not.toHaveBeenCalled()
      await act(async () => { deepBtn.click() })
      expect(openHq).toHaveBeenCalledWith('cultivation', { cultivationRole: 'cmo' })
      expect(coachingStore.store.getSnapshot()).toBeNull()
    } finally {
      await rt.dispose()
    }
  })
})

// 负例留证 2026-12-14：BUG-692 —— 长选区不截断直接塞进 --work=（宿主上限 2000）⇒ enact/defer 双报
// 「工作事实最多 2000 个字符」；clipCoachingScene 截到 2000 后提交可成功。
describe('长选区可提交（BUG-692）', () => {
  it('超过 2000 字的现场被截成可提交摘录，且保留开头', () => {
    const long = `${'A'.repeat(2100)}尾`
    const clipped = clipCoachingScene(long)
    expect(clipped).toHaveLength(2000)
    expect(clipped.startsWith('AAA')).toBe(true)
    expect(clipCoachingScene('  short  ')).toBe('short')
    expect(clipCoachingScene(`${'A'.repeat(1999)}😀B`)).toHaveLength(1999)
  })
})

// 负例留证 2026-12-14：BUG-691/692 —— S1 浮层自己 makeCultivationActions(sessionId)（子代理会话）⇒ 命令
// 被 subagent-ownership 拒；不裁剪 2100 字 scene ⇒ --work= 超 2000 被本地拒。经 leadOf + clip 后绿。
describe('S1 浮层：子代理命令归并与长选区（BUG-691/692）', () => {
  it('子代理触发时命令发往 Lead 根会话；2100 字现场截到 2000 且给出截断提示', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      const executed: Array<{ sid: string; line: string }> = []
      const commandsRemote = {
        execute: vi.fn(async (sid: SessionId, line: string) => {
          executed.push({ sid: String(sid), line })
          return { ok: true as const, value: { result: { kind: 'success' as const, text: 'ok' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const leadId = await rt.sessions.add({ id: 'lead-ceo' })
      const childId = await rt.sessions.add({ id: 'child-cfo' })
      await rt.setSessionProjection('lead-ceo', { subagentCatalog: [{ id: 'child-cfo', mode: 'continuable' }] })
      const coachingStore = createInlineCoachingStore()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource: createCompanyToastSource(),
          openHq: vi.fn(),
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})
      const longScene = 'A'.repeat(2100)
      await act(async () => {
        coachingStore.open({ sessionId: childId, defaultRole: 'vp-sales', sceneText: longScene })
      })
      expect(document.body.querySelector('[data-coaching-scene-clipped]')).not.toBeNull()
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Keep it short')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submit = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
      await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve() })
      const call = executed.at(-1)
      expect(call?.sid).toBe(String(leadId))
      const work = /--work=(\S+)/.exec(call?.line ?? '')?.[1]
      expect(work).toBeDefined()
      expect(decodeURIComponent(work ?? '').length).toBeLessThanOrEqual(2000)
    } finally {
      await rt.dispose()
    }
  })

  // 负例留证 2026-12-20：BUG-829 —— 子代理 child-cfo 点「先记一笔」误用自身角色判 isSelfRole，发 /cultivation correct 错投 lead-ceo（红）。
  it('BUG-829：子代理 child-cfo 点先记一笔时发 /cultivation suggest cfo，不错投给 lead-ceo', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      const executed: Array<{ sid: string; line: string }> = []
      const commandsRemote = {
        execute: vi.fn(async (sid: SessionId, line: string) => {
          executed.push({ sid: String(sid), line })
          return { ok: true as const, value: { result: { kind: 'success' as const, text: 'deferred' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const leadId = await rt.sessions.add({ id: 'lead-ceo' })
      const childId = await rt.sessions.add({ id: 'child-cfo' })
      await rt.setSessionProjection('lead-ceo', { agentPreset: 'ceo', subagentCatalog: [{ id: 'child-cfo', mode: 'continuable' }] })
      await rt.setSessionProjection('child-cfo', { agentPreset: 'cfo' })
      const coachingStore = createInlineCoachingStore()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource: createCompanyToastSource(),
          openHq: vi.fn(),
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})
      await act(async () => {
        coachingStore.open({ sessionId: childId, defaultRole: 'cfo' })
      })
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Keep margin note')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const deferBtn = document.body.querySelector('[data-coaching-defer]') as HTMLButtonElement
      expect(deferBtn).not.toBeNull()
      await act(async () => { deferBtn.click(); await Promise.resolve(); await Promise.resolve() })
      const call = executed.at(-1)
      expect(call?.sid).toBe(String(leadId))
      expect(call?.line).toContain('/cultivation suggest cfo ')
    } finally {
      await rt.dispose()
    }
  })

  it('2B-2 multi-node：选中远端同事席位时主按钮改为发送规矩建议（/cultivation suggest）', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      const executed: string[] = []
      const commandsRemote = {
        execute: vi.fn(async (_sid: SessionId, line: string) => {
          executed.push(line)
          return { ok: true as const, value: { result: { kind: 'success' as const, text: 'suggested' } } }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const viewerSeatsStore = createViewerSeatsStore()
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      const coachingStore = createInlineCoachingStore()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource: createCompanyToastSource(),
          viewerSeatsStore,
          openHq: vi.fn(),
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})
      await act(async () => {
        coachingStore.open({ sessionId: 's-ceo' as SessionId, defaultRole: 'cfo' })
      })
      expect(document.body.querySelector('[data-coaching-defer]')).toBeNull()
      expect(document.body.querySelector('[data-coaching-submit]')?.textContent).toBe('发送规矩建议')
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '先报毛利红线')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submit = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
      await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve() })
      expect(executed).toEqual(['/cultivation suggest cfo 先报毛利红线 :: 先报毛利红线'])
    } finally {
      await rt.dispose()
    }
  })

  // 负例留证 2026-12-23：BUG-1048 —— Toast 撤销缺 .catch()，拒绝时无失败 Toast 且 undoing 永久锁死。
  it('BUG-1048：Toast 撤销 Promise 拒绝时弹出失败 Toast 且不触发未处理拒绝', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      let call = 0
      const commandsRemote = {
        execute: vi.fn(async () => {
          call += 1
          if (call === 1) return { ok: true as const, value: { result: { kind: 'success' as const, text: '已立规矩，撤销：/cultivation revoke slug-1048' } } }
          throw new Error('revoke rpc boom')
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const coachingStore = createInlineCoachingStore()
      const toastSource = createCompanyToastSource()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource,
          openHq: vi.fn(),
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'ceo' })
      })
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '验证撤销失败提示')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submit = document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement
      await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve() })
      const undoAction = toastSource.store.getSnapshot()?.actions?.[0]
      expect(undoAction).toBeDefined()
      await act(async () => {
        undoAction!.onClick()
        await Promise.resolve()
        await Promise.resolve()
      })
      const toast = toastSource.store.getSnapshot()
      expect(toast?.text).toContain('revoke rpc boom')
      // undoing 必须已复位，再次调用回调仍会触发撤销 RPC（而非被永久锁死）
      await act(async () => {
        undoAction!.onClick()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(call).toBe(3)
    } finally {
      await rt.dispose()
    }
  })

  it('Wave 3 UI-29: detail textarea carries aria-label and role pills disable while submitting', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      let resolveExec!: () => void
      const commandsRemote = {
        execute: vi.fn(() => new Promise<{
          ok: true
          value: { result: { kind: 'success'; text: string } }
        }>((resolve) => {
          resolveExec = () => { resolve({ ok: true, value: { result: { kind: 'success', text: 'ok' } } }) }
        })),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const coachingStore = createInlineCoachingStore()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource: createCompanyToastSource(),
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})
      await act(async () => { coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'ceo' }) })
      const textarea = document.body.querySelector('[data-coaching-detail]') as HTMLTextAreaElement
      expect(textarea.getAttribute('aria-label')).toBe(zh['coaching.detailToggle'])
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Test rule')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        (document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement).click()
        await Promise.resolve()
      })
      const rolePills = [...document.body.querySelectorAll<HTMLButtonElement>('[data-coaching-role]')]
      expect(rolePills.length).toBeGreaterThan(0)
      expect(rolePills.every(pill => pill.disabled)).toBe(true)
      await act(async () => { resolveExec(); await Promise.resolve(); await Promise.resolve() })
    } finally {
      await rt.dispose()
    }
  })

  it('默认席位回退、filePath/work 出处、IME Enter 守卫、revoke 业务错误提示、enact 抛错清错与带草稿跳培养工坊', async () => {
    const rt = await createCompanySlotRuntime('zh')
    try {
      await rt.runtime.declare({ 'shell.overlay': { kind: 'list', scope: 'root' } })
      const executed: string[] = []
      let mode: 'enact-undo-err' | 'enact-throw' = 'enact-undo-err'
      const commandsRemote = {
        execute: vi.fn(async (_sid: SessionId, line: string) => {
          executed.push(line)
          if (mode === 'enact-throw') throw new Error('enact rpc boom')
          if (line.startsWith('/cultivation enact')) {
            return {
              ok: true as const,
              value: {
                result: {
                  kind: 'success' as const,
                  text: '已立规矩，撤销：/cultivation revoke slug-fail',
                },
              },
            }
          }
          return {
            ok: true as const,
            value: { result: { kind: 'error' as const, text: 'revoke rejected' } },
          }
        }),
      }
      Reflect.set(rt.remote, 'commands', commandsRemote)
      ;(rt.ctx as { provide(name: string, impl: object): void }).provide('remote.commands', commandsRemote)
      const coachingStore = createInlineCoachingStore()
      const toastSource = createCompanyToastSource()
      const openHq = vi.fn()
      await rt.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          inlineCoachingStore: coachingStore,
          toastSource,
          openHq,
        })
      })
      rt.runtime.renderSlot('shell.overlay', {})

      // 1. defaultRole: undefined falls back to primarySeat, filePath -> --work=, IME Enter ignored, plain Enter submits
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, filePath: 'deliverables/mrd.md' })
      })
      const detail = document.body.querySelector('[data-coaching-detail]') as HTMLTextAreaElement
      const input = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(detail, '补充背景细节')
        detail.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '先给结论再展开')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
      })
      expect(executed).toHaveLength(0)
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(executed).toHaveLength(1)
      expect(executed[0]).toContain('/cultivation enact ceo --work=deliverables%2Fmrd.md ')
      expect(executed[0]).toContain('先给结论再展开')
      expect(executed[0]).toContain('补充背景细节')

      // Toast undo business failure surfaces failure toast
      const undoAction = toastSource.store.getSnapshot()?.actions?.[0]
      expect(undoAction).toBeDefined()
      await act(async () => {
        undoAction!.onClick()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(toastSource.store.getSnapshot()?.text).toContain('revoke rejected')

      // 2. explicit work + enact RPC rejection surfaces error, then editing expectation clears error
      mode = 'enact-throw'
      await act(async () => {
        coachingStore.open({ sessionId: 's-1' as SessionId, defaultRole: 'cfo', work: 'explicit-work' })
      })
      const input2 = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input2, '触发抛错')
        input2.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        (document.body.querySelector('[data-coaching-submit]') as HTMLButtonElement).click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(executed.at(-1)).toContain('--work=explicit-work')
      expect(document.body.querySelector('[data-coaching-error]')?.textContent).toContain('enact rpc boom')
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input2, '修改后清错')
        input2.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(document.body.querySelector('[data-coaching-error]')).toBeNull()

      // 3. openWorkshop draft-building branches with sceneText, filePath, messageId, expectation, and detail
      await act(async () => {
        coachingStore.open({
          sessionId: 's-1' as SessionId,
          defaultRole: 'cfo',
          sceneText: 'quoted scene',
          filePath: 'drafts/cfo.md',
          messageId: 'm-1',
        })
      })
      const detail3 = document.body.querySelector('[data-coaching-detail]') as HTMLTextAreaElement
      const input3 = document.body.querySelector('[data-coaching-expectation]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(detail3, '工坊细节')
        detail3.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input3, '工坊规矩')
        input3.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        (document.body.querySelector('[data-coaching-open-workshop]') as HTMLButtonElement).click()
      })
      expect(openHq).toHaveBeenCalledWith('cultivation', { cultivationRole: 'cfo' })
      expect(coachingStore.store.getSnapshot()).toBeNull()
    } finally {
      await rt.dispose()
    }
  })
})
