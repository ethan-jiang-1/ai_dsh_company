/**
 * Company pack domain static audit (TS Compiler API, zero external dependencies).
 *
 * Rules:
 * - R1 (`must-use-boundary`, blocking): TypeChecker-based check ensuring callers that read data
 *   fields from boundary-bearing types (`WorkspaceTextRead`, `DeliverablesCatalog`, `PendingApprovals`,
 *   `MotionLedger`, `Bounded`, `PendingAcrossSessions`, `HistoryCandidates`, `ContextSourceResult`,
 *   `CultivationPanelData`, `PaginatedHistory` [calls + `for`/`for await` loops], or `workspaceFiles.read`)
 *   also consume the corresponding diagnostic/boundary fields (`eof`, `skipped`, `capped`, `truncated`,
 *   `hasMore`, `badRows`, `headerOk`, ...) or forward the whole container.
 * - R2 (`no-literal-cjk-or-punct`, blocking): AST check ensuring zero literal CJK strings or JSX text
 *   or hardcoded Chinese joiners (`.join('、'|'；')`) inside `src/client/**` (outside explicit dictionaries),
 *   ratchet in `src/lib/**` and `src/host/**` (host ratchet map; host entry `src/index.ts` included).
 * - R3 (`no-type-escape`, `src-type-escape-ratchet`, `test-type-escape-ratchet`, blocking): AST check
 *   banning `undefined/null as never` and enforcing non-increasing per-file ratchets (`static-audit-baselines.json`,
 *   new files = 0) on `src/` `as unknown as` / `Record<string, unknown>` and `tests/` `as never` / `as unknown as`.
 * - R4 (`hygiene-ratchet`, `silent-promise-catch`, `no-runtime-bug-id-string`, `no-meaningless-comment`):
 *   Counts sync silent `try/catch` and Promise `.catch(() => {})` / `.catch(() => null|undefined|false|void 0)`
 *   without `intentional-fallback:`, and JSX `defaultValue=`; enforces non-increasing caps (`R4_RATCHET_CAPS`,
 *   both `silentCatch` and `silentPromiseCatch` = 0); bans internal `BUG-NNN` ids in runtime strings and
 *   meaningless comments (empty block comments, commented dead code, inline TODOs, round logs, bare `BUG-NNN`).
 * - R5 (`dual-owner-agent-inject`, `scoped-inject-escape`, `no-client-module-singleton`,
 *   `no-slot-inject-static-t`, `host-direct-fs`, `frozen-header-read`, `no-fake-cordis-ctx`,
 *   `no-raw-credentials-parse`, blocking):
 *   Forbids raw `<agent>.ctx.inject(...)`, escaping child fiber inside `inject`, client module singletons,
 *   slot `inject()` returning static `t` (BUG-483), non-allowlisted `src/host/**` direct `node:fs` imports,
 *   non-allowlisted `.header.cwd`/`.header.agentPreset` reads, fake `{ inject }` Cordis contexts,
 *   and reading `.credentials.yaml` outside `tools/lib/dev/rotate-seats.ts` without canonical helpers.
 */
// 负例留证 2026-11-28：重构前 `packages/company-pack/src/host/delegation/subagent-retry.ts:119` 留裸 `agent.ctx.inject`
//   → `FAIL [R5:dual-owner-agent-inject] packages/company-pack/src/host/delegation/subagent-retry.ts:119:19`；改用 `injectEachAgent` 后 → 0。
// 负例留证 2026-11-29：重构前 `packages/company-pack/src/client/index.ts` 在 `ctx.inject(..., (scoped) => ...)` 内
//   调 `ctx.effect` 与 `registerCompanyUserText(ctx, ...)` → `FAIL [R5:scoped-inject-escape]`；改传 `scoped` 后 → violations=0。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { validateExemptionRecord, type ExemptionGovernanceRecord } from './coverage-baseline.ts'

export interface StaticAuditViolation {
  rule: string
  file: string
  line: number
  col: number
  message: string
}

export interface StaticAuditBaselines {
  srcAsUnknownAs?: Record<string, number>
  srcRecordUnknown?: Record<string, number>
  srcSilentCatchReturn?: Record<string, number>
  srcUnfilteredFallbackCatch?: Record<string, number>
  testAsNever?: Record<string, number>
  testAsUnknownAs?: Record<string, number>
  hostDirectFsAllowlist?: string[]
  hostRawFsMutatorAllowlist?: string[]
  frozenHeaderReadAllowlist?: Record<string, number>
  clientRawSlotRegisterAllowlist?: Record<string, number>
  clientTopLevelCollectionAllowlist?: Record<string, number>
  allowlistMeta?: Record<string, ExemptionGovernanceRecord>
  unknownCastExemptionMeta?: Record<string, ExemptionGovernanceRecord>
  ratchetExemptionMeta?: Record<string, Record<string, ExemptionGovernanceRecord>>
}

export interface StaticAuditMetrics {
  asNever: number
  asUnknownAs: number
  recordUnknown: number
  jsonParseAs: number
  silentCatch: number
  silentCatchReturn: number
  silentPromiseCatch: number
  unfilteredFallbackCatch: number
  jsxDefaultValue: number
  testAsNever: number
  testAsUnknownAs: number
}

export interface StaticAuditOptions {
  tsconfigs?: readonly string[]
  programs?: readonly ts.Program[]
  r4Caps?: {
    readonly silentCatch?: number
    readonly silentCatchReturn?: number
    readonly silentPromiseCatch?: number
    readonly unfilteredFallbackCatch?: number
  }
  baselines?: StaticAuditBaselines
  scanTests?: boolean
  testFiles?: readonly string[]
  checkUnknownCasts?: boolean
  pruneUnknownCasts?: boolean
  unknownCastsBaselinePath?: string
  checkRawCredentialsParse?: boolean
  checkPluginEntryExports?: boolean
  pluginEntryFiles?: readonly string[]
  checkExportJsdoc?: boolean
  manifestPath?: string
  baselinesPath?: string
  pruneBaselines?: boolean
  failOnBaselineSurplus?: boolean
  checkAllowlistMeta?: boolean
  unknownCastExemptionMeta?: Record<string, ExemptionGovernanceRecord>
  ratchetExemptionMeta?: Record<string, Record<string, ExemptionGovernanceRecord>>
  today?: string
}

export interface StaticAuditBaselineSurplusEntry {
  readonly metric:
    | 'srcAsUnknownAs'
    | 'srcRecordUnknown'
    | 'srcSilentCatchReturn'
    | 'srcUnfilteredFallbackCatch'
    | 'testAsNever'
    | 'testAsUnknownAs'
    | 'hostDirectFsAllowlist'
    | 'hostRawFsMutatorAllowlist'
    | 'libCjkRatchet'
    | 'hostCjkRatchet'
  readonly file: string
  readonly baseline: number
  readonly actual: number
}

export interface StaticAuditReport {
  scannedFiles: number
  violations: StaticAuditViolation[]
  libCjkCounts: Record<string, number>
  metrics: StaticAuditMetrics
  baselineSurplus: StaticAuditBaselineSurplusEntry[]
}

export interface UnknownCastFinding {
  file: string
  line: number
  fingerprint: string
}

interface BoundarySpec {
  name: string
  requiredProps?: string[]
  dataProps: string[]
  boundaryProps: string[]
  requiredBoundaryProps?: string[]
  requireAllBoundaryProps?: boolean
  viaValueWrapper?: boolean
}

interface SeamState {
  hostDirectFsAllowlist?: Set<string> | undefined
  hostRawFsMutatorAllowlist?: Set<string> | undefined
  usedHostDirectFs: Set<string>
  usedHostRawFsMutators: Set<string>
  frozenHeaderReadAllowlist?: Record<string, number> | undefined
  clientRawSlotRegisterAllowlist?: Record<string, number> | undefined
  clientTopLevelCollectionAllowlist?: Record<string, number> | undefined
}

interface SrcEscapeCounts {
  asUnknownAs: Map<string, number>
  recordUnknown: Map<string, number>
  silentCatchReturn: Map<string, number>
  unfilteredFallbackCatch: Map<string, number>
  silentPromiseCatches: Array<{ file: string; line: number; col: number }>
}

interface ExportRecord {
  node: ts.Node | undefined
  symbol: ts.Symbol | undefined
}

const HERE_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_BASELINES_PATH = join(HERE_DIR, 'static-audit-baselines.json')
const UNKNOWN_CASTS_BASELINE_REL = 'checks/lib/no-unknown-casts-baseline.json'
const PLUGIN_ENTRY_PATHS = [
  'packages/company-pack/src/index.ts',
  'packages/company-pack/src/client/index.ts',
]
const LOADER_ENTRY_FIELDS = new Set(['name', 'inject', 'Config', 'apply'])
const JSDOC_PROTOCOL_EXPORTS = new Set(['Config', 'inject', 'name', 'reusable', 'apply'])
const JSDOC_PROTOCOL_STATICS = new Set(['Config', 'inject', 'name', 'reusable'])
const UNKNOWN_CAST_EXCLUDED_PREFIXES = [
  'vendor/',
  'node_modules/',
  'runtime/',
  '_dist/',
  'packages/company-pack/lib/',
  'notes/archived/',
  '_backlog/_archive/',
]

/** Load non-increasing static-audit fitness baselines (unlisted files default to 0). */
export function loadStaticAuditBaselines(filePath = DEFAULT_BASELINES_PATH): StaticAuditBaselines {
  return JSON.parse(readFileSync(filePath, 'utf8')) as StaticAuditBaselines
}

/**
 * R4 可观测性/静默吞错棘轮上限（只降不升）：
 * 2026-11-30 M4 升级为阻断棘轮；2026-12-03 silentCatch 收零；2026-12-05 silentPromiseCatch 收零；
 * 2026-12-23 unfilteredFallbackCatch 棘轮封顶。
 */
export const R4_RATCHET_CAPS = Object.freeze({
  silentCatch: 0,
  silentCatchReturn: 0,
  silentPromiseCatch: 0,
  // 2026-12-23：新代码带 intentional-fallback 的 catch 须绑定 error 并显式校验错误码谓词（如 isEnoent），防误吞 EACCES/ELOOP。
  // 2026-12-27：退役 failOpenUndefined（全仓 52 处实测 92.3%–96.2% 假阳性；见 2026-12-27 平面 A 审计），
  // 并将 silentCatchReturn 与 unfilteredFallbackCatch 清零封死。
  unfilteredFallbackCatch: 0,
})

const CLIENT_DICT_FILES = new Set([
  'packages/company-pack/src/client/locales.ts',
  'packages/company-pack/src/client/locales.zh.ts',
  'packages/company-pack/src/client/locales.en.ts',
  'packages/company-pack/src/client/contract/cultivation-copy.ts',
  'packages/company-pack/src/client/contract/list-separator.ts',
])

/** Legacy `src/lib/**` files that host non-UI CLI diagnostics/markdown regexes (ratchet: max literal count). */
export const LIB_CJK_RATCHET = new Map<string, number>([
  ['packages/company-pack/src/lib/accounting/budget.ts', 4],
  ['packages/company-pack/src/lib/accounting/ledger.ts', 11],
  ['packages/company-pack/src/lib/accounting/signoff.ts', 4],
  ['packages/company-pack/src/lib/cultivation/cultivation-context.ts', 62],
  ['packages/company-pack/src/lib/cultivation/cultivation-inbox.ts', 1],
  ['packages/company-pack/src/lib/cultivation/cultivation-record.ts', 5],
  // 10（2026-11-24）：BUG-371 统一形状判据的中文错误句。
  ['packages/company-pack/src/lib/deliverables/deliverables-catalog.ts', 10],
  ['packages/company-pack/src/lib/docs/prd-check.ts', 120],
  // 46（2026-11-24）：BUG-338 把诊断句成对化后，模板片段计数 +1；en 对已随 `text` 参数走命令面。
  // 47（2026-11-24）：BUG-370/375 共用 meta 字段 helper 的中文注释。
  // 50（2026-12-04）：BUG-491 `layers` 标量语法/空值校验与 BUG-504/505（zh+en 成对）。
  // 54（2026-12-22）：BUG-939 AC 编号小节一致性 / BUG-942 头锚（zh+en 成对）。
  ['packages/company-pack/src/lib/docs/requirements-check.ts', 54],
  ['packages/company-pack/src/lib/presence/board.ts', 10],
  ['packages/company-pack/src/lib/presence/presence-status.ts', 6],
  ['packages/company-pack/src/lib/presence/presence.ts', 30],
  ['packages/company-pack/src/lib/prompt/host-prompt-text.ts', 23],
  ['packages/company-pack/src/lib/shared/role-copy.ts', 18],
  ['packages/company-pack/src/lib/startup/startup-command-copy.ts', 5],
])

const BOUNDARY_SPECS: BoundarySpec[] = [
  {
    name: 'WorkspaceTextRead',
    dataProps: ['text'],
    boundaryProps: ['eof'],
  },
  {
    name: 'DeliverablesCatalog',
    dataProps: ['entries'],
    boundaryProps: ['skipped'],
  },
  {
    name: 'Bounded',
    requiredProps: ['items', 'capped', 'truncated'],
    dataProps: ['items'],
    boundaryProps: ['capped', 'truncated'],
  },
  {
    name: 'PendingApprovals',
    dataProps: ['items'],
    boundaryProps: ['capped'],
  },
  {
    name: 'MotionLedger',
    dataProps: ['rows'],
    boundaryProps: ['badRows', 'headerOk'],
    // BUG-340：坏行与表头都不能单丢（badRows=静默少报行；headerOk=false=把空表说成 0 场，BUG-311）。
    requiredBoundaryProps: ['badRows', 'headerOk'],
  },
  {
    // BUG-340：跨会话重建结果（BUG-304/305/318/323）过去不在纳管面。
    name: 'PendingAcrossSessions',
    dataProps: ['items'],
    boundaryProps: ['asksCapped', 'failed', 'window'],
    requireAllBoundaryProps: true,
  },
  {
    name: 'HistoryCandidates',
    dataProps: ['ids'],
    boundaryProps: ['capped', 'total'],
    requireAllBoundaryProps: true,
  },
  {
    name: 'ContextSourceResult',
    dataProps: ['value'],
    boundaryProps: ['skipped', 'capped'],
    // 会话路径只产 capped，skipped 仅成品索引路径；只把共同产物 capped 设为必读（盲审 finding 5）。
    requiredBoundaryProps: ['capped'],
  },
  {
    name: 'CultivationPanelData',
    dataProps: ['journalRows', 'records'],
    boundaryProps: ['recordsProblem', 'brokenRecords', 'unexpandedRecords'],
    requireAllBoundaryProps: true,
  },
  {
    // BUG-899：流式/分页历史快照或帧（SessionFollowFrame / TeamStreamFrame 等）读 records/events 必须消费 hasMore。
    name: 'PaginatedHistory',
    requiredProps: ['hasMore'],
    dataProps: ['events', 'records'],
    boundaryProps: ['hasMore'],
  },
]

/**
 * `src/host/**` 的 CJK 基线（BUG-340）：host 命令/日志面向用户时也该随语言，但存量很大。
 * 先按文件棘轮上线（新文件 = 0），确认真实面零误报后再逐文件收紧/阻断。
 */
export const HOST_CJK_RATCHET = new Map<string, number>([
  ['packages/company-pack/src/index.ts', 76], // host 入口（盲审 finding 7：此前完全跳过扫描；76 = 模板片段计数）
  ['packages/company-pack/src/host/commands/blocked-text.ts', 5],
  // 31（2026-11-28）：dim10 新增 `/company-diagnostics [status]` 双语运行态自检摘要（zh+en 成对）。
  // 40（2026-12-16）：新增 Web client 模块图健康行（四态 + 缺失 inject 包点名，zh+en 成对）。
  ['packages/company-pack/src/host/commands/client-diagnostics.ts', 40],
  ['packages/company-pack/src/host/commands/deliverable-path.ts', 7],
  // 13（2026-12-04）：BUG-478 补齐 catalog 写回失败的成对提示（zh+en）。
  // 15（2026-12-09）：BUG-656 账本存法映射成用户话术（应用存储 / 工作区文件，zh+en 各一组）。
  ['packages/company-pack/src/host/commands/deliverables-command.ts', 15],
  // 36（2026-12-04）：BUG-512/513 readFileInsideState unsafe 路径提示成对化（zh+en）。
  // 38（2026-12-22）：BUG-930 deliveryMode 坏标量成对报错（zh+en）。
  ['packages/company-pack/src/host/commands/delivery-command.ts', 38],
  ['packages/company-pack/src/host/commands/prd-command.ts', 14],
  // 45（2026-12-14）：BUG-714 把 present 闸门 deny 回执全部成对化（zh+en，含最终 validation-failed 的标题/细则/页脚），并按盘根+slug 去重/空 drafts 校验新增成对句。
  // 47（2026-12-22）：BUG-930 deliveryMode 坏标量成对报错（zh+en）。
  ['packages/company-pack/src/host/commands/prd-gate.ts', 47],
  // 14（2026-12-27）：收紧盈余（原 15，BUG-715 verdict 工具回执随公司语言）。
  ['packages/company-pack/src/host/commands/verdict-hash-tool.ts', 14],
  // 53（2026-12-04）：BUG-512 unsafe 路径/层报错提示成对化（zh+en）。
  // 59（2026-12-22）：BUG-930 deliveryMode/productType 坏标量成对报错（zh+en）。
  ['packages/company-pack/src/host/commands/req-command.ts', 59],
  // 33（2026-12-04）：BUG-513 startup.json symlink/非普通文件拒信报错（zh+en）。
  ['packages/company-pack/src/host/commands/settings-command.ts', 33],
  ['packages/company-pack/src/host/commands/signoff-tool.ts', 3],
  ['packages/company-pack/src/host/cultivation/cultivation-context-read.ts', 20],
  ['packages/company-pack/src/host/cultivation/cultivation-storage.ts', 8],
  // 214（2026-11-24）：BUG-351 采纳前自检新增一条成对错误句（zh+en）。
  // 218（2026-12-09）：BUG-647 写入失败 errno 归一 + BUG-648 撤回失败原因归一，各补一条成对提示（zh+en）。
  // 222（2026-12-22）：BUG-935 corrupt verificationHistory 成对报错（zh+en）。
  ['packages/company-pack/src/host/cultivation/cultivation.ts', 216],
  ['packages/company-pack/src/host/cultivation/cultivation-errors.ts', 6],
  // 4（2026-12-09）：BUG-647/648/650 的写入失败归一（errno 码 + 建议）下沉到 host/fs 共享（zh+en 成对）。
  ['packages/company-pack/src/host/fs/write-failure.ts', 4],
  // 2026-12-19：Part 2（2B-1..2B-4）多节点人侧命令成对回执统一集中（zh+en，en 零中文单测强守）。
  ['packages/company-pack/src/host/company-node/collaboration-copy.ts', 60],
  ['packages/company-pack/src/host/cultivation/revoke-journal.ts', 9],
  ['packages/company-pack/src/host/delegation/subagent-retry.ts', 11],
  // 6（2026-12-04）：BUG-512/513 `readFileInsideState` unsafe/unreadable 诊断（zh+en 成对）。
  ['packages/company-pack/src/host/fs/safe-file.ts', 6],
  ['packages/company-pack/src/host/language/company-language.ts', 7],
  ['packages/company-pack/src/host/ledger/catalog-state.ts', 8],
  ['packages/company-pack/src/host/ledger/catalog.ts', 28],
  // 7（2026-11-24）：BUG-377 missing 账本沿用快照的告警句。
  ['packages/company-pack/src/host/ledger/governance-export.ts', 7],
  ['packages/company-pack/src/host/ledger/presented-domain.ts', 18],
  // 5（2026-12-28）：H2 移除旧 workspace 文件账本 7 个导出后收紧（原 22）。
  ['packages/company-pack/src/host/ledger/presented-ledger.ts', 5],
  ['packages/company-pack/src/host/prompt/contracts.ts', 1],
  ['packages/company-pack/src/host/prompt/delegation-contracts.ts', 1],
  ['packages/company-pack/src/host/prompt/handbook.ts', 7],
  ['packages/company-pack/src/host/run-bundle/bootstrap.ts', 62],
  ['packages/company-pack/src/host/run-bundle/bundle-manifest.ts', 24],
  ['packages/company-pack/src/host/run-bundle/company-root.ts', 42],
  ['packages/company-pack/src/host/run-bundle/config.ts', 4],
  ['packages/company-pack/src/host/run-bundle/lease.ts', 12],
  ['packages/company-pack/src/host/run-bundle/runtime-guard.ts', 36],
  ['packages/company-pack/src/host/run-bundle/write-gate.ts', 1],
  ['packages/company-pack/src/host/startup/startup-prompt.ts', 2],
  ['packages/company-pack/src/host/startup/startup-watch.ts', 4],
  ['packages/company-pack/src/host/workspace/workspace-resolution.ts', 2],
])

const CJK_RE = /[\u3400-\u9fff\u3001-\u303f\uff00-\uffef]/u
const CHINESE_JOINER_RE = /^[、；]$/

const toPosix = (p: string): string => p.replace(/\\/g, '/')

function lineOf(sf: ts.SourceFile, node: ts.Node): { line: number; col: number } {
  const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
  return { line: line + 1, col: character + 1 }
}

// 只读第三方/标准库 .d.ts 的进程级 SourceFile 缓存（BUG-406）：
// createVirtualProgram 与双 tsconfig 的 loadTsProgram 共享 lib.*.d.ts / node_modules/**/*.d.ts AST，
// 避免每条单测与双面扫描重复解析数十万行标准库声明；项目自身源码仍每次实时读取。
const READONLY_LIB_SF_CACHE = new Map<string, ts.SourceFile>()
const isReadonlyLibDecl = (fileName: string): boolean => fileName.endsWith('.d.ts') && toPosix(fileName).includes('/node_modules/')

function cachedLibSourceFile(
  defaultHost: ts.CompilerHost,
  fileName: string,
  lang: ts.ScriptTarget | ts.CreateSourceFileOptions,
  onError?: (message: string) => void,
  shouldCreate?: boolean,
): ts.SourceFile | undefined {
  if (!isReadonlyLibDecl(fileName)) return defaultHost.getSourceFile(fileName, lang, onError, shouldCreate)
  // TS 5.x/6.x 传给 host.getSourceFile 的第二参为 CreateSourceFileOptions 对象（也可能为 ScriptTarget 数字）；
  // JSON.stringify 跳过函数字段并精确序列化全部标量维度，避免 String(lang) 恒为 "[object Object]"（盲审 B3）。
  const key = `${JSON.stringify(lang)}:${resolve(fileName)}`
  const cached = READONLY_LIB_SF_CACHE.get(key)
  if (cached !== undefined) return cached
  const sf = defaultHost.getSourceFile(fileName, lang, onError, shouldCreate)
  if (sf !== undefined) READONLY_LIB_SF_CACHE.set(key, sf)
  return sf
}

/** Parse tsconfig and throw loudly on errors so broken configs cannot silently pass empty audits. */
export function loadTsProgram(tsconfigPath: string): ts.Program {
  const absConfig = resolve(tsconfigPath)
  const raw = ts.readConfigFile(absConfig, path => readFileSync(path, 'utf8'))
  if (raw.error) {
    throw new Error(`tsconfig read failed (${absConfig}): ${ts.flattenDiagnosticMessageText(raw.error.messageText, '\n')}`)
  }
  const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, resolve(absConfig, '..'))
  if (parsed.errors.length > 0) {
    const msg = parsed.errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, '\n')).join('; ')
    throw new Error(`tsconfig parse failed (${absConfig}): ${msg}`)
  }
  const options: ts.CompilerOptions = { ...parsed.options, noEmit: true, skipLibCheck: true, skipDefaultLibCheck: true }
  const defaultHost = ts.createCompilerHost(options)
  const host: ts.CompilerHost = {
    ...defaultHost,
    getSourceFile: (fileName, lang, onError, shouldCreate) =>
      cachedLibSourceFile(defaultHost, fileName, lang, onError, shouldCreate),
  }
  return ts.createProgram({
    rootNames: parsed.fileNames,
    options,
    host,
  })
}

/** Create an in-memory TypeScript program for negative-control testing without touching repo files. */
export function createVirtualProgram(
  filesMap: Readonly<Record<string, string>>,
  compilerOptions: ts.CompilerOptions = {},
): ts.Program {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    skipLibCheck: true,
    skipDefaultLibCheck: true,
    ...compilerOptions,
  }
  const defaultHost = ts.createCompilerHost(options)
  const normFiles = new Map<string, string>()
  for (const [k, v] of Object.entries(filesMap)) normFiles.set(resolve(k), v)
  const host: ts.CompilerHost = {
    ...defaultHost,
    fileExists: fileName => normFiles.has(resolve(fileName)) || defaultHost.fileExists(fileName),
    readFile: fileName => normFiles.get(resolve(fileName)) ?? defaultHost.readFile(fileName),
    getSourceFile: (fileName, lang, onError, shouldCreate) => {
      const text = normFiles.get(resolve(fileName))
      if (text !== undefined) return ts.createSourceFile(fileName, text, lang, true)
      return cachedLibSourceFile(defaultHost, fileName, lang, onError, shouldCreate)
    },
  }
  return ts.createProgram([...normFiles.keys()], options, host)
}

function unwrapPromiseType(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  return checker.getAwaitedType(type) ?? type
}

function hasBoundaryPropsOf(member: ts.Type, spec: BoundarySpec): boolean {
  return spec.requireAllBoundaryProps === true
    ? spec.boundaryProps.every(p => member.getProperty(p) !== undefined)
    : spec.boundaryProps.some(p => member.getProperty(p) !== undefined)
}

function matchBoundarySpec(checker: ts.TypeChecker, type: ts.Type, locNode: ts.Node): BoundarySpec | null {
  const target = unwrapPromiseType(checker, type)
  // Direct or nullable union of named boundary interface (e.g. DeliverablesCatalog | null)
  const members = target.isUnion() ? target.types : [target]
  for (const member of members) {
    if (member.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) continue
    for (const spec of BOUNDARY_SPECS) {
      const hasRequired = (spec.requiredProps ?? []).every(p => member.getProperty(p) !== undefined)
      const hasData = spec.dataProps.some(p => member.getProperty(p) !== undefined)
      // 盲审 finding 2：匹配口径必须与判据一致，否则「只带部分边界」的无关类型会被永久误报。
      const hasBoundary = hasBoundaryPropsOf(member, spec)
        && (spec.requiredBoundaryProps ?? []).every(p => member.getProperty(p) !== undefined)
      if (hasRequired && hasData && hasBoundary) return { ...spec, viaValueWrapper: false }
    }
    // Check workspaceFiles.read / session.page style wrappers:
    // `{ ok: true; value: { text: string; eof?: boolean } }` or `{ ok: true; value: { records/events, hasMore } }`
    const okProp = member.getProperty('ok')
    const valProp = member.getProperty('value')
    if (okProp !== undefined && valProp !== undefined) {
      const loc = valProp.valueDeclaration ?? member.symbol.valueDeclaration ?? locNode
      const valType = checker.getTypeOfSymbolAtLocation(valProp, loc)
      if (valType.getProperty('text') !== undefined && valType.getProperty('eof') !== undefined) {
        return { name: 'WorkspaceReadResult', dataProps: ['text'], boundaryProps: ['eof'], viaValueWrapper: true }
      }
      if (
        valType.getProperty('hasMore') !== undefined
        && (valType.getProperty('events') !== undefined || valType.getProperty('records') !== undefined)
      ) {
        return {
          name: 'PaginatedHistory',
          requiredProps: ['hasMore'],
          dataProps: ['events', 'records'],
          boundaryProps: ['hasMore'],
          viaValueWrapper: true,
        }
      }
    }
  }
  return null
}

function parentOf(node: { readonly parent?: ts.Node }): ts.Node | undefined {
  return node.parent
}

function findEnclosingScope(node: ts.Node): ts.Node {
  let cur = parentOf(node)
  while (cur !== undefined) {
    if (
      ts.isBlock(cur)
      || ts.isArrowFunction(cur)
      || ts.isFunctionDeclaration(cur)
      || ts.isFunctionExpression(cur)
      || ts.isMethodDeclaration(cur)
      || ts.isSourceFile(cur)
    ) {
      return cur
    }
    cur = parentOf(cur)
  }
  return node.getSourceFile()
}

function isDiagnosticSinkCall(callExpr: ts.CallExpression, argNode: ts.Node): boolean {
  if (!callExpr.arguments.includes(argNode as ts.Expression)) return false
  const callee = callExpr.expression
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    const owner = callee.expression.text
    if (owner === 'console' || owner === 'JSON') return true
  }
  return false
}

function isPassedOrReturnedWhole(idNode: ts.Node): boolean {
  const p = idNode.parent
  if (ts.isReturnStatement(p) && p.expression === idNode) return true
  if (ts.isArrowFunction(p) && p.body === idNode) return true
  if (ts.isCallExpression(p) && p.arguments.includes(idNode as ts.Expression)) return !isDiagnosticSinkCall(p, idNode)
  if (ts.isSpreadAssignment(p) && p.expression === idNode) return true
  if (ts.isShorthandPropertyAssignment(p) && p.name === idNode) return true
  if (ts.isPropertyAssignment(p) && p.initializer === idNode) return true
  if (ts.isJsxExpression(p) && p.expression === idNode) return true
  if (ts.isArrayLiteralExpression(p) && p.elements.includes(idNode as ts.Expression)) return true
  if (ts.isConditionalExpression(p) && (p.whenTrue === idNode || p.whenFalse === idNode)) return true
  return false
}

function collectObjectBindingProps(
  bindingPattern: ts.BindingName,
  acc: Set<string> = new Set(),
  valueBindings: ts.Identifier[] = [],
): Set<string> {
  if (!ts.isObjectBindingPattern(bindingPattern)) return acc
  for (const el of bindingPattern.elements) {
    const propName = el.propertyName && ts.isIdentifier(el.propertyName)
      ? el.propertyName.text
      : (ts.isIdentifier(el.name) ? el.name.text : null)
    if (propName) acc.add(propName)
    if (ts.isObjectBindingPattern(el.name)) {
      collectObjectBindingProps(el.name, acc, valueBindings)
    } else if (propName === 'value' && ts.isIdentifier(el.name)) {
      valueBindings.push(el.name)
    }
  }
  return acc
}

function scanSymbolProps(
  checker: ts.TypeChecker,
  scope: ts.Node,
  symNodes: ts.Node[],
  spec: BoundarySpec,
  accessedProps: Set<string>,
): boolean {
  let forwarded = false
  const symbols = new Set(symNodes.map(n => checker.getSymbolAtLocation(n)).filter((s): s is ts.Symbol => s !== undefined))
  if (symbols.size === 0) return true

  function scanUsage(node: ts.Node): void {
    if (symNodes.includes(node)) {
      ts.forEachChild(node, scanUsage)
      return
    }
    const sym = ts.isIdentifier(node) ? checker.getSymbolAtLocation(node) : undefined
    if (sym !== undefined && symbols.has(sym)) {
      const p = node.parent
      if (ts.isPropertyAccessExpression(p) && p.expression === node) {
        const propName = p.name.text
        accessedProps.add(propName)
        if (spec.viaValueWrapper && propName === 'value') {
          if (ts.isPropertyAccessExpression(p.parent) && p.parent.expression === p) {
            accessedProps.add(p.parent.name.text)
          } else if (ts.isVariableDeclaration(p.parent) && ts.isObjectBindingPattern(p.parent.name)) {
            collectObjectBindingProps(p.parent.name, accessedProps)
          } else if (isPassedOrReturnedWhole(p)) {
            forwarded = true
          }
        }
      } else if (ts.isVariableDeclaration(p) && ts.isObjectBindingPattern(p.name)) {
        const nestedValues: ts.Identifier[] = []
        collectObjectBindingProps(p.name, accessedProps, nestedValues)
        for (const nv of nestedValues) symNodes.push(nv)
        for (const nv of nestedValues) {
          const s = checker.getSymbolAtLocation(nv)
          if (s) symbols.add(s)
        }
      } else if (isPassedOrReturnedWhole(node)) {
        forwarded = true
      }
    }
    ts.forEachChild(node, scanUsage)
  }
  ts.forEachChild(scope, scanUsage)
  return forwarded
}

function findEnclosingArrow(node: ts.Node): ts.ArrowFunction | ts.FunctionDeclaration | ts.FunctionExpression | null {
  let cur = parentOf(node)
  while (cur !== undefined) {
    if (ts.isArrowFunction(cur) || ts.isFunctionDeclaration(cur) || ts.isFunctionExpression(cur)) return cur
    cur = parentOf(cur)
  }
  return null
}

function unwrapBoundaryWrapper(callExpr: ts.CallExpression): ts.Expression {
  let valueExpr: ts.Expression = callExpr
  while (valueExpr.parent as ts.Node | undefined) {
    const p = valueExpr.parent
    if (
      ts.isAwaitExpression(p)
      || ts.isParenthesizedExpression(p)
      || ts.isNonNullExpression(p)
      || ts.isAsExpression(p)
      || ts.isSatisfiesExpression(p)
    ) {
      valueExpr = p
      continue
    }
    if (ts.isConditionalExpression(p) && (p.whenTrue === valueExpr || p.whenFalse === valueExpr)) {
      valueExpr = p
      continue
    }
    if (
      ts.isBinaryExpression(p)
      && (p.operatorToken.kind === ts.SyntaxKind.BarBarToken || p.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
      // BUG-340：`call() ?? fallback` 的左枝同样是「消费边界结果」，过去只解右枝。
      && (p.right === valueExpr || p.left === valueExpr)
    ) {
      valueExpr = p
      continue
    }
    if (
      ts.isArrowFunction(p)
      && p.body === valueExpr
      && ts.isCallExpression(p.parent)
      && ts.isIdentifier(p.parent.expression)
      && p.parent.expression.text === 'useMemo'
    ) {
      valueExpr = p.parent
      continue
    }
    if (ts.isReturnStatement(p) && p.expression === valueExpr) {
      const fn = findEnclosingArrow(p)
      if (
        fn
        && ts.isArrowFunction(fn)
        && ts.isCallExpression(fn.parent)
        && ts.isIdentifier(fn.parent.expression)
        && fn.parent.expression.text === 'useMemo'
      ) {
        valueExpr = fn.parent
        continue
      }
    }
    break
  }
  return valueExpr
}

/** R1: Inspect a variable/expression receiving a boundary-bearing call result. */
function checkCallBoundaryUse(
  checker: ts.TypeChecker,
  sf: ts.SourceFile,
  relFile: string,
  callExpr: ts.CallExpression,
  spec: BoundarySpec,
  violations: StaticAuditViolation[],
): void {
  // BUG-340：`const [a] = await Promise.all([readA(), readB()])` 的位置绑定也要追踪。
  let tracked: ts.CallExpression = callExpr
  let promiseAllIndex = -1
  const container = callExpr.parent
  if (ts.isArrayLiteralExpression(container) && container.elements.includes(callExpr)) {
    // `Promise.all([...])`：数组字面量的 parent 就是 all(...) 调用，callee 在它上面。
    const allCall = container.parent
    if (ts.isCallExpression(allCall) && allCall.arguments.includes(container)) {
      const callee = allCall.expression
      if (
        ts.isPropertyAccessExpression(callee)
        && callee.name.text === 'all'
        && ts.isIdentifier(callee.expression)
        && callee.expression.text === 'Promise'
      ) {
        const index = container.elements.indexOf(callExpr)
        // 盲审 finding 4：前面有 spread 时源码下标 ≠ 运行时下标，按位置追踪会误判。
        if (container.elements.slice(0, index).some(element => ts.isSpreadElement(element))) {
          promiseAllIndex = -2
          tracked = allCall
        } else {
          promiseAllIndex = index
          tracked = allCall
        }
      }
    }
  }
  if (promiseAllIndex === -2) return
  const valueExpr = unwrapBoundaryWrapper(tracked)
  const parent = valueExpr.parent
  // Case 1: Inline property access: `(parseCatalog(x))?.entries`
  if (ts.isPropertyAccessExpression(parent) && parent.expression === valueExpr) {
    const prop = parent.name.text
    if (spec.dataProps.includes(prop) || (spec.viaValueWrapper && prop === 'value')) {
      const { line, col } = lineOf(sf, callExpr)
      violations.push({
        rule: 'R1:must-use-boundary',
        file: relFile,
        line,
        col,
        message: `${spec.name} reads '.${prop}' inline without checking ${spec.boundaryProps.join('/')}`,
      })
    }
    return
  }

  // Case 2: Bound to variable or destructured
  let varDeclName: ts.BindingName | ts.Expression | null = null
  if (ts.isVariableDeclaration(parent) && parent.initializer === valueExpr) {
    varDeclName = parent.name
  } else if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && parent.right === valueExpr) {
    varDeclName = parent.left
  }
  if (varDeclName === null) return

  const scope = findEnclosingScope(valueExpr)
  const accessedProps = new Set<string>()

  // Case 2a: Direct destructuring `const { entries } = parseCatalog(x)` or `const { value } = await remoteRead()`
  if (ts.isObjectBindingPattern(varDeclName)) {
    const valueBindings: ts.Identifier[] = []
    collectObjectBindingProps(varDeclName, accessedProps, valueBindings)
    const forwarded = valueBindings.length > 0 && spec.viaValueWrapper
      ? scanSymbolProps(checker, scope, valueBindings, spec, accessedProps)
      : false
    if (!forwarded) reportMissingBoundaryProps(spec, accessedProps, sf, relFile, callExpr, ' destructures data without ', violations)
    return
  }

  // Case 2b: Array destructuring from Promise.all — track the element at the same position.
  if (ts.isArrayBindingPattern(varDeclName) && promiseAllIndex >= 0) {
    const element = varDeclName.elements[promiseAllIndex]
    if (element === undefined || ts.isOmittedExpression(element)) return
    // 盲审 finding 3：`const [{ rows }] = await Promise.all([...])` 也要按对象解构判。
    if (ts.isObjectBindingPattern(element.name)) {
      collectObjectBindingProps(element.name, accessedProps)
      reportMissingBoundaryProps(spec, accessedProps, sf, relFile, callExpr, ' destructures data from Promise.all without ', violations)
      return
    }
    if (!ts.isIdentifier(element.name)) return
    const forwardedArray = scanSymbolProps(checker, scope, [element.name], spec, accessedProps)
    if (!forwardedArray) reportMissingBoundaryProps(spec, accessedProps, sf, relFile, callExpr, ' destructures data from Promise.all without ', violations)
    return
  }

  if (!ts.isIdentifier(varDeclName)) return
  const forwarded = scanSymbolProps(checker, scope, [varDeclName], spec, accessedProps)
  if (!forwarded) {
    reportMissingBoundaryProps(
      spec,
      accessedProps,
      sf,
      relFile,
      callExpr,
      ` reads data (${spec.dataProps.filter(p => accessedProps.has(p)).join(', ')}) without reading `,
      violations,
    )
  }
}

function reportMissingBoundaryProps(
  spec: BoundarySpec,
  accessedProps: ReadonlySet<string>,
  sf: ts.SourceFile,
  relFile: string,
  anchorNode: ts.Node,
  detailConnector: string,
  violations: StaticAuditViolation[],
): void {
  const readsData = spec.dataProps.some(p => accessedProps.has(p))
  const readsBoundary = (spec.requireAllBoundaryProps === true
    ? spec.boundaryProps.every(p => accessedProps.has(p))
    : spec.boundaryProps.some(p => accessedProps.has(p)))
    && (spec.requiredBoundaryProps ?? []).every(p => accessedProps.has(p))
  if (readsData && !readsBoundary) {
    const { line, col } = lineOf(sf, anchorNode)
    violations.push({
      rule: 'R1:must-use-boundary',
      file: relFile,
      line,
      col,
      message: `${spec.name}${detailConnector}${spec.boundaryProps.join('/')}`,
    })
  }
}

/** R1: Inspect `for` / `for await` loop variable receiving a boundary-bearing frame/item (e.g. `SessionFollowFrame`). */
function checkForOfBoundaryUse(
  checker: ts.TypeChecker,
  sf: ts.SourceFile,
  relFile: string,
  stmt: ts.ForOfStatement,
  seenR1: Set<string>,
  violations: StaticAuditViolation[],
): void {
  let targetName: ts.BindingName | ts.Identifier
  let anchorNode: ts.Node
  if (ts.isVariableDeclarationList(stmt.initializer)) {
    const decl = stmt.initializer.declarations[0]
    if (decl === undefined) return
    targetName = decl.name
    anchorNode = decl
  } else if (ts.isIdentifier(stmt.initializer)) {
    targetName = stmt.initializer
    anchorNode = stmt.initializer
  } else {
    return
  }
  const sigKey = `forof:${relFile}:${String(anchorNode.getStart(sf))}:${String(anchorNode.getEnd())}`
  if (seenR1.has(sigKey)) return
  const elemType = checker.getTypeAtLocation(targetName)
  const spec = matchBoundarySpec(checker, elemType, anchorNode)
  if (spec === null) return
  seenR1.add(sigKey)
  const accessedProps = new Set<string>()
  if (ts.isObjectBindingPattern(targetName)) {
    const valueBindings: ts.Identifier[] = []
    collectObjectBindingProps(targetName, accessedProps, valueBindings)
    const forwarded = valueBindings.length > 0 && spec.viaValueWrapper
      ? scanSymbolProps(checker, stmt.statement, valueBindings, spec, accessedProps)
      : false
    if (!forwarded) {
      reportMissingBoundaryProps(spec, accessedProps, sf, relFile, anchorNode, ' destructures loop item without ', violations)
    }
    return
  }
  const forwarded = scanSymbolProps(checker, stmt.statement, [targetName], spec, accessedProps)
  if (!forwarded) {
    reportMissingBoundaryProps(
      spec,
      accessedProps,
      sf,
      relFile,
      anchorNode,
      ` reads loop item data (${spec.dataProps.filter(p => accessedProps.has(p)).join(', ')}) without reading `,
      violations,
    )
  }
}

function isInTypeContext(node: ts.Node): boolean {
  let cur = parentOf(node)
  while (cur !== undefined) {
    if (ts.isTypeNode(cur) || ts.isImportDeclaration(cur) || ts.isExportDeclaration(cur)) return true
    if (ts.isExpression(cur) || ts.isStatement(cur) || ts.isJsxElement(cur) || ts.isJsxSelfClosingElement(cur)) return false
    cur = parentOf(cur)
  }
  return false
}

function checkCjkInFile(
  sf: ts.SourceFile,
  relFile: string,
  violations: StaticAuditViolation[],
  libCounts: Map<string, number>,
): void {
  const isClient = relFile.startsWith('packages/company-pack/src/client/')
  const isLib = relFile.startsWith('packages/company-pack/src/lib/')
  const isHost = relFile.startsWith('packages/company-pack/src/host/') || relFile === 'packages/company-pack/src/index.ts'
  if (!isClient && !isLib && !isHost) return
  const isClientDict = CLIENT_DICT_FILES.has(relFile)

  let cjkCount = 0

  function visit(node: ts.Node): void {
    // Skip RegExp literals and import/export paths and pure TypeScript type literals
    if (ts.isRegularExpressionLiteral(node)) return

    if (
      (
        ts.isStringLiteral(node)
        || ts.isNoSubstitutionTemplateLiteral(node)
        || ts.isTemplateHead(node)
        || ts.isTemplateMiddle(node)
        || ts.isTemplateTail(node)
      )
      && !isInTypeContext(node)
    ) {
      const text = node.text
      if (
        isClient
        && !isClientDict
        && CHINESE_JOINER_RE.test(text)
        && ts.isCallExpression(node.parent)
        && ts.isPropertyAccessExpression(node.parent.expression)
        && node.parent.expression.name.text === 'join'
      ) {
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R2:no-literal-cjk-or-punct',
          file: relFile,
          line,
          col,
          message: `Hardcoded Chinese join separator .join(${JSON.stringify(text)}) — use listSeparator(t) / clauseSeparator(t)`,
        })
      } else if (CJK_RE.test(text)) {
        cjkCount += 1
        if (isClient && !isClientDict) {
          const { line, col } = lineOf(sf, node)
          violations.push({
            rule: 'R2:no-literal-cjk-or-punct',
            file: relFile,
            line,
            col,
            message: `Hardcoded CJK string in src/client: ${JSON.stringify(text.slice(0, 40))}`,
          })
        }
      }
    } else if (ts.isJsxText(node)) {
      const trimmed = node.getText(sf).trim()
      if (trimmed !== '' && CJK_RE.test(trimmed)) {
        cjkCount += 1
        if (isClient && !isClientDict) {
          const { line, col } = lineOf(sf, node)
          violations.push({
            rule: 'R2:no-literal-cjk-or-punct',
            file: relFile,
            line,
            col,
            message: `Hardcoded CJK JSX text in src/client: ${JSON.stringify(trimmed.slice(0, 40))}`,
          })
        }
      }
    }

    ts.forEachChild(node, visit)
  }
  ts.forEachChild(sf, visit)

  if (isLib || isHost) {
    libCounts.set(relFile, cjkCount)
    const allowed = isHost ? (HOST_CJK_RATCHET.get(relFile) ?? 0) : (LIB_CJK_RATCHET.get(relFile) ?? 0)
    if (cjkCount > allowed) {
      violations.push({
        rule: 'R2:no-literal-cjk-or-punct',
        file: relFile,
        line: 1,
        col: 1,
        message: `${isHost ? 'src/host' : 'src/lib'} CJK count ${cjkCount} exceeds ratchet ${allowed} — render user-visible text in client locales`,
      })
    }
  }
}

function containsNeverType(typeNode: ts.TypeNode): boolean {
  if (typeNode.kind === ts.SyntaxKind.NeverKeyword) return true
  if (ts.isParenthesizedTypeNode(typeNode)) return containsNeverType(typeNode.type)
  if (ts.isIntersectionTypeNode(typeNode)) return typeNode.types.some(containsNeverType)
  return false
}

function isJsonParseCall(expr: ts.Expression): boolean {
  let inner = expr
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression
  if (!ts.isCallExpression(inner)) return false
  const callee = inner.expression
  return (
    ts.isPropertyAccessExpression(callee)
    && ts.isIdentifier(callee.expression)
    && callee.expression.text === 'JSON'
    && callee.name.text === 'parse'
  )
}

function isUnknownTypeNode(typeNode: ts.TypeNode): boolean {
  let current = typeNode
  while (ts.isParenthesizedTypeNode(current)) current = current.type
  return current.kind === ts.SyntaxKind.UnknownKeyword
}

function isAsUnknownAsExpr(node: ts.Node): boolean {
  if (!ts.isAsExpression(node) && !ts.isTypeAssertionExpression(node)) return false
  let inner = node.expression
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression
  return (ts.isAsExpression(inner) || ts.isTypeAssertionExpression(inner))
    && inner.type.kind === ts.SyntaxKind.UnknownKeyword
}

function isRecordUnknownType(node: ts.Node): boolean {
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === 'Record') {
    const args = node.typeArguments
    return args !== undefined
      && args.length === 2
      && args[0]?.kind === ts.SyntaxKind.StringKeyword
      && args[1]?.kind === ts.SyntaxKind.UnknownKeyword
  }
  if (
    (ts.isTypeLiteralNode(node) || (ts.isInterfaceDeclaration(node) && (node.heritageClauses?.length ?? 0) === 0))
    && node.members.length === 1
  ) {
    const member = node.members[0]
    if (member !== undefined && ts.isIndexSignatureDeclaration(member) && member.parameters.length === 1) {
      const param = member.parameters[0]
      return param?.type?.kind === ts.SyntaxKind.StringKeyword
        && member.type.kind === ts.SyntaxKind.UnknownKeyword
    }
  }
  return false
}

function isTrivialFallbackReturnExpr(expr: ts.Expression | undefined): boolean {
  if (expr === undefined) return true
  let cur = expr
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression
  if (cur.kind === ts.SyntaxKind.NullKeyword || cur.kind === ts.SyntaxKind.FalseKeyword) return true
  if (ts.isIdentifier(cur) && cur.text === 'undefined') return true
  if (ts.isVoidExpression(cur)) return true
  if (ts.isStringLiteralLike(cur) && cur.text === '') return true
  if (ts.isNumericLiteral(cur) && Number(cur.text) === 0) return true
  return false
}

function isTrivialNoopCatchStmt(stmt: ts.Statement | undefined): boolean {
  if (stmt === undefined || !ts.isExpressionStatement(stmt)) return false
  let cur: ts.Expression = stmt.expression
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression
  let wasVoid = false
  if (ts.isVoidExpression(cur)) {
    wasVoid = true
    cur = cur.expression
    while (ts.isParenthesizedExpression(cur)) cur = cur.expression
  }
  return ts.isLiteralExpression(cur)
    || (ts.isIdentifier(cur) && (wasVoid || cur.text === 'undefined'))
    || cur.kind === ts.SyntaxKind.NullKeyword
    || cur.kind === ts.SyntaxKind.TrueKeyword
    || cur.kind === ts.SyntaxKind.FalseKeyword
}

function collectBindingNames(binding: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(binding)) {
    out.add(binding.text)
    return
  }
  for (const el of binding.elements) {
    if (ts.isBindingElement(el)) collectBindingNames(el.name, out)
  }
}

function isIdentifierReference(node: ts.Identifier): boolean {
  const parent = node.parent
  if (ts.isTypeReferenceNode(parent) && parent.typeName === node) return false
  return ts.isShorthandPropertyAssignment(parent) || Reflect.get(parent, 'name') !== node
}

function hasIntentionalFallbackComment(sf: ts.SourceFile, fullText: string, node: ts.Node): boolean {
  const start = node.getStart(sf)
  const end = node.getEnd()
  return collectCommentRanges(sf, fullText).some(
    range => range.pos >= start && range.end <= end
      && fullText.slice(range.pos, range.end).includes('intentional-fallback:'),
  )
}

function bindingDeclaresName(binding: ts.BindingName, name: string): boolean {
  const names = new Set<string>()
  collectBindingNames(binding, names)
  return names.has(name)
}

function blockDirectlyDeclaresName(block: ts.Block, name: string): boolean {
  for (const stmt of block.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (bindingDeclaresName(decl.name, name)) return true
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name?.text === name) {
      return true
    }
  }
  return false
}

function isDiscardedBindingReference(node: ts.Identifier): boolean {
  let expr: ts.Node = node
  while (
    ts.isParenthesizedExpression(expr.parent)
    || ts.isAsExpression(expr.parent)
    || ts.isNonNullExpression(expr.parent)
    || ts.isSatisfiesExpression(expr.parent)
  ) {
    expr = expr.parent
  }
  const parent = expr.parent
  if (ts.isVoidExpression(parent) && parent.expression === expr) {
    return true
  }
  if (ts.isExpressionStatement(parent) && parent.expression === expr) {
    return true
  }
  if (
    ts.isVariableDeclaration(parent)
    && parent.initializer === expr
    && ts.isIdentifier(parent.name)
  ) {
    const aliasName = parent.name.text
    let scopeBlock: ts.Node = parent.parent
    while (!ts.isBlock(scopeBlock) && !ts.isSourceFile(scopeBlock)) {
      scopeBlock = scopeBlock.parent
    }
    const state = { aliasUsed: false }
    const scanAlias = (cur: ts.Node): void => {
      if (state.aliasUsed) return
      if (ts.isFunctionLike(cur) && cur.parameters.some(p => bindingDeclaresName(p.name, aliasName))) {
        return
      }
      if (ts.isCatchClause(cur) && cur.variableDeclaration !== undefined
        && bindingDeclaresName(cur.variableDeclaration.name, aliasName)) {
        return
      }
      if (ts.isBlock(cur) && cur !== scopeBlock && blockDirectlyDeclaresName(cur, aliasName)) {
        return
      }
      if (cur !== parent.name && ts.isIdentifier(cur) && cur.text === aliasName && isIdentifierReference(cur)) {
        if (!isDiscardedBindingReference(cur)) state.aliasUsed = true
        return
      }
      ts.forEachChild(cur, scanAlias)
    }
    ts.forEachChild(scopeBlock, scanAlias)
    return !state.aliasUsed
  }
  return false
}

function bindingReferencedInNode(binding: ts.BindingName, rootNode: ts.Node): boolean {
  const names = new Set<string>()
  collectBindingNames(binding, names)
  if (names.size === 0) return false
  let used = false
  const walk = (node: ts.Node): void => {
    if (used) return
    if (
      ts.isIdentifier(node)
      && names.has(node.text)
      && isIdentifierReference(node)
      && !isDiscardedBindingReference(node)
    ) {
      used = true
      return
    }
    ts.forEachChild(node, walk)
  }
  ts.forEachChild(rootNode, walk)
  return used
}

function catchBindingReferencedInBlock(decl: ts.VariableDeclaration, block: ts.Block): boolean {
  return bindingReferencedInNode(decl.name, block)
}

function isSilentEmptyFallbackExpr(expr: ts.Expression): boolean {
  let cur = expr
  while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur)) {
    cur = cur.expression
  }
  return isTrivialFallbackReturnExpr(cur)
    || (ts.isArrayLiteralExpression(cur) && cur.elements.length === 0)
    || (ts.isObjectLiteralExpression(cur) && cur.properties.length === 0)
}

type PromiseCatchOutcome = 'none' | 'silent' | 'unfiltered-fallback'

function classifyPromiseCatchCall(node: ts.Node, sf: ts.SourceFile, fullText: string): PromiseCatchOutcome {
  if (!ts.isCallExpression(node)) return 'none'
  const callee = node.expression
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'catch') return 'none'
  const handler = node.arguments[0]
  if (handler === undefined || (!ts.isArrowFunction(handler) && !ts.isFunctionExpression(handler))) return 'none'
  const hasIntentionalComment = hasIntentionalFallbackComment(sf, fullText, handler)
  const firstParam = handler.parameters[0]
  const isSilentBody = (): boolean => {
    if (ts.isBlock(handler.body)) {
      const stmts = handler.body.statements
      if (stmts.length === 0) return true
      const only = stmts[0]
      return stmts.length === 1 && only !== undefined && ts.isReturnStatement(only)
        && (only.expression === undefined || isSilentEmptyFallbackExpr(only.expression))
    }
    return isSilentEmptyFallbackExpr(handler.body)
  }
  if (hasIntentionalComment) {
    if (firstParam === undefined || !bindingReferencedInNode(firstParam.name, handler.body)) {
      return 'unfiltered-fallback'
    }
    return 'none'
  }
  if (firstParam === undefined || !bindingReferencedInNode(firstParam.name, handler.body)) {
    return isSilentBody() ? 'silent' : 'unfiltered-fallback'
  }
  return isSilentBody() ? 'silent' : 'none'
}

function checkTypeEscapesAndSmells(
  sf: ts.SourceFile,
  relFile: string,
  violations: StaticAuditViolation[],
  metrics: StaticAuditMetrics,
  srcEscapeCounts: SrcEscapeCounts,
): void {
  const fullText = sf.getFullText()
  let fileAsUnknownAs = 0
  let fileRecordUnknown = 0
  let fileSilentCatchReturn = 0
  let fileUnfilteredFallbackCatch = 0

  function visit(node: ts.Node): void {
    // R3: `as never`, `as (never)`, `as never & T`, `<never>x`, `as unknown as`, `<T><unknown>x`,
    // `Record<string, unknown>`, & `JSON.parse(...) as T`
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      if (containsNeverType(node.type)) {
        metrics.asNever += 1
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R3:no-type-escape',
          file: relFile,
          line,
          col,
          message: 'Forbidden `as never` / `<never>` in src/ — align the structural interface or narrow with a type guard instead of erasing types',
        })
      } else if (isAsUnknownAsExpr(node)) {
        fileAsUnknownAs += 1
        metrics.asUnknownAs += 1
      } else if (isJsonParseCall(node.expression) && !isUnknownTypeNode(node.type)) {
        metrics.jsonParseAs += 1
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R3:no-json-parse-as',
          file: relFile,
          line,
          col,
          message: 'Forbidden bare `JSON.parse(...) as T` in src/ — parse into `unknown` and narrow with `isRecord()` or a schema validator instead',
        })
      }
    }
    if (isRecordUnknownType(node)) {
      fileRecordUnknown += 1
      metrics.recordUnknown += 1
    }

    // R4 hygiene smells (sync catch + Promise .catch silent swallows)
    if (ts.isCatchClause(node)) {
      const stmts = node.block.statements
      const hasFallbackTag = hasIntentionalFallbackComment(sf, fullText, node.block)
      // BUG-1117 & 2026-12-24 破壁收口：空 catch、单条无副作用表达式（void 0 等）计 silentCatch；
      // 单条早返字面量（undefined/null/false/''/0/[]/{}）计 silentCatchReturn；
      // 带 intentional-fallback 但未绑定 error 或绑定变量从未在块内引用（catch (_e)）计 unfilteredFallbackCatch；
      // 多语句纯弃置（仅 void / 弃置别名 / 尾随空返回）且未有效引用 error 同样计 unfilteredFallbackCatch。
      const onlyStmt = stmts[0]
      const isNoopCatch = stmts.length === 0 || (stmts.length === 1 && isTrivialNoopCatchStmt(onlyStmt))
      const isTrivialReturnStmt = (stmt: ts.Statement): boolean => (
        ts.isReturnStatement(stmt)
        && (stmt.expression === undefined
          || isSilentEmptyFallbackExpr(stmt.expression))
      )
      const isTrivialReturn = stmts.length === 1 && onlyStmt !== undefined && isTrivialReturnStmt(onlyStmt)
      const isMultiStmtDiscardOnly = stmts.length >= 2 && stmts.every((stmt, idx) => {
        if (idx === stmts.length - 1 && isTrivialReturnStmt(stmt)) return true
        if (isTrivialNoopCatchStmt(stmt)) return true
        if (ts.isVariableStatement(stmt)) {
          return stmt.declarationList.declarations.every(
            decl => decl.initializer !== undefined && ts.isIdentifier(decl.name),
          )
        }
        return false
      })
      const unreferencedBinding = node.variableDeclaration === undefined
        || !catchBindingReferencedInBlock(node.variableDeclaration, node.block)
      if (isNoopCatch && !hasFallbackTag) {
        metrics.silentCatch += 1
      } else if (isTrivialReturn && !hasFallbackTag) {
        fileSilentCatchReturn += 1
        metrics.silentCatchReturn += 1
      }
      if ((hasFallbackTag && unreferencedBinding) || (!hasFallbackTag && isMultiStmtDiscardOnly && unreferencedBinding)) {
        fileUnfilteredFallbackCatch += 1
        metrics.unfilteredFallbackCatch += 1
      }
    }
    const promiseCatchOutcome = classifyPromiseCatchCall(node, sf, fullText)
    if (promiseCatchOutcome === 'silent') {
      metrics.silentPromiseCatch += 1
      const { line, col } = lineOf(sf, node)
      srcEscapeCounts.silentPromiseCatches.push({ file: relFile, line, col })
    } else if (promiseCatchOutcome === 'unfiltered-fallback') {
      fileUnfilteredFallbackCatch += 1
      metrics.unfilteredFallbackCatch += 1
    }
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'defaultValue') {
      metrics.jsxDefaultValue += 1
    }

    ts.forEachChild(node, visit)
  }
  ts.forEachChild(sf, visit)
  if (fileAsUnknownAs > 0) srcEscapeCounts.asUnknownAs.set(relFile, fileAsUnknownAs)
  if (fileRecordUnknown > 0) srcEscapeCounts.recordUnknown.set(relFile, fileRecordUnknown)
  if (fileSilentCatchReturn > 0) srcEscapeCounts.silentCatchReturn.set(relFile, fileSilentCatchReturn)
  if (fileUnfilteredFallbackCatch > 0) srcEscapeCounts.unfilteredFallbackCatch.set(relFile, fileUnfilteredFallbackCatch)
}

const RUNTIME_BUG_ID_RE = /\bBUG-\d+\b/
const BUG_ID_STRIP_RE = /\bBUG-\d+(?:\/\d+)*\b/g
const COMMENT_PUNCT_STRIP_RE = /[\s:：()（）[\],，、;；.+—–-]+/g
const COMMENTED_DEAD_CODE_RE = new RegExp([
  '^//\\s*import\\s+[\\w*{]',
  '^//\\s*export\\s+(?:default\\s+|const\\s+|let\\s+|function\\s+|class\\s+|type\\s+|interface\\s+)',
  '^//\\s*(?:const|let|var)\\s+[A-Za-z_$][\\w$]*\\s*(?::[^=]+)?=\\s*[^=]',
  '^//\\s*return\\s+[\\w\'"`{\\[(].*;\\s*$',
  '^//\\s*if\\s*\\([^)]+\\)\\s*\\{\\s*$',
].join('|'))
const UNTRACKED_TODO_COMMENT_RE = /^(?:TODO|FIXME|XXX|HACK)(?:\s|[:：(（]|$)/
const ROUND_CHANGELOG_COMMENT_RE = /^(?:Round[- ]?\d+|第[一二三四五六七八九十\d]+轮)(?:\s|[:：—–-]|$)/i

function collectCommentRanges(sf: ts.SourceFile, fullText: string): ts.CommentRange[] {
  const byPos = new Map<number, ts.CommentRange>()
  const record = (ranges: readonly ts.CommentRange[] | undefined): void => {
    if (ranges === undefined) return
    for (const r of ranges) byPos.set(r.pos, r)
  }
  const visit = (node: ts.Node): void => {
    record(ts.getLeadingCommentRanges(fullText, node.getFullStart()))
    record(ts.getTrailingCommentRanges(fullText, node.getEnd()))
    for (const child of node.getChildren(sf)) visit(child)
  }
  visit(sf)
  return [...byPos.values()].sort((a, b) => a.pos - b.pos)
}

function checkCommentAndStringHygiene(
  sf: ts.SourceFile,
  relFile: string,
  violations: StaticAuditViolation[],
): void {
  const fullText = sf.getFullText()

  const visitStrings = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node)
      || ts.isNoSubstitutionTemplateLiteral(node)
      || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node)
      || ts.isTemplateTail(node)
    ) {
      if (
        !ts.isImportDeclaration(node.parent)
        && !ts.isExportDeclaration(node.parent)
        && RUNTIME_BUG_ID_RE.test(node.text)
      ) {
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R4:no-runtime-bug-id-string',
          file: relFile,
          line,
          col,
          message: 'Forbidden internal BUG-NNN id in src/ runtime string literal — '
            + 'keep BUG-NNN in invariant comments only, never leak internal ticket numbers into user/agent-visible strings or labels',
        })
      }
    }
    ts.forEachChild(node, visitStrings)
  }
  ts.forEachChild(sf, visitStrings)

  // Walk AST comment ranges (not standalone ts.createScanner, which desyncs after the first `${...}` template literal).
  for (const range of collectCommentRanges(sf, fullText)) {
    const isSingle = range.kind === ts.SyntaxKind.SingleLineCommentTrivia
    const raw = fullText.slice(range.pos, range.end)
    const pos = sf.getLineAndCharacterOfPosition(range.pos)
    const line = pos.line + 1
    const col = pos.character + 1
    const bodyLines = (isSingle
      ? [raw.replace(/^\/\/\s?/, '')]
      : raw.replace(/^\/\*+/, '').replace(/\*+\/$/, '').split('\n').map(l => l.replace(/^\s*\*\s?/, ''))
    ).map(l => l.trim())
    const firstNonEmpty = bodyLines.find(l => l.length > 0)
    if (firstNonEmpty === undefined) {
      if (!isSingle) {
        violations.push({
          rule: 'R4:no-meaningless-comment',
          file: relFile,
          line,
          col,
          message: 'Empty block comment in src/ — remove empty `/* */` / `/** */` comments',
        })
      }
      continue
    }
    if (isSingle && COMMENTED_DEAD_CODE_RE.test(raw)) {
      violations.push({
        rule: 'R4:no-meaningless-comment',
        file: relFile,
        line,
        col,
        message: 'Commented-out dead code in src/ — delete dead code; git preserves history',
      })
    }
    if (bodyLines.some(l => UNTRACKED_TODO_COMMENT_RE.test(l))) {
      violations.push({
        rule: 'R4:no-meaningless-comment',
        file: relFile,
        line,
        col,
        message: 'Untracked TODO/FIXME/XXX/HACK comment in src/ — track work in `_backlog/` instead of inline TODOs',
      })
    }
    if (ROUND_CHANGELOG_COMMENT_RE.test(firstNonEmpty)) {
      violations.push({
        rule: 'R4:no-meaningless-comment',
        file: relFile,
        line,
        col,
        message: 'Review-round changelog comment in src/ — state the present-tense invariant/why instead of round history',
      })
    }
    if (RUNTIME_BUG_ID_RE.test(raw)) {
      const cleaned = bodyLines.join(' ')
        .replace(BUG_ID_STRIP_RE, '')
        .replace(COMMENT_PUNCT_STRIP_RE, '')
        .trim()
      if (cleaned.length < 4) {
        violations.push({
          rule: 'R4:no-meaningless-comment',
          file: relFile,
          line,
          col,
          message: 'Bare BUG-NNN talisman comment in src/ — state the invariant, boundary, or upstream quirk alongside BUG-NNN',
        })
      }
    }
  }
}

const AGENT_INJECT_OWNER = 'packages/company-pack/src/host/run-bundle/for-each-agent.ts'

function checkScopedInjectEscapes(sf: ts.SourceFile, relFile: string, node: ts.Node, violations: StaticAuditViolation[]): void {
  if (!ts.isCallExpression(node)) return
  const callee = node.expression
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'inject') return
  if (!ts.isIdentifier(callee.expression)) return
  const outerName = callee.expression.text
  const cb = node.arguments[1]
  if (cb === undefined || (!ts.isArrowFunction(cb) && !ts.isFunctionExpression(cb))) return
  const firstParam = cb.parameters[0]
  if (firstParam === undefined || !ts.isIdentifier(firstParam.name)) return
  const scopedName = firstParam.name.text
  if (scopedName === outerName) return

  function scanBody(cur: ts.Node): void {
    if (ts.isCallExpression(cur)) {
      const expr = cur.expression
      const firstArg = cur.arguments[0]
      if (
        ts.isPropertyAccessExpression(expr)
        && ts.isIdentifier(expr.expression)
        && expr.expression.text === outerName
        && (
          expr.name.text === 'effect'
          || (
            expr.name.text === 'on'
            && firstArg !== undefined
            && ts.isStringLiteral(firstArg)
            && firstArg.text === 'dispose'
          )
        )
      ) {
        const { line, col } = lineOf(sf, cur)
        violations.push({
          rule: 'R5:scoped-inject-escape',
          file: relFile,
          line,
          col,
          message: `Inside \`${outerName}.inject(..., (${scopedName}) => ...)\`, call \`${scopedName}.effect(...)\` instead of \`${outerName}.${expr.name.text}(...)\` so cleanup tracks the child fiber`,
        })
      } else if (
        ts.isIdentifier(expr)
        && (/^(register|install)[A-Z]/.test(expr.text) || expr.text === 'trackReturnToMain')
        && firstArg !== undefined
        && ts.isIdentifier(firstArg)
        && firstArg.text === outerName
      ) {
        const { line, col } = lineOf(sf, cur)
        violations.push({
          rule: 'R5:scoped-inject-escape',
          file: relFile,
          line,
          col,
          message: `Inside \`${outerName}.inject(..., (${scopedName}) => ...)\`, pass \`${scopedName}\` instead of outer \`${outerName}\` to \`${expr.text}(...)\` to avoid duplicate/leaked registrations on dependency reload`,
        })
      }
    }
    ts.forEachChild(cur, scanBody)
  }
  scanBody(cb.body)
}

const CLIENT_SINGLETON_FACTORY_RE = /^create[A-Z]\w*(?:Store|Registry|State)$/

function unwrapSingletonExpr(expr: ts.Expression): ts.Expression {
  let cur = expr
  while (
    ts.isParenthesizedExpression(cur)
    || ts.isAsExpression(cur)
    || ts.isSatisfiesExpression(cur)
    || ts.isNonNullExpression(cur)
  ) {
    cur = cur.expression
  }
  return cur
}

function singletonFactoryName(expr: ts.Expression): string | null {
  const inner = unwrapSingletonExpr(expr)
  if (!ts.isCallExpression(inner)) return null
  const callee = inner.expression
  if (ts.isIdentifier(callee) && CLIENT_SINGLETON_FACTORY_RE.test(callee.text)) return callee.text
  if (ts.isPropertyAccessExpression(callee) && CLIENT_SINGLETON_FACTORY_RE.test(callee.name.text)) return callee.name.text
  return null
}

function hasDeclareModifier(node: ts.Node): boolean {
  return ts.canHaveModifiers(node)
    && (ts.getModifiers(node)?.some(m => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false)
}

const CLIENT_SLOT_REGISTER_OWNER = 'packages/company-pack/src/client/contract/company-slot-register.ts'
const FROZEN_HEADER_SEAM_OWNER = 'packages/company-pack/src/lib/shared/session-header.ts'
const SAFE_FILE_KERNEL_OWNER = 'packages/company-pack/src/host/fs/safe-file.ts'
const SAFE_FILE_SPEC_RE = /(?:^|\/)safe-file(?:\.(?:ts|js|mjs))?$/
/** Raw FS mutation primitives exported by `safe-file.ts`, restricted to `hostRawFsMutatorAllowlist`. */
const HOST_RAW_FS_MUTATORS = new Set([
  'writeHostAtomic',
  'writeHostLocalText',
  'writeFileExclusive',
  'publishFileExclusive',
  'ensureHostDir',
  'renameHostPath',
  'unlinkHostPath',
  'removeHostPath',
  'removeEmptyDir',
  'copyHostFile',
  'copyHostDirTree',
  'touchHostPath',
])

const COLLECTION_MUTATORS = new Set(['set', 'add', 'delete', 'clear'])

function isReadonlyCollectionType(typeNode: ts.TypeNode | undefined): boolean {
  if (typeNode === undefined || !ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName)) return false
  return typeNode.typeName.text === 'ReadonlyMap' || typeNode.typeName.text === 'ReadonlySet'
}

function isExportedStatement(stmt: ts.Statement): boolean {
  return ts.canHaveModifiers(stmt)
    && (ts.getModifiers(stmt)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) ?? false)
}

function collectMutatedCollectionNames(sf: ts.SourceFile): Set<string> {
  const mutated = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && ts.isIdentifier(node.expression.expression)
      && COLLECTION_MUTATORS.has(node.expression.name.text)) {
      mutated.add(node.expression.expression.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return mutated
}

function isEmptyCollectionCall(
  decl: ts.VariableDeclaration,
  stmt: ts.VariableStatement,
  mutatedNames: ReadonlySet<string>,
): string | null {
  if (decl.initializer === undefined) return null
  const inner = unwrapSingletonExpr(decl.initializer)
  if (!ts.isNewExpression(inner)) return null
  if (!ts.isIdentifier(inner.expression)) return null
  const name = inner.expression.text
  if (name !== 'Map' && name !== 'Set') return null
  // BUG-1117：空集合、带参但非 Readonly 导出集合、或文件内被 .set/.add/.delete/.clear 修改的集合均视为可变单例。
  if ((inner.arguments?.length ?? 0) === 0) return name
  if (isExportedStatement(stmt) && !isReadonlyCollectionType(decl.type)) return name
  if (ts.isIdentifier(decl.name) && mutatedNames.has(decl.name.text)) return name
  return null
}

function checkClientModuleSingletons(
  sf: ts.SourceFile,
  relFile: string,
  violations: StaticAuditViolation[],
  seamState: SeamState | undefined,
): void {
  let emptyCollectionCount = 0
  let firstCollectionNode: ts.Node | null = null
  const mutatedNames = collectMutatedCollectionNames(sf)
  for (const stmt of sf.statements) {
    if (ts.isExportAssignment(stmt)) {
      const factory = singletonFactoryName(stmt.expression)
      if (factory !== null) {
        const { line, col } = lineOf(sf, stmt)
        violations.push({
          rule: 'R5:no-client-module-singleton',
          file: relFile,
          line,
          col,
          message: `Top-level singleton \`${factory}()\` in src/client leaks state across HMR/reload — instantiate inside \`apply(ctx)\` and inject via props/context`,
        })
      }
      continue
    }
    if (!ts.isVariableStatement(stmt)) continue
    if (hasDeclareModifier(stmt)) continue
    const list = stmt.declarationList
    const isConst = (list.flags & ts.NodeFlags.Const) !== 0
    if (!isConst) {
      const { line, col } = lineOf(sf, stmt)
      violations.push({
        rule: 'R5:no-client-module-singleton',
        file: relFile,
        line,
        col,
        message: 'Top-level mutable variable (`let`/`var`) in src/client leaks state across HMR/reload/sessions — scope state inside `apply(ctx)` or React context',
      })
      continue
    }
    for (const decl of list.declarations) {
      if (decl.initializer === undefined) continue
      const factory = singletonFactoryName(decl.initializer)
      if (factory !== null) {
        const { line, col } = lineOf(sf, decl)
        violations.push({
          rule: 'R5:no-client-module-singleton',
          file: relFile,
          line,
          col,
          message: `Top-level singleton \`${factory}()\` in src/client leaks state across HMR/reload — instantiate inside \`apply(ctx)\` and inject via props/context`,
        })
      }
      const emptyCollection = isEmptyCollectionCall(decl, stmt, mutatedNames)
      if (emptyCollection !== null) {
        emptyCollectionCount += 1
        if (firstCollectionNode === null) firstCollectionNode = decl
      }
    }
  }
  if (firstCollectionNode !== null && seamState?.clientTopLevelCollectionAllowlist !== undefined) {
    const cap = seamState.clientTopLevelCollectionAllowlist[relFile] ?? 0
    if (emptyCollectionCount > cap) {
      const { line, col } = lineOf(sf, firstCollectionNode)
      violations.push({
        rule: 'R5:no-client-module-singleton',
        file: relFile,
        line,
        col,
        message: `Top-level mutable \`new Map()/Set()\` count (${String(emptyCollectionCount)}) exceeds allowlist cap (${String(cap)}; new files must be 0) — instantiate inside \`apply(ctx)\` or \`createScopedStore\``,
      })
    }
  }
}

function checkReturnedObjectStaticT(
  sf: ts.SourceFile,
  relFile: string,
  body: ts.ConciseBody,
  violations: StaticAuditViolation[],
): void {
  function checkExpr(expr: ts.Expression): void {
    let cur = expr
    while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur)) {
      cur = cur.expression
    }
    if (!ts.isObjectLiteralExpression(cur)) return
    for (const prop of cur.properties) {
      if ((ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) && ts.isIdentifier(prop.name) && prop.name.text === 't') {
        const { line, col } = lineOf(sf, prop)
        violations.push({
          rule: 'R5:no-slot-inject-static-t',
          file: relFile,
          line,
          col,
          message: 'Slot `inject()` must NOT return static `t` (clobbers reactive `kit.t` on live locale switch, BUG-483) — declare `locale: COMPANY_NS` on the slot instead',
        })
      }
    }
  }
  if (!ts.isBlock(body)) {
    checkExpr(body)
    return
  }
  function walkBody(node: ts.Node): void {
    if (ts.isReturnStatement(node) && node.expression !== undefined) checkExpr(node.expression)
    if (ts.isFunctionLike(node) && node !== body) return
    ts.forEachChild(node, walkBody)
  }
  ts.forEachChild(body, walkBody)
}

const DIRECT_FS_MODULES = new Set(['node:fs', 'node:fs/promises', 'fs', 'fs/promises'])

function checkResourceOpenStaticT(
  sf: ts.SourceFile,
  relFile: string,
  body: ts.ConciseBody,
  violations: StaticAuditViolation[],
): void {
  function isSafeKeyedResourceError(expr: ts.Expression): boolean {
    const cur = unwrapSingletonExpr(expr)
    if (ts.isCallExpression(cur) && ts.isIdentifier(cur.expression) && cur.expression.text === 'makeResourceFailure') {
      return cur.arguments.length >= 2
    }
    if (ts.isObjectLiteralExpression(cur)) {
      return cur.properties.some(
        p => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p))
          && ts.isIdentifier(p.name)
          && (p.name.text === 'companyKey' || p.name.text === 'details'),
      )
    }
    return false
  }
  function walkOpen(node: ts.Node): void {
    if (
      ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'bind'
      && ts.isPropertyAccessExpression(node.expression.expression)
      && node.expression.expression.name.text === 'locale'
    ) {
      const { line, col } = lineOf(sf, node)
      violations.push({
        rule: 'R5:no-resource-static-t',
        file: relFile,
        line,
        col,
        message: 'Resource `open()` must NOT call `locale.bind()` (freezes ResourceRegistry error/title across live `zh ↔ en`, BUG-548) — attach reactive `companyKey` and translate in view component',
      })
    }
    if (ts.isYieldExpression(node) && node.expression !== undefined) {
      const yielded = unwrapSingletonExpr(node.expression)
      if (ts.isObjectLiteralExpression(yielded)) {
        const okProp = yielded.properties.find(
          p => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'ok',
        )
        const errProp = yielded.properties.find(
          (p): p is ts.PropertyAssignment | ts.ShorthandPropertyAssignment =>
            (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p))
            && ts.isIdentifier(p.name)
            && p.name.text === 'error',
        )
        if (okProp && ts.isPropertyAssignment(okProp) && okProp.initializer.kind === ts.SyntaxKind.FalseKeyword && errProp) {
          const errVal = ts.isPropertyAssignment(errProp) ? errProp.initializer : errProp.name
          if (!isSafeKeyedResourceError(errVal)) {
            const { line, col } = lineOf(sf, errProp)
            violations.push({
              rule: 'R5:no-resource-static-t',
              file: relFile,
              line,
              col,
              message: 'Resource `{ ok: false, error }` must attach a reactive translation key via `makeResourceFailure(msg, key)` (prevents frozen `frame.error` locale, BUG-548)',
            })
          }
        }
      }
    }
    ts.forEachChild(node, walkOpen)
  }
  ts.forEachChild(body, walkOpen)
}

function checkCordisLifecycleRules(
  sf: ts.SourceFile,
  relFile: string,
  violations: StaticAuditViolation[],
  seamState: SeamState | undefined,
): void {
  const isHostNonOwner = (relFile.startsWith('packages/company-pack/src/host/') || relFile === 'packages/company-pack/src/index.ts')
    && relFile !== AGENT_INJECT_OWNER
  const isHostSide = relFile.startsWith('packages/company-pack/src/host/') || relFile === 'packages/company-pack/src/index.ts'
  const isClientSrc = relFile.startsWith('packages/company-pack/src/client/')
  const isPackSrc = relFile.startsWith('packages/company-pack/src/')
  const isHostIndexSpec = relFile.startsWith('tests/host/index/')
  if (!isPackSrc && !isHostIndexSpec) return

  if (isClientSrc) {
    checkClientModuleSingletons(sf, relFile, violations, seamState)
  }

  const enclosingFnOrRoot = (node: ts.Node): ts.Node => {
    let cur = parentOf(node)
    while (cur !== undefined) {
      if (ts.isFunctionLike(cur) || ts.isClassStaticBlockDeclaration(cur) || ts.isSourceFile(cur)) {
        return cur
      }
      cur = parentOf(cur)
    }
    return sf
  }

  const headerReadNodes: ts.Node[] = []
  const rawSlotRegisterNodes: ts.Node[] = []

  function visit(node: ts.Node): void {
    if (isPackSrc) {
      if ((ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier !== undefined))
        && ts.isSourceFile(enclosingFnOrRoot(node))) {
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R5:no-top-level-await',
          file: relFile,
          line,
          col,
          message: 'Top-level `await` breaks CJS/classic-script/Cordis loader assumptions — wrap async work inside an exported function or ctx.effect',
        })
      }
      checkScopedInjectEscapes(sf, relFile, node, violations)
      if (relFile !== FROZEN_HEADER_SEAM_OWNER
        && ts.isPropertyAccessExpression(node)
        && (node.name.text === 'cwd' || node.name.text === 'agentPreset')) {
        if (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'header') {
          headerReadNodes.push(node)
        }
      }
      if (relFile !== FROZEN_HEADER_SEAM_OWNER
        && ts.isVariableDeclaration(node)
        && ts.isObjectBindingPattern(node.name)
        && node.initializer !== undefined
        && ts.isPropertyAccessExpression(node.initializer)
        && node.initializer.name.text === 'header') {
        for (const el of node.name.elements) {
          const prop = el.propertyName && ts.isIdentifier(el.propertyName)
            ? el.propertyName.text
            : (ts.isIdentifier(el.name) ? el.name.text : '')
          if (prop === 'cwd' || prop === 'agentPreset') headerReadNodes.push(el)
        }
      }
    }
    if (isHostSide) {
      // BUG-1117：覆盖 static import、re-export `export ... from`、dynamic `import()`、`require()` 与 `(globalThis.)process.getBuiltinModule()`。
      const isGetBuiltinModuleCall = ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'getBuiltinModule'
        && ((ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'process')
          || (ts.isPropertyAccessExpression(node.expression.expression)
            && node.expression.expression.name.text === 'process'
            && ts.isIdentifier(node.expression.expression.expression)
            && node.expression.expression.expression.text === 'globalThis'))
      const moduleLoadSpec = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        && node.moduleSpecifier !== undefined
        && ts.isStringLiteral(node.moduleSpecifier)
        ? node.moduleSpecifier.text
        : ts.isCallExpression(node)
          && node.arguments[0] !== undefined
          && ts.isStringLiteralLike(node.arguments[0])
          && (node.expression.kind === ts.SyntaxKind.ImportKeyword
            || (ts.isIdentifier(node.expression) && node.expression.text === 'require')
            || isGetBuiltinModuleCall)
          ? node.arguments[0].text
          : undefined
      if (moduleLoadSpec !== undefined && DIRECT_FS_MODULES.has(moduleLoadSpec)) {
        const allowlist = seamState?.hostDirectFsAllowlist
        if (allowlist !== undefined) {
          if (allowlist.has(relFile)) {
            seamState?.usedHostDirectFs.add(relFile)
          } else {
            const { line, col } = lineOf(sf, node)
            violations.push({
              rule: 'R5:host-direct-fs',
              file: relFile,
              line,
              col,
              message: `New direct \`${moduleLoadSpec}\` import in src/host/** or src/index.ts is forbidden — route file I/O through host/fs/ safe primitives`,
            })
          }
        }
      }
      if (relFile !== SAFE_FILE_KERNEL_OWNER && moduleLoadSpec !== undefined && SAFE_FILE_SPEC_RE.test(moduleLoadSpec)) {
        const mutatorAllowlist = seamState?.hostRawFsMutatorAllowlist ?? new Set<string>()
        const isAllowlistedMutator = mutatorAllowlist.has(relFile)
        if (ts.isImportDeclaration(node)) {
          if (node.importClause !== undefined && node.importClause.phaseModifier !== ts.SyntaxKind.TypeKeyword) {
            const bindings = node.importClause.namedBindings
            if (bindings !== undefined && ts.isNamespaceImport(bindings)) {
              if (isAllowlistedMutator) {
                seamState?.usedHostRawFsMutators.add(relFile)
              } else {
                const { line, col } = lineOf(sf, node)
                violations.push({
                  rule: 'R5:host-direct-fs',
                  file: relFile,
                  line,
                  col,
                  message: 'Namespace import of safe-file.ts outside hostRawFsMutatorAllowlist is forbidden (exposes raw FS mutators)',
                })
              }
            } else if (bindings !== undefined && ts.isNamedImports(bindings)) {
              for (const el of bindings.elements) {
                if (el.isTypeOnly) continue
                const imported = (el.propertyName ?? el.name).text
                if (HOST_RAW_FS_MUTATORS.has(imported)) {
                  if (isAllowlistedMutator) {
                    seamState?.usedHostRawFsMutators.add(relFile)
                  } else {
                    const { line, col } = lineOf(sf, el)
                    violations.push({
                      rule: 'R5:host-direct-fs',
                      file: relFile,
                      line,
                      col,
                      message: `Raw FS mutator \`${imported}\` from safe-file.ts is restricted to hostRawFsMutatorAllowlist`,
                    })
                  }
                }
              }
            }
          }
        } else if (ts.isExportDeclaration(node)) {
          if (!node.isTypeOnly) {
            const clause = node.exportClause
            if (clause === undefined || ts.isNamespaceExport(clause)) {
              if (isAllowlistedMutator) {
                seamState?.usedHostRawFsMutators.add(relFile)
              } else {
                const { line, col } = lineOf(sf, node)
                violations.push({
                  rule: 'R5:host-direct-fs',
                  file: relFile,
                  line,
                  col,
                  message: 'Re-exporting all of safe-file.ts outside hostRawFsMutatorAllowlist is forbidden (exposes raw FS mutators)',
                })
              }
            } else {
              for (const el of clause.elements) {
                if (el.isTypeOnly) continue
                const exported = (el.propertyName ?? el.name).text
                if (HOST_RAW_FS_MUTATORS.has(exported)) {
                  if (isAllowlistedMutator) {
                    seamState?.usedHostRawFsMutators.add(relFile)
                  } else {
                    const { line, col } = lineOf(sf, el)
                    violations.push({
                      rule: 'R5:host-direct-fs',
                      file: relFile,
                      line,
                      col,
                      message: `Re-exporting raw FS mutator \`${exported}\` from safe-file.ts is restricted to hostRawFsMutatorAllowlist`,
                    })
                  }
                }
              }
            }
          }
        } else if (ts.isCallExpression(node)) {
          if (isAllowlistedMutator) {
            seamState?.usedHostRawFsMutators.add(relFile)
          } else {
            const { line, col } = lineOf(sf, node)
            violations.push({
              rule: 'R5:host-direct-fs',
              file: relFile,
              line,
              col,
              message: 'Dynamic import/require of safe-file.ts outside hostRawFsMutatorAllowlist is forbidden (exposes raw FS mutators)',
            })
          }
        }
      }
    }
    if (isClientSrc) {
      const isGlobalFetch = ts.isCallExpression(node)
        && ((ts.isIdentifier(node.expression) && node.expression.text === 'fetch')
          || (ts.isPropertyAccessExpression(node.expression)
            && node.expression.name.text === 'fetch'
            && ts.isIdentifier(node.expression.expression)
            && (node.expression.expression.text === 'globalThis' || node.expression.expression.text === 'window')))
      const firstFetchArg = isGlobalFetch ? node.arguments[0] : undefined
      if (
        firstFetchArg !== undefined
        && ((ts.isStringLiteral(firstFetchArg) || ts.isNoSubstitutionTemplateLiteral(firstFetchArg)) && firstFetchArg.text.startsWith('/api/')
          || (ts.isTemplateExpression(firstFetchArg) && firstFetchArg.head.text.startsWith('/api/')))
      ) {
        const { line, col } = lineOf(sf, firstFetchArg)
        violations.push({
          rule: 'R5:no-client-root-api-path',
          file: relFile,
          line,
          col,
          message: 'Root-relative API path (template or literal) breaks non-root baseURI deployments — use relative `api/...` with document.baseURI or DSH remote RPC',
        })
      }
      const firstUrlArg = ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL'
        ? node.arguments?.[0]
        : undefined
      if (
        firstUrlArg !== undefined
        && ((ts.isStringLiteral(firstUrlArg) || ts.isNoSubstitutionTemplateLiteral(firstUrlArg)) && firstUrlArg.text.startsWith('/api/')
          || (ts.isTemplateExpression(firstUrlArg) && firstUrlArg.head.text.startsWith('/api/')))
      ) {
        const { line, col } = lineOf(sf, firstUrlArg)
        violations.push({
          rule: 'R5:no-client-root-api-path',
          file: relFile,
          line,
          col,
          message: 'Root-relative API URL (template or literal) breaks non-root baseURI deployments — use relative `api/...` with document.baseURI or DSH remote RPC',
        })
      }
      if (ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'randomUUID'
        && ((ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'crypto')
          || (ts.isPropertyAccessExpression(node.expression.expression)
            && node.expression.expression.name.text === 'crypto'
            && ts.isIdentifier(node.expression.expression.expression)
            && (node.expression.expression.expression.text === 'globalThis'
              || node.expression.expression.expression.text === 'window')))) {
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R5:no-client-crypto-random-uuid',
          file: relFile,
          line,
          col,
          message: '`crypto.randomUUID()` is unavailable on non-HTTPS LAN origins — use an explicit monotonic counter or browser-safe fallback',
        })
      }
      if (
        relFile !== CLIENT_SLOT_REGISTER_OWNER
        && ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'register'
        && ts.isPropertyAccessExpression(node.expression.expression)
        && node.expression.expression.name.text === 'slots'
      ) {
        rawSlotRegisterNodes.push(node)
      }
      const registerArg = ts.isCallExpression(node) ? node.arguments[0] : undefined
      if (
        ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'register'
        && ts.isPropertyAccessExpression(node.expression.expression)
        && node.expression.expression.name.text === 'resources'
        && registerArg !== undefined
        && ts.isObjectLiteralExpression(registerArg)
      ) {
        for (const prop of registerArg.properties) {
          if (ts.isMethodDeclaration(prop) && ts.isIdentifier(prop.name) && prop.name.text === 'open' && prop.body !== undefined) {
            checkResourceOpenStaticT(sf, relFile, prop.body, violations)
          } else if (
            ts.isPropertyAssignment(prop)
            && ts.isIdentifier(prop.name)
            && prop.name.text === 'open'
            && (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
          ) {
            checkResourceOpenStaticT(sf, relFile, prop.initializer.body, violations)
          }
        }
      }
      if (
        ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'register'
        && registerArg !== undefined
        && ts.isObjectLiteralExpression(registerArg)
      ) {
        for (const prop of registerArg.properties) {
          if (
            ts.isPropertyAssignment(prop)
            && ts.isIdentifier(prop.name)
            && prop.name.text === 'inject'
            && (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
          ) {
            checkReturnedObjectStaticT(sf, relFile, prop.initializer.body, violations)
          } else if (ts.isMethodDeclaration(prop) && ts.isIdentifier(prop.name) && prop.name.text === 'inject' && prop.body !== undefined) {
            checkReturnedObjectStaticT(sf, relFile, prop.body, violations)
          }
        }
      }
      if (ts.isFunctionDeclaration(node) && node.name !== undefined && /Inject$/.test(node.name.text) && node.body !== undefined) {
        checkReturnedObjectStaticT(sf, relFile, node.body, violations)
      }
    }
    if (isHostNonOwner && ts.isCallExpression(node)) {
      const callee = node.expression
      if (
        ts.isPropertyAccessExpression(callee)
        && callee.name.text === 'inject'
        && ts.isPropertyAccessExpression(callee.expression)
        && callee.expression.name.text === 'ctx'
      ) {
        const { line, col } = lineOf(sf, node)
        violations.push({
          rule: 'R5:dual-owner-agent-inject',
          file: relFile,
          line,
          col,
          message: 'Raw `<agent>.ctx.inject(...)` leaks on plugin unload — use `injectEachAgent` from host/run-bundle/for-each-agent.ts',
        })
      }
    }

    if (isHostIndexSpec && ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isMethodDeclaration(prop) && ts.isIdentifier(prop.name) && prop.name.text === 'inject') {
          const { line, col } = lineOf(sf, prop)
          violations.push({
            rule: 'R5:no-fake-cordis-ctx',
            file: relFile,
            line,
            col,
            message: 'Hand-rolled `{ inject() {} }` fake Context hides fiber disposal leaks — use real Cordis Context / createRealAgentHarness()',
          })
        } else if (
          ts.isPropertyAssignment(prop)
          && ts.isIdentifier(prop.name)
          && prop.name.text === 'inject'
          && (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
        ) {
          const { line, col } = lineOf(sf, prop)
          violations.push({
            rule: 'R5:no-fake-cordis-ctx',
            file: relFile,
            line,
            col,
            message: 'Hand-rolled `{ inject: fn }` fake Context hides fiber disposal leaks — use real Cordis Context / createRealAgentHarness()',
          })
        }
      }
    }

    ts.forEachChild(node, visit)
  }
  ts.forEachChild(sf, visit)

  const firstRawSlotRegister = rawSlotRegisterNodes[0]
  if (firstRawSlotRegister !== undefined && seamState?.clientRawSlotRegisterAllowlist !== undefined) {
    const cap = seamState.clientRawSlotRegisterAllowlist[relFile] ?? 0
    if (rawSlotRegisterNodes.length > cap) {
      const { line, col } = lineOf(sf, firstRawSlotRegister)
      violations.push({
        rule: 'R5:raw-slot-register',
        file: relFile,
        line,
        col,
        message: `Raw \`slots.register()\` count (${String(rawSlotRegisterNodes.length)}) exceeds allowlist cap (${String(cap)}; new files must be 0) — route through \`registerCompanySlot\` in packages/company-pack/src/client/contract/company-slot-register.ts`,
      })
    }
  }

  const firstHeaderRead = headerReadNodes[0]
  if (firstHeaderRead !== undefined && seamState?.frozenHeaderReadAllowlist !== undefined) {
    const cap = seamState.frozenHeaderReadAllowlist[relFile] ?? 0
    if (headerReadNodes.length > cap) {
      const { line, col } = lineOf(sf, firstHeaderRead)
      violations.push({
        rule: 'R5:frozen-header-read',
        file: relFile,
        line,
        col,
        message: `Frozen \`.header.cwd\` / \`.header.agentPreset\` reads (${String(headerReadNodes.length)}) exceed allowlist cap (${String(cap)}) — read live runtime workingDirectory / composedPresetOf via canonical host seams`,
      })
    }
  }
}

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      walkTsFiles(full, out)
    } else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

interface TestEscapeCounts {
  readonly asNever: Map<string, number>
  readonly asUnknownAs: Map<string, number>
}

function scanTestsTypeEscapes(
  root: string,
  baselines: StaticAuditBaselines | undefined,
  violations: StaticAuditViolation[],
  metrics: StaticAuditMetrics,
  testFiles?: readonly string[],
): TestEscapeCounts {
  const counts: TestEscapeCounts = {
    asNever: new Map(),
    asUnknownAs: new Map(),
  }
  const files = testFiles ?? walkTsFiles(join(root, 'tests')).sort()
  const capAsNever = baselines?.testAsNever ?? {}
  const capAsUnknownAs = baselines?.testAsUnknownAs ?? {}
  for (const absPath of files) {
    const relFile = toPosix(relative(root, absPath))
    const text = readFileSync(absPath, 'utf8')
    if (!/\bas\b|<never>|<unknown>/.test(text)) continue
    const sf = ts.createSourceFile(absPath, text, ts.ScriptTarget.Latest, false)
    const asNeverNodes: ts.Node[] = []
    const asUnknownAsNodes: ts.Node[] = []
    function visit(node: ts.Node): void {
      if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
        if (containsNeverType(node.type)) {
          asNeverNodes.push(node)
        } else if (isAsUnknownAsExpr(node)) {
          asUnknownAsNodes.push(node)
        }
      }
      ts.forEachChild(node, visit)
    }
    ts.forEachChild(sf, visit)
    const fileAsNever = asNeverNodes.length
    const fileAsUnknownAs = asUnknownAsNodes.length
    if (fileAsNever > 0) counts.asNever.set(relFile, fileAsNever)
    if (fileAsUnknownAs > 0) counts.asUnknownAs.set(relFile, fileAsUnknownAs)
    metrics.testAsNever += fileAsNever
    metrics.testAsUnknownAs += fileAsUnknownAs
    const neverCap = capAsNever[relFile] ?? 0
    const firstAsNever = asNeverNodes[0]
    if (firstAsNever !== undefined && fileAsNever > neverCap) {
      const { line, col } = lineOf(sf, firstAsNever)
      violations.push({
        rule: 'R3:test-type-escape-ratchet',
        file: relFile,
        line,
        col,
        message: `Test \`as never\` count (${String(fileAsNever)}) exceeds ratchet cap (${String(neverCap)}; new test files must be 0) — use \`satisfies\` or typed DSH contract fixtures`,
      })
    }
    const unknownCap = capAsUnknownAs[relFile] ?? 0
    const firstAsUnknownAs = asUnknownAsNodes[0]
    if (firstAsUnknownAs !== undefined && fileAsUnknownAs > unknownCap) {
      const { line, col } = lineOf(sf, firstAsUnknownAs)
      violations.push({
        rule: 'R3:test-type-escape-ratchet',
        file: relFile,
        line,
        col,
        message: `Test \`as unknown as\` count (${String(fileAsUnknownAs)}) exceeds ratchet cap (${String(unknownCap)}; new test files must be 0) — use \`satisfies\` or typed DSH contract fixtures`,
      })
    }
  }
  return counts
}

function collectMapSurplus(
  metric: StaticAuditBaselineSurplusEntry['metric'],
  caps: Readonly<Record<string, number>> | undefined,
  actualCounts: ReadonlyMap<string, number>,
  out: StaticAuditBaselineSurplusEntry[],
): void {
  if (caps === undefined) return
  for (const [file, baseline] of Object.entries(caps)) {
    const actual = actualCounts.get(file) ?? 0
    if (baseline > actual) {
      out.push({ metric, file, baseline, actual })
    }
  }
}

function tightenNumericBaselineMap(
  caps: Readonly<Record<string, number>>,
  actualCounts: ReadonlyMap<string, number>,
): Record<string, number> {
  const next: Record<string, number> = {}
  for (const [file, baseline] of Object.entries(caps)) {
    const actual = actualCounts.get(file) ?? 0
    const kept = Math.min(baseline, actual)
    if (kept > 0) next[file] = kept
  }
  return next
}

const GOVERNED_RATCHET_MAP_KEYS = [
  'srcAsUnknownAs', 'srcRecordUnknown', 'testAsNever', 'testAsUnknownAs',
  'srcSilentCatchReturn', 'srcUnfilteredFallbackCatch',
] as const

function pruneStaticAuditBaselinesFile(
  absPath: string,
  srcEscapeCounts: SrcEscapeCounts,
  testEscapeCounts: TestEscapeCounts | undefined,
  seamState: SeamState | undefined,
  pruneAllowlists: boolean,
): void {
  if (!existsSync(absPath)) return
  const raw = JSON.parse(readFileSync(absPath, 'utf8')) as StaticAuditBaselines & { _comment?: unknown }
  const updated: StaticAuditBaselines & { _comment?: unknown } = { ...raw }
  if (raw.srcAsUnknownAs !== undefined) {
    updated.srcAsUnknownAs = tightenNumericBaselineMap(raw.srcAsUnknownAs, srcEscapeCounts.asUnknownAs)
  }
  if (raw.srcRecordUnknown !== undefined) {
    updated.srcRecordUnknown = tightenNumericBaselineMap(raw.srcRecordUnknown, srcEscapeCounts.recordUnknown)
  }
  if (raw.srcSilentCatchReturn !== undefined) {
    updated.srcSilentCatchReturn = tightenNumericBaselineMap(raw.srcSilentCatchReturn, srcEscapeCounts.silentCatchReturn)
  }
  if (raw.srcUnfilteredFallbackCatch !== undefined) {
    updated.srcUnfilteredFallbackCatch = tightenNumericBaselineMap(raw.srcUnfilteredFallbackCatch, srcEscapeCounts.unfilteredFallbackCatch)
  }
  if (testEscapeCounts !== undefined) {
    if (raw.testAsNever !== undefined) {
      updated.testAsNever = tightenNumericBaselineMap(raw.testAsNever, testEscapeCounts.asNever)
    }
    if (raw.testAsUnknownAs !== undefined) {
      updated.testAsUnknownAs = tightenNumericBaselineMap(raw.testAsUnknownAs, testEscapeCounts.asUnknownAs)
    }
  }
  if (pruneAllowlists && raw.hostDirectFsAllowlist !== undefined && seamState !== undefined) {
    updated.hostDirectFsAllowlist = raw.hostDirectFsAllowlist.filter(f => seamState.usedHostDirectFs.has(f))
  }
  if (pruneAllowlists && raw.hostRawFsMutatorAllowlist !== undefined && seamState !== undefined) {
    updated.hostRawFsMutatorAllowlist = raw.hostRawFsMutatorAllowlist.filter(f => seamState.usedHostRawFsMutators.has(f))
  }
  if (pruneAllowlists && raw.allowlistMeta !== undefined) {
    const activeAllowlistFiles = new Set<string>([
      ...(updated.hostDirectFsAllowlist ?? []),
      ...(updated.hostRawFsMutatorAllowlist ?? []),
      ...Object.keys(updated.frozenHeaderReadAllowlist ?? {}),
      ...Object.keys(updated.clientRawSlotRegisterAllowlist ?? {}),
      ...Object.keys(updated.clientTopLevelCollectionAllowlist ?? {}),
    ])
    const prunedMeta: Record<string, ExemptionGovernanceRecord> = {}
    for (const [file, meta] of Object.entries(raw.allowlistMeta)) {
      if (activeAllowlistFiles.has(file)) prunedMeta[file] = meta
    }
    updated.allowlistMeta = prunedMeta
  }
  if (raw.ratchetExemptionMeta !== undefined) {
    const prunedRatchetMeta: Record<string, Record<string, ExemptionGovernanceRecord>> = {}
    for (const mapKey of GOVERNED_RATCHET_MAP_KEYS) {
      const perMap = raw.ratchetExemptionMeta[mapKey]
      if (perMap === undefined) continue
      const activeKeys = new Set(Object.keys((updated as Record<string, unknown>)[mapKey] as Record<string, unknown> | undefined ?? {}))
      const kept: Record<string, ExemptionGovernanceRecord> = {}
      for (const [file, record] of Object.entries(perMap)) {
        if (activeKeys.has(file)) kept[file] = record
      }
      prunedRatchetMeta[mapKey] = kept
    }
    updated.ratchetExemptionMeta = prunedRatchetMeta
  }
  writeFileSync(absPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8')
}

/**
 * Run R1/R2/R3/R4/R5/R6 static audit across one or more TypeScript programs.
 */
export function runStaticAudit(root: string, options: StaticAuditOptions = {}): StaticAuditReport {
  const tsconfigRelPaths = options.tsconfigs ?? [
    'packages/company-pack/tsconfig.client.json',
    'packages/company-pack/tsconfig.host.json',
  ]
  const programs = options.programs ?? tsconfigRelPaths.map(rel => loadTsProgram(join(root, rel)))
  const resolvedBaselinesPath = options.baselinesPath ? resolve(root, options.baselinesPath) : DEFAULT_BASELINES_PATH
  const baselines = options.baselines
    ?? ((options.programs === undefined || options.baselinesPath !== undefined) && existsSync(resolvedBaselinesPath)
      ? loadStaticAuditBaselines(resolvedBaselinesPath)
      : undefined)
  const seamState: SeamState | undefined = baselines === undefined ? undefined : {
    hostDirectFsAllowlist: Array.isArray(baselines.hostDirectFsAllowlist) ? new Set(baselines.hostDirectFsAllowlist) : undefined,
    hostRawFsMutatorAllowlist: new Set(Array.isArray(baselines.hostRawFsMutatorAllowlist) ? baselines.hostRawFsMutatorAllowlist : []),
    usedHostDirectFs: new Set(),
    usedHostRawFsMutators: new Set(),
    frozenHeaderReadAllowlist: baselines.frozenHeaderReadAllowlist,
    clientRawSlotRegisterAllowlist: baselines.clientRawSlotRegisterAllowlist,
    clientTopLevelCollectionAllowlist: baselines.clientTopLevelCollectionAllowlist,
  }

  const seenR1 = new Set<string>()
  const seenAstFiles = new Set<string>()
  const violations: StaticAuditViolation[] = []
  const libCounts = new Map<string, number>()
  const metrics: StaticAuditMetrics = {
    asNever: 0,
    asUnknownAs: 0,
    recordUnknown: 0,
    jsonParseAs: 0,
    silentCatch: 0,
    silentCatchReturn: 0,
    silentPromiseCatch: 0,
    unfilteredFallbackCatch: 0,
    jsxDefaultValue: 0,
    testAsNever: 0,
    testAsUnknownAs: 0,
  }
  const srcEscapeCounts: SrcEscapeCounts = {
    asUnknownAs: new Map(),
    recordUnknown: new Map(),
    silentCatchReturn: new Map(),
    unfilteredFallbackCatch: new Map(),
    silentPromiseCatches: [],
  }

  for (const program of programs) {
    const checker = program.getTypeChecker()
    for (const sf of program.getSourceFiles()) {
      if (sf.isDeclarationFile) continue
      const absFile = resolve(sf.fileName)
      const relFile = toPosix(relative(root, absFile))
      const isSrc = relFile.startsWith('packages/company-pack/src/')
      const isHostIndexSpec = relFile.startsWith('tests/host/index/')
      if (!isSrc && !isHostIndexSpec) continue

      if (isSrc) {
        // R1 runs per-program/call because host and client programs can resolve distinct surfaces
        const walkR1 = (node: ts.Node): void => {
          if (ts.isCallExpression(node)) {
            const sigKey = `${relFile}:${node.getStart(sf)}:${node.getEnd()}`
            if (!seenR1.has(sigKey)) {
              const retType = checker.getTypeAtLocation(node)
              const spec = matchBoundarySpec(checker, retType, node)
              if (spec !== null) {
                seenR1.add(sigKey)
                checkCallBoundaryUse(checker, sf, relFile, node, spec, violations)
              }
            }
          } else if (ts.isForOfStatement(node)) {
            checkForOfBoundaryUse(checker, sf, relFile, node, seenR1, violations)
          }
          ts.forEachChild(node, walkR1)
        }
        ts.forEachChild(sf, walkR1)
      }

      if (seenAstFiles.has(relFile)) continue
      seenAstFiles.add(relFile)

      if (isSrc) {
        checkCjkInFile(sf, relFile, violations, libCounts)
        checkTypeEscapesAndSmells(sf, relFile, violations, metrics, srcEscapeCounts)
        checkCommentAndStringHygiene(sf, relFile, violations)
      }
      checkCordisLifecycleRules(sf, relFile, violations, seamState)
    }
  }

  if (options.programs === undefined) {
    const hostIndexDir = join(root, 'tests/host/index')
    if (existsSync(hostIndexDir)) {
      for (const name of readdirSync(hostIndexDir).sort()) {
        if (!name.endsWith('.spec.ts')) continue
        const relFile = `tests/host/index/${name}`
        if (seenAstFiles.has(relFile)) continue
        seenAstFiles.add(relFile)
        const text = readFileSync(join(hostIndexDir, name), 'utf8')
        const sf = ts.createSourceFile(join(hostIndexDir, name), text, ts.ScriptTarget.Latest, true)
        checkCordisLifecycleRules(sf, relFile, violations, seamState)
      }
    }
  }

  if (baselines !== undefined) {
    const capAsUnknownAs = baselines.srcAsUnknownAs ?? {}
    for (const [relFile, count] of srcEscapeCounts.asUnknownAs.entries()) {
      const cap = capAsUnknownAs[relFile] ?? 0
      if (count > cap) {
        violations.push({
          rule: 'R3:src-type-escape-ratchet',
          file: relFile,
          line: 1,
          col: 1,
          message: `Source \`as unknown as\` count (${String(count)}) exceeds ratchet cap (${String(cap)}; new files must be 0) — prefer typed structural interfaces, \`satisfies\`, or Zod/type-guard narrowing`,
        })
      }
    }
    const capRecordUnknown = baselines.srcRecordUnknown ?? {}
    for (const [relFile, count] of srcEscapeCounts.recordUnknown.entries()) {
      const cap = capRecordUnknown[relFile] ?? 0
      if (count > cap) {
        violations.push({
          rule: 'R3:src-type-escape-ratchet',
          file: relFile,
          line: 1,
          col: 1,
          message: `Source \`Record<string, unknown>\` count (${String(count)}) exceeds ratchet cap (${String(cap)}; new files must be 0) — prefer typed structural interfaces, \`satisfies\`, or Zod/type-guard narrowing`,
        })
      }
    }
    const perFileR4Specs: ReadonlyArray<{
      readonly map: Readonly<Record<string, number>> | undefined
      readonly actual: ReadonlyMap<string, number>
      readonly label: string
      readonly hint: string
    }> = [
      {
        map: baselines.srcSilentCatchReturn,
        actual: srcEscapeCounts.silentCatchReturn,
        label: 'silentCatchReturn',
        hint: 'log via ctx.logger or guard the caught error with an explicit predicate (e.g. isEnoent)',
      },
      {
        map: baselines.srcUnfilteredFallbackCatch,
        actual: srcEscapeCounts.unfilteredFallbackCatch,
        label: 'unfilteredFallbackCatch',
        hint: 'bind the caught error AND inspect it inside catch (e.g. isEnoent(error)) rather than unused/missing binding',
      },
    ]
    for (const spec of perFileR4Specs) {
      if (spec.map === undefined) continue
      for (const [relFile, count] of spec.actual.entries()) {
        const cap = spec.map[relFile] ?? 0
        if (count > cap) {
          violations.push({
            rule: 'R4:hygiene-ratchet',
            file: relFile,
            line: 1,
            col: 1,
            message: `Per-file ${spec.label} count (${String(count)}) exceeds ratchet cap (${String(cap)}; new files must be 0) — ${spec.hint}`,
          })
        }
      }
    }
    const shouldCheckAllowlistMeta = options.checkAllowlistMeta ?? (options.programs === undefined || baselines.allowlistMeta !== undefined)
    if (shouldCheckAllowlistMeta) {
      const governedAllowlistFiles = new Set<string>([
        ...(baselines.hostDirectFsAllowlist ?? []),
        ...(baselines.hostRawFsMutatorAllowlist ?? []),
        ...Object.keys(baselines.frozenHeaderReadAllowlist ?? {}),
        ...Object.keys(baselines.clientRawSlotRegisterAllowlist ?? {}),
        ...Object.keys(baselines.clientTopLevelCollectionAllowlist ?? {}),
      ])
      const metaMap = baselines.allowlistMeta ?? {}
      for (const relFile of [...governedAllowlistFiles].sort()) {
        for (const msg of validateExemptionRecord(`static-audit allowlist ${relFile}`, metaMap[relFile], options.today)) {
          violations.push({
            rule: 'R5:allowlist-metadata',
            file: relFile,
            line: 1,
            col: 1,
            message: `${msg}（在 checks/lib/static-audit-baselines.json 的 allowlistMeta 登记或消除豁免后跑 --prune-baselines）`,
          })
        }
      }
      for (const relFile of Object.keys(metaMap).sort()) {
        if (!governedAllowlistFiles.has(relFile)) {
          violations.push({
            rule: 'R5:allowlist-metadata',
            file: relFile,
            line: 1,
            col: 1,
            message: `Stale allowlistMeta entry for ${relFile} (no longer in any allowlist — remove from checks/lib/static-audit-baselines.json)`,
          })
        }
      }
    }
    const ratchetMeta = options.ratchetExemptionMeta ?? baselines.ratchetExemptionMeta
    if (ratchetMeta !== undefined) {
      for (const mapKey of GOVERNED_RATCHET_MAP_KEYS) {
        const capMap = (baselines as Record<string, unknown>)[mapKey] as Record<string, number> | undefined
        const capKeys = Object.keys(capMap ?? {})
        const perMapMeta = ratchetMeta[mapKey] ?? {}
        for (const file of capKeys) {
          if (!Object.hasOwn(perMapMeta, file)) {
            violations.push({
              rule: 'R5:ratchet-metadata',
              file,
              line: 1,
              col: 1,
              message: `缺少 ratchetExemptionMeta.${mapKey} 记录（逐文件棘轮豁免同样须登记 reason/approver/expiresAt）`,
            })
            continue
          }
          for (const msg of validateExemptionRecord(`${mapKey} ${file}`, perMapMeta[file], options.today)) {
            violations.push({ rule: 'R5:ratchet-metadata', file, line: 1, col: 1, message: msg })
          }
        }
        for (const metaFile of Object.keys(perMapMeta)) {
          if (!Object.hasOwn(capMap ?? {}, metaFile)) {
            violations.push({
              rule: 'R5:ratchet-metadata',
              file: metaFile,
              line: 1,
              col: 1,
              message: `陈旧 ratchetExemptionMeta.${mapKey} 条目（该文件已不在棘轮图中，请删除或跑 --prune-baselines 同步）`,
            })
          }
        }
      }
    }
  }

  const shouldScanTests = options.scanTests ?? (options.programs === undefined)
  const testEscapeCounts = shouldScanTests
    ? scanTestsTypeEscapes(root, baselines, violations, metrics, options.testFiles)
    : undefined

  const fullRepoMode = options.programs === undefined && options.tsconfigs === undefined
  const baselineSurplus: StaticAuditBaselineSurplusEntry[] = []
  if (baselines !== undefined) {
    collectMapSurplus('srcAsUnknownAs', baselines.srcAsUnknownAs, srcEscapeCounts.asUnknownAs, baselineSurplus)
    collectMapSurplus('srcRecordUnknown', baselines.srcRecordUnknown, srcEscapeCounts.recordUnknown, baselineSurplus)
    collectMapSurplus('srcSilentCatchReturn', baselines.srcSilentCatchReturn, srcEscapeCounts.silentCatchReturn, baselineSurplus)
    collectMapSurplus('srcUnfilteredFallbackCatch', baselines.srcUnfilteredFallbackCatch, srcEscapeCounts.unfilteredFallbackCatch, baselineSurplus)
    if (testEscapeCounts !== undefined) {
      collectMapSurplus('testAsNever', baselines.testAsNever, testEscapeCounts.asNever, baselineSurplus)
      collectMapSurplus('testAsUnknownAs', baselines.testAsUnknownAs, testEscapeCounts.asUnknownAs, baselineSurplus)
    }
    if (seamState !== undefined && options.programs === undefined) {
      for (const file of baselines.hostDirectFsAllowlist ?? []) {
        if (!seamState.usedHostDirectFs.has(file)) {
          baselineSurplus.push({ metric: 'hostDirectFsAllowlist', file, baseline: 1, actual: 0 })
        }
      }
      for (const file of baselines.hostRawFsMutatorAllowlist ?? []) {
        if (!seamState.usedHostRawFsMutators.has(file)) {
          baselineSurplus.push({ metric: 'hostRawFsMutatorAllowlist', file, baseline: 1, actual: 0 })
        }
      }
    }
  }
  if (fullRepoMode) {
    for (const [file, cap] of LIB_CJK_RATCHET.entries()) {
      const actual = libCounts.get(file) ?? 0
      if (actual < cap) {
        baselineSurplus.push({ metric: 'libCjkRatchet', file, baseline: cap, actual })
      }
    }
    for (const [file, cap] of HOST_CJK_RATCHET.entries()) {
      const actual = libCounts.get(file) ?? 0
      if (actual < cap) {
        baselineSurplus.push({ metric: 'hostCjkRatchet', file, baseline: cap, actual })
      }
    }
  }
  baselineSurplus.sort((a, b) => a.metric.localeCompare(b.metric) || a.file.localeCompare(b.file))

  const hasRatchetOverflow = violations.some(
    v => v.rule === 'R3:src-type-escape-ratchet'
      || v.rule === 'R3:test-type-escape-ratchet'
      || v.rule === 'R3:no-type-escape'
      || v.rule === 'R4:hygiene-ratchet',
  )
  if (options.pruneBaselines === true && baselineSurplus.length > 0 && !hasRatchetOverflow) {
    pruneStaticAuditBaselinesFile(resolvedBaselinesPath, srcEscapeCounts, testEscapeCounts, seamState, options.programs === undefined)
  }
  if (options.failOnBaselineSurplus === true) {
    for (const entry of baselineSurplus) {
      const hint = entry.metric === 'libCjkRatchet' || entry.metric === 'hostCjkRatchet'
        ? `tighten ${entry.metric === 'libCjkRatchet' ? 'LIB_CJK_RATCHET' : 'HOST_CJK_RATCHET'} in checks/lib/company-static-audit.ts`
        : 'run --prune-baselines to tighten'
      violations.push({
        rule: 'R3:static-audit-baseline-surplus',
        file: entry.file,
        line: 1,
        col: 1,
        message: `Ratchet baseline surplus for ${entry.metric}: cap=${String(entry.baseline)}, actual=${String(entry.actual)} (${hint})`,
      })
    }
  }

  const r4Caps = options.r4Caps ?? (options.programs === undefined ? R4_RATCHET_CAPS : undefined)
  if (r4Caps !== undefined) {
    if (r4Caps.silentCatch !== undefined && metrics.silentCatch > r4Caps.silentCatch) {
      violations.push({
        rule: 'R4:hygiene-ratchet',
        file: 'packages/company-pack/src',
        line: 1,
        col: 1,
        message: `silentCatch count ${String(metrics.silentCatch)} exceeds ratchet cap ${String(r4Caps.silentCatch)} — log via ctx.logger or mark /* intentional-fallback: <reason> */`,
      })
    }
    if (r4Caps.silentCatchReturn !== undefined && metrics.silentCatchReturn > r4Caps.silentCatchReturn) {
      violations.push({
        rule: 'R4:hygiene-ratchet',
        file: 'packages/company-pack/src',
        line: 1,
        col: 1,
        message: `silentCatchReturn count ${String(metrics.silentCatchReturn)} exceeds ratchet cap ${String(r4Caps.silentCatchReturn)} — log via ctx.logger or mark /* intentional-fallback: <reason> */`,
      })
    }
    if (r4Caps.silentPromiseCatch !== undefined && metrics.silentPromiseCatch > r4Caps.silentPromiseCatch) {
      const first = srcEscapeCounts.silentPromiseCatches[0]
      violations.push({
        rule: 'R4:silent-promise-catch',
        file: first?.file ?? 'packages/company-pack/src',
        line: first?.line ?? 1,
        col: first?.col ?? 1,
        message: `silentPromiseCatch count ${String(metrics.silentPromiseCatch)} exceeds ratchet cap ${String(r4Caps.silentPromiseCatch)} — handle error or annotate /* intentional-fallback: <reason> */`,
      })
    }
    if (r4Caps.unfilteredFallbackCatch !== undefined && metrics.unfilteredFallbackCatch > r4Caps.unfilteredFallbackCatch) {
      violations.push({
        rule: 'R4:hygiene-ratchet',
        file: 'packages/company-pack/src',
        line: 1,
        col: 1,
        message: `unfilteredFallbackCatch count ${String(metrics.unfilteredFallbackCatch)} exceeds ratchet cap ${String(r4Caps.unfilteredFallbackCatch)} — bind the caught error and guard with an explicit code predicate (e.g. isEnoent) instead of bare catch { /* intentional-fallback: ... */ } (AST checks bound parameter)`,
      })
    }
  }

  if (options.checkUnknownCasts ?? fullRepoMode) {
    const canPruneMetaFile = options.unknownCastExemptionMeta === undefined
      && options.baselines === undefined
      && (options.programs === undefined || options.baselinesPath !== undefined)
    checkUnknownCastRatchet(root, violations, {
      baselinePath: options.unknownCastsBaselinePath ?? UNKNOWN_CASTS_BASELINE_REL,
      prune: options.pruneUnknownCasts === true,
      unknownCastMeta: options.unknownCastExemptionMeta !== undefined
        ? options.unknownCastExemptionMeta
        : baselines?.unknownCastExemptionMeta,
      baselinesPath: canPruneMetaFile ? resolvedBaselinesPath : undefined,
      today: options.today,
    })
  }
  if (options.checkRawCredentialsParse ?? fullRepoMode) {
    checkRepoRawCredentialsParse(root, violations)
  }
  if (options.checkPluginEntryExports ?? fullRepoMode) {
    checkPluginEntryExports(root, programs, options.pluginEntryFiles ?? PLUGIN_ENTRY_PATHS, violations)
  }
  if (options.checkExportJsdoc ?? fullRepoMode) {
    checkExportJsdoc(root, programs, options.manifestPath ?? 'packages/company-pack/package.json', violations)
  }

  return {
    scannedFiles: seenAstFiles.size,
    violations,
    libCjkCounts: Object.fromEntries([...libCounts.entries()].sort(([a], [b]) => a.localeCompare(b))),
    metrics,
    baselineSurplus,
  }
}

export function formatStaticAuditReport(report: StaticAuditReport): string {
  const lines = [
    `company-static-audit: scanned=${report.scannedFiles} violations=${report.violations.length}`,
    `  metrics(baseline): asNever=${report.metrics.asNever} asUnknownAs=${report.metrics.asUnknownAs} recordUnknown=${report.metrics.recordUnknown} jsonParseAs=${report.metrics.jsonParseAs} silentCatch=${report.metrics.silentCatch} silentCatchReturn=${report.metrics.silentCatchReturn} silentPromiseCatch=${report.metrics.silentPromiseCatch} unfilteredFallbackCatch=${report.metrics.unfilteredFallbackCatch} jsxDefaultValue=${report.metrics.jsxDefaultValue} testAsNever=${report.metrics.testAsNever} testAsUnknownAs=${report.metrics.testAsUnknownAs}`,
  ]
  if (report.baselineSurplus.length > 0) {
    lines.push(`  baselineSurplus: ${String(report.baselineSurplus.length)} (run --prune-baselines to tighten)`)
  }
  for (const v of report.violations) {
    lines.push(`  FAIL [${v.rule}] ${v.file}:${v.line}:${v.col} — ${v.message}`)
  }
  return lines.join('\n')
}

// ── R3: AST unknown-cast ratchet (mirrors vendor/dsh/scripts/verify-no-unknown-casts.ts) ──────

function unknownSyntaxFingerprint(node: ts.Node, source: ts.SourceFile): string {
  const tokens: string[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) tokens.push(child.getText(source))
    else child.getChildren(source).forEach(visit)
  }
  visit(node)
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex')
}

function isAssertingUnknownType(typeNode: ts.TypeNode): boolean {
  if (ts.isParenthesizedTypeNode(typeNode)) return isAssertingUnknownType(typeNode.type)
  return typeNode.kind === ts.SyntaxKind.UnknownKeyword
    || (ts.isUnionTypeNode(typeNode) && typeNode.types.some(isAssertingUnknownType))
}

/** Find direct `as unknown` / `<unknown>` / union-unknown assertions in one source file. */
export function findUnknownCasts(file: string, text: string): UnknownCastFinding[] {
  const normalized = file.replaceAll('\\', '/')
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const casts: UnknownCastFinding[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      if (isAssertingUnknownType(node.type)) {
        casts.push({
          file: normalized,
          line: source.getLineAndCharacterOfPosition(node.type.getStart(source)).line + 1,
          fingerprint: unknownSyntaxFingerprint(node, source),
        })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return casts
}

function isUnknownCastSource(file: string): boolean {
  return /\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file)
    && !UNKNOWN_CAST_EXCLUDED_PREFIXES.some(prefix => file.startsWith(prefix))
}

/** Group unknown casts into sorted `file -> fingerprint -> count` counts. */
export function countUnknownCasts(casts: ReadonlyArray<{ file: string; fingerprint: string }>): Record<string, Record<string, number>> {
  const baseline: Record<string, Record<string, number>> = {}
  for (const { file, fingerprint } of casts) {
    const bucket = (baseline[file] ??= {})
    bucket[fingerprint] = (bucket[fingerprint] ?? 0) + 1
  }
  return Object.fromEntries(
    Object.entries(baseline)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, counts]) => [file, Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)))]),
  )
}

function walkUnknownCastFiles(repoRoot: string, dir = repoRoot, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const abs = join(dir, entry.name)
    const rel = toPosix(relative(repoRoot, abs))
    if (UNKNOWN_CAST_EXCLUDED_PREFIXES.some(prefix => `${rel}/`.startsWith(prefix))) continue
    if (entry.isDirectory()) walkUnknownCastFiles(repoRoot, abs, out)
    else if (/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(entry.name) || entry.isSymbolicLink()) out.push(rel)
  }
  return out
}

/** Scan tracked + untracked non-ignored JS/TS files via git (or FS walk in non-git fixtures). */
export function scanUnknownCasts(repoRoot: string): UnknownCastFinding[] {
  const files = existsSync(join(repoRoot, '.git'))
    ? [...new Set(
      execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
        cwd: repoRoot,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      }).split('\0').map(file => file.replaceAll('\\', '/')).filter(isUnknownCastSource),
    )].sort()
    : walkUnknownCastFiles(repoRoot).filter(isUnknownCastSource).sort()
  const present = files.filter((file) => {
    const stat = lstatSync(resolve(repoRoot, file), { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) throw new Error(`R3:no-unknown-casts: source symlink is unsupported: ${file}`)
    return stat?.isFile() === true
  })
  for (const area of ['packages/', 'tests/']) {
    if (!present.some(file => file.startsWith(area))) {
      throw new Error(`R3:no-unknown-casts: source discovery omitted ${area}`)
    }
  }
  return present.flatMap(file => findUnknownCasts(file, readFileSync(resolve(repoRoot, file), 'utf8')))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readUnknownCastBaseline(baselinePath: string): Record<string, Record<string, number>> {
  const parsed: unknown = JSON.parse(readFileSync(baselinePath, 'utf8'))
  if (!isPlainObject(parsed)) throw new Error('R3:no-unknown-casts: baseline must be a file-to-counts object')
  const baseline: Record<string, Record<string, number>> = {}
  for (const [file, counts] of Object.entries(parsed)) {
    if (!isUnknownCastSource(file) || file.startsWith('/') || file.includes('\\') || file.split('/').includes('..')
      || !isPlainObject(counts) || Object.keys(counts).length === 0) {
      throw new Error(`R3:no-unknown-casts: invalid baseline entry: ${file}`)
    }
    const fileCounts: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`R3:no-unknown-casts: invalid baseline count: ${file}:${fingerprint}`)
      }
      fileCounts[fingerprint] = count
    }
    baseline[file] = fileCounts
  }
  return baseline
}

function omitKeys<T>(record: Record<string, T>, excluded: ReadonlySet<string>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const [key, value] of Object.entries(record)) {
    if (!excluded.has(key)) out[key] = value
  }
  return out
}

function pruneUnknownCastMetaFile(
  baselinesPath: string,
  staleMetaKeys: ReadonlySet<string>,
): boolean {
  const raw: unknown = JSON.parse(readFileSync(baselinesPath, 'utf8'))
  if (!isPlainObject(raw) || !isPlainObject(raw.unknownCastExemptionMeta)) return false
  raw.unknownCastExemptionMeta = omitKeys(raw.unknownCastExemptionMeta, staleMetaKeys)
  writeFileSync(baselinesPath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8')
  return true
}

function checkUnknownCastRatchet(
  root: string,
  violations: StaticAuditViolation[],
  { baselinePath, prune = false, unknownCastMeta, baselinesPath, today }: {
    baselinePath: string
    prune?: boolean
    unknownCastMeta?: Record<string, ExemptionGovernanceRecord> | undefined
    baselinesPath?: string | undefined
    today?: string | undefined
  },
): void {
  const absBaseline = resolve(root, baselinePath)
  if (!existsSync(absBaseline)) {
    violations.push({
      rule: 'R3:no-unknown-casts',
      file: baselinePath,
      line: 1,
      col: 1,
      message: `Missing unknown-cast baseline ${baselinePath}`,
    })
    return
  }
  const baseline = readUnknownCastBaseline(absBaseline)
  const casts = scanUnknownCasts(root)
  const current = countUnknownCasts(casts)
  const remaining = structuredClone(baseline)
  let added = 0
  for (const cast of casts) {
    const counts = remaining[cast.file]
    const allowance = counts?.[cast.fingerprint] ?? 0
    if (counts !== undefined && allowance > 0) {
      counts[cast.fingerprint] = allowance - 1
    } else {
      added += 1
      violations.push({
        rule: 'R3:no-unknown-casts',
        file: cast.file,
        line: cast.line,
        col: 1,
        message: `Forbidden new \`as unknown\` / \`<unknown>\` cast (${cast.fingerprint}) — narrow type or fix upstream`,
      })
    }
  }
  const stale: Array<{ file: string; fingerprint: string }> = []
  for (const [file, counts] of Object.entries(remaining)) {
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (count > 0) stale.push({ file, fingerprint })
    }
  }
  const canPrune = prune && added === 0
  let effectiveBaseline = baseline
  if (stale.length > 0) {
    if (canPrune) {
      writeFileSync(absBaseline, `${JSON.stringify(current, null, 2)}\n`)
      effectiveBaseline = current
    } else {
      for (const entry of stale) {
        violations.push({
          rule: 'R3:no-unknown-casts-stale',
          file: entry.file,
          line: 1,
          col: 1,
          message: `Retired unknown cast entry (${entry.fingerprint}) — run \`tsx checks/audit/company-static-audit.ts --prune\``,
        })
      }
    }
  }
  // BUG-1175：no-unknown-casts 的逐文件指纹豁免与 allowlist 同属豁免——必须带未过期 reason/approver/expiresAt 并双向对齐。
  if (unknownCastMeta !== undefined) {
    let effectiveMeta = unknownCastMeta
    const staleMetaKeys = Object.keys(unknownCastMeta).filter(key => !Object.hasOwn(effectiveBaseline, key))
    if (canPrune && staleMetaKeys.length > 0 && baselinesPath !== undefined && existsSync(baselinesPath)) {
      const staleSet = new Set(staleMetaKeys)
      if (pruneUnknownCastMetaFile(baselinesPath, staleSet)) {
        effectiveMeta = omitKeys(unknownCastMeta, staleSet)
      }
    }
    const baselineFiles = Object.keys(effectiveBaseline).sort()
    const metaKeys = Object.keys(effectiveMeta).sort()
    for (const file of baselineFiles) {
      if (!Object.hasOwn(effectiveMeta, file)) {
        violations.push({
          rule: 'R3:no-unknown-casts-meta',
          file,
          line: 1,
          col: 1,
          message: '缺少 unknownCastExemptionMeta 豁免记录（须在 checks/lib/static-audit-baselines.json 登记 reason/approver/expiresAt）',
        })
        continue
      }
      for (const msg of validateExemptionRecord(`no-unknown-casts ${file}`, effectiveMeta[file], today)) {
        violations.push({ rule: 'R3:no-unknown-casts-meta', file, line: 1, col: 1, message: msg })
      }
    }
    for (const key of metaKeys) {
      if (!Object.hasOwn(effectiveBaseline, key)) {
        violations.push({
          rule: 'R3:no-unknown-casts-meta',
          file: key,
          line: 1,
          col: 1,
          message: '陈旧 unknownCastExemptionMeta 条目（基线中已无该文件；运行 `tsx checks/audit/company-static-audit.ts --prune` 同步清理）',
        })
      }
    }
  }
}

// ── R6a: plugin entry exports (mirrors vendor/dsh/scripts/verify-plugin-entry-exports.ts) ─────

function hasAstModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some(mod => mod.kind === kind) ?? false)
}

function resolvedAliasSymbol(symbol: ts.Symbol, checker: ts.TypeChecker): ts.Symbol {
  return (symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : checker.getAliasedSymbol(symbol)
}

function isTypeOnlyChain(symbol: ts.Symbol, checker: ts.TypeChecker): boolean {
  const seen = new Set<ts.Symbol>()
  for (let cur: ts.Symbol | undefined = symbol; cur !== undefined && !seen.has(cur);) {
    seen.add(cur)
    if (cur.declarations?.some(d => ts.isTypeOnlyImportOrExportDeclaration(d)) === true) return true
    if ((cur.flags & ts.SymbolFlags.Alias) === 0) return false
    cur = checker.getImmediateAliasedSymbol(cur)
  }
  return false
}

function bindingIdNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) return [name.text]
  return name.elements.flatMap(el => ts.isOmittedExpression(el) ? [] : bindingIdNames(el.name))
}

function collectRuntimeExports(
  moduleSymbol: ts.Symbol,
  checker: ts.TypeChecker,
  cache: Map<ts.Symbol, Map<string, ExportRecord>>,
): Map<string, ExportRecord> {
  const cached = cache.get(moduleSymbol)
  if (cached !== undefined) return cached
  const result = new Map<string, ExportRecord>()
  cache.set(moduleSymbol, result)
  const file = moduleSymbol.valueDeclaration
  const targetSym = (sym: ts.Symbol): ts.Symbol | undefined => {
    const resolved = resolvedAliasSymbol(sym, checker)
    return (resolved.declarations ?? []).length === 0 ? undefined : resolved
  }
  if (file === undefined || !ts.isSourceFile(file) || file.isDeclarationFile) {
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      if (isTypeOnlyChain(exported, checker)) continue
      const target = targetSym(exported)
      if (target === undefined || (target.flags & ts.SymbolFlags.Value) !== 0) {
        result.set(ts.symbolName(exported), { node: undefined, symbol: target })
      }
    }
    return result
  }
  const table = new Map(checker.getExportsOfModule(moduleSymbol).map(sym => [ts.symbolName(sym), sym]))
  const own = (name: string): ts.Symbol | undefined => {
    const sym = table.get(name)
    return sym === undefined ? undefined : targetSym(sym)
  }
  const add = (name: string, node: ts.Node, symbol: ts.Symbol | undefined): void => {
    if (!result.has(name)) result.set(name, { node, symbol })
  }
  const stars: ts.ExportDeclaration[] = []
  for (const stmt of file.statements) {
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly) continue
      const clause = stmt.exportClause
      const spec = stmt.moduleSpecifier
      if (clause === undefined) {
        stars.push(stmt)
      } else if (ts.isNamespaceExport(clause)) {
        add(clause.name.text, clause, spec === undefined ? undefined : checker.getSymbolAtLocation(spec))
      } else {
        for (const el of clause.elements) {
          if (el.isTypeOnly) continue
          const propName = (el.propertyName ?? el.name).text
          if (spec === undefined) {
            const local = checker.getExportSpecifierLocalTargetSymbol(el)
            if (local !== undefined && isTypeOnlyChain(local, checker)) continue
            const target = local === undefined ? undefined : targetSym(local)
            if (target === undefined || (target.flags & ts.SymbolFlags.Value) !== 0) add(el.name.text, el, target)
          } else {
            const modSym = checker.getSymbolAtLocation(spec)
            const sourceMap = modSym === undefined ? undefined : collectRuntimeExports(modSym, checker, cache)
            const reexported = sourceMap?.get(propName)
            if (sourceMap === undefined || reexported !== undefined) add(el.name.text, el, reexported?.symbol)
          }
        }
      }
    } else if (ts.isExportAssignment(stmt)) {
      if (!stmt.isExportEquals) add('default', stmt, own('default'))
    } else if (hasAstModifier(stmt, ts.SyntaxKind.ExportKeyword) && !hasAstModifier(stmt, ts.SyntaxKind.DeclareKeyword)) {
      const asDefault = hasAstModifier(stmt, ts.SyntaxKind.DefaultKeyword) ? 'default' : undefined
      if (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) {
        const name = asDefault ?? stmt.name?.text
        if (name !== undefined) add(name, stmt, own(name))
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          for (const name of bindingIdNames(decl.name)) add(name, decl, own(name))
        }
      } else if (ts.isEnumDeclaration(stmt) && !hasAstModifier(stmt, ts.SyntaxKind.ConstKeyword)) {
        add(stmt.name.text, stmt, own(stmt.name.text))
      }
    }
  }
  const explicit = new Set(result.keys())
  for (const star of stars) {
    const modSym = star.moduleSpecifier === undefined ? undefined : checker.getSymbolAtLocation(star.moduleSpecifier)
    const sourceMap = modSym === undefined ? undefined : collectRuntimeExports(modSym, checker, cache)
    if (sourceMap === undefined) {
      add('*', star, undefined)
      continue
    }
    for (const [name, { symbol }] of sourceMap) {
      if (name !== 'default' && !explicit.has(name)) add(name, star, symbol)
    }
  }
  return result
}

function findCordisServiceSymbol(program: ts.Program, checker: ts.TypeChecker, root: string): ts.Symbol | undefined {
  const pkgJson = join(root, 'packages/company-pack/package.json')
  const resolved = ts.resolveModuleName('@deepseek-ai/cordis', pkgJson, program.getCompilerOptions(), ts.sys).resolvedModule
  const sf = resolved !== undefined
    ? program.getSourceFile(resolved.resolvedFileName)
    : program.getSourceFiles().find(f => toPosix(f.fileName).endsWith('/cordis/src/index.ts'))
  const modSym = sf === undefined ? undefined : checker.getSymbolAtLocation(sf)
  if (modSym === undefined) return undefined
  const service = checker.getExportsOfModule(modSym).find(sym => ts.symbolName(sym) === 'Service')
  return service === undefined ? undefined : resolvedAliasSymbol(service, checker)
}

function reachesAllowedClassRoot(
  type: ts.Type,
  checker: ts.TypeChecker,
  isRoot: (sym: ts.Symbol) => boolean,
  seen: Set<ts.Type>,
): boolean {
  if (seen.has(type)) return false
  seen.add(type)
  if (type.isIntersection()) return type.types.some(part => reachesAllowedClassRoot(part, checker, isRoot, seen))
  const isRef = (type.flags & ts.TypeFlags.Object) !== 0 && ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference) !== 0
  const declared = isRef ? (type as ts.TypeReference).target : type
  const sym = declared.getSymbol()
  if (sym !== undefined && isRoot(sym)) return true
  return declared.isClassOrInterface() && checker.getBaseTypes(declared).some(base => reachesAllowedClassRoot(base, checker, isRoot, seen))
}

function checkPluginEntryExports(
  root: string,
  programs: readonly ts.Program[],
  entryFiles: readonly string[],
  violations: StaticAuditViolation[],
): void {
  for (const relEntry of entryFiles) {
    const absEntry = resolve(root, relEntry)
    let matchedProgram: ts.Program | null = null
    let entrySf: ts.SourceFile | undefined
    for (const program of programs) {
      const sf = program.getSourceFile(absEntry)
      if (sf !== undefined) {
        matchedProgram = program
        entrySf = sf
        break
      }
    }
    if (matchedProgram === null || entrySf === undefined) {
      violations.push({
        rule: 'R6a:plugin-entry-exports',
        file: relEntry,
        line: 1,
        col: 1,
        message: `${relEntry} is compiled by neither host nor client tsconfig`,
      })
      continue
    }
    const checker = matchedProgram.getTypeChecker()
    const modSym = checker.getSymbolAtLocation(entrySf)
    if (modSym === undefined) continue
    const exports = collectRuntimeExports(modSym, checker, new Map())
    const isFunctionPlugin = exports.get('apply')?.symbol !== undefined
    const defaultSym = exports.get('default')?.symbol
    const isConstructible = (sym: ts.Symbol): boolean => checker.getTypeOfSymbol(sym).getConstructSignatures().length > 0
      && !(sym.declarations ?? []).some(d => ts.isClassDeclaration(d) && hasAstModifier(d, ts.SyntaxKind.AbstractKeyword))
    const isServicePlugin = !isFunctionPlugin && defaultSym !== undefined && isConstructible(defaultSym)
    if (!isFunctionPlugin && !isServicePlugin) continue

    const serviceSym = findCordisServiceSymbol(matchedProgram, checker, root)
    const isRoot = (sym: ts.Symbol): boolean => sym === serviceSym
      || (ts.symbolName(sym) === 'Error' && (sym.declarations ?? []).some(d => matchedProgram.isSourceFileDefaultLibrary(d.getSourceFile())))
    const constructsRoot = (sym: ts.Symbol): boolean => {
      const sigs = checker.getTypeOfSymbol(sym).getConstructSignatures()
      return sigs.length > 0 && sigs.every(sig => reachesAllowedClassRoot(sig.getReturnType(), checker, isRoot, new Set()))
    }

    for (const [exportName, { node, symbol }] of exports) {
      if (isFunctionPlugin ? LOADER_ENTRY_FIELDS.has(exportName) : symbol === defaultSym) continue
      if (exportName !== 'default' && symbol !== undefined && constructsRoot(symbol)) continue
      const targetNode = node ?? entrySf
      const { line, col } = lineOf(entrySf, targetNode)
      violations.push({
        rule: 'R6a:plugin-entry-exports',
        file: relEntry,
        line,
        col,
        message: exportName === 'default'
          ? 'Function plugin entry must not default-export beside `apply` (Loader skips module namespace)'
          : `Plugin entry exports disallowed runtime value \`${exportName}\` (only name/inject/Config/apply, types, and Service/Error classes allowed)`,
      })
    }
  }
}

// ── R6b: exported API JSDoc completeness (restrictedPackages semantics from vendor/dsh) ──────

function rawJsDocOf(text: string, node: ts.Node): string {
  const ranges = ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []
  const jsdoc = ranges.filter(r => text.slice(r.pos, r.pos + 3) === '/**').at(-1)
  return jsdoc ? text.slice(jsdoc.pos, jsdoc.end) : ''
}

function parseJsDocInfo(raw: string): { doc: string; params: Map<string, string>; returns: string | null } {
  const inner = raw.replace(/^\/\*\*/, '').replace(/\*\/$/, '').split('\n')
    .map(l => l.replace(/^\s*\*?\s?/, '').replace(/\s+$/, ''))
  const docLines: string[] = []
  let inTags = false
  const params = new Map<string, string>()
  let returns: string | null = null
  let sink: ((t: string) => void) | null = null
  for (const line of inner) {
    const trimmed = line.trimStart()
    const param = /^@param\s+(\[?[\w$]+\]?)\s*(?:[-—–]\s*)?(.*)$/.exec(trimmed)
    if (param) {
      inTags = true
      const name = String(param[1]).replace(/^\[|\]$/g, '')
      let acc = String(param[2])
      params.set(name, acc)
      sink = (t) => { acc = acc ? `${acc} ${t}` : t; params.set(name, acc) }
      continue
    }
    const ret = /^@returns?(?:\s+[-—–]?\s*(.*))?$/.exec(trimmed)
    if (ret) {
      inTags = true
      let acc = ret[1] ?? ''
      returns = acc
      sink = (t) => { acc = acc ? `${acc} ${t}` : t; returns = acc }
      continue
    }
    if (trimmed.startsWith('@')) {
      inTags = true
      sink = null
      continue
    }
    if (inTags) {
      if (trimmed === '') sink = null
      else sink?.(trimmed)
      continue
    }
    if (trimmed !== '') docLines.push(trimmed)
  }
  return { doc: docLines.join(' ').trim(), params, returns }
}

function requireJsDocDescription(
  rel: string,
  sf: ts.SourceFile,
  raw: string,
  label: string,
  node: ts.Node,
  violations: StaticAuditViolation[],
): ReturnType<typeof parseJsDocInfo> | null {
  const { line, col } = lineOf(sf, node)
  if (!raw) {
    violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label} has no JSDoc.` })
    return null
  }
  const info = parseJsDocInfo(raw)
  if (!info.doc) {
    violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label} has no description prose above block tags.` })
  }
  return info
}

function checkJsDocParamsAndReturns(
  rel: string,
  sf: ts.SourceFile,
  parameters: ts.NodeArray<ts.ParameterDeclaration>,
  returnType: ts.TypeNode | undefined,
  returnsWaived: boolean,
  raw: string,
  label: string,
  node: ts.Node,
  violations: StaticAuditViolation[],
): void {
  const info = requireJsDocDescription(rel, sf, raw, label, node, violations)
  if (info === null) return
  const { line, col } = lineOf(sf, node)
  for (const p of parameters) {
    if (!ts.isIdentifier(p.name)) {
      violations.push({
        rule: 'R6b:export-jsdoc',
        file: rel,
        line,
        col,
        message: `${label}: binding-pattern parameter '${p.name.getText(sf)}' cannot carry @param.`,
      })
      continue
    }
    if (p.name.text === 'this') continue
    const desc = info.params.get(p.name.text)
    if (desc === undefined) violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label} is missing @param ${p.name.text}.` })
    else if (!desc.trim()) violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label}: @param ${p.name.text} is empty.` })
  }
  for (const tag of info.params.keys()) {
    if (!parameters.some(p => ts.isIdentifier(p.name) && p.name.text === tag)) {
      violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label}: stale @param ${tag}.` })
    }
  }
  if (!returnsWaived) {
    if (returnType === undefined) {
      violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label} must annotate return type for JSDoc completeness.` })
    } else {
      const rt = returnType.getText(sf).replace(/\s+/g, ' ')
      if (!/^(void|Promise<void>)$/.test(rt)) {
        if (info.returns === null) violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label} is missing @returns (return type: ${rt}).` })
        else if (!info.returns.trim()) violations.push({ rule: 'R6b:export-jsdoc', file: rel, line, col, message: `${label}: @returns is empty.` })
      }
    }
  }
}

function checkJsDocDescribed(
  rel: string,
  sf: ts.SourceFile,
  raw: string,
  label: string,
  node: ts.Node,
  violations: StaticAuditViolation[],
): void {
  requireJsDocDescription(rel, sf, raw, label, node, violations)
}

function exportedSourceEntriesFromManifest(manifestPath: string): string[] {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { exports?: Record<string, unknown> }
  const collectStrings = (val: unknown): string[] => typeof val === 'string'
    ? [val]
    : (val && typeof val === 'object' ? Object.values(val).flatMap(collectStrings) : [])
  const out: string[] = []
  for (const target of Object.values(manifest.exports ?? {}).flatMap(collectStrings)) {
    if (target.startsWith('./lib/types/') && target.endsWith('.d.ts')) {
      out.push(`packages/company-pack/src/${target.slice('./lib/types/'.length, -'.d.ts'.length)}.ts`)
    } else if (target.startsWith('./lib/') && target.endsWith('.js')) {
      out.push(`packages/company-pack/src/${target.slice('./lib/'.length, -'.js'.length)}.ts`)
    }
  }
  return [...new Set(out)]
}

function checkExportJsdoc(
  root: string,
  programs: readonly ts.Program[],
  manifestRel: string,
  violations: StaticAuditViolation[],
): void {
  const absManifest = resolve(root, manifestRel)
  if (!existsSync(absManifest)) return
  const entries = exportedSourceEntriesFromManifest(absManifest)
  const namesByFile = new Map<string, Set<string>>()
  const sfByRel = new Map<string, ts.SourceFile>()
  for (const program of programs) {
    const checker = program.getTypeChecker()
    for (const sf of program.getSourceFiles()) {
      if (sf.isDeclarationFile) continue
      const rel = toPosix(relative(root, resolve(sf.fileName)))
      if (rel.startsWith('packages/company-pack/src/') && !sfByRel.has(rel)) sfByRel.set(rel, sf)
    }
    for (const entryRel of entries) {
      const sf = program.getSourceFile(resolve(root, entryRel))
      const modSym = sf !== undefined ? checker.getSymbolAtLocation(sf) : undefined
      if (modSym === undefined) continue
      for (const exported of checker.getExportsOfModule(modSym)) {
        const target = resolvedAliasSymbol(exported, checker)
        for (const decl of target.declarations ?? []) {
          const declName = 'name' in decl ? (decl as { name?: ts.Node }).name : undefined
          const dName = declName !== undefined && ts.isIdentifier(declName) ? declName.text : undefined
          const declRel = toPosix(relative(root, resolve(decl.getSourceFile().fileName)))
          if (!dName || !declRel.startsWith('packages/company-pack/src/')) continue
          const set = namesByFile.get(declRel) ?? new Set()
          set.add(dName)
          namesByFile.set(declRel, set)
        }
      }
    }
  }
  for (const [rel, allowed] of namesByFile.entries()) {
    const sf = sfByRel.get(rel)
    if (sf === undefined) continue
    for (const stmt of sf.statements) {
      if (!hasAstModifier(stmt, ts.SyntaxKind.ExportKeyword)) continue
      if (ts.isFunctionDeclaration(stmt)) {
        const name = stmt.name?.text ?? 'default'
        if (!allowed.has(name) || JSDOC_PROTOCOL_EXPORTS.has(name)) continue
        checkJsDocParamsAndReturns(
          rel,
          sf,
          stmt.parameters,
          stmt.type,
          false,
          rawJsDocOf(sf.text, stmt),
          `exported function '${name}'`,
          stmt,
          violations,
        )
      } else if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt) || ts.isEnumDeclaration(stmt)) {
        if (!allowed.has(stmt.name.text)) continue
        checkJsDocDescribed(rel, sf, rawJsDocOf(sf.text, stmt), `exported type '${stmt.name.text}'`, stmt, violations)
      } else if (ts.isClassDeclaration(stmt)) {
        const name = stmt.name?.text ?? 'default'
        if (!allowed.has(name)) continue
        checkJsDocDescribed(rel, sf, rawJsDocOf(sf.text, stmt), `exported class '${name}'`, stmt, violations)
        for (const m of stmt.members) {
          const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) : undefined
          if (mods?.some(mod => mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword)) continue
          if (ts.isMethodDeclaration(m)) {
            if (ts.isComputedPropertyName(m.name)) continue
            const mName = m.name.getText(sf)
            if (mods?.some(mod => mod.kind === ts.SyntaxKind.StaticKeyword) && JSDOC_PROTOCOL_STATICS.has(mName)) continue
            checkJsDocParamsAndReturns(
              rel,
              sf,
              m.parameters,
              m.type,
              false,
              rawJsDocOf(sf.text, m),
              `exported method '${name}.${mName}'`,
              m,
              violations,
            )
          } else if (ts.isPropertyDeclaration(m) || ts.isGetAccessorDeclaration(m)) {
            if (ts.isComputedPropertyName(m.name)) continue
            const mName = m.name.getText(sf)
            if (mods?.some(mod => mod.kind === ts.SyntaxKind.StaticKeyword) && JSDOC_PROTOCOL_STATICS.has(mName)) continue
            checkJsDocDescribed(rel, sf, rawJsDocOf(sf.text, m), `exported member '${name}.${mName}'`, m, violations)
          }
        }
      } else if (ts.isVariableStatement(stmt)) {
        const raw = rawJsDocOf(sf.text, stmt)
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name) || !allowed.has(decl.name.text) || JSDOC_PROTOCOL_EXPORTS.has(decl.name.text)) continue
          const init = decl.initializer
          if (init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
            checkJsDocParamsAndReturns(
              rel,
              sf,
              init.parameters,
              init.type,
              init.type === undefined && decl.type !== undefined,
              raw,
              `exported const '${decl.name.text}'`,
              decl,
              violations,
            )
          } else {
            checkJsDocDescribed(rel, sf, raw, `exported const '${decl.name.text}'`, decl, violations)
          }
        }
      }
    }
  }
}

// ── R5: repo-wide `.credentials.yaml` parse monopoly (prevents BUG-881 / BUG-920 class secret leaks) ────

const CREDENTIALS_PARSE_OWNER = 'tools/lib/dev/rotate-seats.ts'
const CREDENTIALS_FILE_MARKER = '.credentials.yaml'
const CREDENTIALS_FILE_CONST_NAME = 'CREDENTIALS_FILE'
const CREDENTIALS_TEXT_HELPERS = new Set([
  'deepSeekApiKeyFromCredentialsText',
  'credentialKeyNamesFromCredentialsText',
])
const CREDENTIALS_FS_READ_CALLEES = new Set([
  'readFileSync',
  'readFile',
  'readHostLocalText',
  'readFileInsideState',
  'readTextInside',
  // BUG-929：别的 fs 读 API 同样是「读凭据」——名字名单必须含它们，否则换个 API 就绕过。
  'createReadStream',
  'open',
  'openSync',
  'read',
  'readSync',
  'readv',
  'readvSync',
])
const CREDENTIALS_SCAN_PREFIXES = ['packages/', 'tools/', 'checks/', 'probes/'] as const

function isNonReferenceIdentifier(cur: ts.Identifier): boolean {
  const parent = cur.parent
  if (ts.isPropertyAccessExpression(parent) && parent.name === cur) return true
  if (ts.isPropertyAssignment(parent) && parent.name === cur) return true
  if (ts.isBindingElement(parent) && parent.propertyName === cur) return true
  return false
}

function containsCredentialsSignal(node: ts.Node): boolean {
  let found = false
  const visit = (cur: ts.Node): void => {
    if (found) return
    // BUG-928：常量拼接（'.credentials' + '.yaml'）也算凭据信号——不再要求完整字面量。
    if (
      ts.isStringLiteral(cur)
      || ts.isNoSubstitutionTemplateLiteral(cur)
      || ts.isTemplateExpression(cur)
      || ts.isBinaryExpression(cur)
      || ts.isParenthesizedExpression(cur)
    ) {
      const value = staticStringValue(cur)
      if (value !== undefined && value.includes(CREDENTIALS_FILE_MARKER)) {
        found = true
        return
      }
    }
    if (
      (
        ts.isStringLiteral(cur)
        || ts.isNoSubstitutionTemplateLiteral(cur)
        || ts.isTemplateHead(cur)
        || ts.isTemplateMiddle(cur)
        || ts.isTemplateTail(cur)
      )
      && cur.text.includes(CREDENTIALS_FILE_MARKER)
    ) {
      found = true
      return
    }
    if (ts.isIdentifier(cur) && cur.text === CREDENTIALS_FILE_CONST_NAME && !isNonReferenceIdentifier(cur)) {
      found = true
      return
    }
    // BUG-928 同类：跨模块 helper 在别的文件里拼 `.credentials.yaml`，本文件只剩调用名
    // （如 `readFileSync(credentialsPath(home))`）——名字里的 credential 是最低成本的路径信号。
    if (ts.isIdentifier(cur) && /credential/i.test(cur.text) && !isNonReferenceIdentifier(cur)) {
      found = true
      return
    }
    ts.forEachChild(cur, visit)
  }
  visit(node)
  return found
}

/** 只在 AST 内求值「纯字面量」的字符串表达式（BUG-928 的拼接/模板识别用）；有动态部分返回 undefined。 */
function staticStringValue(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isParenthesizedExpression(node)) return staticStringValue(node.expression)
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) {
    return staticStringValue(node.expression)
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = staticStringValue(node.left)
    const right = staticStringValue(node.right)
    return left !== undefined && right !== undefined ? left + right : undefined
  }
  if (ts.isTemplateExpression(node)) {
    let out = node.head.text
    for (const span of node.templateSpans) {
      const value = staticStringValue(span.expression)
      if (value === undefined) return undefined
      out += value + span.literal.text
    }
    return out
  }
  return undefined
}

function containsIdentifierName(node: ts.Node, names: ReadonlySet<string>): boolean {
  if (names.size === 0) return false
  let found = false
  const visit = (cur: ts.Node): void => {
    if (found) return
    if (ts.isIdentifier(cur) && names.has(cur.text) && !isNonReferenceIdentifier(cur)) {
      found = true
      return
    }
    ts.forEachChild(cur, visit)
  }
  visit(node)
  return found
}

function callNameOf(call: ts.CallExpression): string | null {
  if (ts.isIdentifier(call.expression)) return call.expression.text
  if (ts.isPropertyAccessExpression(call.expression)) return call.expression.name.text
  return null
}

/**
 * BUG-926：fs 读函数的本地名（import 别名 / `const read = fs.readFileSync` 这类别名）也认。
 * 只按源码名字判会漏 `import { readFileSync as rf }` 与 `const read = fs.readFileSync`。
 */
function collectFsReadFunctionNames(sf: ts.SourceFile): Set<string> {
  const localNames = new Set<string>()
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
    const spec = stmt.moduleSpecifier.text
    if (spec !== 'node:fs' && spec !== 'node:fs/promises' && spec !== 'fs' && spec !== 'fs/promises') continue
    const bindings = stmt.importClause?.namedBindings
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue
    for (const el of bindings.elements) {
      const imported = (el.propertyName ?? el.name).text
      if (CREDENTIALS_FS_READ_CALLEES.has(imported)) localNames.add(el.name.text)
    }
  }
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer !== undefined) {
      const init = node.initializer
      if (ts.isIdentifier(node.name)) {
        const initializerIsRead = ts.isIdentifier(init)
          ? CREDENTIALS_FS_READ_CALLEES.has(init.text) || localNames.has(init.text)
          : ts.isPropertyAccessExpression(init) && CREDENTIALS_FS_READ_CALLEES.has(init.name.text)
        if (initializerIsRead) localNames.add(node.name.text)
      } else if (ts.isObjectBindingPattern(node.name)) {
        for (const el of node.name.elements) {
          if (!ts.isIdentifier(el.name)) continue
          const imported = el.propertyName !== undefined && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text
          if (CREDENTIALS_FS_READ_CALLEES.has(imported)) localNames.add(el.name.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return localNames
}

function isFsReadCall(call: ts.CallExpression, localReadNames: ReadonlySet<string>): boolean {
  const name = callNameOf(call)
  if (name === null) return false
  if (CREDENTIALS_FS_READ_CALLEES.has(name)) return true
  return ts.isIdentifier(call.expression) && localReadNames.has(name)
}

function unwrapValueParent(node: ts.Node): ts.Node {
  let cur: ts.Node = node
  while (cur.parent as ts.Node | undefined) {
    const p = cur.parent
    if (
      ts.isAwaitExpression(p)
      || ts.isParenthesizedExpression(p)
      || ts.isAsExpression(p)
      || ts.isSatisfiesExpression(p)
      || ts.isNonNullExpression(p)
    ) {
      cur = p
      continue
    }
    break
  }
  return cur
}

const CREDENTIALS_PARSE_OWNER_BASE = 'tools/lib/dev/rotate-seats'

function collectImportedCanonicalHelpers(sf: ts.SourceFile, normalizedFile: string): Set<string> {
  const locals = new Set<string>()
  const fromDir = posix.dirname(normalizedFile)
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
    if (stmt.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue
    const spec = stmt.moduleSpecifier.text
    if (!spec.startsWith('.')) continue
    const resolved = posix.normalize(posix.join(fromDir, spec)).replace(/\.(?:ts|js|mts|mjs)$/, '')
    if (resolved !== CREDENTIALS_PARSE_OWNER_BASE) continue
    const bindings = stmt.importClause?.namedBindings
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue
    for (const el of bindings.elements) {
      if (el.isTypeOnly) continue
      const imported = (el.propertyName ?? el.name).text
      if (CREDENTIALS_TEXT_HELPERS.has(imported)) locals.add(el.name.text)
    }
  }
  return locals
}

function isDirectCanonicalHelperCall(call: ts.CallExpression, importedHelpers: ReadonlySet<string>): boolean {
  return ts.isIdentifier(call.expression) && importedHelpers.has(call.expression.text)
}

type ConcreteFunctionNode =
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction
  | ts.MethodDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.ConstructorDeclaration

function isConcreteFunction(node: ts.Node): node is ConcreteFunctionNode {
  return ts.isFunctionDeclaration(node)
    || ts.isFunctionExpression(node)
    || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node)
    || ts.isGetAccessorDeclaration(node)
    || ts.isSetAccessorDeclaration(node)
    || ts.isConstructorDeclaration(node)
}

function scopeDeclaresName(scope: ts.Node, name: string, excludeNode?: ts.Node): boolean {
  if (isConcreteFunction(scope)) {
    for (const param of scope.parameters) {
      if (ts.isIdentifier(param.name) && param.name.text === name && param.name !== excludeNode) return true
    }
  }
  const stmts = ts.isSourceFile(scope) || ts.isBlock(scope)
    ? scope.statements
    : (isConcreteFunction(scope) && scope.body !== undefined && ts.isBlock(scope.body) ? scope.body.statements : [])
  for (const stmt of stmts) {
    if (!ts.isVariableStatement(stmt)) continue
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === name && decl.name !== excludeNode) return true
    }
  }
  return false
}

function collectScopeCredVars(scope: ts.Node, inherited: ReadonlySet<string>): Set<string> {
  const vars = new Set<string>()
  for (const name of inherited) {
    if (!scopeDeclaresName(scope, name)) vars.add(name)
  }
  let changed = true
  while (changed) {
    changed = false
    const checkExpr = (name: string, expr: ts.Expression): void => {
      if (!vars.has(name) && (containsCredentialsSignal(expr) || containsIdentifierName(expr, vars))) {
        vars.add(name)
        changed = true
      }
    }
    const visitLocal = (node: ts.Node, shadowed: ReadonlySet<string>): void => {
      if (node !== scope && isConcreteFunction(node)) return
      if (node !== scope && ts.isBlock(node)) {
        const innerShadowed = new Set(shadowed)
        for (const stmt of node.statements) {
          if (!ts.isVariableStatement(stmt)) continue
          for (const decl of stmt.declarationList.declarations) {
            if (ts.isIdentifier(decl.name)) innerShadowed.add(decl.name.text)
          }
        }
        ts.forEachChild(node, (child) => { visitLocal(child, innerShadowed) })
        return
      }
      if (ts.isParameter(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
        checkExpr(node.name.text, node.initializer)
      } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
        checkExpr(node.name.text, node.initializer)
      } else if (
        ts.isVariableDeclaration(node)
        && ts.isObjectBindingPattern(node.name)
        && node.initializer !== undefined
        && (containsCredentialsSignal(node.initializer) || containsIdentifierName(node.initializer, vars))
      ) {
        for (const element of node.name.elements) {
          if (ts.isIdentifier(element.name) && !vars.has(element.name.text)) {
            vars.add(element.name.text)
            changed = true
          }
        }
      } else if (
        ts.isBinaryExpression(node)
        && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isIdentifier(node.left)
        && !shadowed.has(node.left.text)
      ) {
        checkExpr(node.left.text, node.right)
      }
      ts.forEachChild(node, (child) => { visitLocal(child, shadowed) })
    }
    const emptyShadowed = new Set<string>()
    if (isConcreteFunction(scope)) {
      for (const param of scope.parameters) {
        if (ts.isIdentifier(param.name) && param.initializer !== undefined) checkExpr(param.name.text, param.initializer)
      }
      if (scope.body !== undefined) ts.forEachChild(scope.body, (child) => { visitLocal(child, emptyShadowed) })
    } else {
      ts.forEachChild(scope, (child) => { visitLocal(child, emptyShadowed) })
    }
  }
  return vars
}

/**
 * Inspect one source file for reads of `.credentials.yaml` (or `CREDENTIALS_FILE`) that bypass
 * canonical text helpers imported from `tools/lib/dev/rotate-seats.ts`.
 * Uses lexical-scope variable tracking so unrelated functions reusing local names never false-positive.
 */
export function findRawCredentialsParseViolations(relFile: string, text: string): StaticAuditViolation[] {
  const normalized = toPosix(relFile)
  if (normalized === CREDENTIALS_PARSE_OWNER || normalized === 'checks/lib/company-static-audit.ts') return []

  const sf = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const localReadNames = collectFsReadFunctionNames(sf)
  const importedHelpers = collectImportedCanonicalHelpers(sf, normalized)
  const violations: StaticAuditViolation[] = []

  const isConsumedByCanonicalHelperOnly = (varName: string, scope: ts.Node, declNode: ts.Node): boolean => {
    const state = { passedToCanonical: false, unsafeUse: false }
    const scan = (cur: ts.Node): void => {
      if (cur === declNode) return
      if (cur !== scope && (isConcreteFunction(cur) || ts.isBlock(cur)) && scopeDeclaresName(cur, varName, declNode)) {
        return
      }
      if (ts.isIdentifier(cur) && cur.text === varName && !isNonReferenceIdentifier(cur)) {
        const val = unwrapValueParent(cur)
        const vp = val.parent
        if (ts.isCallExpression(vp) && vp.arguments.includes(val as ts.Expression)) {
          if (isDirectCanonicalHelperCall(vp, importedHelpers)) {
            state.passedToCanonical = true
          } else {
            state.unsafeUse = true
          }
        } else {
          state.unsafeUse = true
        }
      }
      ts.forEachChild(cur, scan)
    }
    ts.forEachChild(scope, scan)
    return state.passedToCanonical && !state.unsafeUse
  }

  const walkScope = (node: ts.Node, credVars: ReadonlySet<string>): void => {
    if (ts.isCallExpression(node) && isFsReadCall(node, localReadNames)) {
      const readsCreds = node.arguments.some(
        arg => containsCredentialsSignal(arg) || containsIdentifierName(arg, credVars),
      )
      if (readsCreds) {
        const valueExpr = unwrapValueParent(node)
        const parent = valueExpr.parent
        let allowed = false
        if (ts.isCallExpression(parent) && parent.arguments.includes(valueExpr as ts.Expression)) {
          if (isDirectCanonicalHelperCall(parent, importedHelpers)) allowed = true
        } else if (ts.isVariableDeclaration(parent) && parent.initializer === valueExpr && ts.isIdentifier(parent.name)) {
          allowed = isConsumedByCanonicalHelperOnly(parent.name.text, findEnclosingScope(parent), parent.name)
        }
        if (!allowed) {
          const { line, col } = lineOf(sf, node)
          violations.push({
            rule: 'R5:no-raw-credentials-parse',
            file: normalized,
            line,
            col,
            message: 'Reading `.credentials.yaml` outside `tools/lib/dev/rotate-seats.ts` must pass directly to an imported canonical helper (`deepSeekApiKeyFromCredentialsText` / `credentialKeyNamesFromCredentialsText`)',
          })
        }
      }
    }
    ts.forEachChild(node, (child) => {
      if (isConcreteFunction(child) || ts.isBlock(child)) {
        walkScope(child, collectScopeCredVars(child, credVars))
      } else {
        walkScope(child, credVars)
      }
    })
  }

  walkScope(sf, collectScopeCredVars(sf, new Set()))
  return violations
}

function checkRepoRawCredentialsParse(root: string, violations: StaticAuditViolation[]): void {
  const files = existsSync(join(root, '.git'))
    ? [...new Set(
      execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      }).split('\0').map(file => file.replaceAll('\\', '/')),
    )].sort()
    : walkUnknownCastFiles(root).sort()

  for (const rel of files) {
    if (!/\.(?:[cm]?[jt]s|[jt]sx)$/u.test(rel)) continue
    if (!CREDENTIALS_SCAN_PREFIXES.some(prefix => rel.startsWith(prefix))) continue
    if (UNKNOWN_CAST_EXCLUDED_PREFIXES.some(prefix => `${rel}/`.startsWith(prefix))) continue
    const abs = resolve(root, rel)
    const stat = lstatSync(abs, { throwIfNoEntry: false })
    if (stat?.isFile() !== true) continue
    const text = readFileSync(abs, 'utf8')
    violations.push(...findRawCredentialsParseViolations(rel, text))
  }
}
