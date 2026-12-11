// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { flattenCordisRows, loadCordisYaml, parseFrontmatter } from '../../tools/lib/core/repo-markdown.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'
import { perTurnVariableHits } from '../lib/persona-budget.ts'

// ── 2c-bis. 公司手册注入预算（2026-10-02 立；2026-11-01 v3 改源）──────────────────
// v3 起手册住 pack `content/AGENTS.md`，由 host 作为 system prompt section 注入（不再复制到
// workspace、不再走 agent-instructions 的静默截断）。预算 = host `HANDBOOK_MAX_BYTES`（32768）。
// 判据：content 手册字节 + 1024B 包装余量 ≤ 32768；超限运行时只告警、构建门禁红。
interface PresetBudgetMetrics {
  name: string
  personaBytes: number
  catalogBytes: number
  planBytes: number
  hasWorkflowRow: boolean
  hasSpawnRow: boolean
  hasForkRow: boolean
  hasGenericRetryRow: boolean
}

export function run({ root, ok, fail }: GateContext): void {
  const HANDBOOK_MAX_BYTES = 32_768
  const handbookBytes = readFileSync(join(root, 'packages/company-pack/content/AGENTS.md')).length
  const presetsRoot = join(root, 'packages/company-pack/presets')
  // `presets/` 下不全是 preset：`_shared/` 是共享 skills（无 agent.cordis.yml）。
  const budgets = readdirSync(presetsRoot)
    .filter(name => existsSync(join(presetsRoot, name, 'agent.cordis.yml')))
    .flatMap(role =>
      [...readFileSync(join(presetsRoot, role, 'agent.cordis.yml'), 'utf8')
        .matchAll(/maxBytes:\s*(\d+)/g)].map(m => Number(m[1])))
  const maxBytes = Math.max(...budgets)
  if (new Set(budgets).size === 1) {
    ok(`handbook-budget 各 preset maxBytes 一致（${String(maxBytes)}；这是用户项目指令面，不是公司手册面）`)
  } else {
    fail('handbook-budget', `各 preset 的 maxBytes 不一致：${budgets.join(', ')}（预算应同值）`)
  }
  const margin = 1024
  if (handbookBytes + margin <= HANDBOOK_MAX_BYTES) {
    ok(`handbook-budget content/AGENTS.md ${String(handbookBytes)}B + ${String(margin)}B 余量 ≤ ${String(HANDBOOK_MAX_BYTES)}`)
  } else {
    fail(
      'handbook-budget',
      `content/AGENTS.md ${String(handbookBytes)}B + ${String(margin)}B > ${String(HANDBOOK_MAX_BYTES)}——host 注入会超预算（先瘦身手册）`,
    )
  }
  // T0 预算（2026-11-09 三层）：开场常驻面 ≤ 6KB；细则一律挪 generic/ 按需读。
  const T0_MAX_BYTES = 6_144
  if (handbookBytes <= T0_MAX_BYTES) {
    ok(`handbook-budget T0 常驻 ${String(handbookBytes)}B ≤ ${String(T0_MAX_BYTES)}B`)
  } else {
    fail('handbook-budget', `T0 常驻面 ${String(handbookBytes)}B > ${String(T0_MAX_BYTES)}B——手册又胖了，细则应挪 generic/ 按需读`)
  }

  // ── 2c-ter. persona 与 skills catalog 的常驻字节账本（2026-11-16 L1 审计 GAP：dim6 无 Model Experience 账本）──
  // 负例留证 2026-11-16：ceo persona prefix 追加 600B 文本 → persona-budget 红点名 ceo；还原 → 绿。
  // 负例留证 2026-12-11：组队步骤下沉到 assembling-the-team 后，棘轮收到实测峰值 2958B；再向 ceo prefix 追加 1 字节 → 红；还原 → 绿。
  // 负例留证 2026-12-11：ceo prefix 注入 `as of 2026-12-11` → persona-stability 红；还原 → 绿。
  const PERSONA_MAX_BYTES = 2_958
  const CATALOG_MAX_BYTES = 2_304
  const personaProblems: string[] = []
  const variableProblems: string[] = []
  const catalogProblems: string[] = []
  let personaMax = 0
  let catalogMax = 0
  let personaOwner = ''
  let catalogOwner = ''
  const presetMetrics: PresetBudgetMetrics[] = []
  for (const name of readdirSync(presetsRoot)) {
    const ymlPath = join(presetsRoot, name, 'agent.cordis.yml')
    if (!existsSync(ymlPath)) continue
    let rows: ReturnType<typeof flattenCordisRows>
    try {
      rows = flattenCordisRows(loadCordisYaml(readFileSync(ymlPath, 'utf8')))
    } catch (error: unknown) {
      fail('prompt-byte-budget', `${name}/agent.cordis.yml 不可解析（${errorMessage(error)}）——预算不能静默跳过`)
      continue
    }
    let personaBytes = 0
    let planBytes = 0
    const variableHits: string[] = []
    let hasWorkflowRow = false
    let hasSpawnRow = false
    let hasForkRow = false
    let hasGenericRetryRow = false
    const skillDirs = new Set<string>()
    for (const row of rows) {
      const cfg = row.config !== null && typeof row.config === 'object'
        ? (row.config as { prefix?: unknown; section?: unknown; provider?: unknown; toolName?: unknown; customSkillDirs?: unknown })
        : undefined
      if (typeof cfg?.prefix === 'string') {
        personaBytes += Buffer.byteLength(cfg.prefix, 'utf8')
        for (const hit of perTurnVariableHits(cfg.prefix)) {
          if (!variableHits.includes(hit)) variableHits.push(hit)
        }
      }
      if (typeof cfg?.section === 'string') planBytes += Buffer.byteLength(cfg.section, 'utf8')
      if (row.name === '@deepseek-ai/dsh-tool-workflow' && row.disabled !== true) hasWorkflowRow = true
      if (row.name === '@deepseek-ai/dsh-tool-subagent' && row.disabled !== true) {
        if (cfg?.provider === 'fork') hasForkRow = true
        else {
          hasSpawnRow = true
          if (cfg?.toolName === undefined) hasGenericRetryRow = true
        }
      }
      if (Array.isArray(cfg?.customSkillDirs)) {
        for (const dir of cfg.customSkillDirs) {
          if (typeof dir !== 'string') continue
          const rel = /presets\/([^'"]+?)\/*['"]/.exec(dir)?.[1]
          if (rel !== undefined) skillDirs.add(rel)
        }
      }
    }
    if (personaBytes > personaMax) { personaMax = personaBytes; personaOwner = name }
    if (personaBytes > PERSONA_MAX_BYTES) {
      personaProblems.push(`${name} ${String(personaBytes)}B > ${String(PERSONA_MAX_BYTES)}B`)
    }
    if (variableHits.length > 0) {
      variableProblems.push(`${name} prefix 含 ${variableHits.join(', ')}`)
    }
    let catalogBytes = 0
    for (const rel of skillDirs) {
      const dirAbs = join(presetsRoot, rel)
      if (!existsSync(dirAbs)) continue
      for (const entry of readdirSync(dirAbs, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const skillFile = join(dirAbs, entry.name, 'SKILL.md')
        if (!existsSync(skillFile)) continue
        const fm = parseFrontmatter(readFileSync(skillFile, 'utf8'))
        if (!fm.present || fm.data === null) continue
        catalogBytes += Buffer.byteLength(unknownText(fm.data.name), 'utf8')
          + Buffer.byteLength(unknownText(fm.data.description), 'utf8')
      }
    }
    if (catalogBytes > catalogMax) { catalogMax = catalogBytes; catalogOwner = name }
    if (catalogBytes > CATALOG_MAX_BYTES) {
      catalogProblems.push(`${name} ${String(catalogBytes)}B > ${String(CATALOG_MAX_BYTES)}B`)
    }
    presetMetrics.push({ name, personaBytes, catalogBytes, planBytes, hasWorkflowRow, hasSpawnRow, hasForkRow, hasGenericRetryRow })
  }
  if (personaProblems.length === 0) {
    ok(`persona-budget 常驻 persona 最大 ${String(personaMax)}B（${personaOwner}）≤ ${String(PERSONA_MAX_BYTES)}B`)
  } else {
    fail('persona-budget', `常驻 persona 超预算（先瘦身，persona 细则挪 CHARTER/skill）：${personaProblems.join('；')}`)
  }
  if (variableProblems.length === 0) {
    ok('persona-stability 常驻 prefix 无每轮变化字符串')
  } else {
    fail('persona-stability', `常驻 persona 含每轮变化字符串（会击穿前缀缓存）：${variableProblems.join('；')}`)
  }
  if (catalogProblems.length === 0) {
    ok(`skill-catalog-budget 常驻目录最大 ${String(catalogMax)}B（${catalogOwner}）≤ ${String(CATALOG_MAX_BYTES)}B`)
  } else {
    fail('skill-catalog-budget', `skills 目录描述超预算（把 description 写短）：${catalogProblems.join('；')}`)
  }

  // ── 2c-quater. 每角色合成总常驻字节棘轮（2026-11-28 维 6：纳入 host 常驻合同注入段）──
  // 负例留证 2026-11-28：临时向 content/contracts/workflow.md 追加 3000B → `FAIL role-resident-budget: … vp-eng … > …`；还原 → 绿。
  const ROLE_RESIDENT_MAX_BYTES = 21_248
  const SUPPORT_RESIDENT_MAX_BYTES = 3_686
  const SUPPORT_PRESETS = new Set(['worker', 'worker-researcher', 'worker-orchestrator', 'quality-loop-producer', 'quality-loop-verifier'])
  const LANGUAGE_POLICY_CEILING_BYTES = 460
  const STARTUP_SETTINGS_CEILING_BYTES = 620
  const DELEGATION_HEADER_CEILING_BYTES = 560
  const SUPPORT_SEAT_NOTE_CEILING_BYTES = 440

  const contractsDir = join(root, 'packages/company-pack/content/contracts')
  const requiredContracts = [
    ['workflow', join(contractsDir, 'workflow.md')],
    ['spawn', join(contractsDir, 'delegation/spawn.md')],
    ['fork', join(contractsDir, 'delegation/fork.md')],
    ['delegation-workflow', join(contractsDir, 'delegation/workflow.md')],
    ['team', join(contractsDir, 'delegation/team.md')],
    ['retry', join(contractsDir, 'delegation/retry.md')],
  ] as const
  const contractBytes = new Map<string, number>()
  const missingContracts: string[] = []
  for (const [key, abs] of requiredContracts) {
    if (!existsSync(abs)) missingContracts.push(key)
    else contractBytes.set(key, readFileSync(abs).length)
  }
  if (missingContracts.length > 0) {
    fail('role-resident-budget', `host 常驻合同文件缺失（预算不能静默跳过）：${missingContracts.join('、')}`)
    return
  }

  const bytesFor = (key: string): number => contractBytes.get(key) ?? 0
  const residentProblems: string[] = []
  let roleResidentMax = 0
  let roleResidentOwner = ''
  let supportResidentMax = 0
  let supportResidentOwner = ''
  for (const m of presetMetrics) {
    const isSupport = SUPPORT_PRESETS.has(m.name)
    let delegationBytes = 0
    if (!isSupport) {
      delegationBytes += DELEGATION_HEADER_CEILING_BYTES + bytesFor('team')
      if (m.hasSpawnRow) delegationBytes += bytesFor('spawn')
      if (m.hasForkRow) delegationBytes += bytesFor('fork')
      if (m.hasWorkflowRow) delegationBytes += bytesFor('delegation-workflow')
      if (m.hasGenericRetryRow) delegationBytes += bytesFor('retry')
    } else {
      delegationBytes += SUPPORT_SEAT_NOTE_CEILING_BYTES
      if (m.hasSpawnRow) delegationBytes += DELEGATION_HEADER_CEILING_BYTES + bytesFor('spawn')
    }
    const total = (isSupport ? 0 : handbookBytes + STARTUP_SETTINGS_CEILING_BYTES)
      + m.personaBytes
      + m.catalogBytes
      + m.planBytes
      + (m.hasWorkflowRow ? bytesFor('workflow') : 0)
      + delegationBytes
      + LANGUAGE_POLICY_CEILING_BYTES
    if (isSupport) {
      if (total > supportResidentMax) { supportResidentMax = total; supportResidentOwner = m.name }
      if (total > SUPPORT_RESIDENT_MAX_BYTES) {
        residentProblems.push(`support:${m.name} ${String(total)}B > ${String(SUPPORT_RESIDENT_MAX_BYTES)}B`)
      }
    } else {
      if (total > roleResidentMax) { roleResidentMax = total; roleResidentOwner = m.name }
      if (total > ROLE_RESIDENT_MAX_BYTES) residentProblems.push(`${m.name} ${String(total)}B > ${String(ROLE_RESIDENT_MAX_BYTES)}B`)
    }
  }
  if (residentProblems.length === 0) {
    ok(
      `role-resident-budget 角色合成总常驻最大 ${String(roleResidentMax)}B（${roleResidentOwner}）≤ ${String(ROLE_RESIDENT_MAX_BYTES)}B`
      + ` · support 最大 ${String(supportResidentMax)}B（${supportResidentOwner}）≤ ${String(SUPPORT_RESIDENT_MAX_BYTES)}B`,
    )
  } else {
    fail('role-resident-budget', `角色/support 合成总常驻超预算（含手册+persona+目录+plan+host 合同段）：${residentProblems.join('；')}`)
  }
}
