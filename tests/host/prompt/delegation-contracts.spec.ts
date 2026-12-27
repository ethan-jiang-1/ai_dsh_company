/** 能力域委派政策注入：header + 通道 section，按 preset 能力 + 运行时座位选择（BUG-071/072/076/077）。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DELEGATION_HEADER_SECTION,
  DELEGATION_SEAT_SECTION,
  DELEGATION_SECTION_PREFIX,
  registerDelegationContracts,
  supportSeatNote,
} from '../../../packages/company-pack/src/host/prompt/delegation-contracts.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

// 负例留证 2026-11-11：把 team 判据从 `seat.teamCollaborate` 改回 `seat.teamLead` ⇒「teammate: collaboration」
// 用例红（协作面被删）；还原 → 8 passed。BUG-077
// 负例留证 2026-11-11：把 spawn 门控从 `seat.canStartChild` 改回 `caps.spawn` ⇒「CEO teammate: no usable
// child channel」红（spawn section 回来）；还原 → 9 passed。BUG-079
// 负例留证 2026-11-11：删掉 support seat note 注入 ⇒「support root」用例红（vendor policy 无人纠正）；
// 还原 → 8 passed。BUG-076
// 负例留证 2026-11-11：把 team 只按 Lead 判（seat.teamLead）⇒ support root 会拿到 team 段；
// 与 072 的座位判据反向。还原 → 8 passed。BUG-072

const CHANNELS = ['spawn', 'fork', 'workflow', 'team', 'retry'] as const

function content(missing?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'delegation-contracts-'))
  mkdirSync(join(dir, 'contracts', 'delegation'), { recursive: true })
  for (const channel of CHANNELS) {
    if (channel === missing) continue
    writeFileSync(join(dir, 'contracts', 'delegation', `${channel}.md`), `SECTION-${channel}\n`)
  }
  return dir
}

interface HarnessOptions {
  readonly preset?: string
  readonly tools?: readonly string[]
  readonly role?: 'lead' | 'teammate' | 'none'
  readonly parentSession?: string
  readonly depth?: number
}

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

interface Harness {
  readonly ctx: Context
  readonly fire: () => Promise<void>
  readonly sections: Array<{ name: string; order: number; text: string }>
  readonly warnings: string[]
}

function harness(options: HarnessOptions): Harness {
  const sections: Array<{ name: string; order: number; text: string }> = []
  const warnings: string[] = []
  const host = new Context()
  const warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
  Object.defineProperty(host, 'logger', {
    configurable: true,
    value: Object.assign(() => ({ info: () => {}, warn, error: () => {} }), { info: () => {}, warn, error: () => {} }),
  })
  const agentHarness = createRealAgentHarness({
    ...(options.preset === undefined ? {} : { preset: options.preset }),
    ...(options.parentSession === undefined ? {} : { parentSession: options.parentSession }),
    ...(options.depth === undefined ? {} : { delegationDepth: options.depth }),
    fixedTools: options.tools ?? [],
    ...(options.role === 'none' || options.role === undefined ? {} : { teamRole: options.role }),
  })
  if (options.role === 'none') {
    provideTypedService(agentHarness.agent.ctx, 'agentTeams', { isEnabled: () => false })
  } else if (options.role === undefined) {
    provideTypedService(agentHarness.agent.ctx, 'agentTeams', { isEnabled: () => true })
    provideTypedService(agentHarness.agent.ctx, 'subagents', {
      rootOf: (a: unknown) => a,
    })
  }
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())

  return {
    ctx: host,
    sections,
    warnings,
    fire: async () => {
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      for (const s of agentHarness.sections.values()) {
        const rendered = typeof s.text === 'function' ? s.text({ agent: agentHarness.agent, scope: agentHarness.agent.ctx }) : s.text
        if (rendered === '') continue
        sections.push({
          name: s.name,
          order: s.order ?? 2800,
          text: rendered,
        })
      }
    },
  }
}

const names = (h: Harness): string[] => h.sections.map(section => section.name)

describe('registerDelegationContracts', () => {
  it('CEO root: spawn + team collaboration; no fork/workflow/retry', async () => {
    const dir = content()
    try {
      const h = harness({ preset: 'ceo', tools: ['team_task_list'], role: 'lead' })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([
        DELEGATION_HEADER_SECTION,
        `${DELEGATION_SECTION_PREFIX}spawn`,
        `${DELEGATION_SECTION_PREFIX}team`,
      ])
      const header = h.sections[0]?.text ?? ''
      expect(header).toContain('spawn')
      expect(header).toContain('team collaboration')
      expect(header).not.toContain('workflow')
      // 安装 != 座位可用：header 不再说“未安装”，并说明工具可能仍在（BUG-071）。
      expect(header).toContain('not available to this seat')
      expect(header).not.toContain('not installed')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('COO root: spawn/fork/team collaboration/retry; no workflow section', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'coo',
        tools: ['subagent', 'subagent_fork', 'subagent_retry', 'team_task_list'],
        role: 'lead',
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([
        DELEGATION_HEADER_SECTION,
        `${DELEGATION_SECTION_PREFIX}spawn`,
        `${DELEGATION_SECTION_PREFIX}fork`,
        `${DELEGATION_SECTION_PREFIX}team`,
        `${DELEGATION_SECTION_PREFIX}retry`,
      ])
      expect(h.sections.some(section => section.name.endsWith('workflow'))).toBe(false)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('vp-eng root: every channel including team collaboration', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'vp-eng',
        tools: ['subagent', 'subagent_fork', 'subagent_retry', 'workflow', 'team_task_list'],
        role: 'lead',
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([
        DELEGATION_HEADER_SECTION,
        `${DELEGATION_SECTION_PREFIX}spawn`,
        `${DELEGATION_SECTION_PREFIX}fork`,
        `${DELEGATION_SECTION_PREFIX}workflow`,
        `${DELEGATION_SECTION_PREFIX}team`,
        `${DELEGATION_SECTION_PREFIX}retry`,
      ])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('vp-eng named child in Team tree: inherits team collaboration + spawn/fork/workflow/retry (BUG-077)', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'vp-eng',
        tools: ['subagent', 'subagent_fork', 'subagent_retry', 'workflow', 'team_task_list'],
        role: 'teammate',
        parentSession: 'parent',
        depth: 1,
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([
        DELEGATION_HEADER_SECTION,
        `${DELEGATION_SECTION_PREFIX}spawn`,
        `${DELEGATION_SECTION_PREFIX}fork`,
        `${DELEGATION_SECTION_PREFIX}workflow`,
        `${DELEGATION_SECTION_PREFIX}team`,
        `${DELEGATION_SECTION_PREFIX}retry`,
      ])
      const header = h.sections[0]?.text ?? ''
      expect(header).toContain('team collaboration')
      const teamSection = h.sections.find(section => section.name === `${DELEGATION_SECTION_PREFIX}team`)
      expect(teamSection?.text).toContain('SECTION-team')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('CEO child depth 1: no usable child channel ⇒ no spawn section/header (BUG-079)', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'ceo',
        tools: ['team_task_list', 'subagent_research', 'vp_eng'],
        role: 'teammate',
        parentSession: 'parent',
        depth: 1,
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([
        DELEGATION_HEADER_SECTION,
        `${DELEGATION_SECTION_PREFIX}team`,
      ])
      const header = h.sections[0]?.text ?? ''
      expect(header).toContain('team collaboration')
      expect(header).not.toContain('spawn')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('named child with Team disabled: no team surface even if team_task_list is present', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'vp-eng',
        tools: ['subagent', 'subagent_fork', 'subagent_retry', 'workflow', 'team_task_list'],
        role: 'none',
        parentSession: 'parent',
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).not.toContain(`${DELEGATION_SECTION_PREFIX}team`)
      expect(names(h)).toContain(`${DELEGATION_SECTION_PREFIX}workflow`)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('support seat in Team tree: no header/sections except the seat correction (BUG-072/076)', async () => {
    const dir = content()
    try {
      const h = harness({ preset: 'worker', tools: ['team_task_list'], role: 'teammate', parentSession: 'root' })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(names(h)).toEqual([DELEGATION_SEAT_SECTION])
      const note = h.sections[0]?.text ?? ''
      expect(note).toContain('support capability seat')
      expect(note).toContain('worker')
      expect(note).toContain('team_task_create')
      expect(note).toContain('calls are refused')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('no available channel and Team disabled: no header/sections and no seat note for a standalone support root', async () => {
    const dir = content()
    try {
      const h = harness({ preset: 'worker', tools: [], role: 'none' })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(h.sections).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('missing one content file: warn and inject nothing (fail-safe)', async () => {
    const dir = content('team')
    try {
      const h = harness({ preset: 'vp-eng', tools: ['workflow', 'team_task_list'], role: 'lead' })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(h.sections).toHaveLength(0)
      expect(h.warnings.join('\n')).toContain('delegation 政策段缺失')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('tools.get 抛错或缺失时安全视为不可用，不中断其余通道注入', async () => {
    const dir = content()
    try {
      const host = new Context()
      const throwingAgent = createRealAgentHarness({ preset: 'vp-eng' })
      provideTypedService(throwingAgent.agent.ctx, 'tools', { get: () => { throw new Error('scope mismatch') } })
      const noToolsAgent = createRealAgentHarness({ preset: 'ceo' })
      disposers.push(
        () => throwingAgent.disposeAgent(host),
        () => noToolsAgent.disposeAgent(host),
        () => host.fiber.dispose(),
      )
      registerDelegationContracts(host, dir)
      emitAgentCreated(host, throwingAgent.agent)
      emitAgentCreated(host, noToolsAgent.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect([...throwingAgent.sections.keys()]).toContain(DELEGATION_HEADER_SECTION)
      const warnings: string[] = []
      const origWarn = console.warn
      console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
      try {
        for (const section of throwingAgent.sections.values()) {
          if (typeof section === 'function') (section as () => string)()
          else if (typeof (section as { text?: unknown }).text === 'function') (section as { text: () => string }).text()
        }
      } finally {
        console.warn = origWarn
      }
      expect(warnings.some(msg => msg.includes('delegation contract tool probe failed'))).toBe(true)
      expect(supportSeatNote(undefined)).toContain('support capability seat, not a company role')

      // scope !== agent.ctx 时 composedPresetOf(scope) 返回 undefined 并回 fallback agent.ctx
      const hostFallback = new Context()
      const agentCtx = new Context()
      const sections: string[] = []
      const textFns: Array<() => string> = []
      provideTypedService(agentCtx, 'systemPrompt', {
        getSectionOrder: () => 2800,
        section: (s: { name: string; text: () => string }) => {
          sections.push(s.name)
          textFns.push(s.text)
          return () => {}
        },
      })
      Reflect.apply(Reflect.get(agentCtx, 'provide'), agentCtx, ['tools', undefined])
      provideTypedService(agentCtx, 'agentPresets', { composedPreset: (target: unknown) => target === agentCtx ? 'vp-eng' : undefined })
      disposers.push(() => agentCtx.fiber.dispose(), () => hostFallback.fiber.dispose())
      registerDelegationContracts(hostFallback, dir)
      emitAgentCreated(hostFallback, { ctx: agentCtx })
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(sections).toContain(DELEGATION_HEADER_SECTION)
      for (const fn of textFns) fn()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  // 负例留证 2026-12-04：若 delegationSeatOf 对 standard 放行 teamLead/teamCollaborate ⇒ standard 即使带 team 工具也会被注入公司委派头文件/team 段，BUG-470 红；
  // 限定公司角色后绿。BUG-470
  it('BUG-470：standard 即使带 team 工具也不注入公司 delegation header 或 team section', async () => {
    const dir = content()
    try {
      const h = harness({
        preset: 'standard',
        tools: ['spawn_teammate', 'team_task_list', 'workflow', 'subagent'],
        role: 'lead',
      })
      registerDelegationContracts(h.ctx, dir)
      await h.fire()
      expect(h.sections).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
