/**
 * `/req check <slug>` 人命令：读 workspace 里的五层需求文档 + meta，跑编号/追溯校验
 * （判据 = lib/requirements-check.ts）。
 *
 * 为什么是命令而不是 skill 清单：R10 的强制点要求「操作员跑、角色不自证」——编号/层/追溯是
 * 机械不变量，模型自查会漂；命令随 pack 发布，用户部署里也能用（与 `/prd check` 同一载体）。
 * 分工：`/prd check` 管 MRD/PRD 结构（no-go/defer、AC、changeLog），`/req check` 管编号/层/
 * 追溯/退役词/计数（五层全链）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { join } from 'node:path'
import { z } from 'zod'
import { isRecord } from '../../lib/shared/guards.ts'
import { listContentSubdirs } from './delivery-command.ts'
import { decodeCheckCommand } from '../../lib/commands/check-command-codec.ts'
import { checkRequirements, isLayer, metaListField, metaScalarField, REQ_DOCS, type MotionDoc } from '../../lib/docs/requirements-check.ts'
import { deliveryModeScalarProblem, parseDeliveryMode } from '../../lib/docs/delivery-check.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { blockedCompanyTextPair } from './blocked-text.ts'
import { registerLocalizedCommand } from './localized-command.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { resolveCommandWorkspaceOrError, type CommandAgent } from './command-workspace.ts'
import { contentMemberFile, isSafeContentId } from './content-id.ts'
import { isPlainFileInside, readBundledFileIfRegular, readFileInsideState, readHostTextStrict } from '../fs/safe-file.ts'
import { ensureCompanyRoot } from '../run-bundle/company-root.ts'
import { resolveDeliverablePath } from './deliverable-path.ts'

export const REQ_USAGE = '用法：/req check <deliverables 目录名>（读 .dsh-company/deliverables/<name>/drafts/{mrd,strs,prd,syrs,irs,vv-plan}.md + meta.md）'
const REQ_USAGE_EN = 'Usage: /req check <deliverables-directory> (reads .dsh-company/deliverables/<name>/drafts/{mrd,strs,prd,syrs,irs,vv-plan}.md + meta.md)'

export type ParsedReqCheck =
  | { readonly ok: true; readonly slug: string }
  | { readonly ok: false; readonly text: string }

/** 解析 `check <slug>`；slug 只认一个 token（目录名）。 */
export function parseReqCheck(
  rawInput: string,
  text: (zh: string, en: string) => string = zh => zh,
): ParsedReqCheck {
  const decoded = decodeCheckCommand(rawInput)
  if (!decoded.ok) return { ok: false, text: text(REQ_USAGE, REQ_USAGE_EN) }
  return { ok: true, slug: decoded.slug }
}

export interface ReqCommandOptions {
  readonly dataBlocked: boolean
  /** dataBlocked 的人可读原因（BUG-058）；缺省回退到通用措辞。 */
  readonly blockedReason?: string
  readonly blockedReasonEn?: string
  readonly workspace: string
  /** pack 的 content 目录；给了才读产品类型包的 check-rules（缺省 = 五层默认）。 */
  readonly contentDir?: string
  /** 当前公司语言（可选）：命令面描述/提示/回执随语言（BUG-338）。 */
  readonly language?: CompanyLanguageState
  /** 测试注入；缺省 = 真实校验器。 */
  readonly check?: typeof checkRequirements
}

const productTypeRulesSchema = z.object({
  productType: z.string().optional(),
  layers: z.array(z.string()).optional(),
  defaultLayers: z.array(z.string()).optional(),
  retiredPrefixes: z.array(z.string()).optional(),
})

/** 产品类型包里的编号规则（与五层默认解耦）。 */
export interface ProductTypeRules {
  readonly productType?: string
  readonly layers?: readonly string[]
  readonly defaultLayers?: readonly string[]
  readonly retiredPrefixes?: readonly string[]
}

/** 产品类型解析结果：来源 / 规则 / 错误（未知类型不静默回落）。 */
export interface ProductTypeResolution {
  readonly rules: ProductTypeRules | null
  readonly id: string | null
  readonly source: 'motion' | 'company' | null
  readonly error: string | null
}

/** 读 `productType:` 行；模板占位 `<...>` 视为未声明。 */
function parseProductType(text: string | undefined): string | null {
  const field = metaScalarField(text, 'productType')
  if (!field.declared || field.problem !== null) return null
  const value = field.value.trim()
  if (value === '' || (value.startsWith('<') && value.endsWith('>'))) return null
  return value
}

/** 读 meta 的 `layers:` 声明（空 = 未声明）。 */
function parseDeclaredLayers(text: string | undefined): string[] {
  const field = metaScalarField(text, 'layers')
  if (!field.declared || field.problem !== null) return []
  // `[...]`/引号走与 `checkRequirements` 相同的 parseList（BUG-374）；裸值仍按空白/分号逗号拆分
  // （盲审 2026-11-24：`MRD SyRS` / `MRD;SyRS` 历史上就是合法写法）。
  const raw = field.value.trim()
  if (raw.startsWith('[') || raw.startsWith('"') || raw.startsWith("'")) return [...metaListField(text, 'layers')]
  return raw.split(/[,，、;；\s]+/).map(item => item.trim()).filter(item => item !== '')
}

/** 是否显式声明了真实交付模式（缺省/占位符不算）。 */
function hasDeclaredDeliveryMode(text: string | undefined): boolean {
  const field = metaScalarField(text, 'deliveryMode')
  if (!field.declared || field.problem !== null) return false
  const value = field.value.trim()
  return value !== '' && !(value.startsWith('<') && value.endsWith('>'))
}

/** v1 交付提醒文档：优先读 delivery-rules 的 `v1Reminder`，缺规则时用内置两条兜底。 */
function deliveryReminderFiles(contentDir: string | undefined, mode: string): string[] {
  const fallback: Record<string, string[]> = {
    'project-services': ['sow.md', 'uat.md'],
    'managed-service': ['sla.md', 'runbook.md'],
  }
  if (contentDir === undefined) return fallback[mode] ?? []
  if (!isSafeContentId(mode) || !availableDeliveryModes(contentDir).includes(mode)) return fallback[mode] ?? []
  const rulesPath = contentMemberFile(contentDir, 'delivery-modes', mode, 'delivery-rules.json')
  if (rulesPath === null) return fallback[mode] ?? []
  try {
    const parsed: unknown = JSON.parse(readHostTextStrict(rulesPath))
    if (!isRecord(parsed)) return fallback[mode] ?? []
    const docs = isRecord(parsed.documents) ? parsed.documents : {}
    const keys = Array.isArray(parsed.v1Reminder) ? parsed.v1Reminder : Object.keys(docs)
    return keys
      .map((key) => {
        const doc = docs[String(key)]
        return isRecord(doc) ? doc.file : undefined
      })
      .filter((file): file is string => typeof file === 'string' && /^drafts\/[a-z0-9-]+\.md$/.test(file))
      .map(file => file.replace(/^drafts\//, ''))
  } catch {
    return fallback[mode] ?? []
  }
}

/** 盘上可用的产品类型 id（只用于错误提示）。 */
function availableProductTypes(contentDir: string): string[] {
  return listContentSubdirs(contentDir, 'product-types')
}

/** 盘上可用的交付模式 id（只用于错误提示；productized 是默认，不建包）。 */
function availableDeliveryModes(contentDir: string): string[] {
  return listContentSubdirs(contentDir, 'delivery-modes')
}

/** 从已知 `meta.md` 与 `company.md` 文本解析产品类型规则（`/req check` 与 `prd-gate` 共用，BUG-494）。 */
export function resolveProductTypeFromTexts(
  contentDir: string | undefined,
  motionMetaText: string | undefined,
  companyMdText: string | undefined,
  text: (zh: string, en: string) => string = zh => zh,
): ProductTypeResolution {
  if (contentDir === undefined) return { rules: null, id: null, source: null, error: null }
  // BUG-930：productType 坏引号 = 已声明但非法，不静默回落 company.md 默认。
  const motionTypeField = metaScalarField(motionMetaText, 'productType')
  if (motionTypeField.declared && motionTypeField.problem !== null) {
    return {
      rules: null, id: null, source: null,
      error: text(`meta 的 productType 标量语法错误（${motionTypeField.problem}）`, `meta productType scalar syntax error (${motionTypeField.problem})`),
    }
  }
  const companyTypeField = metaScalarField(companyMdText, 'productType')
  if (companyTypeField.declared && companyTypeField.problem !== null) {
    return {
      rules: null, id: null, source: null,
      error: text(`company.md 的 productType 标量语法错误（${companyTypeField.problem}）`, `company.md productType scalar syntax error (${companyTypeField.problem})`),
    }
  }
  const motionType = parseProductType(motionMetaText)
  const companyType = parseProductType(companyMdText)
  const id = motionType ?? companyType
  const source = motionType !== null ? 'motion' : companyType !== null ? 'company' : null
  if (id === null) return { rules: null, id: null, source: null, error: null }
  // 类型 id 来自模型可写文件：必须是盘上可用的单段成员，不拿它拼 content 外路径。
  const available = availableProductTypes(contentDir)
  const whereZh = source === 'motion' ? '动议 meta.md' : 'company.md'
  const whereEn = source === 'motion' ? 'motion meta.md' : 'company.md'
  if (!isSafeContentId(id) || !available.includes(id)) {
    return {
      rules: null,
      id,
      source,
      error: text(`未知产品类型「${id}」（来自 ${whereZh}）；可用类型：${available.length > 0 ? available.join(' / ') : '（无）'}`, `Unknown product type "${id}" (from ${whereEn}); available types: ${available.length > 0 ? available.join(' / ') : '(none)'}`),
    }
  }
  const rulesPath = contentMemberFile(contentDir, 'product-types', id, 'check-rules.json')
  const rulesText = rulesPath === null ? undefined : readIfExists(rulesPath)
  if (rulesText === undefined) {
    return { rules: null, id, source, error: text(`产品类型「${id}」的 check-rules.json 缺失`, `check-rules.json is missing for product type "${id}"`) }
  }
  try {
    const raw: unknown = JSON.parse(rulesText)
    const validated = productTypeRulesSchema.safeParse(raw)
    if (!validated.success) {
      return { rules: null, id, source, error: `check-rules.json has invalid shape for product type "${id}"` }
    }
    const data = validated.data
    const rules: ProductTypeRules = {
      ...(data.productType === undefined ? {} : { productType: data.productType }),
      ...(data.layers === undefined ? {} : { layers: data.layers }),
      ...(data.defaultLayers === undefined ? {} : { defaultLayers: data.defaultLayers }),
      ...(data.retiredPrefixes === undefined ? {} : { retiredPrefixes: data.retiredPrefixes }),
    }
    return { rules, id, source, error: null }
  } catch {
    return { rules: null, id, source, error: text(`产品类型「${id}」的 check-rules.json 不可解析`, `check-rules.json is unparsable for product type "${id}"`) }
  }
}

/** 校验 `meta.md` 声明的层是否在 `productType` 允许列表内（`/req check` 与 `prd-gate` 共用，BUG-494）。 */
export function validateProductTypeLayers(
  rules: ProductTypeRules | null,
  productTypeId: string | null,
  motionMetaText: string | undefined,
  tr: (zh: string, en: string) => string = zh => zh,
): string | null {
  if (rules === null || rules.layers === undefined) return null
  const allowed = new Set(rules.layers)
  const unsupported = parseDeclaredLayers(motionMetaText).filter(isLayer).filter(layer => !allowed.has(layer))
  if (unsupported.length === 0) return null
  const unknownLabel = tr('未知', 'unknown')
  return tr(
    `产品类型「${rules.productType ?? productTypeId ?? unknownLabel}」不支持需求层 ${unsupported.join('/')}；可用层：${rules.layers.join('/')}`,
    `Product type "${rules.productType ?? productTypeId ?? unknownLabel}" does not support requirement layer(s) ${unsupported.join('/')}; available layers: ${rules.layers.join('/')}`,
  )
}

/** 该产品类型是否声明了五层之外的自定义文档层（不走 `checkRequirements`）。 */
export function isCustomLayeredProductType(rules: ProductTypeRules | null): rules is ProductTypeRules {
  return rules !== null && (rules.layers ?? []).some(layer => !isLayer(layer))
}

/** 把 `ProductTypeRules` 折算为 `checkRequirements` 的 options（`/req check` 与 `prd-gate` 共用，BUG-494）。 */
export function buildReqCheckOptions(
  rules: ProductTypeRules | null,
  text?: (zh: string, en: string) => string,
): NonNullable<Parameters<typeof checkRequirements>[1]> {
  return {
    ...(text === undefined ? {} : { text }),
    ...(rules === null
      ? {}
      : {
        ...(rules.defaultLayers === undefined ? {} : { defaultLayers: rules.defaultLayers.filter(isLayer) }),
        ...(rules.retiredPrefixes === undefined ? {} : { retiredPrefixes: rules.retiredPrefixes }),
      }),
  }
}

const readIfExists = (path: string): string | undefined => readBundledFileIfRegular(path)

/** 注册 `/req` 命令。 */
export function registerReqCommand(ctx: Context, options: ReqCommandOptions): void {
  const check = options.check ?? checkRequirements
  const tr = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const paused = blockedCompanyTextPair(options.blockedReason, '校验', 'validating', options.blockedReasonEn)
  const definition = () => ({
    name: 'req',
    description: tr(
      '需求编号与追溯校验：层/定义形态、重复/悬空/退役词/孤儿/覆盖/计数（操作员命令，角色不自证）',
      'Requirement numbering and traceability check: layers/definition forms, duplicates/dangling ids/retired words/orphans/coverage/counts (operator command; roles cannot self-certify)',
    ),
    input: { hint: tr('check <deliverables 目录名>', 'check <deliverables-directory>') },
    handler: ({ rawInput, agent }: { readonly rawInput: string; readonly agent?: CommandAgent }) => {
      const execute = () => {
        const lang: 'zh' | 'en' = tr('zh', 'en') === 'en' ? 'en' : 'zh'
        const ws = resolveCommandWorkspaceOrError({
          workspace: options.workspace,
          dataBlocked: options.dataBlocked,
          pausedText: tr(paused.zh, paused.en),
          missingText: tr('未指定 workspace；先选 workspace 再校验。', 'No workspace is selected; select a workspace before validating.'),
        }, agent)
        if (!ws.ok) return ws.error
        const { workspace } = ws
        let companyRoot: string
        try { companyRoot = ensureCompanyRoot(workspace, { lang }) } catch (error) {
          const err = error as Error & { readonly messageEn?: string }
          return { kind: 'error' as const, text: lang === 'en' && typeof err.messageEn === 'string' ? err.messageEn : err.message }
        }
        const parsed = parseReqCheck(rawInput, tr)
        if (!parsed.ok) return { kind: 'error' as const, text: parsed.text }
        const resolved = resolveDeliverablePath(workspace, parsed.slug, tr)
        if (!resolved.ok) return { kind: 'error' as const, text: resolved.text }
        const { root, dir } = resolved
        const docs: MotionDoc[] = []
        for (const name of REQ_DOCS) {
          const read = readFileInsideState(companyRoot, join(dir, name))
          if (read.kind === 'unsafe') {
            return { kind: 'error' as const, text: tr(read.reasonZh, read.reasonEn) }
          }
          if (read.kind === 'text') docs.push({ rel: `drafts/${name}`, text: read.text })
        }
        if (docs.length === 0) {
          // BUG-661：不回显 drafts 目录的绝对路径（与 /deliverables、/delivery 同口径）。
          return {
            kind: 'error' as const,
            text: tr(
              `缺需求文档：.dsh-company/deliverables/${parsed.slug}/drafts（至少要有 mrd.md / strs.md / prd.md）`,
              `Missing requirement documents: .dsh-company/deliverables/${parsed.slug}/drafts (at least mrd.md / strs.md / prd.md are required)`,
            ),
          }
        }
        const metaRead = readFileInsideState(companyRoot, join(root, 'meta.md'))
        if (metaRead.kind === 'unsafe') {
          return { kind: 'error' as const, text: tr(metaRead.reasonZh, metaRead.reasonEn) }
        }
        const companyRead = readFileInsideState(companyRoot, join(workspace, RUN_BUNDLE_PATHS.company))
        if (companyRead.kind === 'unsafe') {
          return { kind: 'error' as const, text: tr(companyRead.reasonZh, companyRead.reasonEn) }
        }
        const metaText = metaRead.kind === 'text' ? metaRead.text : undefined
        const companyText = companyRead.kind === 'text' ? companyRead.text : undefined
        const resolution = resolveProductTypeFromTexts(options.contentDir, metaText, companyText, tr)
        if (resolution.error !== null) {
          return { kind: 'error' as const, text: resolution.error }
        }
        const rules = resolution.rules
        // 回落不再静默（BUG-062）：回执点名来源，用户能看见「没在 meta 声明」。
        const typeNoteZh = resolution.id === null
          ? ''
          : resolution.source === 'motion'
            ? `；动议类型 = ${resolution.id}（meta.md）`
            : `；动议类型 = ${resolution.id}（company.md 默认，未在 meta 声明）`
        const typeNoteEn = resolution.id === null
          ? ''
          : resolution.source === 'motion'
            ? `; motion type = ${resolution.id} (meta.md)`
            : `; motion type = ${resolution.id} (company.md default, not declared in meta)`
        const deliveryModeProblem = deliveryModeScalarProblem(metaText)
        if (deliveryModeProblem !== null) {
          return {
            kind: 'error' as const,
            text: tr(`meta 的 deliveryMode 标量语法错误（${deliveryModeProblem}）`, `meta deliveryMode scalar syntax error (${deliveryModeProblem})`),
          }
        }
        const deliveryMode = parseDeliveryMode(metaText)
        if (options.contentDir !== undefined && deliveryMode !== 'productized') {
          const availableModes = availableDeliveryModes(options.contentDir)
          if (!isSafeContentId(deliveryMode) || !availableModes.includes(deliveryMode)) {
            const available = ['productized', ...availableModes]
            return {
              kind: 'error' as const,
              text: tr(`未知交付模式「${deliveryMode}」（来自 meta.md）；可用：${available.join(' / ')}`, `Unknown delivery mode "${deliveryMode}" (from meta.md); available: ${available.join(' / ')}`),
            }
          }
        }
        const deliveryDeclared = hasDeclaredDeliveryMode(metaText)
        const deliveryNoteZh = deliveryMode === 'project-services'
          ? '；交付模式 = project-services（SOW/UAT/RACI 归 COO；项目经济性归 CFO；文档见 content/delivery-modes/project-services/）'
          : deliveryMode === 'managed-service'
            ? '；交付模式 = managed-service（SLA/值班/月报归 COO；续费经济性归 CFO；文档见 content/delivery-modes/managed-service/）'
            : `；交付模式 = ${deliveryMode}${deliveryDeclared ? '' : '（默认）'}`
        const deliveryNoteEn = deliveryMode === 'project-services'
          ? '; delivery mode = project-services (SOW/UAT/RACI belong to COO; project economics to CFO; docs in content/delivery-modes/project-services/)'
          : deliveryMode === 'managed-service'
            ? '; delivery mode = managed-service (SLA/on-call/monthly reports belong to COO; renewal economics to CFO; docs in content/delivery-modes/managed-service/)'
            : `; delivery mode = ${deliveryMode}${deliveryDeclared ? '' : ' (default)'}`
        const unknownLabel = tr('未知', 'unknown')
        const layerError = validateProductTypeLayers(rules, resolution.id, metaText, tr)
        if (layerError !== null) {
          return { kind: 'error' as const, text: layerError }
        }
        const hasDoc = (name: string): boolean => isPlainFileInside(companyRoot, join(dir, name))
        const deliveryWarningsZh: string[] = []
        const deliveryWarningsEn: string[] = []
        if (deliveryMode === 'project-services' || deliveryMode === 'managed-service') {
          const missing = deliveryReminderFiles(options.contentDir, deliveryMode).filter(name => !hasDoc(name))
          if (missing.length > 0) {
            deliveryWarningsZh.push(`缺 ${missing.join(' / ')}（${deliveryMode} 需要）`)
            deliveryWarningsEn.push(`missing ${missing.join(' / ')} (required by ${deliveryMode})`)
          }
        } else if (hasDoc('sow.md') || hasDoc('sla.md')) {
          deliveryWarningsZh.push('productized 动议出现 SOW/SLA 文档，确认交付模式是否选错')
          deliveryWarningsEn.push('a productized motion contains SOW/SLA documents; confirm the delivery mode is not wrong')
        }
        const deliveryWarningNoteZh = deliveryWarningsZh.length === 0 ? '' : `；交付提醒：${deliveryWarningsZh.join('；')}`
        const deliveryWarningNoteEn = deliveryWarningsEn.length === 0 ? '' : `; delivery reminders: ${deliveryWarningsEn.join('; ')}`
        if (isCustomLayeredProductType(rules)) {
          const typeName = rules.productType ?? unknownLabel
          const typeSlug = rules.productType ?? ''
          const layerList = (rules.layers ?? []).join('/')
          return {
            kind: 'success' as const,
            text: tr(
              `本产品类型（${typeName}）不走五层编号体系（层 = ${layerList}）；按 product-types/${typeSlug}/overview.md 的文档链自查。`,
              `This product type (${typeName}) does not use the five-layer numbering system (layers = ${layerList}); self-check against the document chain in product-types/${typeSlug}/overview.md.`,
            ),
          }
        }
        const checkOptions = buildReqCheckOptions(rules, tr)
        let result: ReturnType<typeof check>
        try {
          result = check({ docs, ...(metaText === undefined ? {} : { meta: { rel: 'meta.md', text: metaText } }) }, checkOptions)
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error)
          return { kind: 'error' as const, text: tr(`Numbering check failed (${parsed.slug}): ${msg}`, `Numbering check failed (${parsed.slug}): ${msg}`) }
        }
        if (result.skipped) {
          return { kind: 'success' as const, text: tr(`编号校验跳过（${parsed.slug}）：旧动议只读豁免（skipped）——${result.reason}。`, `Numbering check skipped (${parsed.slug}): legacy motion read-only exemption (skipped) — ${result.reason}.`) }
        }
        if (!result.ok) {
          const detail = result.errors.map(error => `- ${error}`).join('\n')
          return { kind: 'error' as const, text: tr(`编号校验失败（${parsed.slug}）：\n${detail}`, `Numbering check failed (${parsed.slug}):\n${detail}`) }
        }
        const { counts, definitions, edges, exemptedNoGo } = result.index
        const exemptedNote = exemptedNoGo.length === 0
          ? ''
          : `${tr('；no-go 豁免：', '; no-go exempted: ')}${exemptedNoGo.join(', ')}`
        return {
          kind: 'success' as const,
          text: tr(
            `编号校验通过（${parsed.slug}）：MR ${String(counts.MR)} / REQ ${String(counts.REQ)} / IF ${String(counts.IF)} / TC ${String(counts.TC)} / AC ${String(counts.AC)}；层 = ${result.layers.join('/')}${typeNoteZh}${deliveryNoteZh}${exemptedNote}${deliveryWarningNoteZh}；索引 = ${String(definitions.length)} 条定义 / ${String(edges.length)} 条追溯。`,
            `Numbering check passed (${parsed.slug}): MR ${String(counts.MR)} / REQ ${String(counts.REQ)} / IF ${String(counts.IF)} / TC ${String(counts.TC)} / AC ${String(counts.AC)}; layers = ${result.layers.join('/')}${typeNoteEn}${deliveryNoteEn}${exemptedNote}${deliveryWarningNoteEn}; index = ${String(definitions.length)} definitions / ${String(edges.length)} trace edges.`,
          ),
        }
      }
      return Promise.resolve(execute())
    },
  })
  registerLocalizedCommand(ctx, definition, options.language)
}
