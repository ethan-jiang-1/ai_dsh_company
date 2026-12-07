// @vitest-environment happy-dom
/**
 * Keyless proofs for the single company slot registration seam (`Wave 3 Slice 3B`):
 * `registerCompanySlot` + `withCompanySessionGuard` + compile-time `InjectWithoutStaticT`.
 *
 * Proves:
 * 1. `registerCompanySlot` always attaches `locale: COMPANY_NS` so live `zh ↔ en` updates `kit.t`
 *    without clobbering (`BUG-483`), and compile-time rejects `inject: () => ({ t: ... })`.
 * 2. `withCompanySessionGuard` automatically suppresses `standard` non-company sessions and
 *    embedded HQ workshop sessions while rendering company roles (`ceo`/`vp-eng`) cleanly (`BUG-439`).
 * 3. Disposal cleanly removes the registered slot entry (HMR safety).
 */
// 负例留证 2026-12-05：去掉 `withCompanySessionGuard` 的 `isNonCompanyPreset` 守卫 ⇒ `standard` 非公司会话渲染出公司标记（BUG-439）必红；
// 向 `registerCompanySlot` 的 `inject` 返回 `{ t }` ⇒ `InjectWithoutStaticT` 编译期 `@ts-expect-error`（BUG-483）必红；还原后绿。BUG-439 BUG-483
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { COMPANY_NS, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  registerCompanySlot,
  withCompanySessionGuard,
  type CompanyGuardedSlotProps,
  type CompanySlotRegistrationRecord,
  type CompanySlotRegistryLike,
} from '../../../packages/company-pack/src/client/contract/company-slot-register.ts'
import { registerEmbeddedWorkshopSession } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'
import { makeSessionsHook, makeSessionSummary } from '../../support/dsh-client-contract-fixtures.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
afterEach(() => {
  act(() => { root?.unmount() })
  root = null
  document.body.innerHTML = ''
})

function SampleCompanyBadge(props: CompanyGuardedSlotProps & { readonly label?: string; readonly t?: CompanyT }) {
  return createElement('span', { 'data-company-badge': 'yes' }, props.label ?? 'company-visible')
}

describe('registerCompanySlot & withCompanySessionGuard · 公司槽位公共包装缝', () => {
  it('registerCompanySlot 强制挂 locale: COMPANY_NS、经 slots.inject/register 挂载并在编译期拒绝静态 t（BUG-483）', () => {
    const registered: Array<{ readonly def: CompanySlotRegistrationRecord; readonly comp: unknown }> = []
    let disposed = false
    const slots: CompanySlotRegistryLike = {
      inject(_name, register) {
        const stop = register()
        return () => { stop() }
      },
      register(def, comp) {
        registered.push({ def, comp })
        return () => { disposed = true }
      },
    }

    registerCompanySlot(
      slots,
      {
        name: 'conversation.input.left',
        id: 'company-demo-slot',
        order: 15,
        inject: (sessionId: string) => ({ sessionId, label: 'ok' }),
      },
      SampleCompanyBadge,
    )

    // Compile-time proof (BUG-483): `inject` returning `{ t: ... }` is rejected by TypeScript!
    const _rejectStaticT = () =>{  registerCompanySlot(
      slots,
      {
        name: 'conversation.input.left',
        id: 'company-bad-slot',
        // @ts-expect-error InjectWithoutStaticT forbids returning static `t` from slot inject()
        inject: () => ({ t: () => 'stale' }),
      },
      SampleCompanyBadge,
    ) }
    void _rejectStaticT

    expect(registered).toHaveLength(1)
    expect(registered[0]?.def.locale).toBe(COMPANY_NS)
    expect(registered[0]?.def.id).toBe('company-demo-slot')
    expect(disposed).toBe(false)

    // Exercise keyed + priority + select + bare optional branches and HMR disposal
    const stopKeyed = (() => {
      let disposeRef: (() => void) | undefined
      registerCompanySlot(
        {
          inject(_name, reg) { disposeRef = reg() },
          register(def, comp) {
            registered.push({ def, comp })
            return () => { disposed = true }
          },
        },
        {
          name: 'sidebar.right.pane.tab',
          key: 'dsh-company-pack/demo',
          priority: 10,
          select: () => true,
        },
        SampleCompanyBadge,
      )
      return disposeRef
    })()
    expect(registered[1]?.def.key).toBe('dsh-company-pack/demo')
    expect(registered[1]?.def.priority).toBe(10)
    expect(registered[1]?.def.locale).toBe(COMPANY_NS)
    stopKeyed?.()
    expect(disposed).toBe(true)
  })

  it('withCompanySessionGuard 自动屏蔽 standard 非公司会话与 HQ 内嵌培养工坊，同时放行公司角色（BUG-439）', async () => {
    const Guarded = withCompanySessionGuard(SampleCompanyBadge, { suppressInWorkshop: true })
    const DefaultGuarded = withCompanySessionGuard(SampleCompanyBadge)
    const useSessions = makeSessionsHook(
      [
        makeSessionSummary({ id: 'sess-std', cwd: '/ws' }),
        makeSessionSummary({ id: 'sess-ceo', cwd: '/ws' }),
        makeSessionSummary({ id: 'sess-workshop', cwd: '/ws' }),
      ],
      {
        'sess-std': { agentPreset: 'standard' },
        'sess-ceo': { agentPreset: 'ceo' },
        'sess-workshop': { agentPreset: 'ceo' },
      },
    )

    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)

    // 0. Undefined sessionId with default guard options renders cleanly
    await act(async () => {
      root?.render(createElement(DefaultGuarded, { useSessions, label: 'FALLBACK-OK' }))
    })
    expect(host.textContent).toContain('FALLBACK-OK')

    // 1. Standard session → renders null (zero company leak)
    await act(async () => {
      root?.render(createElement(Guarded, { sessionId: 'sess-std', useSessions, label: 'CEO-BADGE' }))
    })
    expect(host.textContent).toBe('')

    // 2. Company CEO session → renders cleanly
    await act(async () => {
      root?.render(createElement(Guarded, { sessionId: 'sess-ceo', useSessions, label: 'CEO-BADGE' }))
    })
    expect(host.textContent).toContain('CEO-BADGE')

    // 3. Embedded HQ workshop session → suppressed cleanly
    const unregisterWorkshop = registerEmbeddedWorkshopSession(asSessionId('sess-workshop'))
    try {
      await act(async () => {
        root?.render(createElement(Guarded, { sessionId: 'sess-workshop', useSessions, label: 'CEO-BADGE' }))
      })
      expect(host.textContent).toBe('')
    } finally {
      unregisterWorkshop()
    }
  })
})
