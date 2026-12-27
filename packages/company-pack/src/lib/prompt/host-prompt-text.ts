/**
 * Zero-vendor, zero-node pure prompt text builders shared between Host runtime injection
 * and build-time budget verification (仓库内，不随包分发：`checks/gates/handbook-budget.ts`).
 *
 * Keep this module strictly free of `@deepseek-ai/*`, `node:*`, and `Buffer` so it compiles
 * cleanly in `tsconfig.client.json` and runs in unbuilt `fresh-clone.yml` checks.
 */
import type { CompanyLanguage } from '../shared/role-copy.ts'
import { overriddenEntries, type StartupSettings, type WikiCheck } from '../startup/startup-settings.ts'

export const HANDBOOK_SECTION = 'company:handbook'
export const GOVERNANCE_INVARIANTS_CONTEXT = 'company:governance-invariants'
/** Injection budget checked by `handbook-budget`; host logs a warning instead of silently truncating. */
export const HANDBOOK_MAX_BYTES = 32_768

export const LANGUAGE_POLICY_SECTION = 'company:language'

export const STARTUP_SETTINGS_SECTION = 'company:startup-settings'
export const STARTUP_SETTINGS_ORDER = 501

export const DELEGATION_PROMPT_CHANNELS = ['spawn', 'fork', 'workflow', 'team', 'retry'] as const
export type DelegationPromptChannel = (typeof DELEGATION_PROMPT_CHANNELS)[number]

const DELEGATION_CHANNEL_LABELS: Readonly<Record<DelegationPromptChannel, string>> = {
  spawn: 'spawn',
  fork: 'fork',
  workflow: 'workflow',
  team: 'team collaboration',
  retry: 'retry',
}

/**
 * Dynamic compaction-durable governance reminder registered via `systemPrompt.context`
 * (`required: true`, `order: 900`, `interpolate: false`). Kept concise and plain English so
 * runtime re-emission after context compaction adds negligible token overhead and zero CJK bloat.
 */
export function governanceInvariantsText(): string {
  return [
    'Company governance invariants (survive context compaction; authoritative throughout this session):',
    '- Stay strictly inside the bound company workspace (or explicitly whitelisted read-only content/methods/wiki roots); never read or write outside-workspace files or host-owned instruction/bundle/override/startup files.',
    '- Respect deliverable ownership: only CEO writes `final.md`; write only your own role draft under `.dsh-company/deliverables/<slug>/drafts/`; VP-Eng must not write `drafts/prd.md` before `drafts/mrd.md` exists.',
    '- CEO delegates only to roles active on `.dsh-company/kb/org.md` via named VP tools (`vp_eng`, `vp_sales`, `vp_cmo`, `coo`, `cfo`) and must not impersonate company functions through generic subagents.',
    '- Before calling `present`, ensure deliverables satisfy host quality gates (PRD, REQ, and delivery checks enforced by `present`) and fix any rejection diagnostics before retrying.',
  ].join('\n')
}

/** Format the injected handbook text including the read-only content-root header. */
export function formatHandbookText(contentDir: string, raw: string): string {
  return [
    `Company content (read-only): ${contentDir}`,
    'When a role or skill says `<company-content>/...`, read that absolute path.',
    'Pack-relative paths like `content/...` in skills and content resolve against this same directory.',
    'If `.dsh-company/overrides/...` exists, prefer the override for templates/charters/handbook.',
    '',
    raw,
  ].join('\n')
}

/** Company working-language policy text evaluated on each system-prompt assembly. */
export function languagePolicyText(language: CompanyLanguage): string {
  if (language === 'en') {
    return [
      'Company working language: English.',
      '- Default to English for replies, task boards, deliverables, and meeting notes; keep proper nouns, field names, IDs, and code unchanged.',
      '- If the user writes or explicitly asks for another language, follow the user\'s language.',
      '- Handbooks, contracts, templates, and skills may be written in English or Chinese; execute them as written, and translate human-readable headings and labels into the working language in your output.',
      '- Do not translate machine-readable field names; keep them canonical English keys (for example `productType`, `deliveryMode`, `numbering` in meta.md) and use the canonical enum values.',
    ].join('\n')
  }
  return [
    '公司工作语言：简体中文。',
    '- 默认用简体中文回复、写任务板、交付物与会议纪要；专有名词、字段名、ID、代码保持原样。',
    '- 用户明确用另一种语言提问或要求时，跟随用户的语言。',
    '- 手册、合同、模板与 skill 可能是英文或中文；照常执行，产出时把人类可读的标题与标签译成工作语言。',
    '- 机器可读字段名不要翻译：meta.md 用 `productType` / `deliveryMode` / `numbering` 等 canonical 英文键，取值也用英文枚举（例如 `business-software`、`project-services`、`identity`）。',
  ].join('\n')
}

/** Support-seat reminder in Team trees: vendor `team:policy` does not grant task-board access. */
export function supportSeatNote(preset: string | undefined): string {
  const named = preset === undefined ? '' : ` (preset "${preset}")`
  return 'Company delegation · seat note\n\n'
    + `This session is a support capability seat${named}, not a company role. `
    + 'The Agent Teams policy text installed by the runtime does not grant this seat shared task-board authority. '
    + 'team_task_create, team_task_list, team_task_get, and team_task_update are not available here: calls are refused. '
    + 'Do the work in this session or return the result; do not retry.'
}

/** Build the per-session delegation capability header; returns undefined when no channel is available. */
export function buildCapabilityHeader(
  available: Readonly<Record<DelegationPromptChannel, boolean>>,
): string | undefined {
  const names = DELEGATION_PROMPT_CHANNELS.filter(channel => available[channel]).map(channel => DELEGATION_CHANNEL_LABELS[channel])
  if (names.length === 0) return undefined
  return 'Company delegation · this session\n\n'
    + `Available channels: ${names.join(', ')}.\n`
    + 'Channels not listed are not available to this seat: do not call them, and do not ask downstream to try. '
    + 'A tool can still appear in your tool list when it is installed for the session but not enabled for your seat; calling it is refused. '
    + 'Dispatched children report back by completion notice: do not poll with sleep or polling loops, and do not use wait_agent expecting task-board changes to wake it. End the turn and let the notice start a new turn. '
    + 'The policy section for each available channel follows.'
}

const FIELD_LABEL = {
  productType: '产品类型',
  deliveryMode: '交付模式',
  wiki: '参考资料 wiki',
} as const

const FIELD_LABEL_EN = {
  productType: 'Product type',
  deliveryMode: 'Delivery mode',
  wiki: 'Reference wiki',
} as const

const FIELD_RULE = {
  productType: '本次一律按这份产品类型包执行；动议 meta.md 没写就以它为准——不要再问用户，也不要按习惯猜。',
  deliveryMode: '本次一律按这个交付模式交付；不要再按 SOW/SLA/驻场特征去猜。',
} as const

const FIELD_RULE_EN = {
  productType: 'Use this product-type pack for the entire session; if meta.md omits it, treat this value as authoritative — do not ask the user again or guess from habit.',
  deliveryMode: 'Deliver under this delivery mode for the entire session; do not guess from SOW/SLA/on-site cues.',
} as const

/** Tiered wiki pointer guidance (inside writable, outside read-only, broken fail-closed). */
export function wikiRule(check: WikiCheck, language: CompanyLanguage = 'zh'): string {
  if (language === 'en') {
    if (!check.ok) {
      const whyEn = check.problem === 'missing'
        ? 'directory does not exist'
        : check.problem === 'not-directory'
          ? 'path is not a directory'
          : 'directory has no index.md'
      return `Warning: this wiki pointer is broken (${whyEn}) — **do not** treat it as a knowledge source or fabricate facts from memory; tell the user the pointer is invalid and ask whether to reset it first.`
    }
    if (check.location === 'inside') {
      return 'Read its index.md before drilling into pages, and grep when unsure. Because the directory is inside the workspace, you may add or update pages under the wiki maintenance protocol (write the page first, then update index.md and log.md); never touch the raw source layer.'
    }
    return 'Read its index.md, then open the specific pages it names; do not glob/grep the external root. Because the directory is outside the workspace, it is **read-only** knowledge (readable, not writable): do not attempt writes or invent facts outside the wiki; propose page additions to the user instead of editing it yourself.'
  }
  if (!check.ok) {
    const why = check.problem === 'missing'
      ? '目录不存在'
      : check.problem === 'not-directory'
        ? '这个路径不是目录'
        : '目录里没有 index.md'
    return `⚠ 这个 wiki 指针已失效（${why}）：**不要**把它当知识来源，也不要凭记忆编；先告诉用户指针失效、问要不要重设。`
  }
  if (check.location === 'inside') {
    return '先读它下面的 index.md 再钻页，不确定就 grep。目录在 workspace 内：可以按 wiki 的维护协议新增/修改页面'
      + '（先写页，再更新 index.md 与 log.md），不要动 raw 来源层。'
  }
  return '先读它下面的 index.md，再打开它点名的具体页面；不要对此外置目录做 glob/grep。目录在 workspace 外、是**只读**知识'
    + '（读得到、写不进）：不要尝试写入，也不要凭记忆编/wiki 之外的内容；需要补页就向用户提议，不自己改。'
}

/** Build startup-settings prompt section text; returns empty string when all fields are automatic. */
export function startupSettingsText(
  settings: StartupSettings,
  wikiCheck: WikiCheck,
  language: CompanyLanguage = 'zh',
): string {
  const entries = overriddenEntries(settings)
  if (entries.length === 0) return ''
  if (language === 'en') {
    const linesEn = [
      'Project startup settings (configured by the operator for this session; do not ask again or guess from habit):',
    ]
    for (const [field, value] of entries) {
      const ruleEn = field === 'wiki' ? wikiRule(wikiCheck, 'en') : FIELD_RULE_EN[field]
      linesEn.push(`- ${FIELD_LABEL_EN[field]}: ${value}. ${ruleEn}`)
    }
    linesEn.push('These startup bindings apply unless the user explicitly overrides them.')
    return linesEn.join('\n')
  }
  const lines = [
    '本项目的启动策略（已由人指定，整场沿用；不要重新问、不要按习惯猜）：',
  ]
  for (const [field, value] of entries) {
    const rule = field === 'wiki' ? wikiRule(wikiCheck, 'zh') : FIELD_RULE[field]
    lines.push(`- ${FIELD_LABEL[field]}：${value}。${rule}`)
  }
  lines.push('以上是启动绑定；只有用户明确改口，才按新说法。')
  return lines.join('\n')
}
