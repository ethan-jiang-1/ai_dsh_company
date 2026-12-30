/**
 * Wave S2 交互接线：
 * 1) `@` 角色提及补全源（InputTriggerSource）；
 * 2) 右栏成员对话侧窗深链与分栏快捷布局预设（split ops/review）；
 * 3) `shortcuts` 固定只读快捷键（Alt+Shift+1/2/3）。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  InputTriggerCandidate,
  InputTriggerPick,
  InputTriggerSource,
  PickOutcome,
} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {
  ShortcutCommandId,
  ShortcutFixedInput,
  Shortcuts,
} from '@deepseek-ai/dsh-client-shortcuts/client'
import { ROLE_CANONICAL, ROLE_IDS } from '../../lib/shared/role-copy.ts'
import type { CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import type { HubSubViewStore } from '../contract/hub-subview-store.ts'
import { openOnSessionSurface, type SidebarRightSurfaceLike } from '../contract/sidebar-right-guard.ts'

export type SplitPresetId = 'ops' | 'review' | 'quiet'

export const COMPANY_SHORTCUT_IDS = {
  ops: 'company.openOps' as ShortcutCommandId,
  team: 'company.openTeam' as ShortcutCommandId,
  archive: 'company.openArchive' as ShortcutCommandId,
} as const

/** 按上游 `ui-subagent` 契约构造嵌入式成员对话资源地址。 */
export function buildSubagentChatAddress(
  parentSessionId: SessionId,
  childSessionId: SessionId,
  mode: 'continuable' | 'one-shot' | 'unknown' = 'continuable',
): string {
  const query = new URLSearchParams({
    parent: parentSessionId,
    mode,
  })
  return `dsh-resource://subagentchat/session/${encodeURIComponent(childSessionId)}?${query.toString()}`
}

/** 在右栏新窗格打开成员/子代理对话而不切走主列当前对话；若在全局 HQ 面板则先切回主会话。 */
export function openSubagentAside(
  sidebarRight: Pick<ISidebarRight, 'openResource'> & SidebarRightSurfaceLike,
  parentSessionId: SessionId,
  childSessionId: SessionId,
  layout?: { readonly selectPanel: (panel: null) => void },
  viewportWidth: number | undefined = typeof window === 'undefined' ? undefined : window.innerWidth,
  mode: 'continuable' | 'one-shot' | 'unknown' | 'external' = 'continuable',
): void {
  // BUG-602：external 子代理没有本地 DSH 子会话，绝不打开必败的 subagentchat 资源页签。
  if (mode === 'external') return
  const isNarrow = viewportWidth !== undefined && viewportWidth < 768
  void openOnSessionSurface(
    sidebarRight,
    layout === undefined ? undefined : () => { layout.selectPanel(null) },
    () => {
      sidebarRight.openResource(
        buildSubagentChatAddress(parentSessionId, childSessionId, mode),
        { preferNewPane: !isNarrow },
      )
    },
  )
}

/** 一键打开双分栏工作区预设或收起右栏进入清净专注。 */
export function openSplitPreset(
  sidebarRight: Pick<ISidebarRight, 'openTab'>
    & Partial<Pick<ISidebarRight, 'isExpanded' | 'toggleExpanded' | 'split'>>
    & SidebarRightSurfaceLike,
  hubStore: HubSubViewStore,
  preset: SplitPresetId,
  viewportWidth: number | undefined = typeof window === 'undefined' ? undefined : window.innerWidth,
): void {
  if (preset === 'quiet') {
    if (sidebarRight.isExpanded?.() === true) {
      sidebarRight.toggleExpanded?.()
    }
    return
  }
  const isNarrow = viewportWidth !== undefined && viewportWidth < 768
  const safeTry = (fn: () => void): void => {
    try {
      fn()
    } catch (error: unknown) {
      // intentional-fallback: 右栏未挂会话面或窗格不足时安全退避，不抛裸异常。
      console.warn(`[company] shortcut sidebar action skipped: ${String(error)}`)
    }
  }
  // BUG-556：`preferNewPane` 在上游按真实分栏能力静默降级，降级后会顶掉当前页签；
  // 这里先用 `split()` 拿到真实新窗格 id，再把第二页签显式落位，分不开就保留源页签。
  const splitIntoNewPane = () => {
    try {
      return sidebarRight.split?.()
    } catch (error: unknown) {
      console.warn(`[company] shortcut sidebar split skipped: ${String(error)}`)
      return undefined
    }
  }
  if (preset === 'ops') {
    hubStore.select('ops', 'presence')
    safeTry(() => { sidebarRight.openTab('company-ops') })
    if (isNarrow) return
    const paneId = splitIntoNewPane()
    if (paneId === undefined) return
    hubStore.select('archive', 'deliverables')
    safeTry(() => { sidebarRight.openTab('company-archive', { paneId }) })
    return
  }
  hubStore.select('archive', 'deliverables')
  safeTry(() => { sidebarRight.openTab('company-archive') })
  if (isNarrow) return
  const paneId = splitIntoNewPane()
  if (paneId !== undefined) {
    safeTry(() => { sidebarRight.openTab('files', { paneId }) })
    return
  }
  // 旧降级路径（源页签可能被顶掉）改为保留现有布局：宁可少开一栏，不静默切走用户页签。
}

/**
 * 创建 `@` 触发器（公司角色提及，不改动 `@file` 源码）。
 * @param t - company 字典翻译器。
 * @param canSuggestRoles - 会话面门控；缺省放行（纯单测/静态消费），生产由 S2 按真实预设注入。
 * @param currentRoleOf - 可选读取当前会话席位，用于在非 CEO 专项单聊中对其他角色补齐「仅提及」消歧提示。
 */
export function createCompanyRoleTriggerSource(
  t: CompanyT,
  canSuggestRoles: (sessionId: SessionId) => boolean = () => true,
  currentRoleOf: (sessionId: SessionId) => (typeof ROLE_IDS)[number] | null = () => null,
): InputTriggerSource {
  return {
    trigger: '@',
    name: 'company-roles',
    order: -10,
    showGroupTitle: true,
    candidates(session, req): Promise<readonly InputTriggerCandidate[]> {
      // BUG-549：上游按会话解析补全源；非公司会话直接空集，不弹「公司角色」分组。
      if (!canSuggestRoles(session.sessionId)) return Promise.resolve([])
      const currentRole = currentRoleOf(session.sessionId)
      const needle = req.query.trim().toLowerCase()
      const matches = ROLE_IDS.filter((roleId) => {
        if (needle === '') return true
        const canonical = ROLE_CANONICAL[roleId].toLowerCase()
        const label = roleText(roleId, 'label', t).toLowerCase()
        return roleId.toLowerCase().includes(needle)
          || canonical.includes(needle)
          || label.includes(needle)
      })
      return Promise.resolve(matches.map((roleId) => {
        const mentionHint = currentRole !== null && currentRole !== 'ceo' && roleId !== currentRole
          ? t('trigger.mentionOnlySuffix')
          : ''
        return {
          name: roleId,
          label: roleText(roleId, 'label', t),
          description: `${roleText(roleId, 'full', t)}${mentionHint}`,
          section: t('trigger.companyRoles'),
          value: roleId,
          icon: 'session',
        }
      }))
    },
    onPick(pick: InputTriggerPick): PickOutcome {
      const roleId = pick.candidate.value ?? pick.candidate.name
      return { text: `@${roleId} ` }
    },
  }
}

function safeOpenHubFromShortcut(
  sidebarRight: Pick<ISidebarRight, 'openTab'> & SidebarRightSurfaceLike,
  hubStore: HubSubViewStore,
  target: 'ops-presence' | 'ops-attention' | 'archive-deliverables',
  returnToMain?: () => void,
): void {
  void openOnSessionSurface(sidebarRight, returnToMain, () => {
    if (target === 'ops-presence') {
      hubStore.select('ops', 'presence')
      sidebarRight.openTab('company-ops')
      return
    }
    if (target === 'ops-attention') {
      hubStore.select('ops', 'attention')
      sidebarRight.openTab('company-ops')
      return
    }
    hubStore.select('archive', 'deliverables')
    sidebarRight.openTab('company-archive')
  })
}

/** 注册三组只读全局快捷键（Alt+Shift+1 / 2 / 3）。 */
export function registerCompanyShortcuts(
  shortcuts: Pick<Shortcuts, 'registerFixed' | 'observeFixedInput'> & Partial<Pick<Shortcuts, 'describeBinding'>>,
  deps: {
    readonly sidebarRight: Pick<ISidebarRight, 'openTab'> & SidebarRightSurfaceLike
    readonly hubStore: HubSubViewStore
    readonly t: CompanyT
    readonly returnToMain?: () => void
    readonly canOpen?: () => boolean
    readonly openHq?: ((section?: 'overview') => void) | undefined
  },
): () => void {
  const keysFor = (code: 'Digit1' | 'Digit2' | 'Digit3', fallbackDigit: '1' | '2' | '3'): readonly string[] => {
    const described = shortcuts.describeBinding?.({ code, modifiers: ['alt', 'shift'] })
    return described !== undefined && described.keys.length > 0 ? described.keys : ['Alt', 'Shift', fallbackDigit]
  }
  const disposers: Array<() => void> = [
    shortcuts.registerFixed({
      id: COMPANY_SHORTCUT_IDS.ops,
      label: () => deps.t('shortcut.openOps'),
      keys: keysFor('Digit1', '1'),
      bindings: [{ code: 'Digit1', modifiers: ['alt', 'shift'] }],
      group: 'application',
    }),
    shortcuts.registerFixed({
      id: COMPANY_SHORTCUT_IDS.team,
      label: () => deps.t('shortcut.openTeam'),
      keys: keysFor('Digit2', '2'),
      bindings: [{ code: 'Digit2', modifiers: ['alt', 'shift'] }],
      group: 'application',
    }),
    shortcuts.registerFixed({
      id: COMPANY_SHORTCUT_IDS.archive,
      label: () => deps.t('shortcut.openArchive'),
      keys: keysFor('Digit3', '3'),
      bindings: [{ code: 'Digit3', modifiers: ['alt', 'shift'] }],
      group: 'application',
    }),
    shortcuts.observeFixedInput((input: ShortcutFixedInput) => {
      if (input.type !== 'keydown') return
      // Keep editable-region guard intact so macOS Option+Shift+Digit typing is never swallowed.
      if (input.context.modal !== null || input.context.region === 'terminal' || input.context.region === 'editable') return
      const { gesture } = input
      if (gesture.composing || gesture.defaultPrevented || gesture.repeat) return
      if (!gesture.alt || !gesture.shift || gesture.control || gesture.meta) return
      if (gesture.code !== 'Digit1' && gesture.code !== 'Digit2' && gesture.code !== 'Digit3') return
      if (deps.canOpen !== undefined && !deps.canOpen()) return
      if (gesture.code === 'Digit1') {
        input.consume()
        safeOpenHubFromShortcut(deps.sidebarRight, deps.hubStore, 'ops-presence', deps.returnToMain)
      } else if (gesture.code === 'Digit2') {
        input.consume()
        if (deps.openHq !== undefined) {
          deps.openHq('overview')
        } else {
          safeOpenHubFromShortcut(deps.sidebarRight, deps.hubStore, 'ops-attention', deps.returnToMain)
        }
      } else {
        input.consume()
        safeOpenHubFromShortcut(deps.sidebarRight, deps.hubStore, 'archive-deliverables', deps.returnToMain)
      }
    }),
  ]

  return () => {
    for (const dispose of disposers) dispose()
  }
}
