// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { flattenCordisRows, loadCordisYaml, parseFrontmatter } from '../../tools/lib/core/repo-markdown.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'
import { perTurnVariableHits } from '../lib/persona-budget.ts'
import { DELEGATION_CAPABILITIES } from '../../packages/company-pack/src/lib/delegation/delegation-capabilities.ts'
import { NON_ROLE_PRESETS } from '../../packages/company-pack/src/lib/delegation/delegation-surface.ts'
import {
  buildCapabilityHeader,
  formatHandbookText,
  governanceInvariantsText,
  HANDBOOK_MAX_BYTES,
  languagePolicyText,
  startupSettingsText,
  supportSeatNote,
} from '../../packages/company-pack/src/lib/prompt/host-prompt-text.ts'

// ── 2c-bis. 公司手册注入预算（2026-10-02 立；2026-11-01 v3 改源；2026-12-27 单源化）──────────
// v3 起手册住 pack `content/AGENTS.md`，由 host 作为 system prompt section 注入。
// 全部常量与注入段正文直引 `src/lib/prompt/host-prompt-text.ts`（零 vendor、零 node:*、零影子常数）。
// 负例留证 2026-12-27：向 content/contracts/workflow.md 追加 3000B → vp-eng 实测 24503B > 22528B 红；还原 → 绿。
interface PresetBudgetMetrics {
  name: string
  personaBytes: number
  catalogBytes: number
  planBytes: number
  hasWorkflowRow: boolean
  hasSpawnRow: boolean
  hasForkRow: boolean
}

const CANONICAL_CONTENT_DIR_64B = `/${'c'.repeat(63)}`
const CANONICAL_WIKI_PATH_64B = `/${'w'.repeat(63)}`

export function run({ root, ok, fail }: GateContext): void {
  const handbookRaw = readFileSync(join(root, 'packages/company-pack/content/AGENTS.md'), 'utf8')
  const handbookBytes = Buffer.byteLength(handbookRaw, 'utf8')
  const wrappedHandbookBytes = Buffer.byteLength(formatHandbookText(CANONICAL_CONTENT_DIR_64B, handbookRaw), 'utf8')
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
  if (wrappedHandbookBytes + margin <= HANDBOOK_MAX_BYTES) {
    ok(`handbook-budget content/AGENTS.md 包装 ${String(wrappedHandbookBytes)}B（正文 ${String(handbookBytes)}B）+ ${String(margin)}B 余量 ≤ ${String(HANDBOOK_MAX_BYTES)}`)
  } else {
    fail(
      'handbook-budget',
      `content/AGENTS.md 包装 ${String(wrappedHandbookBytes)}B + ${String(margin)}B > ${String(HANDBOOK_MAX_BYTES)}——host 注入会超预算（先瘦身手册）`,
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
  // 负例留证 2026-12-29（R3 Wave 1）：旧棘轮 2958B（CEO 0B 余量死锁）改为留 ~15% 合理余量至 3456B
  // （真实总常驻仍由 ROLE_RESIDENT_MAX_BYTES 强守）；追加 600B 至 ceo prefix → 红；还原 → 绿。
  const PERSONA_MAX_BYTES = 3_456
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
    const skillDirs = new Set<string>()
    for (const row of rows) {
      const cfg = row.config !== null && typeof row.config === 'object'
        ? (row.config as { prefix?: unknown; section?: unknown; provider?: unknown; customSkillDirs?: unknown })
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
        else hasSpawnRow = true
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
    presetMetrics.push({ name, personaBytes, catalogBytes, planBytes, hasWorkflowRow, hasSpawnRow, hasForkRow })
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

  // ── 2c-quater. 每角色合成总常驻字节棘轮（2026-12-27：单源计算 section 与 context，修复死 retry 分支）──
  // governanceInvariantsText()（systemPrompt.context，order 900 required）独立计量（908B ≤ 1024B），不与 section 混加；
  // vp-eng 真实 section 合计 = 21501B（含 64B contentDir 包装、64B wiki startupSettings、retry.md 762B），
  // 留 1027B 棘轮余量至 22528B（+3002B workflow.md 负测 = 24503B > 22528B 必红）。
  const ROLE_RESIDENT_MAX_BYTES = 22_528
  const SUPPORT_RESIDENT_MAX_BYTES = 3_686
  const GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024
  const SUPPORT_PRESETS = new Set<string>(NON_ROLE_PRESETS)

  const governanceBytes = Buffer.byteLength(governanceInvariantsText(), 'utf8')
  if (governanceBytes > GOVERNANCE_INVARIANTS_MAX_BYTES) {
    fail('role-resident-budget', `governanceInvariantsText ${String(governanceBytes)}B > ${String(GOVERNANCE_INVARIANTS_MAX_BYTES)}B`)
  }

  const languagePolicyBytes = Math.max(
    Buffer.byteLength(languagePolicyText('zh'), 'utf8'),
    Buffer.byteLength(languagePolicyText('en'), 'utf8'),
  )
  const worstStartupSettings = {
    v: 1 as const,
    productType: 'business-software',
    deliveryMode: 'project-services',
    wiki: CANONICAL_WIKI_PATH_64B,
    updatedAt: null,
  }
  const makeWikiOk = (location: 'inside' | 'outside') => ({
    value: CANONICAL_WIKI_PATH_64B,
    ok: true,
    problem: null,
    location,
    checkedAt: null,
  })
  const startupSettingsBytes = Math.max(
    Buffer.byteLength(startupSettingsText(worstStartupSettings, makeWikiOk('outside'), 'zh'), 'utf8'),
    Buffer.byteLength(startupSettingsText(worstStartupSettings, makeWikiOk('outside'), 'en'), 'utf8'),
    Buffer.byteLength(startupSettingsText(worstStartupSettings, makeWikiOk('inside'), 'zh'), 'utf8'),
    Buffer.byteLength(startupSettingsText(worstStartupSettings, makeWikiOk('inside'), 'en'), 'utf8'),
  )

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
    const caps = DELEGATION_CAPABILITIES[m.name]
    const hasRetry = caps?.retry === true
    let delegationBytes = 0
    if (!isSupport) {
      const header = buildCapabilityHeader({
        spawn: m.hasSpawnRow,
        fork: m.hasForkRow,
        workflow: m.hasWorkflowRow,
        team: true,
        retry: hasRetry,
      }) ?? ''
      delegationBytes += Buffer.byteLength(header, 'utf8') + bytesFor('team')
      if (m.hasSpawnRow) delegationBytes += bytesFor('spawn')
      if (m.hasForkRow) delegationBytes += bytesFor('fork')
      if (m.hasWorkflowRow) delegationBytes += bytesFor('delegation-workflow')
      if (hasRetry) delegationBytes += bytesFor('retry')
    } else {
      delegationBytes += Buffer.byteLength(supportSeatNote(m.name), 'utf8')
      if (m.hasSpawnRow) {
        const header = buildCapabilityHeader({
          spawn: true,
          fork: false,
          workflow: false,
          team: false,
          retry: false,
        }) ?? ''
        delegationBytes += Buffer.byteLength(header, 'utf8') + bytesFor('spawn')
      }
    }
    const total = (isSupport ? 0 : wrappedHandbookBytes + startupSettingsBytes)
      + m.personaBytes
      + m.catalogBytes
      + m.planBytes
      + (m.hasWorkflowRow ? bytesFor('workflow') : 0)
      + delegationBytes
      + languagePolicyBytes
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
  if (residentProblems.length === 0 && governanceBytes <= GOVERNANCE_INVARIANTS_MAX_BYTES) {
    ok(
      `role-resident-budget 角色合成总常驻最大 ${String(roleResidentMax)}B（${roleResidentOwner}）≤ ${String(ROLE_RESIDENT_MAX_BYTES)}B`
      + ` · context ${String(governanceBytes)}B ≤ ${String(GOVERNANCE_INVARIANTS_MAX_BYTES)}B`
      + ` · support 最大 ${String(supportResidentMax)}B（${supportResidentOwner}）≤ ${String(SUPPORT_RESIDENT_MAX_BYTES)}B`,
    )
  } else if (residentProblems.length > 0) {
    fail('role-resident-budget', `角色/support 合成总常驻超预算（含包装手册+persona+目录+plan+host 合同段）：${residentProblems.join('；')}`)
  }
}
