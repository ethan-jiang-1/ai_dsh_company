/**
 * run bundle 初始化（2026-11-01 v3）：
 * - 插件内容（手册/模板/默认章程）只读住 pack `content/`；
 * - 用户 workspace 只出现 `<workspace>/.dsh-company/`；
 * - 首次初始化只**补缺**：状态实例（company/org/owners/ledger/charter）与目录；
 * - 不复制手册/模板，不写根目录 `AGENTS.md`/`COMPANY.md`/`kb/`/`templates/`。
 *
 * 本模块只做纯计划/落盘，不注册服务、不抛错；调用方接住错误，避免 apply 期异常连累应用。
 */
import { isRelativeEscape, splitPathSegments } from '../../lib/shared/path-sanitize.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import {
  canonicalRealPath,
  ensureHostDir,
  listDirectoryEntries,
  lstatEntry,
  pathComparisonKey,
  pathExists,
  readHostTextStrict,
  realpathStrict,
  renameHostPath,
  unlinkHostPath,
  writeFileExclusive,
} from '../fs/safe-file.ts'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { isAbsolute, dirname, join, relative, resolve, sep } from 'node:path'
import { parseLegacyCharterFields } from '../../lib/company/charter-docs.ts'
import { parseFrontmatterScalars } from '../../lib/docs/markdown-shape.ts'
import { ROLE_CANONICAL } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_REL } from './run-bundle.ts'
import { isDangerousRoot } from '../workspace/dangerous-roots.ts'
import { assertCompanyWritesAllowed } from './write-gate.ts'
import { errorMessage, warnUnlessMissingFile } from '../../lib/shared/error-message.ts'

/** 六角色（researcher 没有 CHARTER）。 */
export const COMPANY_ROLES = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo'] as const

/** kb 装配清单（pack 内，source → workspace target）。 */
const SEED_MANIFEST = 'kb-setup/seed.json'
/** 类型相关 seed 的 source 占位：`product-types/{productType}/requirements-model.md`。 */
export const PRODUCT_TYPE_TOKEN = '{productType}'
/** 部署默认类型的来源（workspace 盘没有时读 pack 的出厂值）。 */
const COMPANY_SOURCE = 'state/company.md'
/** 编制漂移补种源（与 seed 清单分开：这里用 canonical 文本合并节/行）。 */
const ORG_SOURCE = 'state/org.md'
const OWNERS_SOURCE = 'state/owners.md'
const CHARTERS_SOURCE = 'charters'

/** 文件创建明确选一个内容来源；skip 不读取 payload，目录没有文件专属选项。 */
export type BootstrapEntry = {
  /** 相对 workspace 的 POSIX 路径（目标）。 */
  readonly rel: string
} & (
  | { readonly kind: 'dir'; readonly action: 'create' | 'skip'; readonly payload?: never; readonly mode?: never }
  | { readonly kind: 'file'; readonly action: 'skip'; readonly payload?: never; readonly mode?: never }
  | {
    readonly kind: 'file'
    readonly action: 'create'
    readonly payload:
        /** 内容来源，相对 pack 的 `content/`。 */
        | { readonly kind: 'source'; readonly sourceRel: string; readonly text?: never }
        /** 已合并好的内容（`org.md`/`owners.md` 补行用）。 */
        | { readonly kind: 'content'; readonly text: string; readonly sourceRel?: never }
    /** `replace` = 覆盖写（补席位用）；缺省 `create`（`wx`，绝不覆盖）。 */
    readonly mode?: 'create' | 'replace'
  }
)

export interface BootstrapPlan {
  readonly workspace: string
  readonly contentDir: string
  readonly entries: readonly BootstrapEntry[]
  readonly creates: number
  readonly skips: number
  /** 可继续的装配告警（如类型相关 seed 缺 productType）：不阻断其余 seed。 */
  readonly warnings: readonly string[]
  readonly error?: string
}

export interface BootstrapResult {
  readonly created: readonly string[]
  readonly skipped: readonly string[]
  /** 坏形状/写失败（symlink、目录占文件、父目录 symlink…）；调用方负责 warning。 */
  readonly warnings: readonly string[]
}

const toPosix = (path: string): string => path.split(sep).join('/')

/** 目录骨架：只建 run bundle 内部目录。 */
const DIRS: readonly string[] = [
  RUN_BUNDLE_REL.root,
  RUN_BUNDLE_REL.kb,
  ...COMPANY_ROLES.map(role => `${RUN_BUNDLE_REL.kb}/${role}`),
  ...COMPANY_ROLES.map(role => `${RUN_BUNDLE_REL.kb}/${role}/journal`),
  RUN_BUNDLE_REL.deliverables,
  RUN_BUNDLE_REL.archive,
  RUN_BUNDLE_REL.cultivation,
  RUN_BUNDLE_REL.records,
  RUN_BUNDLE_REL.logs,
  RUN_BUNDLE_REL.exports,
  RUN_BUNDLE_REL.overrides,
]

/**
 * 内容目录 = pack 根下的 `content/`（`lib/index.js` 的上一级）。
 * @param moduleUrl - host 入口的 `import.meta.url`。
 */
export function resolveContentDir(moduleUrl: string): string {
  return fileURLToPath(new URL('../content/', moduleUrl))
}

/** 部署默认产品类型：workspace 的 company.md 优先；没有则读 pack 的出厂 `state/company.md`。 */
export interface CompanyProductType {
  readonly type: string | null
  readonly source: 'workspace' | 'pack' | null
}

/** `lstatSync` 类型，永不跟随 symlink。 */
type LstatKind = 'missing' | 'symlink' | 'dir' | 'file' | 'other'

function lstatKind(path: string): LstatKind {
  const info = lstatEntry(path)
  if (info === null) return 'missing'
  if (info.isSymbolicLink()) return 'symlink'
  if (info.isDirectory()) return 'dir'
  if (info.isFile()) return 'file'
  return 'other'
}

function isRealPathInside(root: string, target: string): boolean {
  try {
    const rel = relative(realpathStrict(root), realpathStrict(target))
    return rel === '' || (!isRelativeEscape(rel) && !isAbsolute(rel))
  } catch (error: unknown) {
    // intentional-fallback: unresolvable path fails closed outside root
    warnUnlessMissingFile('company-pack:bootstrap realpath check', error)
    return false
  }
}

/** 校验工作区内相对路径：中间段不能是 symlink/非目录；返回叶子 lstat 类型（BUG-507）。 */
function inspectWorkspacePath(
  workspace: string,
  relPath: string,
): { readonly safe: true; readonly leaf: LstatKind; readonly full: string }
  | { readonly safe: false; readonly reason: string; readonly full: string } {
  const parts = relPath.split('/').filter(part => part !== '' && part !== '.')
  let current = workspace
  for (let i = 0; i < parts.length; i += 1) {
    current = join(current, parts[i] as string)
    const kind = lstatKind(current)
    const isLast = i === parts.length - 1
    if (kind === 'missing') {
      return { safe: true, leaf: 'missing', full: current }
    }
    if (kind === 'symlink') return { safe: false, reason: `${relPath} traverses or targets symlink (${current})`, full: current }
    if (!isLast && kind !== 'dir') return { safe: false, reason: `${relPath} parent path is not directory (${current})`, full: current }
    if (isLast) {
      if (!isRealPathInside(workspace, current)) {
        return { safe: false, reason: `${relPath} resolves outside workspace`, full: current }
      }
      return { safe: true, leaf: kind, full: current }
    }
  }
  return { safe: true, leaf: 'dir', full: current }
}

function readSafePlainFile(
  workspace: string,
  relPath: string,
): { readonly kind: 'text'; readonly text: string } | { readonly kind: 'missing' } | { readonly kind: 'unsafe'; readonly reason: string } {
  const inspected = inspectWorkspacePath(workspace, relPath)
  if (!inspected.safe) return { kind: 'unsafe', reason: inspected.reason }
  if (inspected.leaf === 'missing') return { kind: 'missing' }
  if (inspected.leaf !== 'file') return { kind: 'unsafe', reason: `${relPath} is not a regular file` }
  try {
    return { kind: 'text', text: readHostTextStrict(inspected.full) }
  } catch (error) {
    return { kind: 'unsafe', reason: `${relPath} unreadable: ${errorMessage(error)}` }
  }
}

/** 从文本解析 `productType:`（模板占位 `<...>` 视为未声明；未闭合 frontmatter / block scalar / 围栏内示例均拒收）。 */
function parseProductTypeFromText(text: string): string | null {
  const trimmed = text.trimStart()
  // BUG-1151：frontmatter 存在但缺 productType 时不短路，回退 legacy 扫描正文（首启/历史盘兼容）。
  const fm = parseFrontmatterScalars(trimmed, { allowLooseKeys: true })
  if (fm.unclosed) return null
  if (fm.present) {
    const fmValue = fm.fields.get('productType')
    if (fmValue !== undefined && fmValue !== '' && !(fmValue.startsWith('<') && fmValue.endsWith('>'))) {
      return fmValue
    }
  }
  const legacy = parseLegacyCharterFields(trimmed)?.get('productType')
  // 块标量指示符（`|` / `>` 等）不是产品类型值（legacy 扫描不做块标量折叠，防字面 `|` 泄漏）。
  return legacy !== undefined && legacy !== '' && !/^[|>]/.test(legacy) ? legacy : null
}

/** 从 plain file 读 `productType:`（不跟随 symlink，BUG-507）。 */
function readProductType(path: string): string | null {
  if (lstatKind(path) !== 'file') return null
  try {
    return parseProductTypeFromText(readHostTextStrict(path))
  } catch (error: unknown) {
    // intentional-fallback: missing or unreadable productType source treated as unset
    warnUnlessMissingFile('company-pack:bootstrap productType read', error)
    return null
  }
}

/**
 * 解析本次装配要用的产品类型：workspace 的 `kb/company.md` 优先（部署配置），
 * 没有这份盘再读 pack 的 `state/company.md`（首启要播种的出厂值）。
 */
export function resolveCompanyProductType(contentDir: string, workspace: string): CompanyProductType {
  const safeWorkspaceCompany = readSafePlainFile(workspace, `${RUN_BUNDLE_REL.kb}/company.md`)
  if (safeWorkspaceCompany.kind === 'text') {
    return { type: parseProductTypeFromText(safeWorkspaceCompany.text), source: 'workspace' }
  }
  if (safeWorkspaceCompany.kind === 'unsafe') {
    return { type: null, source: null }
  }
  const packCompany = join(contentDir, COMPANY_SOURCE)
  if (lstatKind(packCompany) === 'file') return { type: readProductType(packCompany), source: 'pack' }
  return { type: null, source: null }
}

/**
 * 读 content/ + 目标 workspace，算出「要建什么」。只读不写。
 * @param contentDir - pack 的 `content/`。
 * @param workspace - 用户 workspace 根（绝对路径）。
 */
export function planBootstrap(contentDir: string, workspace: string): BootstrapPlan {
  const base = { workspace, contentDir, warnings: [] as string[] }
  if (!pathExists(contentDir) || lstatKind(contentDir) !== 'dir') {
    return { ...base, entries: [], creates: 0, skips: 0, error: `content 目录不存在：${contentDir}` }
  }
  const company = resolveCompanyProductType(contentDir, workspace)
  const { seeds, error, warnings = [] } = readSeeds(contentDir, { productType: company.type })
  if (error !== undefined) return { ...base, entries: [], creates: 0, skips: 0, warnings, error }
  const entries: BootstrapEntry[] = []
  let creates = 0
  let skips = 0
  const add = (entry: BootstrapEntry): void => {
    entries.push(entry)
    if (entry.action === 'create') creates += 1
    else skips += 1
  }
  for (const rel of DIRS) {
    // 只有真实、非 symlink、未穿过 symlink 的同名目录才可 skip；否则留给 applyBootstrap 做安全校验并报告（BUG-507）。
    const inspected = inspectWorkspacePath(workspace, rel)
    const cleanDir = inspected.safe && inspected.leaf === 'dir'
    add({ rel, kind: 'dir', action: cleanDir ? 'skip' : 'create' })
  }
  for (const seed of seeds) {
    const rel = seed.target
    const inspected = inspectWorkspacePath(workspace, rel)
    const cleanFile = inspected.safe && inspected.leaf === 'file'
    if (cleanFile) add({ rel, kind: 'file', action: 'skip' })
    else add({ rel, payload: { kind: 'source', sourceRel: seed.source }, kind: 'file', action: 'create' })
  }
  return { ...base, entries, creates, skips, warnings }
}

/** 读 kb 装配清单；缺源 / target 越界 / 重复 target 都在这里 fail-loud。 */
export interface SeedEntry {
  readonly source: string
  readonly target: string
}

export interface ReadSeedsOptions {
  /** 运行盘 company.md 的 productType；`null` = 未声明。 */
  readonly productType?: string | null
}

export interface SeedReadResult {
  readonly seeds: readonly SeedEntry[]
  readonly error?: string
  readonly warnings?: readonly string[]
}

/** 合法类型 id（与 `/req check` 的盘上目录名口径一致）。 */
const TYPE_ID = /^[a-z][a-z0-9-]*$/


/**
 * seed 路径的越界判据（与 `tools/lib/company/content-contract.ts` 的 `seedTargetProblem` /
 * `contentRelProblem` **同义**）：绝对路径、盘符、反斜杠（Windows 分隔符）、NUL、`..` 段一律拒。
 * pack 不能 import tools/lib（发布面自包含），所以这里是第二份渲染；等价性由
 * `tests/host/run-bundle/bootstrap.spec.ts` 的对照矩阵钉住。
 */
function unsafeSeedTarget(target: string): boolean {
  return isAbsolute(target)
    || /^[A-Za-z]:/.test(target)
    || target.includes('\\')
    || target.includes('\0')
    || target.split('/').includes('..')
}

/** source 是 content 相对路径：同样的越界面（`{productType}` 占位符不影响判别）。 */
function unsafeSeedSource(source: string): boolean {
  return source.startsWith('/')
    || /^[A-Za-z]:/.test(source)
    || source.includes('\\')
    || source.includes('\0')
    || source.split('/').includes('..')
}

/**
 * 读 kb 装配清单，解析 `{productType}` 占位。类型相关条目缺类型 / 未知类型时
 * **跳过该条并给 warning**（fail-closed：不猜一个类型播种），其余条目照常。
 */
export function readSeeds(contentDir: string, options: ReadSeedsOptions = {}): SeedReadResult {
  const path = join(contentDir, SEED_MANIFEST)
  if (!pathExists(path)) return { seeds: [], error: `缺 kb 装配清单：${SEED_MANIFEST}（安装形状不完整）` }
  let parsed: unknown
  try {
    parsed = JSON.parse(readHostTextStrict(path))
  } catch (error) {
    return { seeds: [], error: `kb 装配清单不可解析：${errorMessage(error)}` }
  }
  if (!isRecord(parsed)) return { seeds: [], error: `invalid kb seed manifest format: ${SEED_MANIFEST}` }
  const items = Array.isArray(parsed.seeds) ? parsed.seeds : []
  if (items.length === 0) return { seeds: [], error: `kb 装配清单为空：${SEED_MANIFEST}` }
  const productType = options.productType ?? null
  const warnings: string[] = []
  const seeds: SeedEntry[] = []
  const sources = new Set<string>()
  const targets = new Set<string>()
  for (const item of items) {
    if (!isRecord(item)) return { seeds: [], error: `invalid kb seed entry: ${JSON.stringify(item)}` }
    const rawSource = typeof item.source === 'string' ? item.source : ''
    const target = typeof item.target === 'string' ? item.target : ''
    if (rawSource === '' || target === '') return { seeds: [], error: `kb 装配清单条目不完整：${JSON.stringify(item)}` }
    if (unsafeSeedTarget(target)) {
      return { seeds: [], error: `kb 装配 target 越界：${target}` }
    }
    if (!target.startsWith(`${RUN_BUNDLE_DIR}/`)) {
      return { seeds: [], error: `kb 装配 target 必须在 ${RUN_BUNDLE_DIR}/ 内：${target}` }
    }
    if (targets.has(target)) return { seeds: [], error: `kb 装配重复 target：${target}` }
    targets.add(target)
    if (unsafeSeedSource(rawSource)) return { seeds: [], error: `kb 装配 source 越界：${rawSource}` }
    let source = rawSource
    if (source.includes(PRODUCT_TYPE_TOKEN)) {
      if (productType === null || productType === '') {
        warnings.push(`kb 装配条目 ${target} 需要 company.md 的 productType，但 company.md 未声明；跳过该条`)
        continue
      }
      if (!TYPE_ID.test(productType)) {
        warnings.push(`kb 装配条目 ${target} 的 productType「${productType}」不是合法类型 id；跳过该条`)
        continue
      }
      source = source.split(PRODUCT_TYPE_TOKEN).join(productType)
      if (!pathExists(join(contentDir, source))) {
        warnings.push(`kb 装配条目 ${target} 的 productType「${productType}」解析不到 ${source}；跳过该条`)
        continue
      }
    } else if (!pathExists(join(contentDir, source))) {
      return { seeds: [], error: `kb 装配缺源：${source}（${SEED_MANIFEST} 指向的文件不存在）` }
    }
    if (sources.has(source)) return { seeds: [], error: `kb 装配重复 source：${source}` }
    sources.add(source)
    seeds.push({ source, target })
  }
  return { seeds, ...(warnings.length > 0 ? { warnings } : {}) }
}

/**
 * 执行计划：建目录、补缺文件。**只创建，绝不覆盖/截断。**
 * @param plan - {@link planBootstrap} 的产出。
 */
export function applyBootstrap(plan: BootstrapPlan): BootstrapResult {
  const created: string[] = []
  const skipped: string[] = []
  const warnings: string[] = []
  if (plan.error !== undefined) return { created, skipped, warnings }
  try {
    // BUG-1028：写闸开启时严禁在断言前创建工作区目录。
    assertCompanyWritesAllowed()
    ensureHostDir(plan.workspace, { recursive: true })
  } catch (error) {
    warnings.push(`workspace creation blocked (${errorMessage(error)})`)
    return { created, skipped, warnings }
  }
  const workspace = resolve(plan.workspace)
  const workspaceReal = canonicalRealPath(workspace)
  for (const entry of plan.entries) {
    const rawEntrySegments = entry.rel.replaceAll('\\', '/').split('/')
    const target = join(plan.workspace, entry.rel)
    const rel = relative(workspace, resolve(target))
    if (rawEntrySegments.includes('..') || rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) {
      warnings.push(`${entry.rel}：目标越出 workspace，未写`)
      skipped.push(entry.rel)
      continue
    }
    if (entry.action === 'skip') {
      skipped.push(entry.rel)
      continue
    }
    // 父目录逐级 lstat：按平台拆段防 Windows 跳过检查（BUG-128/129/143/1028）。
    const relSegments = splitPathSegments(rel, process.platform)
    const parentSegments = relSegments.slice(0, -1)
    let parent = workspace
    let parentBad = false
    for (const segment of parentSegments) {
      parent = join(parent, segment)
      const info = lstatEntry(parent)
      if (info === null) {
        try { ensureHostDir(parent) } catch (error) {
          warnings.push(`${entry.rel}：父目录创建失败（${errorMessage(error)}）`)
          parentBad = true
          break
        }
        continue
      }
      if (info.isSymbolicLink()) { warnings.push(`${entry.rel}：父目录是 symlink，未写`); parentBad = true; break }
      if (!info.isDirectory()) { warnings.push(`${entry.rel}：父目录不是目录，未写`); parentBad = true; break }
    }
    if (parentBad) { skipped.push(entry.rel); continue }

    const info = lstatEntry(target)
    if (entry.kind === 'dir') {
      if (info === null) {
        try { assertCompanyWritesAllowed(); ensureHostDir(target) } catch (error) {
          warnings.push(`${entry.rel}：目录骨架创建失败（${errorMessage(error)}）`)
          skipped.push(entry.rel)
          continue
        }
      } else if (info.isSymbolicLink() || !info.isDirectory()) {
        warnings.push(`${entry.rel}：目录骨架被 ${info.isSymbolicLink() ? 'symlink' : '文件（不是目录）'}占用，跳过`)
        skipped.push(entry.rel)
        continue
      }
      created.push(entry.rel)
      continue
    }

    if (info !== null && (info.isSymbolicLink() || !info.isFile())) {
      warnings.push(`${entry.rel}：种子目标是 ${info.isSymbolicLink() ? 'symlink' : '目录'}，未覆盖`)
      skipped.push(entry.rel)
      continue
    }
    if (info !== null && entry.mode !== 'replace') {
      skipped.push(entry.rel)
      continue
    }
    try {
      assertCompanyWritesAllowed()
      const data = entry.payload.kind === 'content'
        ? entry.payload.text
        : readHostTextStrict(join(plan.contentDir, entry.payload.sourceRel))
      if (entry.mode === 'replace') {
        const expectedParentReal = canonicalRealPath(dirname(target))
        const initialParentRel = relative(pathComparisonKey(workspaceReal), pathComparisonKey(expectedParentReal))
        if (isRelativeEscape(initialParentRel) || isAbsolute(initialParentRel)) {
          throw new Error('parent directory is outside workspace during bootstrap replace')
        }
        const temporary = `${target}.${String(process.pid)}.${Math.random().toString(36).slice(2)}.tmp`
        try {
          writeFileExclusive(temporary, data)
          // BUG-1028：replace rename 前复检父目录 realpath，防 TOCTOU 替换成盘外软链。
          const recheckParentReal = realpathStrict(dirname(target))
          const parentRel = relative(pathComparisonKey(workspaceReal), pathComparisonKey(recheckParentReal))
          if (recheckParentReal !== expectedParentReal || isRelativeEscape(parentRel) || isAbsolute(parentRel)) {
            throw new Error('parent directory changed during bootstrap replace')
          }
          renameHostPath(temporary, target)
        } catch (error) {
          // BUG-1072：仅当父目录 realpath 未发生漂移时才删除临时文件，防跟随被替换软链删盘外文件。
          let sameParent = false
          try {
            sameParent = realpathStrict(dirname(target)) === expectedParentReal
          } catch (parentError: unknown) {
            warnUnlessMissingFile('company-pack:bootstrap recheck parent', parentError)
            sameParent = false
          }
          if (sameParent) {
            try {
              unlinkHostPath(temporary)
            } catch (cleanupError: unknown) {
              // intentional-fallback: cleanup before rethrow
              warnUnlessMissingFile('company-pack:bootstrap temp cleanup', cleanupError)
            }
          }
          throw error
        }
      } else {
        writeFileExclusive(target, data)
      }
    } catch (error) {
      if ((error as { code?: string }).code === 'EEXIST') { skipped.push(entry.rel); continue }
      warnings.push(`${entry.rel}：写入失败（${errorMessage(error)}）`)
      skipped.push(entry.rel)
      continue
    }
    created.push(entry.rel)
  }
  return { created, skipped, warnings }
}

/** 一步到位（计划 + 执行）。 */
export function bootstrapCompanyWorkspace(
  contentDir: string,
  workspace: string,
): { readonly plan: BootstrapPlan; readonly result: BootstrapResult } {
  const plan = planBootstrap(contentDir, workspace)
  return { plan, result: applyBootstrap(plan) }
}

/** 编制漂移：pack 六角色 vs 工作盘的章程 / 编制表（org.md）/ 归属表（owners.md）。 */
export interface RoleDrift {
  readonly missingCharter: readonly string[]
  readonly missingOrg: readonly string[]
  readonly missingOwners: readonly string[]
}

export interface RoleBackfillPlan extends BootstrapPlan {
  readonly drift: RoleDrift
}

/** 从 canonical `org.md` 切出每角色一节（`### …（ROLE，N）` 起，到下一个 `### ` 前）。 */
function orgSections(text: string): Map<string, string> {
  const sections = new Map<string, string>()
  const lines = text.split('\n')
  let role: string | undefined
  let buffer: string[] = []
  const flush = (): void => {
    if (role !== undefined && buffer.length > 0) sections.set(role, `${buffer.join('\n').replace(/\s+$/, '')}\n\n`)
  }
  for (const line of lines) {
    const heading = /^###\s+[^\n]*[（(]([A-Za-z-]+)[，,]\s*\d+[）)]/.exec(line)
    if (heading !== null) {
      flush()
      role = heading[1]
      buffer = [line]
      continue
    }
    if (line.startsWith('### ')) {
      flush()
      role = undefined
      buffer = []
      continue
    }
    if (role !== undefined) buffer.push(line)
  }
  flush()
  return sections
}

/** 角色 slug → 编制表里的显示名（org/owners 用显示名；canonical 来自 role-copy）。 */
const ROLE_LABEL: Readonly<Record<string, string>> = ROLE_CANONICAL

/** owners.md 里该角色的表格行。 */
const ownersRow = (role: string): RegExp => new RegExp(`^\\|\\s*${role}\\s*\\|`, 'm')

/** 把 canonical 的部门节插到工作盘「下一个角色」标题之前；没有下一个就追加到文末。 */
function mergeOrgSection(workspaceText: string, canonicalText: string, role: string): string | undefined {
  const canonical = orgSections(canonicalText)
  const section = canonical.get(role)
  if (section === undefined) return undefined
  const order = [...canonical.keys()]
  const lines = workspaceText.split('\n')
  for (const next of order.slice(order.indexOf(role) + 1)) {
    const marker = new RegExp(`^###\\s+[^\\n]*[（(]${next}[，,]`)
    const at = lines.findIndex(line => marker.test(line))
    if (at !== -1) return [...lines.slice(0, at), ...section.trimEnd().split('\n'), '', ...lines.slice(at)].join('\n')
  }
  return `${workspaceText.trimEnd()}\n\n${section.trimEnd()}\n`
}

/** 把 canonical 的 CMO 行插到 owners.md 最后一个角色行之后（无表行时插在分隔行后）。 */
function mergeOwnersRow(workspaceText: string, canonicalText: string, role: string): string | undefined {
  if (ownersRow(role).test(workspaceText)) return undefined
  const row = canonicalText.split('\n').find(line => ownersRow(role).test(line))
  if (row === undefined) return undefined
  const lines = workspaceText.split('\n')
  let insertAt = -1
  const anyRoleRow = /^\|\s*(?:CEO|CFO|VP-Sales|VP-Eng|COO|CMO)\s*\|/
  lines.forEach((line, index) => { if (anyRoleRow.test(line)) insertAt = index })
  if (insertAt === -1) {
    const separator = lines.findIndex(line => /^\|[-:|\s]+\|$/.test(line))
    insertAt = separator === -1 ? lines.length - 1 : separator
  }
  return [...lines.slice(0, insertAt + 1), row, ...lines.slice(insertAt + 1)].join('\n')
}

/** 「## N 条线」计数 +1（只在新补了部门时调用）。 */
function bumpLineCount(text: string): string {
  const digits = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
  const english = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
  const zh = text.replace(/^(##\s+)([一二三四五六七八九十]+)(条线)/m, (whole, head: string, num: string, tail: string) => {
    const at = digits.indexOf(num)
    return at === -1 || at === digits.length - 1 ? whole : `${head}${digits[at + 1]}${tail}`
  })
  return zh.replace(/^(##\s+)([A-Za-z]+)( lines)/m, (whole, head: string, num: string, tail: string) => {
    const at = english.indexOf(num)
    return at === -1 || at === english.length - 1 ? whole : `${head}${english[at + 1]}${tail}`
  })
}

/**
 * 编制漂移检查计划：只对**已经是公司盘**（有 `.dsh-company/kb`）的 workspace 做，
 * 补齐缺的角色章程、`org.md` 的部门节、`owners.md` 的归属行；只补缺，不覆盖既有内容。
 * @param contentDir - pack 的 `content/`。
 * @param workspace - 被打开会话的 workspace 根（可以是非默认公司盘）。
 */
export function planRoleBackfill(contentDir: string, workspace: string): RoleBackfillPlan {
  const entries: BootstrapEntry[] = []
  const drift = { missingCharter: [] as string[], missingOrg: [] as string[], missingOwners: [] as string[] }
  const base: RoleBackfillPlan = {
    workspace, contentDir, entries, creates: 0, skips: 0, drift, warnings: [],
  }
  if (!pathExists(contentDir) || lstatKind(contentDir) !== 'dir') {
    return { ...base, error: `content 目录不存在：${contentDir}` }
  }
  const rootCheck = inspectWorkspacePath(workspace, RUN_BUNDLE_REL.root)
  if (!rootCheck.safe || rootCheck.leaf !== 'dir') {
    return rootCheck.safe ? base : { ...base, warnings: [rootCheck.reason] }
  }
  const kbCheck = inspectWorkspacePath(workspace, RUN_BUNDLE_REL.kb)
  if (!kbCheck.safe || kbCheck.leaf !== 'dir') {
    return kbCheck.safe ? base : { ...base, warnings: [kbCheck.reason] }
  }
  const warnings = [...base.warnings]
  const canonicalOrgPath = join(contentDir, ORG_SOURCE)
  const canonicalOwnersPath = join(contentDir, OWNERS_SOURCE)
  const canonicalOrg = lstatKind(canonicalOrgPath) === 'file' ? readHostTextStrict(canonicalOrgPath) : ''
  const canonicalOwners = lstatKind(canonicalOwnersPath) === 'file' ? readHostTextStrict(canonicalOwnersPath) : ''
  const orgRead = readSafePlainFile(workspace, `${RUN_BUNDLE_REL.kb}/org.md`)
  const ownersRead = readSafePlainFile(workspace, `${RUN_BUNDLE_REL.kb}/owners.md`)
  if (orgRead.kind === 'unsafe') warnings.push(orgRead.reason)
  if (ownersRead.kind === 'unsafe') warnings.push(ownersRead.reason)
  let orgText = orgRead.kind === 'text' ? orgRead.text : undefined
  let ownersText = ownersRead.kind === 'text' ? ownersRead.text : undefined
  for (const role of COMPANY_ROLES) {
    const label = ROLE_LABEL[role] ?? role
    const charterRel = `${RUN_BUNDLE_REL.kb}/${role}/CHARTER.md`
    const charterInspect = inspectWorkspacePath(workspace, charterRel)
    if (!charterInspect.safe || charterInspect.leaf !== 'file') {
      const sourceRel = `${CHARTERS_SOURCE}/${role}.md`
      if (lstatKind(join(contentDir, sourceRel)) === 'file') {
        entries.push({ rel: charterRel, payload: { kind: 'source', sourceRel }, kind: 'file', action: 'create' })
        drift.missingCharter.push(role)
      }
    }
    if (orgText !== undefined && canonicalOrg !== '') {
      const hasSection = new RegExp(`^###\\s+[^\\n]*[（(]${label}[，,]\\s*\\d+`, 'm').test(orgText)
      const hasToken = new RegExp(`\\b${label}\\b`, 'i').test(orgText)
      if (!hasSection && !hasToken) {
        const merged = mergeOrgSection(orgText, canonicalOrg, label)
        if (merged !== undefined) {
          orgText = bumpLineCount(merged)
          drift.missingOrg.push(role)
        }
      }
    }
    if (ownersText !== undefined && canonicalOwners !== '') {
      const merged = mergeOwnersRow(ownersText, canonicalOwners, label)
      if (merged !== undefined) {
        ownersText = merged
        drift.missingOwners.push(role)
      }
    }
  }
  if (drift.missingOrg.length > 0 && orgText !== undefined) {
    entries.push({ rel: `${RUN_BUNDLE_REL.kb}/org.md`, kind: 'file', action: 'create', payload: { kind: 'content', text: orgText }, mode: 'replace' })
  }
  if (drift.missingOwners.length > 0 && ownersText !== undefined) {
    entries.push({ rel: `${RUN_BUNDLE_REL.kb}/owners.md`, kind: 'file', action: 'create', payload: { kind: 'content', text: ownersText }, mode: 'replace' })
  }
  return { ...base, warnings, entries, creates: entries.length, skips: 0 }
}

/** 执行编制补种（复用 {@link applyBootstrap}；只补缺）。 */
export function applyRoleBackfill(plan: RoleBackfillPlan): BootstrapResult {
  return applyBootstrap(plan)
}

/** 一步到位：检查 + 补种。 */
export function backfillWorkspaceRoles(
  contentDir: string,
  workspace: string,
): { readonly plan: RoleBackfillPlan; readonly result: BootstrapResult } {
  const plan = planRoleBackfill(contentDir, workspace)
  return { plan, result: applyRoleBackfill(plan) }
}

/** 校验 workspace 落点：不能等于/包含 DSH_HOME 或 OS home，必须是目录。 */
export function validateCompanyHome(
  dshHome: string,
  workspace: string,
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  if (workspace.trim() === '') return { ok: false, error: '未指定 workspace' }
  const homeKey = pathComparisonKey(dshHome)
  const osHomeKey = pathComparisonKey(homedir())
  const target = resolve(workspace)
  let canonical = target
  try {
    if (pathExists(target)) {
      const notDirectory = (path: string): { readonly ok: false; readonly error: string } =>
        ({ ok: false, error: `workspace 落点不是目录：${path}` })
      const info = lstatEntry(target, { propagateErrors: true })
      if (info === null || (!info.isSymbolicLink() && !info.isDirectory())) return notDirectory(target)
      canonical = canonicalRealPath(target)
      const canonicalInfo = lstatEntry(canonical, { propagateErrors: true })
      if (canonicalInfo === null || !canonicalInfo.isDirectory()) return notDirectory(canonical)
    }
  } catch (error) {
    return { ok: false, error: `workspace 落点读不到：${errorMessage(error)}` }
  }
  const canonicalKey = pathComparisonKey(canonical)
  const isAncestor = (parentKey: string, childKey: string): boolean => {
    const rel = relative(parentKey, childKey)
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('../') && !isAbsolute(rel)
  }
  if (canonicalKey === homeKey) return { ok: false, error: `workspace 不能等于 DSH_HOME：${canonical}` }
  if (isAncestor(canonicalKey, homeKey)) return { ok: false, error: `workspace 不能包含 DSH_HOME：${canonical}` }
  // BUG-918 / BUG-991：workspace 在 DSH_HOME 内且与 host 权威目录重叠（等于/包含/落入其内）时，围栏锚点会把
  // methods/identity/ledger/storages/sessions/profiles/skills/attachments/duty-workspace/llm-deepseek/liveshare/logs/cache
  // 变成可写——双向均拒；普通子目录（DSH_HOME/workspace）仍允许。
  for (const authoritySub of [
    'company',
    'storages',
    'sessions',
    'profiles',
    'skills',
    'attachments',
    'duty-workspace',
    'llm-deepseek',
    'liveshare',
    'logs',
    'cache',
  ]) {
    const authorityKey = pathComparisonKey(join(dshHome, authoritySub))
    if (canonicalKey === authorityKey || isAncestor(canonicalKey, authorityKey) || isAncestor(authorityKey, canonicalKey)) {
      return { ok: false, error: `workspace 不能覆盖 DSH_HOME 的 host 权威目录：${authoritySub}/${canonical}` }
    }
  }
  if (canonicalKey === osHomeKey || isAncestor(canonicalKey, osHomeKey)) {
    return { ok: false, error: `workspace 不能等于/包含 OS home：${canonical}` }
  }
  if (isDangerousRoot(canonical)) {
    return { ok: false, error: `workspace 不能是根/OS home/系统临时根：${canonical}` }
  }
  return { ok: true }
}

/** 列出 run bundle 里的相对文件（诊断/测试用）。 */
export function listRunBundleFiles(workspace: string): string[] {
  const root = join(workspace, RUN_BUNDLE_REL.root)
  if (!pathExists(root)) return []
  const out: string[] = []
  const walk = (rel: string): void => {
    for (const entry of listDirectoryEntries(join(root, rel))) {
      const child = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.isDirectory()) walk(child)
      else out.push(toPosix(`${RUN_BUNDLE_DIR}/${child}`))
    }
  }
  walk('')
  return out.sort()
}
