// @vitest-environment happy-dom
/** Wave W2 自定义协议资源（company-motion:// 与 company-role://）及按需右栏页签单测。 */
// 负例留证 2026-11-28：MotionDossierTab 草稿按钮使用无框 ghost 且无文档图标、
// RoleProfileTab 近期动议复用定宽横向 flex .wk-row-name ⇒ `pnpm test tests/client/ux/company-resources.spec.ts` BUG-411 用例红；
// 改用 outline + 文档图标及 .wk-role-motions 堆叠行后绿。BUG-411
import { act, createElement, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  COMPANY_MOTION_PROTOCOL,
  COMPANY_ROLE_PROTOCOL,
  companyMotionAddress,
  companyRoleAddress,
  extractDraftCitations,
  findCitedExcerpt,
  formatBusinessBrief,
  makeMotionCheckRunner,
  makeMotionResourceReaders,
  MotionDossierTab,
  normalizeMotionDir,
  parseCompanyMotionAddress,
  parseCompanyRoleAddress,
  parseCompanyRoleTarget,
  registerCompanyResources,
  RoleProfileTab,
  type CompanyMotionResourceData,
  type CompanyRoleResourceData,
} from '../../../packages/company-pack/src/client/ux/company-resources.tsx'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import {
  asSessionId,
  makeCompanyT,
  makeProtocolResourceHook,
  makeSidebarTabInfo,
  makeStandardSessionSlotProps,
  type TestResourceSnapshot,
} from '../../support/typed-client-fixtures.ts'
import companyResourcesCss from '../../../packages/company-pack/src/client/ux/company-resources.module.css'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = makeCompanyT

type MotionProps = ComponentProps<typeof MotionDossierTab>
type RoleProps = ComponentProps<typeof RoleProfileTab>
const motionEl = (
  p: Pick<MotionProps, 'sessionId' | 'useTabInfo' | 'openFinal' | 'openCultivation' | 't'>
    & Partial<Pick<MotionProps, 'runCheck' | 'readDraftPreview' | 'requestRevision' | 'onCopyBrief' | 'reloadResource' | 'motionCheckIntentStore'>>
    & { readonly useResource: (uri: string) => TestResourceSnapshot<CompanyMotionResourceData> },
) => {
  const useResource = makeProtocolResourceHook(p.useResource)
  return createElement(MotionDossierTab, {
    ...makeStandardSessionSlotProps(p.sessionId, { useResource }),
    ...p,
    useResource,
  })
}
const roleEl = (
  p: Pick<RoleProps, 'sessionId' | 'useTabInfo' | 'startRoleSession' | 'openCultivation' | 'openMotion' | 't'>
    & Partial<Pick<RoleProps, 'reloadResource'>>
    & { readonly useResource: (uri: string) => TestResourceSnapshot<CompanyRoleResourceData> },
) => {
  const useResource = makeProtocolResourceHook(p.useResource)
  return createElement(RoleProfileTab, {
    ...makeStandardSessionSlotProps(p.sessionId, { useResource }),
    ...p,
    useResource,
  })
}

describe('Wave W2 company resource URIs & views', () => {
  it('BUG-987：编解码 company-motion:// 与 company-role:// 地址并拒绝畸形/越界路径', () => {
    expect(COMPANY_MOTION_PROTOCOL).toBe('company-motion')
    expect(COMPANY_ROLE_PROTOCOL).toBe('company-role')

    const mAddr = companyMotionAddress('s-1' as SessionId, '2026-11-28-flagship')
    expect(mAddr).toBe('dsh-resource://company-motion/session/s-1/2026-11-28-flagship')
    expect(parseCompanyMotionAddress(mAddr)).toEqual({ sessionId: 's-1', slug: '2026-11-28-flagship' })
    expect(parseCompanyMotionAddress('dsh-resource://file/session/s-1/a.md')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/bad')).toBeNull()
    // 负例留证 2026-12-22：BUG-987 —— 此前仅拒 `/` 而放行 `.`、`..`、`\` 与前导 `--`。
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/s-1/..')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/s-1/.')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/s-1/..%5Ccompany')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/s-1/--help')).toBeNull()

    const rAddr = companyRoleAddress('vp-eng')
    expect(rAddr).toBe('dsh-resource://company-role/vp-eng')
    expect(parseCompanyRoleAddress(rAddr)).toBe('vp-eng')
    expect(parseCompanyRoleAddress('dsh-resource://company-role/unknown-role')).toBeNull()
  })

  it('MotionDossierTab 渲染动议卷宗（Markdown 预览 / 草稿清单 / 一键打开终稿与培养）', async () => {
    const openFinal = vi.fn()
    const openCultivation = vi.fn()
    const address = companyMotionAddress('s-1' as SessionId, '2026-11-28-demo')
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug: '2026-11-28-demo',
        kickoff: '2026-11-28',
        type: 'production',
        result: 'completed',
        summary: '完成产品立项终稿。',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md`,
        finalPreview: '# 立项结论\n\n通过核心方案。',
        drafts: [
          { name: 'mrd.md', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/drafts/mrd.md` },
        ],
        presented: true,
        ledgered: true,
        participants: 'CEO, VP-Eng',
        wallClock: '8m',
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-m1' }),
        useResource: () => snapshot,
        openFinal,
        openCultivation,
        t: makeT(zh),
      }))
    })

    expect(host.querySelector('[data-company-resource="motion"]')).not.toBeNull()
    expect(host.textContent).toContain('2026-11-28-demo')
    expect(host.textContent).toContain(zh['catalog.result.completed'])
    expect(host.textContent).toContain(zh['catalog.type.production'])
    expect(host.textContent).not.toContain('completed')
    expect(host.textContent).not.toContain('production')
    expect(host.textContent).toContain('立项结论')
    expect(host.textContent).toContain('mrd.md')

    // Document checks (/req /prd /delivery) execute real check callback & render result status
    const runCheck = vi.fn().mockResolvedValueOnce({ ok: true, text: 'All 5 layers valid' })
      .mockRejectedValueOnce(new Error('command offline'))
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-m1' }),
        useResource: () => snapshot,
        openFinal,
        openCultivation,
        runCheck,
        t: makeT(zh),
      }))
    })
    const reqCheckBtn = host.querySelector('[data-motion-check="req"]') as HTMLButtonElement
    await act(async () => { reqCheckBtn.click() })
    expect(runCheck).toHaveBeenCalledWith('s-1', 'req', '2026-11-28-demo')
    expect(host.textContent).toContain(zh['resource.motion.checkPassed'])
    expect(host.textContent).toContain('All 5 layers valid')

    const prdCheckBtn = host.querySelector('[data-motion-check="prd"]') as HTMLButtonElement
    await act(async () => { prdCheckBtn.click() })
    expect(host.textContent).toContain(zh['resource.motion.checkFailed'])
    expect(host.textContent).toContain('command offline')

    const openBtn = host.querySelector('[data-motion-open-final]') as HTMLButtonElement
    await act(async () => { openBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('s-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md`)

    const draftBtn = host.querySelector('[data-motion-draft="mrd.md"]') as HTMLButtonElement
    await act(async () => { draftBtn.click() })
    expect(openFinal).toHaveBeenCalledWith('s-1', `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/drafts/mrd.md`)

    const cultBtn = host.querySelector('[data-motion-cultivate]') as HTMLButtonElement
    await act(async () => { cultBtn.click() })
    expect(openCultivation).toHaveBeenCalledWith({ filePath: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-demo/final.md` })

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-548：RoleProfileTab 渲染高管档案、失败态随活体语言重译，并支持一键开会与培养（中英文干净）', async () => {
    const startRoleSession = vi.fn()
    const openCultivation = vi.fn()
    const openMotion = vi.fn()
    const address = companyRoleAddress('cfo')
    const snapshot = {
      status: 'live' as const,
      value: {
        roleId: 'cfo' as const,
        // BUG-547：provider 读台账实际用的会话；档案页点动议必须沿它而不是右栏宿主会话。
        sessionId: 's-provider' as SessionId,
        recentMotions: [
          { slug: 'pricing-floor', date: '2026-11-28', summary: 'Margin floor approved' },
        ],
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-r1' }),
        useResource: () => snapshot,
        startRoleSession,
        openCultivation,
        openMotion,
        t: makeT(en),
      }))
    })

    expect(host.querySelector('[data-company-resource="role"]')).not.toBeNull()
    expect(host.textContent).toContain('CFO')
    expect(host.textContent).toContain('pricing-floor')
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    const startBtn = host.querySelector('[data-role-start-session]') as HTMLButtonElement
    await act(async () => { startBtn.click() })
    // 负例留证 2026-12-07：BUG-595 —— RoleProfileTab 点击开会未透传 scopedSessionId 给 startRoleSession ⇒ 多工作区下无法定位目标工作区；本用例红；透传 scopedSessionId 后绿。
    expect(startRoleSession).toHaveBeenCalledWith('cfo', 's-provider')

    const cultBtn = host.querySelector('[data-role-cultivate]') as HTMLButtonElement
    await act(async () => { cultBtn.click() })
    expect(openCultivation).toHaveBeenCalledWith('cfo')

    const motionBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('pricing-floor')) as HTMLButtonElement
    await act(async () => { motionBtn.click() })
    expect(openMotion).toHaveBeenCalledWith('s-provider', 'pricing-floor')

    // Invalid URI, loading/failed/partialWarning states for both MotionDossierTab & RoleProfileTab
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'x'), { tabId: 'tab-m2' }),
        useResource: () => ({ status: 'loading' as const, value: undefined, failure: undefined }),
        openFinal: vi.fn(),
        openCultivation: vi.fn(),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['resource.motion.loading'])

    // 负例留证 2026-12-05：BUG-548 —— 失败文案在 open() 闭包里固化成打开时的语言 ⇒ 热切 en 后正文仍中文；本用例红；provider 带 CompanyKey、渲染期 t 展开后绿。
    const renderFailedMotion = (t: CompanyT): ReturnType<typeof createElement> => motionEl({
      sessionId: asSessionId('s-1'),
      useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'x'), { tabId: 'tab-m3' }),
      useResource: () => ({
        status: 'failed' as const,
        value: undefined,
        failure: { message: zh['resource.motion.notFound'], details: { companyKey: 'resource.motion.notFound' } },
      }),
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      t,
    })
    await act(async () => { root.render(renderFailedMotion(makeT(zh))) })
    expect(host.textContent).toContain(zh['resource.motion.notFound'])
    await act(async () => { root.render(renderFailedMotion(makeT(en))) })
    expect(host.textContent).toContain(en['resource.motion.notFound'])
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    const openCult2 = vi.fn()
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'x'), { tabId: 'tab-m4' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            sessionId: asSessionId('s-1'),
            slug: 'rejected-motion',
            kickoff: '2026-11-28',
            type: 'decision',
            result: 'rejected',
            summary: '',
            finalPath: null,
            finalPreview: null,
            drafts: [],
            presented: false,
            ledgered: false,
            participants: '',
            wallClock: '',
            partialWarning: 'truncated warning',
          },
          failure: undefined,
        }),
        openFinal: vi.fn(),
        openCultivation: openCult2,
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain('truncated warning')
    await act(async () => { (host.querySelector('[data-motion-cultivate]') as HTMLButtonElement).click() })
    expect(openCult2).toHaveBeenCalledWith(undefined)

    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo('dsh-resource://company-role/invalid', { tabId: 'tab-r2' }),
        useResource: () => ({ status: 'none' as const, value: undefined, failure: undefined }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['resource.role.notFound'])

    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyRoleAddress('ceo'), { tabId: 'tab-r3' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            roleId: 'ceo' as const,
            recentMotions: [{ slug: 'm-bold', date: '2026-11-28', summary: '包含 **加粗结论** 的摘要' }],
            partialWarnings: [{ key: 'ledger.unreadable' as const }],
          },
          failure: undefined,
        }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(en),
      }))
    })
    expect(host.textContent).toContain(en['ledger.unreadable'])
    expect(host.querySelector('strong')?.textContent).toBe('加粗结论')
    expect(host.textContent).not.toContain('**加粗结论**')

    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyRoleAddress('ceo'), { tabId: 'tab-r3' }),
        useResource: () => ({ status: 'live' as const, value: { roleId: 'ceo' as const, recentMotions: [], partialWarning: 'ledger warn' }, failure: undefined }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain('ledger warn')
    expect(host.textContent).toContain(zh['resource.role.recentEmpty'])

    // UI-11: deduplicate redundant subtitle (`CEO · 首席执行官` vs `首席执行官`) and render recentTruncated in wk-meta (not wk-error)
    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyRoleAddress('ceo'), { tabId: 'tab-r4' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            roleId: 'ceo' as const,
            recentMotions: [{ slug: 'm-1', date: '2026-12-01', summary: 'Summary' }],
            partialWarnings: [{ key: 'resource.role.recentTruncated' as const, params: { shown: 8, total: 57 } }],
          },
          failure: undefined,
        }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(zh),
      }))
    })
    const roleHeader = host.querySelector('header')
    expect(roleHeader?.textContent?.match(/首席执行官/g)?.length).toBe(1)
    const truncatedEl = host.querySelector('[data-role-recent-truncated]')
    expect(truncatedEl?.textContent).toContain('57')
    expect(truncatedEl?.className).toContain('wk-meta')
    expect(truncatedEl?.className).not.toContain('wk-error')

    act(() => { root.unmount() })
    host.remove()
  })

  const mountCompanyResources = async (
    deps: Parameters<typeof registerCompanyResources>[1],
  ) => {
    const harness = await createCompanySlotRuntime('zh')
    await declareTestSlots(harness.runtime, {
      'sidebar.right.pane.tab': { kind: 'keyed', scope: 'root' },
      'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'root' },
    })
    const providers = new Map<string, { open: (addr: string, opts: { signal: AbortSignal }) => AsyncIterable<unknown> }>()
    const tabDefs = new Map<string, { id: string; title: (addr: string) => string }>()
    const openResource = vi.fn()
    harness.provideSidebarRight({ initialMounted: asSessionId('s-1'), onOpenResource: openResource })
    Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['resources', {
      register: (def: { protocol: string; open: (addr: string, opts: { signal: AbortSignal }) => AsyncIterable<unknown> }) => {
        providers.set(def.protocol, def)
        return () => { providers.delete(def.protocol) }
      },
    }])
    Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['sidebarRightTabs', {
      register: (def: { id: string; title: (addr: string) => string }) => {
        tabDefs.set(def.id, def)
        return () => { tabDefs.delete(def.id) }
      },
    }])
    const handle = await harness.mountPlugin((ctx) => {
      registerCompanyResources(ctx, deps)
    })
    return { harness, providers, tabDefs, openResource, handle }
  }

  // 负例留证 2026-12-05：BUG-546 —— catEntry/ledgerRow 只按裸 slug 精确匹配、无 catEntry 时固定查无前缀目录 ⇒ 带日期前缀的成品/进行中动议丢草稿与检核目录；本用例红；按基名双向归一并用台账日期探测后绿。
  it('BUG-546：带日期前缀的成品索引与无前缀台账双向互通，并解析真实 dir 供检核', async () => {
    const prefixed = '2026-11-05-reconciliation-product'
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-11-05T00:00:00Z',
      entries: [{
        slug: prefixed,
        kickoff: '2026-11-05',
        type: 'production',
        result: 'completed',
        summary: 'Done',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: prefixed,
        path: `${RUN_BUNDLE_PATHS.deliverables}/${prefixed}/final.md`,
        ledgered: true,
        presented: true,
      }],
    })
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| reconciliation-product | 2026-11-05 | production | CEO, CFO | 5m | ✅ | 通过 |',
    ].join('\n')
    const listDrafts = vi.fn(async (_sid: SessionId, dir: string) => (
      dir.includes(prefixed) ? [{ name: 'mrd.md', path: `${dir}/drafts/mrd.md` }] : []
    ))
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: catalogJson }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => '# Final',
      listDrafts,
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const collectMotion = async (slug: string) => {
        const ctrl = new AbortController()
        const frames: unknown[] = []
        for await (const frame of mounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(companyMotionAddress('s-1' as SessionId, slug), { signal: ctrl.signal })) frames.push(frame)
        return frames[0] as {
          value: { dir: string; drafts: readonly unknown[]; finalPath: string | null; ledgered: boolean; participants: string }
        }
      }
      // 从台账（无前缀）打开：命中带前缀的成品目录与草稿。
      const fromLedger = await collectMotion('reconciliation-product')
      expect(fromLedger.value.dir).toBe(prefixed)
      expect(fromLedger.value.drafts).toHaveLength(1)
      expect(fromLedger.value.finalPath).toContain(`${prefixed}/final.md`)
      expect(fromLedger.value.ledgered).toBe(true)
      expect(fromLedger.value.participants).toContain('CEO')
      // 从成品（带前缀）打开：仍匹配无前缀台账行。
      const fromCatalog = await collectMotion(prefixed)
      expect(fromCatalog.value.ledgered).toBe(true)
      expect(fromCatalog.value.participants).toContain('CFO')
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-546：仅入台账未出终稿时按台账日期探测进行中的草稿目录', async () => {
    const prefixed = '2026-11-05-reconciliation-product'
    const catalogJson = JSON.stringify({ schema: 1, generatedAt: '2026-11-05T00:00:00Z', entries: [] })
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| reconciliation-product | 2026-11-05 | production | CEO | 5m | — | 进行中 |',
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: catalogJson }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => null,
      listDrafts: async (_sid, dir) => (dir.includes(prefixed) ? [{ name: 'mrd.md', path: `${dir}/drafts/mrd.md` }] : []),
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const ctrl = new AbortController()
      const frames: unknown[] = []
      for await (const frame of mounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(companyMotionAddress('s-1' as SessionId, 'reconciliation-product'), { signal: ctrl.signal })) frames.push(frame)
      const value = (frames[0] as { value: { dir: string; drafts: readonly unknown[]; finalPath: string | null } }).value
      expect(value.dir).toBe(prefixed)
      expect(value.drafts).toHaveLength(1)
      expect(value.finalPath).toBeNull()
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-546：registerCompanyResources 协议流覆盖正常聚合、日期前缀归一、边界告警、非法地址、页签标题与 HMR dispose 零残留', async () => {
    const openCultivation = vi.fn()
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-11-28T00:00:00Z',
      entries: [
        {
          slug: 'flagship-m1',
          kickoff: '2026-11-28',
          type: 'production',
          result: 'completed',
          summary: 'Done',
          root: RUN_BUNDLE_PATHS.deliverables,
          dir: 'flagship-m1',
          path: `${RUN_BUNDLE_PATHS.deliverables}/flagship-m1/final.md`,
          ledgered: true,
          presented: true,
        },
        { bad: true },
      ],
    })
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| flagship-m1 | 2026-11-28 | production | CEO, CFO | 5m | ✅ | 通过 |',
      '| broken-row-missing-cols |',
    ].join('\n')

    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: catalogJson }),
      readLedger: async () => ({ ok: true, eof: false, text: ledgerMd }),
      readFilePreview: async () => '# Final',
      listDrafts: async (_sid, dir) => (dir.includes('flagship-m1') ? [{ name: 'a.md', path: 'drafts/a.md' }] : []),
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation,
      startRoleSession: vi.fn(),
    })
    try {
      const { harness, providers, tabDefs, openResource, handle } = mounted
      const collect = async (protocol: string, addr: string, abort = false) => {
        const ctrl = new AbortController()
        if (abort) ctrl.abort()
        const frames: unknown[] = []
        for await (const f of providers.get(protocol)!.open(addr, { signal: ctrl.signal })) frames.push(f)
        return frames
      }

      // Invalid URIs → ok: false
      expect((await collect(COMPANY_MOTION_PROTOCOL, 'dsh-resource://company-motion/bad'))[0]).toMatchObject({ ok: false })
      expect((await collect(COMPANY_ROLE_PROTOCOL, 'dsh-resource://company-role/nope'))[0]).toMatchObject({ ok: false })

      // Aborted signal → yields nothing
      expect(await collect(COMPANY_MOTION_PROTOCOL, companyMotionAddress('s-1' as SessionId, 'flagship-m1'), true)).toEqual([])
      expect(await collect(COMPANY_ROLE_PROTOCOL, companyRoleAddress('cfo'), true)).toEqual([])

      // Valid URIs → ok: true with partialWarning (skipped catalog entry + truncated ledger + bad row)
      const mFrames = await collect(COMPANY_MOTION_PROTOCOL, companyMotionAddress('s-1' as SessionId, 'flagship-m1'))
      expect(mFrames[0]).toMatchObject({ ok: true, value: { slug: 'flagship-m1', finalPreview: '# Final' } })
      expect((mFrames[0] as { value: { partialWarning: string | null } }).value.partialWarning).toBeTruthy()

      const rFrames = await collect(COMPANY_ROLE_PROTOCOL, companyRoleAddress('cfo'))
      expect(rFrames[0]).toMatchObject({ ok: true, value: { roleId: 'cfo' } })
      expect((rFrames[0] as { value: { recentMotions: readonly unknown[] } }).value.recentMotions).toHaveLength(1)

      // Tab titles & injected callbacks from real SlotRegistry
      const tabDefList = [...tabDefs.values()]
      expect(tabDefList[0]?.title(companyMotionAddress('s-1' as SessionId, 'flagship-m1'))).toBe('flagship-m1')
      expect(tabDefList[0]?.title('bad')).toBe(zh['resource.motion.title'])
      expect(tabDefList[1]?.title(companyRoleAddress('ceo'))).toBe(zh['roles.ceo.label'])
      expect(tabDefList[1]?.title('bad')).toBe(zh['resource.role.title'])

      const roleBodyReg = harness.slotEntries('sidebar.right.pane.tab').find(r => r.options.key?.includes('role') ?? false)
      const roleInjected = roleBodyReg?.inject?.() as {
        openMotion: (s: SessionId, slug: string) => void
        openCultivation: (roleId?: string) => void
      }
      roleInjected.openMotion('s-1' as SessionId, 'flagship-m1')
      roleInjected.openCultivation('vp-eng')
      expect(openResource).toHaveBeenCalledWith(companyMotionAddress('s-1' as SessionId, 'flagship-m1'))
      expect(openCultivation).toHaveBeenCalledWith({ roleId: 'vp-eng' })

      // Render title components registered in real SlotRegistry
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      const titleRegs = harness.slots.entries('sidebar.right.pane.tab.title')
      expect(titleRegs).toHaveLength(2)
      for (const reg of titleRegs) {
        const Comp = reg.component as (p: Record<string, unknown>) => React.ReactNode
        const key = (reg.options as { key?: string }).key
        await act(async () => {
          root.render(createElement(Comp, {
            useTabInfo: () => ({ tab: { id: 't', contentId: key?.includes('role') ? companyRoleAddress('ceo') : companyMotionAddress('s-1' as SessionId, 'm1') } }),
            t: makeT(zh),
          }))
        })
        await act(async () => {
          root.render(createElement(Comp, {
            useTabInfo: () => ({ tab: { id: 't', contentId: 'bad' } }),
            t: makeT(zh),
          }))
        })
      }
      act(() => { root.unmount() })
      host.remove()

      expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/%E0%A4%A/slug')).toBeNull()

      // B5 fail-loud: missing slug yields ok: false instead of blank ok: true card
      const missingFrames = await collect(COMPANY_MOTION_PROTOCOL, companyMotionAddress('s-1' as SessionId, 'non-existent-slug'))
      expect(missingFrames[0]).toMatchObject({ ok: false })

      // HMR dispose: protocols, tabs, and all 4 slot registrations must clear cleanly
      await handle.dispose()
      expect(providers.size).toBe(0)
      expect(tabDefs.size).toBe(0)
      expect(harness.slots.entries('sidebar.right.pane.tab')).toHaveLength(0)
      expect(harness.slots.entries('sidebar.right.pane.tab.title')).toHaveLength(0)
    } finally {
      await mounted.harness.dispose()
    }

    // makeMotionResourceReaders handles eof true/false, read failure, and file/dir draft filtering
    const sig = new AbortController().signal
    const readers = makeMotionResourceReaders({
      read: async (_sid, path) => {
        if (path === 'full.md') return { ok: true, value: { text: '# Full', eof: true } }
        if (path === 'trunc.md') return { ok: true, value: { text: '# Part', eof: false } }
        return { ok: false }
      },
      list: async (_sid, dir) => {
        if (dir === 'ok') return { ok: true, value: { entries: [{ kind: 'file', name: 'mrd.md' }, { type: 'file', name: 'notes.txt' }, { kind: 'dir', name: 'sub' }] } }
        return { ok: false }
      },
    }, id => id)
    expect(await readers.readFilePreview('s-1' as SessionId, 'full.md', sig)).toBe('# Full')
    expect(await readers.readFilePreview('s-1' as SessionId, 'trunc.md', sig)).toBe('# Part\n\n…')
    expect(await readers.readFilePreview('s-1' as SessionId, 'missing.md', sig)).toBeNull()
    expect(await readers.listDrafts('s-1' as SessionId, 'ok', sig)).toEqual([{ name: 'mrd.md', path: 'ok/mrd.md' }])
    expect(await readers.listDrafts('s-1' as SessionId, 'bad', sig)).toEqual([])

    // makeMotionCheckRunner invokes real Host /req /prd /delivery commands, trusts authoritative kind:'success'|'error', and fails
    // closed on unmatched value:undefined
    const checkRunner = makeMotionCheckRunner({
      execute: async (_sid, line) => {
        if (line === '/req check flagship-m1') {
          return {
            ok: true,
            value: { result: { kind: 'success', text: 'OK; delivery reminders: missing sow.md (required by project-services)' } },
          }
        }
        if (line === '/prd check flagship-m1') return { ok: true, value: { result: { kind: 'error', text: '❌ 缺失验收标准' } } }
        if (line === '/delivery check unmatched') return { ok: true, value: undefined }
        return { ok: false, error: { message: 'workspace blocked' } }
      },
    }, id => id)
    expect(await checkRunner('s-1' as SessionId, 'req', 'flagship-m1')).toEqual({
      ok: true,
      text: 'OK; delivery reminders: missing sow.md (required by project-services)',
    })
    expect(await checkRunner('s-1' as SessionId, 'prd', 'flagship-m1')).toEqual({ ok: false, text: '❌ 缺失验收标准' })
    expect(await checkRunner('s-1' as SessionId, 'delivery', 'unmatched')).toEqual({ ok: false, text: '' })
    expect(await checkRunner('s-1' as SessionId, 'delivery', 'flagship-m1')).toEqual({ ok: false, text: 'workspace blocked' })

    // B5 fail-loud: both catalog and ledger unreadable yields ok: false; role ledger failure yields partialWarning
    const failMounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: false, reason: 'EACCES' }),
      readLedger: async () => ({ ok: false, reason: 'EACCES' }),
      readFilePreview: async () => null,
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const failCollect = async (protocol: string, addr: string) => {
        const frames: unknown[] = []
        for await (const f of failMounted.providers.get(protocol)!.open(addr, { signal: new AbortController().signal })) frames.push(f)
        return frames
      }
      expect((await failCollect(COMPANY_MOTION_PROTOCOL, companyMotionAddress('s-1' as SessionId, 'flagship-m1')))[0]).toMatchObject({ ok: false })
      const roleWarnFrame = (await failCollect(COMPANY_ROLE_PROTOCOL, companyRoleAddress('ceo')))[0] as { ok: boolean; value: { partialWarning: string | null } }
      expect(roleWarnFrame.ok).toBe(true)
      expect(roleWarnFrame.value.partialWarning).toBe(zh['ledger.unreadable'])
    } finally {
      await failMounted.harness.dispose()
    }

    // P2.2：drafts 子目录为空时回退扫描动议根目录 *.md（排除 final.md / meta.md），且正确归一已带 root 前缀的 dir
    const listedDirs: string[] = []
    const fallbackMounted = await mountCompanyResources({
      readCatalog: async () => ({
        ok: true,
        eof: true,
        text: JSON.stringify({
          schema: 1,
          generatedAt: '2026-11-28T00:00:00Z',
          entries: [{
            slug: 'discount-m1',
            kickoff: '2026-11-28',
            type: 'decision',
            result: 'accepted',
            summary: 'Discount approved',
            root: RUN_BUNDLE_PATHS.deliverables,
            dir: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-discount-m1`,
            path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-discount-m1/final.md`,
            ledgered: true,
            presented: true,
          }],
        }),
      }),
      readLedger: async () => ({ ok: true, eof: true, text: '' }),
      readFilePreview: async () => '# Final',
      listDrafts: async (_sid, dir) => {
        listedDirs.push(dir)
        if (dir.endsWith('/drafts')) return []
        return [
          { name: 'FINAL.MD', path: `${dir}/FINAL.MD` },
          { name: 'Meta.md', path: `${dir}/Meta.md` },
          { name: 'notes.txt', path: `${dir}/notes.txt` },
          { name: 'cfo-audit.md', path: `${dir}/cfo-audit.md` },
        ]
      },
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const fbFrames: unknown[] = []
      for await (const f of fallbackMounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(companyMotionAddress('s-1' as SessionId, 'discount-m1'), { signal: new AbortController().signal })) {
        fbFrames.push(f)
      }
      expect(listedDirs).toEqual([
        `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-discount-m1/drafts`,
        `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-discount-m1`,
      ])
      expect((fbFrames[0] as { value: { drafts: readonly { name: string }[] } }).value.drafts).toEqual([
        { name: 'cfo-audit.md', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-discount-m1/cfo-audit.md` },
      ])
    } finally {
      await fallbackMounted.harness.dispose()
    }

    // Short-circuit: when drafts/ is non-empty, never fall back to root dir; empty dir derives from entry path or slug (never
    // deliverables root!)
    const scDirs: string[] = []
    const scMounted = await mountCompanyResources({
      readCatalog: async () => ({
        ok: true,
        eof: true,
        text: JSON.stringify({
          schema: 1,
          generatedAt: '2026-11-28T00:00:00Z',
          entries: [
            {
              slug: 'empty-dir-with-path',
              kickoff: '2026-11-28',
              type: 'decision',
              result: 'accepted',
              summary: 'Path derived dir',
              root: RUN_BUNDLE_PATHS.deliverables,
              dir: '',
              path: `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-empty-dir-with-path/final.md`,
              ledgered: true,
              presented: true,
            },
            {
              slug: 'empty-dir-no-path',
              kickoff: '2026-11-28',
              type: 'decision',
              result: 'accepted',
              summary: 'Slug fallback dir',
              root: RUN_BUNDLE_PATHS.deliverables,
              dir: RUN_BUNDLE_PATHS.deliverables,
              ledgered: true,
              presented: false,
            },
          ],
        }),
      }),
      readLedger: async () => ({ ok: true, eof: true, text: '' }),
      readFilePreview: async () => '# Final',
      listDrafts: async (_sid, dir) => {
        scDirs.push(dir)
        if (dir.endsWith('/drafts')) return [{ name: 'sub-draft.md', path: `${dir}/sub-draft.md` }]
        return []
      },
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      for await (const _f of scMounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(companyMotionAddress('s-1' as SessionId, 'empty-dir-with-path'), { signal: new AbortController().signal })) { /* consume */ }
      for await (const _f of scMounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(companyMotionAddress('s-1' as SessionId, 'empty-dir-no-path'), { signal: new AbortController().signal })) { /* consume */ }
      expect(scDirs).toEqual([
        `${RUN_BUNDLE_PATHS.deliverables}/2026-11-28-empty-dir-with-path/drafts`,
        `${RUN_BUNDLE_PATHS.deliverables}/empty-dir-no-path/drafts`,
      ])
    } finally {
      await scMounted.harness.dispose()
    }
  })

  it('BUG-411：动议卷宗草稿按钮具可点外框与文档图标，高管档案近期动议使用纵向两行堆叠布局', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'demo'), { tabId: 'tab-m1' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            sessionId: asSessionId('s-1'),
            slug: 'demo',
            kickoff: '2026-11-28',
            type: 'decision',
            result: 'accepted',
            summary: 'ok',
            finalPath: null,
            finalPreview: null,
            drafts: [{ name: 'cfo-audit.md', path: 'drafts/cfo-audit.md' }],
            presented: true,
            ledgered: true,
            participants: 'CEO, CFO',
            wallClock: '5m',
          },
          failure: undefined,
        }),
        openFinal: vi.fn(),
        openCultivation: vi.fn(),
        t: makeT(zh),
      }))
    })
    const draftBtn = host.querySelector('[data-motion-draft="cfo-audit.md"]') as HTMLButtonElement | null
    expect(draftBtn).not.toBeNull()
    expect(draftBtn?.textContent).toContain('cfo-audit.md')
    expect(draftBtn?.className).toMatch(/outline/)
    expect(draftBtn?.className).not.toMatch(/ghost/)
    expect(draftBtn?.querySelector('svg')).not.toBeNull()

    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyRoleAddress('vp-eng'), { tabId: 'tab-r1' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            roleId: 'vp-eng' as const,
            recentMotions: [
              { slug: 'enterprise-discount-m1', date: '2026-11-28', summary: '采用 8.8 折方案' },
            ],
          },
          failure: undefined,
        }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(zh),
      }))
    })
    const recentMotionBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('enterprise-discount-m1'))
    expect(recentMotionBtn).toBeDefined()
    expect(recentMotionBtn?.textContent).toContain('2026-11-28')
    expect(recentMotionBtn?.textContent).toContain('采用 8.8 折方案')
    expect(recentMotionBtn?.children.length).toBeGreaterThanOrEqual(2)

    // BUG-416：loading 状态不误闪空态、archived 禁用活跃目录检核、空回执显示本地化兜底
    await act(async () => {
      root.render(roleEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyRoleAddress('ceo', asSessionId('s-1')), { tabId: 'tab-r-load' }),
        useResource: () => ({ status: 'loading' as const, value: undefined, failure: undefined }),
        startRoleSession: vi.fn(),
        openCultivation: vi.fn(),
        openMotion: vi.fn(),
        t: makeT(zh),
      }))
    })
    expect(host.textContent).toContain(zh['resource.role.loading'])
    expect(host.textContent).not.toContain(zh['resource.role.recentEmpty'])

    const runCheckMock = vi.fn(async () => ({ ok: false, text: '' }))
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'old-m'), { tabId: 'tab-m-arch' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            sessionId: asSessionId('s-1'),
            slug: 'old-m',
            dir: '.dsh-company/deliverables-archive/2026-11-28-old-m',
            kickoff: '2026-11-28',
            type: 'decision',
            result: 'approved',
            summary: '',
            finalPath: null,
            finalPreview: null,
            drafts: [],
            presented: true,
            ledgered: true,
            archived: true,
            participants: '',
            wallClock: '',
          },
          failure: undefined,
        }),
        openFinal: vi.fn(),
        openCultivation: vi.fn(),
        runCheck: runCheckMock,
        t: makeT(zh),
      }))
    })
    const checkBtn = host.querySelector('[data-motion-check="req"]') as HTMLButtonElement
    expect(checkBtn.disabled).toBe(true)
    expect(host.textContent).toContain(zh['resource.motion.archivedChecksNote'])
    await act(async () => { checkBtn.click() })
    expect(runCheckMock).not.toHaveBeenCalled()

    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'live-m'), { tabId: 'tab-m-live' }),
        useResource: () => ({
          status: 'live' as const,
          value: {
            sessionId: asSessionId('s-1'),
            slug: 'live-m',
            dir: '.dsh-company/deliverables/2026-11-28-live-m',
            kickoff: '2026-11-28',
            type: 'decision',
            result: 'approved',
            summary: '',
            finalPath: null,
            finalPreview: null,
            drafts: [],
            presented: false,
            ledgered: true,
            archived: false,
            participants: '',
            wallClock: '',
          },
          failure: undefined,
        }),
        openFinal: vi.fn(),
        openCultivation: vi.fn(),
        runCheck: runCheckMock,
        t: makeT(en),
      }))
    })
    await act(async () => {
      (host.querySelector('[data-motion-check="req"]') as HTMLButtonElement).click()
      await Promise.resolve()
    })
    expect(runCheckMock).toHaveBeenCalledWith('s-1', 'req', '2026-11-28-live-m')
    expect(host.textContent).toContain(en['resource.motion.checkUnavailable'])

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-11-28：高管档案漏全员六人/倒取最老 8 条且缺会话 URI、卷宗未剥 dir 前缀与归档禁用检核（BUG-416）；修齐即绿。BUG-416
  it('BUG-416：company-role 匹配全员动议并倒序取最新 8 条且支持会话 URI 隔离，normalizeMotionDir 剥除根前缀', async () => {
    const scopedUri = companyRoleAddress('cfo', 's-ws-2' as SessionId)
    expect(parseCompanyRoleAddress(scopedUri)).toBe('cfo')
    expect(parseCompanyRoleTarget(scopedUri)).toEqual({ roleId: 'cfo', sessionId: 's-ws-2' })
    expect(normalizeMotionDir('.dsh-company/deliverables/2026-11-28-foo/', 'foo')).toBe('2026-11-28-foo')

    const ledgerRows = Array.from({ length: 10 }, (_, idx) => (
      `| m-${String(idx + 1).padStart(2, '0')} | 2026-11-${String(10 + idx).padStart(2, '0')} | decision | ${idx === 9 ? '全员六人' : 'CFO'} | 1m | 1k | 结论${String(idx + 1)} |`
    )).join('\n')
    const readLedger = vi.fn(async (sid: SessionId) => ({
      ok: true as const,
      eof: true,
      text: sid === 's-ws-2'
        ? `| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n|---|---|---|---|---|---|---|\n${ledgerRows}`
        : '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n|---|---|---|---|---|---|---|\n| old-ws | 2026-11-01 | decision | CEO | 1m | ✅ | 旧工作区 |',
    }))
    const scopedMounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
      readLedger,
      listDrafts: async () => [],
      readFilePreview: async () => null,
      currentSessionId: () => 's-ws-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const roleOpen = scopedMounted.providers.get(COMPANY_ROLE_PROTOCOL)!.open
      const frames: Array<{ ok: boolean; value: { recentMotions: Array<{ slug: string }> } }> = []
      for await (const frame of roleOpen(scopedUri, { signal: new AbortController().signal })) {
        frames.push(frame as typeof frames[number])
      }
      expect(readLedger).toHaveBeenCalledWith('s-ws-2', expect.any(Object))
      const slugs = frames[0]!.value.recentMotions.map(r => r.slug)
      expect(slugs).toHaveLength(8)
      expect(slugs[0]).toBe('m-10')
      expect(slugs).not.toContain('m-01')
      expect(slugs).not.toContain('m-02')
    } finally {
      await scopedMounted.harness.dispose()
    }
  })

  // 负例留证 2026-12-04：BUG-489 —— MotionDossierTab (keepMounted:true) 切换 address 不重置 checkState/runningCheck 且无代数守卫，旧请求回填污染新动议 ⇒ 本用例红；
  // 修复后绿。BUG-489
  it('BUG-489：MotionDossierTab 切换动议 address 时重置运行态与历史结论，不把 A 的在途检查回填到 B', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const addrA = companyMotionAddress('s-1' as SessionId, 'motion-a')
    const addrB = companyMotionAddress('s-1' as SessionId, 'motion-b')
    let activeAddr = addrA
    let resolveA!: (v: { ok: boolean; text: string }) => void
    const runCheck = vi.fn(() => new Promise<{ ok: boolean; text: string }>((resolve) => { resolveA = resolve }))
    const makeMotionSnap = (slug: string) => ({
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug,
        dir: slug,
        kickoff: '2026-12-04',
        type: 'production',
        result: 'completed',
        summary: `Summary ${slug}`,
        finalPath: null,
        finalPreview: null,
        drafts: [],
        presented: false,
        ledgered: true,
        archived: false,
        participants: '',
        wallClock: '',
      },
      failure: undefined,
    })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderAt = (addr: string) => motionEl({
      sessionId: asSessionId('s-1'),
      useTabInfo: () => makeSidebarTabInfo(addr, { tabId: 'tab-motion' }),
      useResource: (uri: string) => makeMotionSnap(uri === addrA ? 'motion-a' : 'motion-b'),
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      runCheck,
      t: makeT(en),
    })

    await act(async () => { root.render(renderAt(activeAddr)) })
    const reqBtnA = host.querySelector('[data-motion-check="req"]') as HTMLButtonElement
    await act(async () => {
      reqBtnA.click()
      await Promise.resolve()
    })
    expect(reqBtnA.disabled).toBe(true)

    // 在途检查未归时切换到 motion-b：按钮立即解锁可点
    activeAddr = addrB
    await act(async () => {
      root.render(renderAt(activeAddr))
      await Promise.resolve()
    })
    const reqBtnB = host.querySelector('[data-motion-check="req"]') as HTMLButtonElement
    expect(reqBtnB.disabled).toBe(false)

    // motion-a 的在途请求晚归：不得写进 motion-b
    await act(async () => {
      resolveA({ ok: true, text: 'STALE_FROM_A' })
      await Promise.resolve()
    })
    expect(host.textContent).not.toContain('STALE_FROM_A')

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-04：BUG-522 —— RoleProfileTab 仅用 roleId.replace(/-/g, '') 匹配 participants 漏掉 VPE/VPS 缩写与中文名 ⇒ 本用例红；
  // 扩展 ROLE_COPY/ROLE_SHORT 别名集后绿。BUG-522
  it('BUG-522：company-role 匹配账本中的 VPE/VPS 缩写与中文角色名（不限于 vp-eng 连写）', async () => {
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| m-abbr | 2026-12-04 | decision | ceo, VPE, 销售副总裁 | 2m | ✅ | 缩写与中文匹配 |',
    ].join('\n')
    const scopedMounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      listDrafts: async () => [],
      readFilePreview: async () => null,
      currentSessionId: () => 's-ws-alias' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const roleOpen = scopedMounted.providers.get(COMPANY_ROLE_PROTOCOL)!.open
      const vpeFrames: Array<{ ok: boolean; value: { recentMotions: Array<{ slug: string }> } }> = []
      for await (const frame of roleOpen(companyRoleAddress('vp-eng'), { signal: new AbortController().signal })) {
        vpeFrames.push(frame as typeof vpeFrames[number])
      }
      expect(vpeFrames[0]!.value.recentMotions.map(r => r.slug)).toEqual(['m-abbr'])

      const vpsFrames: Array<{ ok: boolean; value: { recentMotions: Array<{ slug: string }> } }> = []
      for await (const frame of roleOpen(companyRoleAddress('vp-sales'), { signal: new AbortController().signal })) {
        vpsFrames.push(frame as typeof vpsFrames[number])
      }
      expect(vpsFrames[0]!.value.recentMotions.map(r => r.slug)).toEqual(['m-abbr'])
    } finally {
      await scopedMounted.harness.dispose()
    }
  })

  it('V6.5 Slice 3：MotionDossierTab 一分钟摘要、数字溯源切稿高亮、一键复制纯业务摘要、要求修订预填、合一交付前复核、缺料恢复与折叠技术元信息', async () => {
    const drafts = [
      { name: 'cfo.md', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-pricing/drafts/cfo.md` },
      { name: 'vp-sales.md', path: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-pricing/drafts/vp-sales.md` },
    ] as const
    const finalMd = [
      '# 企业版定价终稿',
      '毛利测算详见 drafts/cfo.md#毛利底线；客户反馈见 vp-sales.md。',
      '关联需求 REQ-101，文件存放在 .dsh-company/deliverables/2026-12-06-pricing/final.md。',
      'ASSIGN｜T1｜vp-sales｜大客户竞品报价原文｜deps: none｜status: pending-sources｜assumption: 暂按公开目录价',
    ].join('\n')

    const citations = extractDraftCitations(finalMd, drafts).items
    expect(citations.map(c => ({ name: c.draftName, section: c.section }))).toEqual([
      { name: 'cfo.md', section: '毛利底线' },
      { name: 'vp-sales.md', section: undefined },
    ])
    expect(findCitedExcerpt('# 财务评估\n## 毛利底线\n项目毛利 26%，低于红线。', '毛利底线')).toContain('毛利底线')

    const brief = formatBusinessBrief({
      slug: '2026-12-06-pricing',
      summary: '企业版年度定价暂定方案（REQ-101）',
      finalPreview: finalMd,
    })
    expect(brief).not.toContain('2026-12-06-')
    expect(brief).not.toContain('.dsh-company/')
    expect(brief).not.toContain('REQ-101')
    expect(brief).toContain('企业版年度定价暂定方案')

    const copiedTexts: string[] = []
    const revisionPrompts: Array<{ sid: SessionId; prompt: string }> = []
    const runCheck = vi.fn(async (_sid: SessionId, kind: 'req' | 'prd' | 'delivery') => ({
      ok: kind !== 'prd',
      text: kind === 'prd' ? '缺少验收章节' : '校验通过',
    }))
    const readDraftPreview = vi.fn(async (_sid: SessionId, path: string) =>
      path.endsWith('cfo.md') ? '# 财务测算\n## 毛利底线\n当前毛利 26%，低于政策红线。' : '# 销售实证\n客户本周五前定夺。',
    )
    const address = companyMotionAddress('s-1' as SessionId, '2026-12-06-pricing')
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug: '2026-12-06-pricing',
        kickoff: '2026-12-06',
        type: 'decision',
        result: 'pending-sources',
        summary: '企业版年度定价暂定方案',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/2026-12-06-pricing/final.md`,
        finalPreview: finalMd,
        drafts,
        presented: false,
        ledgered: false,
        participants: 'CEO, CFO, VP-Sales',
        wallClock: '6m',
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(motionEl({
        sessionId: asSessionId('s-1'),
        useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-m3' }),
        useResource: () => snapshot,
        openFinal: vi.fn(),
        openCultivation: vi.fn(),
        runCheck,
        readDraftPreview,
        requestRevision: (sid: SessionId, prompt: string) => { revisionPrompts.push({ sid, prompt }) },
        onCopyBrief: (text: string) => { copiedTexts.push(text) },
        t: makeT(zh),
      }))
    })

    // 1) Executive summary promoted at top & technical meta collapsed by default
    expect(host.querySelector('[data-motion-exec-summary]')?.textContent).toContain('企业版年度定价暂定方案')
    const techDetails = host.querySelector('[data-motion-tech-meta]') as HTMLDetailsElement | null
    expect(techDetails).not.toBeNull()
    expect(techDetails!.open).toBe(false)

    // 2) Pending-sources calm recovery card rendered with both chairman actions
    expect(host.querySelector('[data-pending-sources-recovery]')).not.toBeNull()
    const provisionalBtn = host.querySelector('[data-recovery-provisional]') as HTMLButtonElement
    await act(async () => { provisionalBtn.click() })
    expect(revisionPrompts.at(-1)?.prompt).toContain('大客户竞品报价原文')

    // 3) Copy business brief
    const copyBtn = host.querySelector('[data-motion-copy-brief]') as HTMLButtonElement
    await act(async () => { copyBtn.click(); await Promise.resolve() })
    expect(copiedTexts).toHaveLength(1)
    expect(copiedTexts[0]).not.toContain('.dsh-company/')

    // 3b) Copy failure logs warning and switches feedback to failed state
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-m3' }),
          useResource: () => snapshot,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          runCheck,
          readDraftPreview,
          requestRevision: (sid: SessionId, prompt: string) => { revisionPrompts.push({ sid, prompt }) },
          onCopyBrief: () => Promise.reject(new Error('clipboard blocked')),
          t: makeT(zh),
        }))
      })
      const failCopyBtn = host.querySelector('[data-motion-copy-brief]') as HTMLButtonElement
      await act(async () => {
        failCopyBtn.click()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(warnSpy.mock.calls.some(call => String(call[0]).includes('company:motion-copy'))).toBe(true)
      expect(host.querySelector('[data-motion-copy-brief]')?.textContent).toBe(zh['resource.motion.briefCopyFailed'])
    } finally {
      warnSpy.mockRestore()
    }

    // 4) Unified 1-button pre-delivery check runs req -> prd -> delivery sequentially
    const unifiedBtn = host.querySelector('[data-motion-unified-check]') as HTMLButtonElement
    await act(async () => {
      unifiedBtn.click()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(runCheck.mock.calls.map(c => c[1])).toEqual(['req', 'prd', 'delivery'])
    expect(host.querySelector('[data-motion-check-summary]')?.textContent).toContain(zh['resource.motion.unifiedAttention'])

    // 5) Click VP draft citation -> switches in-pane preview to cfo.md & highlights matched section
    const citeBtn = host.querySelector('[data-motion-citation="cfo.md"]') as HTMLButtonElement
    await act(async () => {
      citeBtn.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(readDraftPreview).toHaveBeenCalledWith('s-1', drafts[0].path, expect.any(AbortSignal))
    expect(host.querySelector('[data-motion-active-doc="cfo.md"]')).not.toBeNull()
    expect(host.querySelector('[data-motion-citation-highlight]')?.textContent).toContain('毛利底线')

    // 6) Request revision references currently active doc (cfo.md)
    const revBtn = host.querySelector('[data-motion-request-revision]') as HTMLButtonElement
    await act(async () => { revBtn.click() })
    expect(revisionPrompts.at(-1)?.prompt).toContain('cfo.md')

    // 7) Citation parser handles backtick-wrapped links, Chinese enumeration punctuation (、/：), and filename boundaries
    const backtickCitations = extractDraftCitations(
      '详见 `drafts/cfo.md#毛利底线`、drafts/vp-sales.md#客户诉求：另见 my-cfo.md。',
      drafts,
    ).items
    expect(backtickCitations.map(c => ({ draft: c.draftName, section: c.section }))).toEqual([
      { draft: 'cfo.md', section: '毛利底线' },
      { draft: 'vp-sales.md', section: '客户诉求' },
    ])

    // 8) Business brief strips multi-line code fences, empty (REQ-###) parens, ASSIGN lines, and preserves CJK punctuation
    const fencedBrief = formatBusinessBrief({
      slug: '2026-12-06-pricing',
      summary: '企业版年度定价（REQ-101），详见 .dsh-company/deliverables/2026-12-06-pricing/final.md。',
      finalPreview: [
        '# 结论',
        '```ts',
        'const internal = true',
        '```',
        '- ASSIGN｜T1｜cfo｜内部派活｜status: done',
        '建议按标准档执行。',
      ].join('\n'),
    })
    expect(fencedBrief).not.toContain('REQ-101')
    expect(fencedBrief).not.toContain('（）')
    expect(fencedBrief).not.toContain('const internal')
    expect(fencedBrief).not.toContain('ASSIGN')
    expect(fencedBrief).toContain('企业版年度定价，详见 。')
    expect(fencedBrief).toContain('建议按标准档执行。')

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-627 —— 无终稿仅草稿白屏、ceo.md 失败/预读依赖 draftCache 引起无限重发及中止、keepMounted 缺 bindCommands.refresh 红；修复后绿。BUG-627
  it('BUG-627：无终稿默认预览首份草稿（全空给占位）、draftCache 零自扰重试，且双资源页签绑定 refresh 命令', async () => {
    const drafts = [
      { name: 'ceo.md', path: `${RUN_BUNDLE_PATHS.deliverables}/wip-demo/drafts/ceo.md`, size: 120 },
      { name: 'vp-eng.md', path: `${RUN_BUNDLE_PATHS.deliverables}/wip-demo/drafts/vp-eng.md`, size: 220 },
      { name: 'cfo.md', path: `${RUN_BUNDLE_PATHS.deliverables}/wip-demo/drafts/cfo.md`, size: 180 },
    ]
    const address = companyMotionAddress('s-1' as SessionId, 'wip-demo')
    let resolveCeo!: (v: string | null) => void
    let resolveVp!: (v: string | null) => void
    const readDraftPreview = vi.fn(async (_sid: SessionId, path: string, signal: AbortSignal) => {
      expect(signal.aborted).toBe(false)
      if (path.endsWith('ceo.md')) return await new Promise<string | null>((r) => { resolveCeo = r })
      if (path.endsWith('vp-eng.md')) return await new Promise<string | null>((r) => { resolveVp = r })
      return '# CFO 审查\n现金流安全。'
    })
    let boundMotionCommands: { refresh?: () => void } | undefined
    const reloadResource = vi.fn(async () => ({
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug: 'wip-demo',
        kickoff: '2026-12-07',
        type: 'decision',
        result: 'pending',
        summary: '进行中的动议（已刷新）',
        finalPath: null,
        finalPreview: null,
        drafts,
        presented: false,
        ledgered: false,
        participants: 'CEO, VP-Eng',
        wallClock: '2m',
      },
      failure: undefined,
    }))
    const initialSnap = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug: 'wip-demo',
        kickoff: '2026-12-07',
        type: 'decision',
        result: 'pending',
        summary: '进行中的动议',
        finalPath: null,
        finalPreview: null,
        drafts,
        presented: false,
        ledgered: false,
        participants: 'CEO, VP-Eng',
        wallClock: '1m',
      },
      failure: undefined,
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        const tabInfo = makeSidebarTabInfo(address, { tabId: 'tab-wip' })
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => ({
            ...tabInfo,
            tab: {
              ...tabInfo.tab,
              actions: {
                ...tabInfo.tab.actions,
                bindCommands: (cmds: { refresh?: () => void }) => { boundMotionCommands = cmds; return () => {} },
              },
            },
          }),
          useResource: () => initialSnap,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          readDraftPreview,
          reloadResource,
          t: makeT(zh),
        }))
        await Promise.resolve()
      })
      // 1) Even while ceo.md read is still pending -> MUST default to first draft ('ceo.md') AND NOT stay on 'final'
      expect(host.querySelector('[data-motion-view-doc="ceo.md"]')?.getAttribute('aria-pressed')).toBe('true')

      // Switch to vp-eng.md while ceo.md is still in flight; then resolve ceo.md
      const vpBtn = host.querySelector('[data-motion-view-doc="vp-eng.md"]') as HTMLButtonElement
      await act(async () => { vpBtn.click(); await Promise.resolve() })
      const vpSignal = readDraftPreview.mock.calls.find(c => c[1].endsWith('vp-eng.md'))?.[2]
      expect(vpSignal?.aborted).toBe(false)
      await act(async () => {
        resolveCeo(null) // ceo.md failed / returned null -> MUST record failure in ref and NOT abort vp-eng.md!
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(vpSignal?.aborted).toBe(false)
      await act(async () => {
        resolveVp('# 工程草稿正文\nAPI 已就绪。')
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-motion-active-doc="vp-eng.md"]')).not.toBeNull()
      expect(host.querySelector(`.${companyResourcesCss['wk-resource-preview']}`)?.textContent).toContain('API 已就绪。')

      // Switch to cfo.md -> failed ceo.md preload MUST NOT retry on unrelated draft switch
      const ceoCallsBefore = readDraftPreview.mock.calls.filter(c => c[1].endsWith('ceo.md')).length
      const cfoBtn = host.querySelector('[data-motion-view-doc="cfo.md"]') as HTMLButtonElement
      await act(async () => { cfoBtn.click(); await Promise.resolve(); await Promise.resolve() })
      const ceoCallsAfter = readDraftPreview.mock.calls.filter(c => c[1].endsWith('ceo.md')).length
      expect(ceoCallsAfter).toBe(ceoCallsBefore)

      // 2) bindCommands.refresh re-fetches resource & draft preview
      expect(typeof boundMotionCommands?.refresh).toBe('function')
      await act(async () => {
        boundMotionCommands?.refresh?.()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(reloadResource).toHaveBeenCalledWith(address, expect.any(AbortSignal))
      expect(host.textContent).toContain('进行中的动议（已刷新）')

      // 3) Empty final + empty drafts renders explicit empty state rather than null
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(companyMotionAddress(asSessionId('s-1'), 'empty-demo'), { tabId: 'tab-empty' }),
          useResource: () => ({
            status: 'live' as const,
            value: { ...initialSnap.value, slug: 'empty-demo', drafts: [], finalPath: null, finalPreview: null },
            failure: undefined,
          }),
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          readDraftPreview,
          t: makeT(zh),
        }))
        await Promise.resolve()
      })
      expect(host.querySelector('[data-motion-preview-empty]')).not.toBeNull()

      // 4) RoleProfileTab binds refresh command
      let boundRoleCommands: { refresh?: () => void } | undefined
      const reloadRoleResource = vi.fn(async () => ({ status: 'live' as const, value: { roleId: 'vp-eng' as const, recentMotions: [{ slug: 'm-refreshed', date: '2026-12-07', summary: '新近动议' }] }, failure: undefined }))
      await act(async () => {
        const roleTabInfo = makeSidebarTabInfo(companyRoleAddress('vp-eng'), { tabId: 'tab-role-r' })
        root.render(roleEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => ({
            ...roleTabInfo,
            tab: {
              ...roleTabInfo.tab,
              actions: {
                ...roleTabInfo.tab.actions,
                bindCommands: (cmds: { refresh?: () => void }) => { boundRoleCommands = cmds; return () => {} },
              },
            },
          }),
          useResource: () => ({ status: 'live' as const, value: { roleId: 'vp-eng' as const, recentMotions: [] }, failure: undefined }),
          startRoleSession: vi.fn(),
          openCultivation: vi.fn(),
          openMotion: vi.fn(),
          reloadResource: reloadRoleResource,
          t: makeT(zh),
        }))
      })
      expect(typeof boundRoleCommands?.refresh).toBe('function')
      await act(async () => { boundRoleCommands?.refresh?.(); await Promise.resolve(); await Promise.resolve() })
      expect(reloadRoleResource).toHaveBeenCalled()
      expect(host.textContent).toContain('新近动议')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-23：BUG-1011 & BUG-1044 —— motion URI 解码后 sessionId 未校验且放行 %20..%20；
  //   makeMotionCheckRunner 拼入 --flag/../控制字符。
  it('BUG-1011 & BUG-1044：parseCompanyMotionAddress 与 makeMotionCheckRunner 拒绝越界/注入段', async () => {
    const { parseCompanyMotionAddress } = await import('../../../packages/company-pack/src/client/contract/resource-addresses.ts')
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/%2e%2e%2fetc%0afoo/my-slug')).toBeNull()
    expect(parseCompanyMotionAddress('dsh-resource://company-motion/session/abc/%20..%20')).toBeNull()
    const execute = vi.fn(async () => ({ ok: true as const, value: { result: { kind: 'success' as const, text: 'ok' } } }))
    const runner = makeMotionCheckRunner({ execute }, id => id)
    for (const bad of ['--flag', '../other', 'a\nb', 'a\\b', 'a b']) {
      const out = await runner('s1' as SessionId, 'req', bad)
      expect(out.ok, bad).toBe(false)
    }
    expect(execute).not.toHaveBeenCalled()
  })

  // 负例留证 2026-12-27：citations 只从 240 行 finalPreview 抽 → 截断后的引用丢，BUG-1204 用例红；readFinalFull 全文后绿。BUG-1204
  // 负例留证 2026-12-27：catEntry 空串用 ?? 压住 ledgerRow 兜底 → 日期/类型/摘要空，BUG-1205 用例红；改 || 后绿。BUG-1205
  // 负例留证 2026-12-27：/全员/ 把 全员五人 匹配给 CMO；近期动议按 ledger 文件序 slice(-8).reverse()，BUG-1206 用例红；五人集精确匹配后绿。BUG-1206
  // 负例留证 2026-12-27：乱序 ledger 下近期动议非日期降序且丢新动议，BUG-1207 用例红；sort date desc + slice(0,8) 后绿。BUG-1207
  it('BUG-1204：makeMotionResourceReaders.readFinalFull 读全文（limit > 240），finalFull 里的引用可渲染', async () => {
    const limits: number[] = []
    const readers = makeMotionResourceReaders({
      read: async (_sid, _path, opts) => {
        limits.push(opts.limit)
        return { ok: true, value: { text: '# Full\n引用', eof: true } }
      },
      list: async () => ({ ok: true, value: { entries: [] } }),
    }, id => id)
    const sig = new AbortController().signal
    expect(await readers.readFilePreview('s-1' as SessionId, 'final.md', sig)).toBe('# Full\n引用')
    expect(await readers.readFinalFull!('s-1' as SessionId, 'final.md', sig)).toEqual({ ok: true, text: '# Full\n引用', eof: true })
    expect(limits[1]).toBeGreaterThan(240)

    const slug = '2026-12-27-daughter'
    const drafts = [{ name: 'coo.md', path: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/drafts/coo.md` }]
    const address = companyMotionAddress('s-1' as SessionId, slug)
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug,
        kickoff: '2026-12-27',
        type: 'decision',
        result: 'completed',
        summary: 'summary',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        finalPreview: '# 终稿\n前 240 行没有引用\n…',
        finalFull: `${'# 终稿\n' + '前文\n'.repeat(300)}详见 drafts/coo.md#关键数字`,
        drafts,
        presented: false,
        ledgered: true,
        participants: 'CEO',
        wallClock: '1m',
      },
      failure: undefined,
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-m' }),
          useResource: () => snapshot,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          t: makeT(zh),
        }))
      })
      expect(host.querySelector('[data-motion-citation="coo.md"]')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1205：catEntry 空串不压台账兜底（kickoff/type/summary 取 ledgerRow）', async () => {
    const slug = '2026-12-08-mindsleap-fundraising-bp'
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-08T00:00:00Z',
      entries: [{
        slug, kickoff: '', type: '', result: '', summary: '',
        root: RUN_BUNDLE_PATHS.deliverables, dir: slug,
        path: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        ledgered: false, presented: null,
      }],
    })
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| mindsleap-fundraising-bp | 2026-12-08 | 生产（对外融资材料） | CEO+VP-Sales+COO+CFO+CMO | 未记 | ✅ | 主线收敛为「AI 原生组织转型的产业化交付网络」 |',
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: catalogJson }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => '# final',
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const frames: unknown[] = []
      for await (const frame of mounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(
        companyMotionAddress('s-1' as SessionId, slug), { signal: new AbortController().signal },
      )) frames.push(frame)
      const value = (frames[0] as { value: { kickoff: string; type: string; summary: string } }).value
      expect(value.kickoff).toBe('2026-12-08')
      expect(value.type).toContain('对外融资材料')
      expect(value.summary).toContain('主线收敛为')
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-1206 / BUG-1207：角色近期动议排除 全员五人 的 CMO，并按 date 降序取最新 8 条', async () => {
    const order = [5, 1, 9, 3, 7, 2, 10, 4, 8, 6]
    const fiveRows = order.map(n => `| m-${String(n).padStart(2, '0')} | 2026-10-${String(n).padStart(2, '0')} | decision | 全员五人 | 1m | ✅ | 五人行${String(n)} |`)
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      ...fiveRows,
      '| m-c | 2026-11-05 | decision | 全员六人 | 1m | ✅ | 六人全 |',
      '| m-d | 2026-12-10 | decision | CMO | 1m | ✅ | CMO 单 |',
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => null,
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const collect = async (role: 'cmo' | 'cfo') => {
        const frames: unknown[] = []
        for await (const frame of mounted.providers.get(COMPANY_ROLE_PROTOCOL)!.open(
          companyRoleAddress(role), { signal: new AbortController().signal },
        )) frames.push(frame)
        return (frames[0] as { value: { recentMotions: Array<{ slug: string; date: string }> } }).value.recentMotions
      }
      const cmo = await collect('cmo')
      expect(cmo.map(r => r.slug)).toEqual(['m-d', 'm-c'])
      const cfo = await collect('cfo')
      expect(cfo.map(r => r.slug)).toEqual(['m-c', 'm-10', 'm-09', 'm-08', 'm-07', 'm-06', 'm-05', 'm-04'])
      expect(cfo.every((row, idx) => idx === 0 || (cfo[idx - 1]?.date ?? '') >= row.date)).toBe(true)
    } finally {
      await mounted.harness.dispose()
    }
  })

  // B2 回归组：卷宗读全文/抽取边界、角色参与史排序与旧写法、业务摘要路径边界。
  // 负例留证 2026-12-27：recentMotions 直接 date.localeCompare，date-pending 排首挤掉最新真日期，BUG-1219 用例红；占位日期排最后后绿。BUG-1219
  // 负例留证 2026-12-27：只认精确 全员五人/六人，全员+交叉核对 不管日期全算六人；BUG-1225 用例红；按 2026-11-05 扩编日 curation 后绿。BUG-1225
  // 负例留证 2026-12-27：pendingSources 只读 finalPreview（240 行）→ 第 300 行的缺料 ASSIGN 看不到，BUG-1220 用例红；改 finalFull 后绿。BUG-1220
  // 负例留证 2026-12-27：citation section 只停「。」不认全角「！」「？」，吞后文，BUG-1222 用例红；补全角停表后绿。BUG-1222
  // 负例留证 2026-12-27：readFinalFull 两支都 return text、eof 被丢 → 2000 行截断静默，BUG-1223 用例红；带 eof 告警后绿。BUG-1223
  // 负例留证 2026-12-27：brief 路径匹配把紧贴路径的 CJK 正文整段吞掉（含 #锚），BUG-1221 用例红；边界截断后绿。BUG-1221
  // 负例留证 2026-12-27：brief sanitize 只剥 .dsh-company 前缀 → drafts/cfo.md#… 原样外发，BUG-1224 用例红；清相对引用后绿。BUG-1224
  const collectRoleMotions = async (
    mounted: Awaited<ReturnType<typeof mountCompanyResources>>,
    role: 'cfo' | 'cmo',
  ): Promise<Array<{ slug: string; date: string }>> => {
    const frames: unknown[] = []
    for await (const frame of mounted.providers.get(COMPANY_ROLE_PROTOCOL)!.open(
      companyRoleAddress(role), { signal: new AbortController().signal },
    )) frames.push(frame)
    const first = frames[0] as { value: { recentMotions: Array<{ slug: string; date: string }> } }
    return first.value.recentMotions
  }

  it('BUG-1219：date-pending 排最后：前 8 条全是真实日期的最新 8 条', async () => {
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      ...Array.from({ length: 9 }, (_, i) => `| d-${String(i + 1).padStart(2, '0')} | 2026-10-${String(i + 1).padStart(2, '0')} | decision | CFO | 1m | ✅ | cfo 日程${String(i + 1)} |`),
      '| d-pending | date-pending | decision | CFO | 1m | ✅ | 待补给日期 |',
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => null,
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const cfo = await collectRoleMotions(mounted, 'cfo')
      expect(cfo.map(r => r.slug)).toEqual(['d-09', 'd-08', 'd-07', 'd-06', 'd-05', 'd-04', 'd-03', 'd-02'])
      expect(cfo.some(r => r.slug === 'd-pending')).toBe(false)
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-1225：全员+… 随日期 curation（扩编前=五人、之后=六人）；全职能=五人', async () => {
    const ledgerMd = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      '| pre-allplus | 2026-09-24 | decision | 全员+交叉核对 | 1m | ✅ | 旧五人全员 |',
      '| pre-func | 2026-09-25 | decision | CEO+全职能 | 1m | ✅ | 全职能旧写法 |',
      '| post-allplus | 2026-11-06 | decision | 全员+交叉核对 | 1m | ✅ | 新六人全员 |',
      '| post-six | 2026-11-07 | decision | 全员六人 | 1m | ✅ | 显式六人 |',
      '| post-five | 2026-11-08 | decision | 全员五人 | 1m | ✅ | 显式五人 |',
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
      readFilePreview: async () => null,
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const cmo = await collectRoleMotions(mounted, 'cmo')
      expect(cmo.map(r => r.slug)).toEqual(['post-six', 'post-allplus'])
      const cfo = await collectRoleMotions(mounted, 'cfo')
      expect(cfo.map(r => r.slug)).toEqual(['post-five', 'post-six', 'post-allplus', 'pre-func', 'pre-allplus'])
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-1220：缺料 ASSIGN 只在 finalFull（第 300 行）也渲染恢复卡', async () => {
    const slug = '2026-12-27-b2-pending'
    const prefix = Array.from({ length: 300 }, (_, i) => `line ${i}`).join('\n')
    const assign = 'ASSIGN｜T1｜cfo｜外部数据｜deps: none｜status: pending-sources｜assumption: 暂按公开口径'
    const address = companyMotionAddress('s-1' as SessionId, slug)
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug,
        kickoff: '2026-12-27',
        type: 'decision',
        result: 'completed',
        summary: '结论',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        finalPreview: `${prefix}\n\n…`,
        finalFull: `${prefix}\n${assign}`,
        drafts: [],
        presented: true,
        ledgered: true,
        participants: 'CEO',
        wallClock: '1m',
      },
      failure: undefined,
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-b2-pending' }),
          useResource: () => snapshot,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          t: makeT(zh),
        }))
      })
      expect(host.querySelector('[data-pending-sources-recovery]')).not.toBeNull()
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1222：citation section 在全角「！」「？」处停止，不吞后文', () => {
    const drafts = [{ name: 'cfo.md', path: 'drafts/cfo.md' }]
    for (const stop of ['！', '？']) {
      const citations = extractDraftCitations(`见 drafts/cfo.md#毛利底线${stop}后文`, drafts).items
      expect(citations[0]?.section).toBe('毛利底线')
    }
  })

  it('BUG-1223：readFinalFull 带 eof；eof=false 时 motion 帧出现 finalTruncated 告警', async () => {
    const slug = '2026-12-27-b2-final'
    const catalogJson = JSON.stringify({
      schema: 1,
      generatedAt: '2026-12-27T00:00:00Z',
      entries: [{
        slug,
        kickoff: '2026-12-27',
        type: 'decision',
        result: 'completed',
        summary: '终稿',
        root: RUN_BUNDLE_PATHS.deliverables,
        dir: slug,
        path: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        ledgered: true,
        presented: true,
      }],
    })
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: catalogJson }),
      readLedger: async () => ({ ok: true, eof: true, text: '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n|---|---|---|---|---|---|---|\n' }),
      readFilePreview: async () => 'preview',
      readFinalFull: async () => ({ ok: true, text: 'full', eof: false }),
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const frames: unknown[] = []
      for await (const frame of mounted.providers.get(COMPANY_MOTION_PROTOCOL)!.open(
        companyMotionAddress('s-1' as SessionId, slug), { signal: new AbortController().signal },
      )) frames.push(frame)
      const value = (frames[0] as { value: { partialWarnings?: Array<{ key: string }>; partialWarning?: string } }).value
      expect(value.partialWarnings?.some(w => w.key === 'motion.finalTruncated')).toBe(true)
      expect(value.partialWarning).toContain('2000')
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('BUG-1221：brief 路径后紧贴 CJK 不吞正文（含带 # 锚点时也一样）', () => {
    const plain = formatBusinessBrief({
      slug: 'pricing',
      summary: '见 .dsh-company/deliverables/x/final.md后按此执行',
      finalPreview: null,
    })
    expect(plain).toContain('后按此执行')
    expect(plain).not.toContain('.dsh-company/')
    const punctuation = formatBusinessBrief({
      slug: 'pricing',
      summary: '见 .dsh-company/deliverables/x/final.md，后按此执行',
      finalPreview: null,
    })
    expect(punctuation).toContain('后按此执行')
    const anchored = formatBusinessBrief({
      slug: 'pricing',
      summary: '见 .dsh-company/deliverables/x/final.md#毛利底线后按此执行',
      finalPreview: null,
    })
    expect(anchored).toContain('后按此执行')
    expect(anchored).not.toContain('.dsh-company/')
    const relativeAnchored = formatBusinessBrief({
      slug: 'pricing',
      summary: '见 drafts/cfo.md#毛利底线后按此执行',
      finalPreview: null,
    })
    expect(relativeAnchored).toContain('后按此执行')
    expect(relativeAnchored).not.toContain('drafts/')
  })

  it('BUG-1224：brief 清 drafts / deliverables 相对引用与 .md#锚（紧贴中文、粗体、CJK 文件名），不伤 URL', () => {
    const leak = formatBusinessBrief({
      slug: '2026-12-06-pricing',
      summary: '定价：详见 drafts/cfo.md#毛利底线 的测算。',
      finalPreview: '另见 `drafts/vp-sales.md` 与 cfo.md#毛利底线，以及 .dsh-company/deliverables/x/drafts/ceo.md。',
    })
    expect(leak).not.toContain('drafts/')
    expect(leak).not.toContain('.md#')

    const cjkAdjacent = formatBusinessBrief({ slug: 'pricing', summary: '详见drafts/cfo.md#毛利底线，后文', finalPreview: null })
    expect(cjkAdjacent).not.toContain('drafts/')
    expect(cjkAdjacent).toContain('后文')

    const bold = formatBusinessBrief({ slug: 'pricing', summary: '详见 **drafts/cfo.md#毛利底线** 的测算。', finalPreview: null })
    expect(bold).not.toContain('drafts/')
    expect(bold).toContain('测算')

    const cjkName = formatBusinessBrief({ slug: 'pricing', summary: '见 drafts/财务.md#毛利底线，后文', finalPreview: null })
    expect(cjkName).not.toContain('drafts/')
    expect(cjkName).toContain('后文')

    const url = 'https://example.com/docs/a.md#section'
    expect(formatBusinessBrief({ slug: 'pricing', summary: `参考 ${url}`, finalPreview: null })).toContain(url)
  })

  it('资源底层 RPC 抛非 abort 异常时记录告警并返回可读失败/降级结果', async () => {
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({
        ok: true,
        eof: true,
        text: JSON.stringify({
          schema: 1,
          generatedAt: '2026-12-01T00:00:00Z',
          entries: [{
            slug: 'm1',
            kickoff: '2026-12-01',
            type: 'production',
            result: 'completed',
            summary: 'Done',
            root: RUN_BUNDLE_PATHS.deliverables,
            dir: 'm1',
            path: `${RUN_BUNDLE_PATHS.deliverables}/m1/final.md`,
          }],
        }),
      }),
      readLedger: async () => { throw new Error('ledger rpc down') },
      listDrafts: async () => { throw new Error('drafts rpc down') },
      readFilePreview: async () => { throw new Error('preview rpc down') },
      readFinalFull: async () => { throw new Error('final rpc down') },
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const collect = async (protocol: string, addr: string) => {
        const frames: unknown[] = []
        for await (const f of mounted.providers.get(protocol)!.open(addr, { signal: new AbortController().signal })) frames.push(f)
        return frames
      }
      await collect(COMPANY_MOTION_PROTOCOL, companyMotionAddress('s-1' as SessionId, 'm1'))
      await collect(COMPANY_ROLE_PROTOCOL, companyRoleAddress('ceo'))
      expect(warnings.some(msg => msg.includes('company:motion ledger') && msg.includes('ledger rpc down'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:motion drafts') && msg.includes('drafts rpc down'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:motion final preview') && msg.includes('preview rpc down'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:role ledger') && msg.includes('ledger rpc down'))).toBe(true)
    } finally {
      console.warn = origWarn
      await mounted.harness.dispose()
    }
  })

  it('W1A：extractDraftCitations 与 loadRoleFrame 超 8 条时诚实回报 truncated/total', async () => {
    const drafts = Array.from({ length: 10 }, (_, i) => ({ name: `d${String(i)}.md`, path: `drafts/d${String(i)}.md` }))
    const md = drafts.map(d => `见 ${d.path}`).join('，')
    const bounded = extractDraftCitations(md, drafts)
    expect(bounded.items).toHaveLength(8)
    expect(bounded.total).toBe(10)
    expect(bounded.capped).toBe(2)
    expect(bounded.truncated).toBe(true)

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const slug = '2026-12-28-citations-cap'
    const address = companyMotionAddress('s-1' as SessionId, slug)
    const snapshot = {
      status: 'live' as const,
      value: {
        sessionId: 's-1' as SessionId,
        slug,
        dir: slug,
        kickoff: '2026-12-28',
        type: 'decision',
        result: 'completed',
        summary: '引用截断验证',
        finalPath: `${RUN_BUNDLE_PATHS.deliverables}/${slug}/final.md`,
        finalPreview: md,
        finalFull: md,
        drafts,
        presented: true,
        ledgered: true,
        participants: 'ceo',
        wallClock: '1m',
        partialWarning: null,
      },
      failure: undefined,
    }
    try {
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-cap' }),
          useResource: () => snapshot,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          t: makeT(zh),
        }))
      })
      expect(host.querySelectorAll('[data-motion-citation]')).toHaveLength(8)
      expect(host.querySelector('[data-motion-citations-truncated]')?.textContent).toContain('10')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }

    const ledgerRows = Array.from({ length: 10 }, (_, i) =>
      `| m-${String(i)} | 2026-12-${String(i + 10).padStart(2, '0')} | decision | ceo | 1m | final.md | sum ${String(i)} |`)
    const ledgerText = [
      '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |',
      '|---|---|---|---|---|---|---|',
      ...ledgerRows,
    ].join('\n')
    const mounted = await mountCompanyResources({
      readCatalog: async () => ({ ok: true, eof: true, text: '' }),
      readLedger: async () => ({ ok: true, eof: true, text: ledgerText }),
      readFilePreview: async () => null,
      listDrafts: async () => [],
      currentSessionId: () => 's-1' as SessionId,
      openFinal: vi.fn(),
      openCultivation: vi.fn(),
      startRoleSession: vi.fn(),
    })
    try {
      const frames: unknown[] = []
      for await (const frame of mounted.providers.get(COMPANY_ROLE_PROTOCOL)!.open(
        companyRoleAddress('ceo'), { signal: new AbortController().signal },
      )) frames.push(frame)
      const val = (frames[0] as {
        value: { recentMotions: unknown[]; partialWarnings?: Array<{ key: string }>; partialWarning?: string }
      }).value
      expect(val.recentMotions).toHaveLength(8)
      expect(val.partialWarnings?.some(w => w.key === 'resource.role.recentTruncated')).toBe(true)
      expect(val.partialWarning).toContain('10')
    } finally {
      await mounted.harness.dispose()
    }
  })

  it('UX-03 & UX-17：motionCheckIntentStore 自动触发一次合一复核；无 #section 引用不重复渲染 <pre>，有 #section 渲染 Markdown 摘录', async () => {
    const { createMotionCheckIntentStore } = await import('../../../packages/company-pack/src/client/contract/motion-check-intent-store.ts')
    const store = createMotionCheckIntentStore()
    const runCheck = vi.fn(async () => ({ ok: true, text: 'ok' }))
    const address = companyMotionAddress('s-1' as SessionId, 'ux03-motion')
    const snapshot: TestResourceSnapshot<CompanyMotionResourceData> = {
      status: 'live',
      value: {
        sessionId: 's-1' as SessionId,
        slug: 'ux03-motion',
        dir: '2026-12-30-ux03-motion',
        kickoff: '2026-12-30',
        type: 'decision',
        result: 'accepted',
        summary: 'Summary',
        finalPath: '.dsh-company/deliverables/2026-12-30-ux03-motion/final.md',
        finalPreview: 'See cfo.md and cfo.md#毛利底线',
        drafts: [{ name: 'cfo.md', path: '.dsh-company/deliverables/2026-12-30-ux03-motion/drafts/cfo.md' }],
        presented: true,
        ledgered: true,
        archived: false,
        participants: 'CFO',
        wallClock: '2m',
      },
      failure: undefined,
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      store.publish({ sessionId: 's-1' as SessionId, slug: 'ux03-motion' })
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('s-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-ux03' }),
          useResource: () => snapshot,
          openFinal: vi.fn(),
          openCultivation: vi.fn(),
          runCheck,
          readDraftPreview: async () => '## 毛利底线\n\n**毛利不得低于 60%**',
          motionCheckIntentStore: store,
          t: makeT(zh),
        }))
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(runCheck).toHaveBeenCalledTimes(3)
      expect(store.get()).toBeNull()

      const isolated = createMotionCheckIntentStore()
      const pending = isolated.publish({ sessionId: 's-1' as SessionId, slug: 'ux03-motion' })
      isolated.consume(pending.id + 999)
      expect(isolated.get()?.id).toBe(pending.id)
      isolated.clear()
      expect(isolated.get()).toBeNull()

      const citations = [...host.querySelectorAll<HTMLButtonElement>('[data-motion-citation]')]
      const noSectionBtn = citations.find(b => b.textContent?.trim() === 'cfo.md')
      const withSectionBtn = citations.find(b => b.textContent?.includes('毛利底线'))
      expect(noSectionBtn).toBeDefined()
      expect(withSectionBtn).toBeDefined()

      await act(async () => { noSectionBtn!.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-motion-citation-highlight]')).toBeNull()

      await act(async () => { withSectionBtn!.click(); await Promise.resolve(); await Promise.resolve() })
      const excerpt = host.querySelector('[data-motion-citation-highlight]')
      expect(excerpt).not.toBeNull()
      expect(excerpt?.querySelector('pre')).toBeNull()
      expect(excerpt?.querySelector('strong')?.textContent).toBe('毛利不得低于 60%')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

  it('Wave 4 UX-07: unifies draft preview & open-in-tab controls into one row and exposes archived badge/title', async () => {
    const address = companyMotionAddress('lead-1' as SessionId, '2026-12-01-archived-check')
    const snap: TestResourceSnapshot<CompanyMotionResourceData> = {
      status: 'live',
      value: {
        sessionId: 'lead-1' as SessionId,
        slug: '2026-12-01-archived-check',
        dir: '.dsh-company/deliverables-archive/2026-12-01-archived-check',
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        summary: 'Archived dossier',
        finalPath: '.dsh-company/deliverables-archive/2026-12-01-archived-check/final.md',
        finalPreview: '# Archived',
        drafts: [
          { name: 'ceo.md', path: '.dsh-company/deliverables-archive/2026-12-01-archived-check/drafts/ceo.md' },
          { name: 'cfo.md', path: '.dsh-company/deliverables-archive/2026-12-01-archived-check/drafts/cfo.md' },
        ],
        presented: true,
        ledgered: true,
        archived: true,
        participants: 'CEO, CFO',
        wallClock: '3m',
      },
      failure: undefined,
    }
    const openFinal = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(motionEl({
          sessionId: asSessionId('lead-1'),
          useTabInfo: () => makeSidebarTabInfo(address, { tabId: 'tab-ux07' }),
          useResource: () => snap,
          openFinal,
          openCultivation: vi.fn(),
          runCheck: vi.fn(),
          readDraftPreview: async () => 'draft text',
          t: makeT(zh),
        }))
        await Promise.resolve()
      })
      const switcher = host.querySelector('[data-motion-doc-switcher]')
      expect(switcher).not.toBeNull()
      expect(host.querySelector(`.${companyResourcesCss['wk-resource-drafts']}`)).toBeNull()
      const ceoView = switcher?.querySelector<HTMLButtonElement>('[data-motion-view-doc="ceo.md"]')
      const ceoOpen = switcher?.querySelector<HTMLButtonElement>('[data-motion-draft="ceo.md"]')
      expect(ceoView).not.toBeNull()
      expect(ceoOpen).not.toBeNull()
      expect(ceoOpen?.textContent?.trim()).toBe('')
      expect(ceoOpen?.getAttribute('aria-label')).toContain('ceo.md')
      await act(async () => { ceoOpen!.click() })
      expect(openFinal).toHaveBeenCalledWith('lead-1', '.dsh-company/deliverables-archive/2026-12-01-archived-check/drafts/ceo.md')
      expect(host.querySelector('[data-motion-archived-badge]')?.textContent).toContain('已归档')
      const unifiedBtn = host.querySelector<HTMLButtonElement>('[data-motion-unified-check]')
      expect(unifiedBtn?.disabled).toBe(true)
      expect(unifiedBtn?.getAttribute('title')).toContain('归档')
    } finally {
      act(() => { root.unmount() })
      host.remove()
    }
  })

})
