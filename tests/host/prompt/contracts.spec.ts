/** workflow 合同注入：只在有 workflow 工具（或 fallback preset）的 agent 里可见。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { registerWorkflowContract, WORKFLOW_CONTRACT_SECTION } from '../../../packages/company-pack/src/host/prompt/contracts.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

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
      await new Promise(resolve => { setImmediate(resolve) })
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
      await new Promise(resolve => { setImmediate(resolve) })
      expect(throwingAgent.sections.size).toBe(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
