/** workflow 合同注入：只在有 workflow 工具（或 fallback preset）的 agent 里可见。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerWorkflowContract, WORKFLOW_CONTRACT_SECTION } from '../../../packages/company-pack/src/host/prompt/contracts.ts'
import { registerDelegationContracts } from '../../../packages/company-pack/src/host/prompt/delegation-contracts.ts'
import { registerHandbook } from '../../../packages/company-pack/src/host/prompt/handbook.ts'
import { registerLanguagePolicy } from '../../../packages/company-pack/src/host/prompt/language-policy.ts'
import { registerStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-prompt.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

const REAL_CONTENT_DIR = resolve(import.meta.dirname, '../../../packages/company-pack/content')

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function content(): string {
  const dir = mkdtempSync(join(tmpdir(), 'contracts-content-'))
  mkdirSync(join(dir, 'contracts'), { recursive: true })
  writeFileSync(join(dir, 'contracts', 'workflow.md'), '# Workflow engine contract\n\nTEST-CONTRACT\n')
  return dir
}

interface Harness {
  readonly ctx: Context
  readonly fire: () => Promise<void>
  readonly sections: Array<{ name: string; order: number; text: string }>
}

/**
 * 真实 Cordis `Context` + `createRealAgentHarness` 夹具：`preset` 决定 agentPresets 的返回值，
 * `workflowTool` 决定工具面里是否有 workflow。
 */
function harness(preset: string | undefined, workflowTool: boolean): Harness {
  const host = new Context()
  const agentHarness = createRealAgentHarness({
    ...(preset === undefined ? {} : { preset }),
    fixedTools: workflowTool ? ['workflow'] : [],
  })
  const sections: Array<{ name: string; order: number; text: string }> = []
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
  return {
    ctx: host,
    sections,
    fire: async () => {
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      for (const s of agentHarness.sections.values()) {
        sections.push({
          name: s.name,
          order: s.order ?? 2800,
          text: typeof s.text === 'function' ? s.text() : s.text,
        })
      }
    },
  }
}

describe('registerWorkflowContract', () => {
  it('有 workflow 工具时注入 section（名字/顺序/正文）', async () => {
    const dir = content()
    try {
      const h = harness('worker', true)
      registerWorkflowContract(h.ctx, dir, { workflowPresets: ['vp-eng'] })
      await h.fire()
      expect(h.sections).toHaveLength(1)
      expect(h.sections[0]?.name).toBe(WORKFLOW_CONTRACT_SECTION)
      expect(h.sections[0]?.order).toBe(2801)
      expect(h.sections[0]?.text).toContain('TEST-CONTRACT')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('没有 workflow 工具且不在 fallback 白名单 → 不注入', async () => {
    const dir = content()
    try {
      const h = harness('worker', false)
      registerWorkflowContract(h.ctx, dir, { workflowPresets: ['vp-eng'] })
      await h.fire()
      expect(h.sections).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('工具探测不可用但 preset 在 fallback 白名单 → 注入（vp-eng）', async () => {
    const dir = content()
    try {
      const h = harness('vp-eng', false)
      registerWorkflowContract(h.ctx, dir, { workflowPresets: ['vp-eng'] })
      await h.fire()
      expect(h.sections).toHaveLength(1)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('既无 workflow 工具也无 preset → 不注入', async () => {
    const dir = content()
    try {
      const h = harness(undefined, false)
      registerWorkflowContract(h.ctx, dir, { workflowPresets: ['vp-eng'] })
      await h.fire()
      expect(h.sections).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('合同文件缺失 → 告警且不注入（不炸 host）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'contracts-empty-'))
    try {
      const h = harness('vp-eng', true)
      registerWorkflowContract(h.ctx, dir, { workflowPresets: ['vp-eng'] })
      await h.fire()
      expect(h.sections).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('省略 options 与 tools.get 抛错 → 安全跳过不炸', async () => {
    const dir = content()
    const host = new Context()
    const throwingAgent = createRealAgentHarness({ preset: 'worker' })
    throwingAgent.agent.ctx.provide('tools', { get: () => { throw new Error('scope err') } } as never)
    const undefinedToolsCtx = new Context()
    undefinedToolsCtx.provide('systemPrompt', { getSectionOrder: () => 2800, section: () => () => {} } as never)
    undefinedToolsCtx.provide('tools', undefined as never)
    disposers.push(() => undefinedToolsCtx.fiber.dispose(), () => throwingAgent.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerWorkflowContract(host, dir)
      emitAgentCreated(host, throwingAgent.agent)
      emitAgentCreated(host, { ctx: undefinedToolsCtx })
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(throwingAgent.sections.size).toBe(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('KV Cache 前缀冻结守卫：同会话挂全套真实 prompt 贡献者跨多步推进时钟重求值，系统提示词逐字节恒定且零时间戳抖动', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'kv-prefix-workspace-'))
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeFileSync(join(workspace, '.dsh-company/company.md'), '# 测试公司\n\n- 目标：守住 KV Cache 前缀稳定。\n', 'utf8')
    writeFileSync(join(workspace, '.dsh-company/startup.json'), JSON.stringify({
      autonomy: 'full-auto',
      wiki: '',
      productType: 'software',
    }), 'utf8')

    try {
      for (const preset of ['ceo', 'vp-eng'] as const) {
        const host = new Context()
        const agentHarness = createRealAgentHarness({
          preset,
          cwd: workspace,
          teamRole: preset === 'ceo' ? 'lead' : 'teammate',
          fixedTools: ['workflow', 'subagent', 'subagent_fork', 'subagent_retry', 'team_task_list', 'vp_eng', 'vp_cmo'],
        })
        disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())

        const languageState = {
          current: () => 'zh' as const,
          set: () => {},
          subscribe: () => () => {},
          text: (zh: string) => zh,
        }
        registerLanguagePolicy(host, languageState)
        registerHandbook(host, REAL_CONTENT_DIR, workspace)
        registerStartupSettings(host, workspace, { language: languageState, writable: false })
        registerDelegationContracts(host, REAL_CONTENT_DIR)
        registerWorkflowContract(host, REAL_CONTENT_DIR)

        emitAgentCreated(host, agentHarness.agent)
        await new Promise((resolveTick) => { setImmediate(resolveTick) })

        // 证明全套真实贡献者已注册（非空前置，禁止真空绿）
        const registeredNames = Array.from(agentHarness.sections.keys())
        expect(registeredNames.length, `preset=${preset}`).toBeGreaterThanOrEqual(5)
        expect(registeredNames).toContain('company:language')
        expect(registeredNames).toContain('company:handbook')
        expect(registeredNames).toContain('company:startup-settings')
        expect(registeredNames).toContain(WORKFLOW_CONTRACT_SECTION)

        // 同会话跨 4 步推进真实时钟，每次重新排序并实时求值全部动态 section.text(render)
        vi.useFakeTimers()
        try {
          vi.setSystemTime(new Date('2026-12-07T08:00:00.000Z'))
          const renderedSteps: string[] = []
          for (let step = 0; step < 4; step++) {
            vi.setSystemTime(new Date(Date.parse('2026-12-07T08:00:00.000Z') + step * 60_000))
            const ordered = Array.from(agentHarness.sections.values())
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))
            const assembled = ordered
              .map(sec => `## ${sec.name}\n${agentHarness.readSectionText(sec.name) ?? ''}`)
              .join('\n\n')
            expect(assembled.length, `preset=${preset} step=${String(step)}`).toBeGreaterThan(2000)
            expect(assembled, `preset=${preset} step=${String(step)}`).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
            renderedSteps.push(assembled)
          }
          for (let i = 1; i < renderedSteps.length; i++) {
            expect(renderedSteps[i], `preset=${preset} step=${String(i)} drifted from step 0`).toBe(renderedSteps[0])
          }
        } finally {
          vi.useRealTimers()
        }
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})
