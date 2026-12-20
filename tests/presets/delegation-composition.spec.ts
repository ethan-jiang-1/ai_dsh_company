// 负例留证 2026-11-10：把 worker-orchestrator 的 description/persona 写回「1–2 个 leaf」⇒
// 「fan-out 不承诺硬数字」用例红；还原 ⇒ 绿。BUG-051
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'
import { COMPOSITIONS, PRESET_IDS } from '../../tools/lib/company/delegation-model.ts'
import { LEGACY_COLLABORATION_SEATS, seatProviderFor } from '../../packages/company-pack/src/lib/company/collaboration-seats.ts'
import { allRows, loadPresetDoc, loadPresetDocWithExpressions, pluginConfig, resolvePresetExpression, rowById } from './preset-yaml.ts'

const TOOL_SUBAGENT = '@deepseek-ai/dsh-tool-subagent'
const TOOL_SUBAGENT_CONTROL = '@deepseek-ai/dsh-tool-subagent-control'
const TOOL_WORKFLOW = '@deepseek-ai/dsh-tool-workflow'
const WORKFLOW_PTC = '@deepseek-ai/dsh-workflow-ptc'

interface CompositionSpec {
  readonly channels: readonly string[]
  readonly genericSpawn: boolean
  readonly workerProfile: string | null
  readonly namedDelegates: readonly string[]
  readonly namedProfiles?: Record<string, string>
  readonly depthRows: Record<string, number | 'default'>
  readonly control: boolean
  readonly workflow: boolean
  readonly archetype: string
  readonly teamLeadWhenRoot: boolean
}
const COMPOSITION_TABLE = COMPOSITIONS as unknown as Record<string, CompositionSpec>

interface Derived {
  readonly channels: string[]
  readonly genericSpawn: boolean
  readonly workerProfile: string | null
  readonly namedDelegates: string[]
  readonly namedProfiles: Record<string, string>
  readonly depthRows: Record<string, number | 'default'>
  readonly control: boolean
  readonly workflow: boolean
}

const stringOr = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)
const legacySeats = { providerFor: (seat: string): string => seatProviderFor(LEGACY_COLLABORATION_SEATS, seat) }

/** 从真实 YAML 推导组合面；模型是期望，这里是观测。 */
function derive(id: string): Derived {
  const spec = COMPOSITION_TABLE[id]!
  const rows = allRows(loadPresetDocWithExpressions(id))
  const subagentRows = rows.filter(row => row.name === TOOL_SUBAGENT)
  const providerOf = (row: (typeof subagentRows)[number]): unknown => resolvePresetExpression(pluginConfig(row).provider, legacySeats)
  const spawnRows = subagentRows.filter(row => providerOf(row) === 'spawn')
  const forkRows = subagentRows.filter(row => providerOf(row) === 'fork')
  const genericRow = spawnRows.find((row) => {
    const config = pluginConfig(row)
    return stringOr(config.toolName, 'subagent') === 'subagent'
  })
  const genericSpawn = genericRow !== undefined
  const workerProfile = genericRow !== undefined && typeof pluginConfig(genericRow).agentPreset === 'string'
    ? pluginConfig(genericRow).agentPreset as string
    : null
  const namedRows = spawnRows
    .filter((row) => {
      const config = pluginConfig(row)
      return typeof config.agentPreset === 'string' && stringOr(config.toolName, 'subagent') !== 'subagent'
    })
  const namedDelegates = namedRows.map(row => String(pluginConfig(row).toolName)).sort()
  const namedProfiles = Object.fromEntries(
    namedRows.map(row => [String(pluginConfig(row).toolName), String(pluginConfig(row).agentPreset)]),
  )
  const control = rows.some(row => row.name === TOOL_SUBAGENT_CONTROL || row.name === `${TOOL_SUBAGENT_CONTROL}/list-agents`)
  const workflow = rows.some(row => row.name === WORKFLOW_PTC || row.name === TOOL_WORKFLOW)
  const channels: string[] = []
  if (spawnRows.length > 0) channels.push('spawn')
  if (forkRows.length > 0) channels.push('fork')
  if (workflow) channels.push('workflow')
  if (spec.teamLeadWhenRoot) channels.push('team')
  const depthRows: Record<string, number | 'default'> = {}
  for (const row of [...spawnRows, ...forkRows]) {
    const config = pluginConfig(row)
    const key = stringOr(config.toolName, providerOf(row) === 'fork' ? 'subagent_fork' : 'subagent')
    depthRows[key] = typeof config.maxDepth === 'number' ? config.maxDepth : 'default'
  }
  return { channels, genericSpawn, workerProfile, namedDelegates, namedProfiles, depthRows, control, workflow }
}

describe('delegation composition：YAML 是模型的投影', () => {
  for (const id of PRESET_IDS) {
    it(`${id}：通道/worker/命名委托/深度/控制/workflow 与模型一致`, () => {
      const spec = COMPOSITION_TABLE[id]!
      const observed = derive(id)
      expect(observed.channels).toEqual(spec.channels)
      expect(observed.genericSpawn).toBe(spec.genericSpawn)
      expect(observed.workerProfile).toBe(spec.workerProfile)
      expect(observed.namedDelegates).toEqual([...spec.namedDelegates].sort())
      expect(observed.namedProfiles).toEqual(spec.namedProfiles ?? {})
      expect(observed.depthRows).toEqual(spec.depthRows)
      expect(observed.control).toBe(spec.control)
      expect(observed.workflow).toBe(spec.workflow)
    })
  }

  it('archetype 形状：lead/full/worker 各自不越界', () => {
    for (const id of PRESET_IDS) {
      const spec = COMPOSITION_TABLE[id]!
      const observed = derive(id)
      if (spec.archetype === 'lead') {
        expect(observed.genericSpawn, `${id}: lead 不该有通用 subagent`).toBe(false)
        expect(observed.workflow, `${id}: lead 不该有 workflow`).toBe(false)
        expect(observed.control, `${id}: lead 0.2.2 统一挂 tool-subagent-control（interrupt: true）`).toBe(true)
        expect(observed.namedDelegates.length, `${id}: lead 应有命名委托`).toBeGreaterThan(0)
      }
      if (spec.archetype === 'full') {
        expect(observed.genericSpawn || observed.channels.includes('fork'), `${id}: full 应有通用委派面`).toBe(true)
        expect(observed.control, `${id}: full 应有控制行（给命名 child 用）`).toBe(true)
      }
      const workerLeaf = spec.archetype === 'worker' && !spec.genericSpawn && spec.channels.length === 0
      if (workerLeaf) {
        expect(observed.channels, `${id}: worker 不该有委派通道`).toEqual([])
        expect(observed.control, `${id}: worker 不该有控制行`).toBe(false)
        expect(observed.workflow, `${id}: worker 不该有 workflow`).toBe(false)
      }
    }
  })

  it('depth rows compose：CEO 的 vp_eng 行=1，vp-eng 自己的通用 subagent 行=3', () => {
    const ceoRows = allRows(loadPresetDoc('ceo'))
    const vpEngRow = ceoRows.find(row => row.name === TOOL_SUBAGENT && pluginConfig(row).toolName === 'vp_eng')
    expect(vpEngRow, 'CEO 缺 vp_eng 命名行').toBeDefined()
    expect(pluginConfig(vpEngRow).maxDepth, 'CEO 只把直接 child 钉在 depth 1').toBe(1)

    const vpEngRows = allRows(loadPresetDoc('vp-eng'))
    const generic = vpEngRows.find(row => row.name === TOOL_SUBAGENT
      && pluginConfig(row).provider === 'spawn'
      && stringOr(pluginConfig(row).toolName, 'subagent') === 'subagent')
    expect(generic, 'vp-eng 缺通用 subagent 行').toBeDefined()
    expect(pluginConfig(generic).maxDepth, 'vp-eng child 自己的通用行放行到 3').toBe(3)
  })

  it('vp-eng：通用 subagent 钉 worker；fork 仍是无 agentPreset 的 clone', () => {
    const rows = allRows(loadPresetDoc('vp-eng'))
    const generic = rows.find(row => row.name === TOOL_SUBAGENT
      && pluginConfig(row).provider === 'spawn'
      && stringOr(pluginConfig(row).toolName, 'subagent') === 'subagent')
    expect(generic, 'vp-eng 缺通用 subagent 行').toBeDefined()
    expect(pluginConfig(generic).agentPreset).toBe('worker')
    expect(pluginConfig(generic).allowedAgentPresets).toEqual(['worker', 'worker-orchestrator'])
    const fork = rows.find(row => row.name === TOOL_SUBAGENT && pluginConfig(row).provider === 'fork')
    expect(fork, 'vp-eng 缺 subagent_fork 行').toBeDefined()
    expect(pluginConfig(fork).agentPreset, 'fork 不能钉 preset（provider 不支持）').toBeUndefined()
  })

  // 负例留证 2026-12-20：BUG-813 —— vp-sales/cmo/coo/cfo 的通用 tool-subagent 遗漏 agentPreset: worker，子工继承全权高管面（红）。
  it('BUG-813：所有带通用 subagent 行的公司高管 preset 必须显式钉 agentPreset: worker', () => {
    for (const id of COMPANY_ROLE_IDS) {
      const rows = allRows(loadPresetDocWithExpressions(id))
      const genericSpawn = rows.find((row) => {
        if (row.name !== TOOL_SUBAGENT) return false
        const config = pluginConfig(row)
        return resolvePresetExpression(config.provider, legacySeats) === 'spawn'
          && stringOr(config.toolName, 'subagent') === 'subagent'
      })
      if (genericSpawn === undefined) continue
      const preset = pluginConfig(genericSpawn).agentPreset
      expect(preset, `${id}: 通用 tool-subagent 必须显式钉 worker，禁止继承高管全权面`).toBe('worker')
      expect(COMPANY_SUPPORT_PRESET_IDS, `${id}: agentPreset 必须是 support preset`).toContain(preset)
    }
  })

  it('worker preset：只有执行手工具面，没有 subagent/team/workflow/control/ask-user/present/手册', () => {
    const doc = loadPresetDoc('worker')
    const names = new Set(allRows(doc).map(row => row.name).filter((name): name is string => typeof name === 'string'))
    for (const required of [
      '@deepseek-ai/dsh-tool-fs',
      '@deepseek-ai/dsh-tool-fs-search',
      '@deepseek-ai/dsh-tool-web',
      '@deepseek-ai/dsh-tool-todo',
      '@deepseek-ai/dsh-compaction-basic',
      '@deepseek-ai/dsh-compaction-tool-result-pruner',
    ]) {
      expect(names.has(required), `worker 缺 ${required}`).toBe(true)
    }
    for (const forbidden of [
      '@deepseek-ai/dsh-command-compact',
      TOOL_SUBAGENT,
      TOOL_WORKFLOW,
      WORKFLOW_PTC,
      '@deepseek-ai/dsh-tool-agent-team',
      TOOL_SUBAGENT_CONTROL,
      '@deepseek-ai/dsh-tool-present',
      '@deepseek-ai/dsh-tool-ask-user',
      '@deepseek-ai/dsh-agent-instructions',
    ]) {
      expect(names.has(forbidden), `worker 不该有 ${forbidden}`).toBe(false)
    }
    const persona = rowById(doc, 'persona')
    const prefix = stringOr(pluginConfig(persona).prefix)
    expect(prefix).toContain('not a company role')
    expect(prefix).toContain('Do not delegate')
  })

  it('worker 的 roster 语义：在 support、不在公司角色；声明行与 patch 都在场', () => {
    expect(COMPANY_SUPPORT_PRESET_IDS).toContain('worker')
    expect(COMPANY_ROLE_IDS).not.toContain('worker')
    const doc = loadPresetDoc('worker')
    expect(doc.id).toBe('worker')
    expect(doc.raw).toContain('- id: preset-worker')
    expect(doc.raw).toContain('id: worker')
    const patch = (JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as {
      dsh?: { bundle?: { patch?: readonly string[] } }
    }).dsh?.bundle?.patch ?? []
    expect(patch).toContain('./presets/worker/agent.cordis.yml')
  })

  it('worker-orchestrator：fan-out 不承诺硬数字，文案按父代理 brief（BUG-051）', () => {
    const doc = loadPresetDoc('worker-orchestrator')
    const description = doc.description ?? ''
    const persona = stringOr(pluginConfig(rowById(doc, 'persona')).prefix)
    for (const [label, text] of [['description', description], ['persona', persona]] as const) {
      expect(text, `${label} 仍在承诺 1–2`).not.toMatch(/1[–-]2/)
      expect(text, `${label} 缺父代理 brief 口径`).toMatch(/brief|parent agent/i)
    }
  })

  it('worker-orchestrator：一条 spawn 行钉 leaf worker；没有 team/workflow/control/ask-user/present/skill', () => {
    const doc = loadPresetDoc('worker-orchestrator')
    const rows = allRows(doc)
    const names = new Set(rows.map(row => row.name).filter((name): name is string => typeof name === 'string'))
    const spawns = rows.filter(row => row.name === TOOL_SUBAGENT && pluginConfig(row).provider === 'spawn')
    expect(spawns).toHaveLength(1)
    expect(pluginConfig(spawns[0]).agentPreset).toBe('worker')
    expect(pluginConfig(spawns[0]).maxDepth).toBe(3)
    for (const required of [
      '@deepseek-ai/dsh-tool-fs',
      '@deepseek-ai/dsh-tool-fs-search',
      '@deepseek-ai/dsh-tool-web',
      '@deepseek-ai/dsh-tool-todo',
      '@deepseek-ai/dsh-compaction-basic',
    ]) {
      expect(names.has(required), `worker-orchestrator 缺 ${required}`).toBe(true)
    }
    for (const forbidden of [
      '@deepseek-ai/dsh-tool-bash',
      TOOL_WORKFLOW,
      WORKFLOW_PTC,
      '@deepseek-ai/dsh-tool-agent-team',
      TOOL_SUBAGENT_CONTROL,
      '@deepseek-ai/dsh-tool-present',
      '@deepseek-ai/dsh-tool-ask-user',
      '@deepseek-ai/dsh-tool-skill',
      '@deepseek-ai/dsh-agent-instructions',
    ]) {
      expect(names.has(forbidden), `worker-orchestrator 不该有 ${forbidden}`).toBe(false)
    }
    expect(COMPANY_SUPPORT_PRESET_IDS).toContain('worker-orchestrator')
    expect(COMPANY_ROLE_IDS).not.toContain('worker-orchestrator')
  })


  it('worker-researcher：只读 fs、无 bash/写/委派/skill', () => {
    const doc = loadPresetDoc('worker-researcher')
    const rows = allRows(doc)
    const names = new Set(rows.map(row => row.name).filter((name): name is string => typeof name === 'string'))
    const fs = rowById(doc, 'tool-fs')
    expect(pluginConfig(fs).write).toBe(false)
    expect(pluginConfig(fs).edit).toBe(false)
    expect(names.has('@deepseek-ai/dsh-compaction-basic')).toBe(true)
    expect(names.has('@deepseek-ai/dsh-compaction-tool-result-pruner')).toBe(true)
    expect(names.has('@deepseek-ai/dsh-tool-bash')).toBe(false)
    expect(names.has('@deepseek-ai/dsh-tool-skill')).toBe(false)
    expect(names.has(TOOL_SUBAGENT)).toBe(false)
    expect(names.has(TOOL_SUBAGENT_CONTROL)).toBe(false)
    expect(COMPANY_SUPPORT_PRESET_IDS).toContain('worker-researcher')
    expect(COMPANY_ROLE_IDS).not.toContain('worker-researcher')
  })

})
