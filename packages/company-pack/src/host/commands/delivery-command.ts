/**
 * `/delivery check <slug>` 人命令：按动议 `交付模式` 读 `content/delivery-modes/<id>/delivery-rules.json`，
 * 检查 required documents 与 requiredSections 是否在场。
 *
 * 为什么是命令而不是 skill：交付文档是否齐是可机械判定的；`productized` 无交付文档要求，
 * `project-services` / `managed-service` 缺 SOW/UAT/SLA/Runbook 等应在操作员收口时红，而不是靠角色自证。
 */
import type { Context } from '@deepseek-ai/cordis'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'
import { join } from 'node:path'
import { warnUnlessMissingFile } from '../../lib/shared/error-message.ts'
import { blockedCompanyTextPair } from './blocked-text.ts'
import { registerLocalizedCommand } from './localized-command.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { resolveCommandWorkspaceOrError, type CommandAgent } from './command-workspace.ts'
import { contentMemberFile, isSafeContentId } from './content-id.ts'
import { isPlainFileInside, listDirectoryEntries, readBundledFileIfRegular, readFileInsideState } from '../fs/safe-file.ts'
import { decodeCheckCommand } from '../../lib/commands/check-command-codec.ts'
import { resolveDeliverablePath } from './deliverable-path.ts'
import {
  deliveryModeScalarProblem,
  parseDeliveryMode,
  parseDeliveryRulesJson,
  validateDeliveryRules,
  type DeliveryProblem,
  type DeliveryRules,
} from '../../lib/docs/delivery-check.ts'

export const DELIVERY_USAGE = '用法：/delivery check <deliverables 目录名>（读 meta.md 的 交付模式 + content/delivery-modes/<id>/delivery-rules.json）'
const DELIVERY_USAGE_EN = 'Usage: /delivery check <deliverables-directory> (reads the delivery mode in meta.md + content/delivery-modes/<id>/delivery-rules.json)'

export type ParsedDeliveryCheck =
  | { readonly ok: true; readonly slug: string }
  | { readonly ok: false; readonly text: string }

/** 解析 `check <slug>`；slug 只认一个 token（目录名）。 */
export function parseDeliveryCheck(
  rawInput: string,
  text: (zh: string, en: string) => string = zh => zh,
): ParsedDeliveryCheck {
  const decoded = decodeCheckCommand(rawInput)
  if (!decoded.ok) return { ok: false, text: text(DELIVERY_USAGE, DELIVERY_USAGE_EN) }
  return { ok: true, slug: decoded.slug }
}

export interface DeliveryCommandOptions {
  readonly dataBlocked: boolean
  /** dataBlocked 的人可读原因（BUG-058）；缺省回退到通用措辞。 */
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
  readonly workspace: string
  /** pack 的 content 目录；给了才读交付模式规则（缺省 = 只支持 productized）。 */
  readonly contentDir?: string
  /** 当前公司语言（可选）：命令面描述/提示/回执随语言（BUG-338）。 */
  readonly language?: CompanyLanguageState
}

/** 枚举 content 包某子族下的目录名（只用于错误提示）。 */
export function listContentSubdirs(contentDir: string, family: string): string[] {
  try {
    return listDirectoryEntries(join(contentDir, family))
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
  } catch (error: unknown) {
    warnUnlessMissingFile(`company-pack:listContentSubdirs(${family})`, error)
    return []
  }
}

/** 盘上可用的交付模式 id（只用于错误提示）。 */
function availableModes(contentDir: string): string[] {
  return listContentSubdirs(contentDir, 'delivery-modes')
}

const readIfExists = (path: string): string | undefined => readBundledFileIfRegular(path)

/** 读 `content/delivery-modes/<mode>/delivery-rules.json`（`/delivery check` 与 `prd-gate` 共用，BUG-421）。 */
export function loadDeliveryRulesForMode(
  contentDir: string,
  mode: string,
  tr: (zh: string, en: string) => string = zh => zh,
): { readonly ok: true; readonly rules: DeliveryRules } | { readonly ok: false; readonly message: string } {
  const available = availableModes(contentDir)
  if (!isSafeContentId(mode) || !available.includes(mode)) {
    const choices = ['productized', ...available]
    return { ok: false, message: tr(`未知交付模式「${mode}」；可用：${choices.join(' / ')}`, `Unknown delivery mode "${mode}"; available: ${choices.join(' / ')}`) }
  }
  const rulesPath = contentMemberFile(contentDir, 'delivery-modes', mode, 'delivery-rules.json')
  const rulesText = rulesPath === null ? undefined : readIfExists(rulesPath)
  if (rulesText === undefined) {
    return { ok: false, message: tr(`交付模式「${mode}」的 delivery-rules.json 缺失`, `delivery-rules.json is missing for delivery mode "${mode}"`) }
  }
  const rules = parseDeliveryRulesJson(rulesText)
  if (rules === null) {
    return { ok: false, message: tr(`交付规则不可解析：${rulesPath}`, `Delivery rules are unparsable: ${rulesPath}`) }
  }
  return { ok: true, rules }
}

/** 结构化 `DeliveryProblem` → 可读文案（`/delivery check` 与 `prd-gate` 共用）。 */
export function formatDeliveryProblems(
  problems: readonly DeliveryProblem[],
  tr: (zh: string, en: string) => string = zh => zh,
): string[] {
  return problems.map((problem) => {
    if (problem.code === 'bad-file') {
      return tr(`${problem.key}.file 不是 drafts/<name>.md：${problem.value}`, `${problem.key}.file is not drafts/<name>.md: ${problem.value}`)
    }
    if (problem.code === 'unsafe') {
      return tr(
        `${problem.key} 路径不安全（${problem.file}：${problem.reason}）`,
        `Unsafe path for ${problem.key} (${problem.file}: ${problem.reason})`,
      )
    }
    if (problem.code === 'missing') {
      return tr(`缺 ${problem.key}（${problem.file}）`, `Missing ${problem.key} (${problem.file})`)
    }
    return tr(`${problem.key} 缺 section「${problem.needle}」`, `${problem.key} is missing section "${problem.needle}"`)
  })
}

/** 注册 `/delivery` 命令。 */
export function registerDeliveryCommand(ctx: Context, options: DeliveryCommandOptions): void {
  const tr = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const paused = blockedCompanyTextPair(options.blockedReason, '交付检查', 'checking delivery documents', options.blockedReasonEn)
  const definition = () => ({
    name: 'delivery',
    description: tr(
      '交付模式文档检查：productized 无要求；project-services / managed-service 按 rules 查文档与 section（操作员命令）',
      'Delivery mode document check: productized has no requirement; project-services / managed-service check documents and sections against their rules (operator command)',
    ),
    input: { hint: tr('check <deliverables 目录名>', 'check <deliverables-directory>') },
    handler: ({ rawInput, agent }: { readonly rawInput: string; readonly agent?: CommandAgent }) => {
      const execute = () => {
        const ws = resolveCommandWorkspaceOrError({
          workspace: options.workspace,
          dataBlocked: options.dataBlocked,
          pausedText: tr(paused.zh, paused.en),
          missingText: tr('未指定 workspace；先选 workspace 再检查。', 'No workspace is selected; select a workspace before checking.'),
        }, agent)
        if (!ws.ok) return ws.error
        const { workspace } = ws
        const parsed = parseDeliveryCheck(rawInput, tr)
        if (!parsed.ok) return { kind: 'error' as const, text: parsed.text }
        const resolved = resolveDeliverablePath(workspace, parsed.slug, tr)
        if (!resolved.ok) return { kind: 'error' as const, text: resolved.text }
        const { root } = resolved
        const companyRoot = join(workspace, RUN_BUNDLE_DIR)
        const metaRead = readFileInsideState(companyRoot, join(root, 'meta.md'))
        if (metaRead.kind === 'unsafe') {
          return { kind: 'error' as const, text: tr(metaRead.reasonZh, metaRead.reasonEn) }
        }
        if (metaRead.kind === 'missing') {
          return { kind: 'error' as const, text: tr(`缺 meta.md：.dsh-company/deliverables/${parsed.slug}（交付模式写在动议户口）`, `Missing meta.md: .dsh-company/deliverables/${parsed.slug} (the delivery mode lives with the motion)`) }
        }
        const modeProblem = deliveryModeScalarProblem(metaRead.text)
        if (modeProblem !== null) {
          return {
            kind: 'error' as const,
            text: tr(
              `meta 的 deliveryMode 标量语法错误（${modeProblem}）`,
              `meta deliveryMode scalar syntax error (${modeProblem})`,
            ),
          }
        }
        const mode = parseDeliveryMode(metaRead.text)
        if (mode === 'productized') {
          const extras = ['sow.md', 'sla.md'].filter(name => isPlainFileInside(companyRoot, join(root, 'drafts', name)))
          return {
            kind: 'success' as const,
            text: extras.length === 0
              ? tr(`交付检查跳过（${parsed.slug}）：productized 无交付文档要求。`, `Delivery check skipped (${parsed.slug}): productized has no delivery-document requirement.`)
              : tr(`交付检查通过（${parsed.slug}）：productized；提醒：出现 ${extras.join(' / ')}，确认交付模式是否选错。`, `Delivery check passed (${parsed.slug}): productized; note that ${extras.join(' / ')} is present, so confirm the delivery mode is not wrong.`),
          }
        }
        if (options.contentDir === undefined) {
          return { kind: 'error' as const, text: tr(`无法读取交付模式「${mode}」的规则（contentDir 未配置）。`, `Cannot read rules for delivery mode "${mode}" (contentDir is not configured).`) }
        }
        // 模式来自模型可写 meta：先做成员校验，再拼 content 路径；未知/穿越就报错，不读 workspace 规则。
        const loaded = loadDeliveryRulesForMode(options.contentDir, mode, tr)
        if (!loaded.ok) return { kind: 'error' as const, text: loaded.message }
        const checked = validateDeliveryRules(
          loaded.rules,
          (rel) => {
            const read = readFileInsideState(companyRoot, join(root, rel))
            if (read.kind === 'text') return { kind: 'text', text: read.text }
            if (read.kind === 'unsafe') return { kind: 'unsafe', reason: tr(read.reasonZh, read.reasonEn) }
            return { kind: 'missing' }
          },
        )
        if (!checked.ok) {
          const formatted = formatDeliveryProblems(checked.problems, tr)
          return {
            kind: 'error' as const,
            text: tr(`交付检查失败（${parsed.slug}，${mode}）：\n${formatted.map(error => `- ${error}`).join('\n')}`, `Delivery check failed (${parsed.slug}, ${mode}):\n${formatted.map(error => `- ${error}`).join('\n')}`),
          }
        }
        return {
          kind: 'success' as const,
          text: tr(`交付检查通过（${parsed.slug}）：交付模式 = ${mode}；文档 ${String(checked.docs)} 份；section ${String(checked.sections)} 条。`, `Delivery check passed (${parsed.slug}): delivery mode = ${mode}; ${String(checked.docs)} document(s); ${String(checked.sections)} section(s).`),
        }
      }
      return Promise.resolve(execute())
    },
  })
  registerLocalizedCommand(ctx, definition, options.language)
}
