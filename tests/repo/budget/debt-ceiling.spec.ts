/**
 * 债务天花板与入口指纹（2026-12-09，FAQ 32 借鉴 A1）。
 *
 * 病类：**上限钉在 JSON / 配置里时可被一次改数静默上调**。实测（研究题 §4 G1）：
 *   static-audit 基线某个文件 2 → 7，`pnpm exec tsx checks/audit/company-static-audit.ts --strict` 仍 exit 0；
 *   `.oxlintrc.json` 把 `typescript/no-explicit-any` 从 `error` 改 `off`，没有任何门禁或 spec 会红。
 * 本档把「债务天花板」从建议变成机械棘轮：**只降不升**。下降无需改本表；上升必须改下面的常量，
 * 并在同一 diff 里写明日期与理由（常量旁注释），让"上调"成为一次显眼的、可审查的决定。
 *
 * 边界（不证明）：不证明存量的每一处债务都合理；不替代覆盖率棘轮与 static-audit 的逐文件判据；
 *   只钉聚合天花板与配置指纹，防止"改一个数/关一条规则"绕开既有棘轮。
 * 残余风险（盲审 2026-12-09）：天花板是**聚合量**——同 metric 内一处 +5、另一处 −5 可保持总和不变；
 *   要消掉它得逐文件镜像整份 JSON（第二事实源）或给整份基线做指纹（正常还债也会红）。取舍 = 保留聚合，
 *   把"两处同时改"的成本与显形度当作摩擦；逐文件判据仍归各自门禁（static-audit / coverage-ratchet）。
 *
 * 反证（2026-12-09 实跑）：
 *   ① static-audit 某文件 +5 → 本 spec 红（Aggregate 超天花板）；还原 → 绿。
 *   ② 规则改 `off` → 指纹断言红；还原 → 绿。
 *   ③ 无理由/文件级抑制 → 格式断言红；还原 → 绿。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { validateExemptionRecord, type ExemptionGovernanceRecord } from '../../../checks/lib/coverage-baseline.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { INLINE_EXEMPTION_REGISTRY, inlineExemptionValues } from '../../../tools/lib/core/inline-exemption-registry.ts'

// ── 钉住的天花板（只降不升；改动必须写日期 + 理由）──────────────────────────────
// 2026-12-26 W1-S1/S3/S4 收紧：srcAsUnknownAs 44->24、srcRecordUnknown 53->51（并纳管索引签名绕过）、
// testAsUnknownAs 155->154、unknownCast 204->183、jsonParseAs 清零并硬阻断。
// 2026-12-27 S3 收紧盈余与退役误报：退役 srcFailOpenUndefined（92.3%–96.2% FP）；
// srcAsUnknownAs 24->23、srcRecordUnknown 51->48、srcSilentCatchReturn 51->49、testAsNever 400->382、unknownCast 183->182。
/** 计数型 metric：file → count，聚合量上限。 */
// 2026-12-29 R4-W2：15 处高危 JSON 边界补 Zod safeParse 后收紧 srcAsUnknownAs 23->21、srcRecordUnknown 48->38。
const STATIC_AUDIT_CEILINGS = {
  srcAsUnknownAs: 21,
  srcRecordUnknown: 38,
  srcSilentCatchReturn: 49,
  srcUnfilteredFallbackCatch: 105,
  testAsNever: 382,
  testAsUnknownAs: 154,
  frozenHeaderReadAllowlist: 0,
  clientRawSlotRegisterAllowlist: 0,
  clientTopLevelCollectionAllowlist: 3,
} as const
/** 清单型 metric：数组长度上限（host 裸 fs 白名单与 safe-file 原生写原语白名单按条登记）。 */
const STATIC_AUDIT_LIST_CEILINGS = {
  hostDirectFsAllowlist: 3,
  hostRawFsMutatorAllowlist: 11,
} as const
const UNKNOWN_CAST_CEILING = 182
const COVERAGE_EXEMPTION_CEILING = 4
/** 覆盖率 v2 尺度无关域地板（域数/均值/最差域）+ 安全关键单钉地板（R4-W2 移除脆性 46 域原始求和）。 */
const COVERAGE_DOMAIN_MINIMUMS = {
  minDomainCount: 46,
  meanStatements: 94.97,
  meanBranches: 90.34,
  minDomainStatements: 69.79,
  minDomainBranches: 75.78,
} as const
const COVERAGE_PINNED_MINIMUMS = {
  statements: 1256.66,
  branches: 1203.42,
} as const
const COVERAGE_MIN_PINNED_FILES = 13
const EXPECTED_SKIPS_CEILING = 2
const JS_MJS_PERMANENT_CEILING = 4
const SUPPRESSION_CEILINGS = {
  // 2026-12-27 S3：统一 6 处 IME keyCode 229 到 src/client/contract/ime.ts，oxlint-disable-next-line 8->2。
  'oxlint-disable-next-line': 2,
  'eslint-disable-next-line': 4,
  // 2026-12-29 R4-W2：移除零生产调用的 StrictCompanyT 及 2 条编译期负例，@ts-expect-error 9->7（src/ 仍为 0）。
  '@ts-expect-error': 7,
  '@ts-ignore': 0,
  // +1（2026-12-14）：verdict 头行解析的审计孪生 `tools/lib/company/quality-loop.ts` 不能 import
  // `src/lib`（keyless seam 禁跨面依赖），只能同语义孪生；三解析器 parity spec 钉死。
  'jscpd:ignore-start': 4,
} as const
// 规则集指纹：任何规则增删/降级/override 面变化都会改变 SHA-256（剥注释、筛 off、严重度归一、键排序）。
// 2026-12-09 实测值。更新指纹 = 一次显式决定（规则调整请在同 diff 里说明）。
const LINT_CONFIG_PINS = {
  mainSha256: '10b380daa4b032c3ab3129c23e92105ea8ea7390a28f183bf43f23be17a98ade',
  stagedSha256: '17a38070cad1946bff36e7526a7f48c4e1e321c5745e717c76c4213c7cd754d1',
  overrideRuleCounts: [69, 9, 7, 8, 10],
} as const

const SUPPRESSION_SCAN_ROOTS = ['packages', 'checks', 'tools', 'probes', 'tests'] as const
const SUPPRESSION_SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'vendor'])
const EXPECTED_INLINE_CEILINGS: Readonly<Record<string, number>> = {
  archiveReadmeExempt: 3,
  flakeAllowedSkipFiles: 1,
  retiredPathAutoAllow: 7,
  testsLiteralsAllow: 3,
  toolTimeoutExemptFiles: 1,
  trackedPortabilityAllowPrefixes: 3,
}

type Json = Record<string, unknown>

function readJson(rel: string): Json {
  return JSON.parse(readFileSync(join(ROOT, rel), 'utf8')) as Json
}

/** 逐值求和（忽略非数值叶子；`_comment` 等说明字段不参与）。 */
function sumCounts(value: Json): number {
  let total = 0
  for (const entry of Object.values(value)) {
    if (typeof entry === 'number' && Number.isFinite(entry)) total += entry
  }
  return total
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  // 构建产物不是源码（`packages/company-pack/lib/**` 是 .gitignore 覆盖的 tsc 输出）。
  if (dir === 'packages/company-pack/lib') return out
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SUPPRESSION_SKIP_DIRS.has(entry.name)) continue
      sourceFiles(`${dir}/${entry.name}`, out)
      continue
    }
    if (/\.(?:ts|tsx|mjs|js)$/.test(entry.name)) out.push(`${dir}/${entry.name}`)
  }
  return out
}

function normalizeSeverity(value: unknown): unknown {
  if (typeof value === 'string') return value === 'error' ? 2 : value === 'warn' ? 1 : value === 'off' ? 0 : value
  if (Array.isArray(value)) {
    const list: unknown[] = value
    return [normalizeSeverity(list[0]), ...list.slice(1)]
  }
  return value
}

function canonicalRules(rules: Json | undefined): Json {
  const out: Json = {}
  for (const key of Object.keys(rules ?? {}).sort()) {
    const value = normalizeSeverity((rules ?? {})[key])
    if (value === 0 || value === 'off') continue
    out[key] = value
  }
  return out
}

/** 语义规范化（不看注释/格式）：规则、override 面、ignorePatterns、options 全部参与指纹。 */
function canonicalConfig(config: Json): unknown {
  const rest: Json = { ...config }
  delete rest.$schema
  const out: Json = {}
  // 顶层每个键都参与指纹（`rules` / `settings` 等同样能放宽生效面），不白名单化。
  for (const key of Object.keys(rest).sort()) {
    if (key === 'overrides') {
      out.overrides = ((rest.overrides ?? []) as Json[]).map((override) => {
        const entry: Json = {}
        for (const field of Object.keys(override).sort()) {
          entry[field] = field === 'rules' ? canonicalRules(override.rules as Json | undefined) : override[field]
        }
        return entry
      })
    } else {
      out[key] = key === 'rules' ? canonicalRules(rest.rules as Json | undefined) : rest[key]
    }
  }
  return out
}

function lintConfig(rel: string): { sha256: string; ruleCounts: number[]; raw: Json } {
  const result = ts.readConfigFile(join(ROOT, rel), path => readFileSync(path, 'utf8'))
  if (result.error !== undefined) {
    const message = ts.flattenDiagnosticMessageText(result.error.messageText, '\n')
    throw new Error(`${rel} 不是可解析的 JSONC：${message}`)
  }
  const raw = result.config as Json
  const sha256 = createHash('sha256').update(JSON.stringify(canonicalConfig(raw))).digest('hex')
  const ruleCounts = ((raw.overrides ?? []) as Json[]).map(override => Object.keys((override.rules ?? {}) as Json).length)
  return { sha256, ruleCounts, raw }
}

function expectedSkips(): string[] {
  const runner = readFileSync(join(ROOT, 'checks/run-gates.ts'), 'utf8')
  const block = /const EXPECTED_SKIPS = new Set\(\[([\s\S]*?)\]\)/.exec(runner)
  if (block === null) throw new Error('checks/run-gates.ts 里找不到 EXPECTED_SKIPS 字面量——门禁形状变了，先更新本 spec')
  return [...(block[1] ?? '').matchAll(/'([^']+)'/g)].map(match => match[1] ?? '')
}

interface SuppressionScan {
  readonly counts: Record<string, number>
  readonly problems: string[]
}

/**
 * 扫描抑制指令：覆盖 `disable-line` / `disable-next-line` / 文件级 `disable` / 块注释，
 * 以及 `@ts-ignore` / `@ts-nocheck`。只有「带具体规则名 + ≥10 字符理由的 disable-next-line」合法；
 * 其余形态一律判红（它们要么吞掉整文件、要么无名、要么无理由）。
 * 边界：行内字符串若写出指令形状会被计入（文本级检查的已知代价，已知一例用登记处理）。
 */
function scanSuppressions(): SuppressionScan {
  const counts: Record<string, number> = {
    'oxlint-disable-next-line': 0,
    'eslint-disable-next-line': 0,
    '@ts-expect-error': 0,
    '@ts-ignore': 0,
    'jscpd:ignore-start': 0,
  }
  const problems: string[] = []
  const files = SUPPRESSION_SCAN_ROOTS.flatMap(root => sourceFiles(root))
  const DISABLE = /(?:\/\/|\/\*)\s*((?:oxlint|eslint)-disable[a-z-]*)\b([^\n]*)/g
  // 多行块注释：`/*` 与指令可能分行写；oxlint 的指令解析会把前导换行/空白吃掉，仍按文件级生效。
  const BLOCK = /\/\*[\s\S]*?\*\//g
  for (const rel of files) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n')
    let jscpdStarts = 0
    let jscpdEnds = 0
    lines.forEach((line, index) => {
      const where = `${rel}:${String(index + 1)}`
      for (const match of line.matchAll(DISABLE)) {
        const form = match[1] ?? ''
        const rest = (match[2] ?? '').trim()
        if (form === 'oxlint-disable-next-line' || form === 'eslint-disable-next-line') {
          counts[form] = (counts[form] ?? 0) + 1
          const shaped = /^(@?[A-Za-z0-9][\w@/.-]*)\s+--\s+(.+)$/.exec(rest)
          if (shaped === null) {
            problems.push(`${where}：${form} 必须写成「规则名 + -- 理由」（当前：${JSON.stringify(rest)}）`)
          } else if ((shaped[2] ?? '').trim().length < 10) {
            problems.push(`${where}：${form} 的理由少于 10 个字符（当前：${JSON.stringify(shaped[2])}）`)
          }
        } else {
          problems.push(`${where}：禁 ${form}（只允许带规则名的 \`disable-next-line\`；文件级/行内块禁用会吞掉未来整片代码）`)
        }
      }
      if (/\/\/\s*@ts-expect-error\b/.test(line)) {
        counts['@ts-expect-error'] = (counts['@ts-expect-error'] ?? 0) + 1
        const description = (/\/\/\s*@ts-expect-error\b(.*)$/.exec(line)?.[1] ?? '').trim()
        if (description.length < 10) problems.push(`${where}：@ts-expect-error 缺 ≥10 字符的说明`)
      }
      if (/\/\/\s*@ts-ignore\b/.test(line)) {
        counts['@ts-ignore'] = (counts['@ts-ignore'] ?? 0) + 1
        problems.push(`${where}：禁 @ts-ignore（用 @ts-expect-error + 说明）`)
      }
      if (/\/\/\s*@ts-nocheck\b/.test(line)) problems.push(`${where}：禁 @ts-nocheck（整文件放弃类型检查）`)
      if (/\/\*\s*jscpd:ignore-start\b/.test(line)) {
        counts['jscpd:ignore-start'] = (counts['jscpd:ignore-start'] ?? 0) + 1
        jscpdStarts += 1
        const reason = line.slice(line.indexOf('jscpd:ignore-start') + 'jscpd:ignore-start'.length)
        if (!/^\s+--\s+\S/.test(reason)) problems.push(`${where}：jscpd:ignore-start 缺 -- 理由`)
      }
      if (/\/\*\s*jscpd:ignore-end\b/.test(line)) jscpdEnds += 1
    })
    if (jscpdStarts !== jscpdEnds) problems.push(`${rel}：jscpd 豁免区间不成对（start ${String(jscpdStarts)} / end ${String(jscpdEnds)}）`)
    const text = readFileSync(join(ROOT, rel), 'utf8')
    for (const block of text.matchAll(BLOCK)) {
      const directive = /((?:oxlint|eslint)-disable[a-z-]*)/.exec(block[0])
      if (directive === null) continue
      const line = text.slice(0, block.index).split('\n').length
      problems.push(`${rel}:${String(line)}：禁块注释形式的 ${directive[1] ?? ''}（多行块同样会吞掉整片代码）`)
    }
  }
  if (files.length === 0) problems.push('抑制扫描语料为空——路径改名后本 spec 会静默全绿')
  return { counts, problems: [...new Set(problems)] }
}

describe('债务天花板（只降不升）', () => {
  // 负例留证 2026-12-25：BUG-1182 —— R8-F3 在 static-audit-baselines.json 新增
  // ratchetExemptionMeta / unknownCastExemptionMeta 两族，未同步本 spec 的 metric 清单 →
  // `pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts` 1 failed（14 vs 12）；排除元数据族后绿。
  it('BUG-1182：static-audit 各 metric 的聚合量不超天花板，且 metric 清单不漂移', () => {
    const baseline = readJson('checks/lib/static-audit-baselines.json')
    const expectedMetrics = [...Object.keys(STATIC_AUDIT_CEILINGS), ...Object.keys(STATIC_AUDIT_LIST_CEILINGS)].sort()
    // BUG-1182：豁免治理元数据族不是计数型 metric——R8-F3 新增的两族也要排除（否则 14 ≠ 12）。
    const metadataKeys = new Set(['allowlistMeta', 'unknownCastExemptionMeta', 'ratchetExemptionMeta'])
    const metrics = Object.keys(baseline)
      .filter(key => !metadataKeys.has(key) && typeof baseline[key] === 'object' && baseline[key] !== null)
      .sort()
    expect(metrics, 'static-audit 的 metric 清单变了：新增债务族必须显式更新本 spec 的天花板').toEqual(expectedMetrics)
    const rawAllowlistMeta = baseline.allowlistMeta
    const allowlistMeta: Record<string, unknown> = (
      rawAllowlistMeta !== null && typeof rawAllowlistMeta === 'object' && !Array.isArray(rawAllowlistMeta)
        ? Object.fromEntries(Object.entries(rawAllowlistMeta))
        : {}
    )
    const governedAllowlist = new Set<string>([
      ...((baseline.hostDirectFsAllowlist ?? []) as string[]),
      ...((baseline.hostRawFsMutatorAllowlist ?? []) as string[]),
      ...Object.keys(baseline.frozenHeaderReadAllowlist ?? {}),
      ...Object.keys(baseline.clientRawSlotRegisterAllowlist ?? {}),
      ...Object.keys(baseline.clientTopLevelCollectionAllowlist ?? {}),
    ])
    for (const rel of [...governedAllowlist].sort()) {
      const entry = allowlistMeta[rel]
      const record: ExemptionGovernanceRecord | undefined = (
        entry !== null && typeof entry === 'object' && !Array.isArray(entry)
          ? {
            reason: typeof Reflect.get(entry, 'reason') === 'string' ? String(Reflect.get(entry, 'reason')) : undefined,
            expiresAt: typeof Reflect.get(entry, 'expiresAt') === 'string' ? String(Reflect.get(entry, 'expiresAt')) : undefined,
            reviewBy: typeof Reflect.get(entry, 'reviewBy') === 'string' ? String(Reflect.get(entry, 'reviewBy')) : undefined,
            approver: typeof Reflect.get(entry, 'approver') === 'string' ? String(Reflect.get(entry, 'approver')) : undefined,
          }
          : undefined
      )
      expect(validateExemptionRecord(rel, record), `${rel} allowlistMeta 必须合规且未过期`).toEqual([])
    }
    expect(Object.keys(allowlistMeta).sort()).toEqual([...governedAllowlist].sort())
    for (const [metric, ceiling] of Object.entries(STATIC_AUDIT_CEILINGS)) {
      // 形状守卫：本 spec 只认「file → count」两层的 number 叶子；嵌套或非数值会让聚合量归零而静默变绿。
      const malformed = Object.entries((baseline[metric] ?? {}) as Json)
        .filter(([, value]) => typeof value !== 'number' || !Number.isFinite(value))
        .map(([file]) => file)
      expect(malformed, `${metric} 的基线结构变了（出现非 number 叶子）——先更新本 spec 的聚合口径，别让天花板静默失效`).toEqual([])
      const actual = sumCounts((baseline[metric] ?? {}) as Json)
      expect(actual, `${metric} 债务从天花板 ${String(ceiling)} 升到 ${String(actual)}——上调必须改本 spec 并写理由`).toBeLessThanOrEqual(ceiling)
    }
    for (const [metric, ceiling] of Object.entries(STATIC_AUDIT_LIST_CEILINGS)) {
      const list = baseline[metric]
      expect(Array.isArray(list), `${metric} 应为清单（数组）；形状变了先同步本 spec`).toBe(true)
      const malformed = (list as unknown[]).filter(item => typeof item !== 'string')
      expect(malformed, `${metric} 清单里出现非字符串条目——先更新本 spec 的聚合口径`).toEqual([])
      expect((list as unknown[]).length, `${metric} 清单从天花板 ${String(ceiling)} 增到 ${String((list as unknown[]).length)}`).toBeLessThanOrEqual(ceiling)
    }
  })

  it('unknown-cast 棘轮总数不超天花板', () => {
    const baseline = readJson('checks/lib/no-unknown-casts-baseline.json')
    const malformed = Object.entries(baseline)
      .filter(([, entry]) => (entry ?? null) === null || typeof entry !== 'object'
        || Object.values(entry as Json).some(value => typeof value !== 'number' || !Number.isFinite(value)))
      .map(([file]) => file)
    expect(malformed, 'unknown-cast 基线结构变了（应为 file → 指纹 → count）——本 spec 的聚合口径要同步').toEqual([])
    const total = Object.values(baseline).reduce<number>((sum, entry) => sum + sumCounts((entry ?? {}) as Json), 0)
    expect(total, `unknown-cast 从天花板 ${String(UNKNOWN_CAST_CEILING)} 升到 ${String(total)}`).toBeLessThanOrEqual(UNKNOWN_CAST_CEILING)
  })

  it('覆盖率豁免 / skip 白名单 / .mjs 闭集 / 死链天花板都不超上限', () => {
    const coverage = readJson('checks/lib/coverage-baseline.json')
    expect(((coverage.exemptions ?? []) as unknown[]).length).toBeLessThanOrEqual(COVERAGE_EXEMPTION_CEILING)
    expect(coverage.version).toBe(2)
    const domainFloors = Object.values((coverage.domains ?? {}) as Json)
    expect(domainFloors.length, `覆盖域数量低于下限 ${String(COVERAGE_DOMAIN_MINIMUMS.minDomainCount)}`).toBeGreaterThanOrEqual(COVERAGE_DOMAIN_MINIMUMS.minDomainCount)
    const stmtValues = domainFloors.map(entry => Number((entry as Json).statements ?? 0))
    const branchValues = domainFloors.map(entry => Number((entry as Json).branches ?? 0))
    const meanStmt = stmtValues.reduce((sum, v) => sum + v, 0) / Math.max(1, stmtValues.length)
    const meanBranch = branchValues.reduce((sum, v) => sum + v, 0) / Math.max(1, branchValues.length)
    const minStmt = Math.min(...stmtValues)
    const minBranch = Math.min(...branchValues)
    expect(meanStmt, `域语句覆盖均值从 ${String(COVERAGE_DOMAIN_MINIMUMS.meanStatements)} 降到 ${meanStmt.toFixed(2)}`).toBeGreaterThanOrEqual(COVERAGE_DOMAIN_MINIMUMS.meanStatements)
    expect(meanBranch, `域分支覆盖均值从 ${String(COVERAGE_DOMAIN_MINIMUMS.meanBranches)} 降到 ${meanBranch.toFixed(2)}`).toBeGreaterThanOrEqual(COVERAGE_DOMAIN_MINIMUMS.meanBranches)
    expect(minStmt, `最差域语句覆盖从 ${String(COVERAGE_DOMAIN_MINIMUMS.minDomainStatements)} 降到 ${minStmt.toFixed(2)}`).toBeGreaterThanOrEqual(COVERAGE_DOMAIN_MINIMUMS.minDomainStatements)
    expect(minBranch, `最差域分支覆盖从 ${String(COVERAGE_DOMAIN_MINIMUMS.minDomainBranches)} 降到 ${minBranch.toFixed(2)}`).toBeGreaterThanOrEqual(COVERAGE_DOMAIN_MINIMUMS.minDomainBranches)
    const pinnedFloors = Object.values((coverage.pinnedFiles ?? {}) as Json)
    expect(pinnedFloors.length).toBeGreaterThanOrEqual(COVERAGE_MIN_PINNED_FILES)
    const pinStatements = pinnedFloors.reduce<number>((sum, entry) => sum + Number((entry as Json).statements ?? 0), 0)
    const pinBranches = pinnedFloors.reduce<number>((sum, entry) => sum + Number((entry as Json).branches ?? 0), 0)
    expect(pinStatements, `安全关键文件单钉覆盖总和从下限 ${COVERAGE_PINNED_MINIMUMS.statements} 降到 ${pinStatements}`).toBeGreaterThanOrEqual(COVERAGE_PINNED_MINIMUMS.statements)
    expect(pinBranches, `安全关键文件单钉分支总和从下限 ${COVERAGE_PINNED_MINIMUMS.branches} 降到 ${pinBranches}`).toBeGreaterThanOrEqual(COVERAGE_PINNED_MINIMUMS.branches)
    expect(expectedSkips().length).toBeLessThanOrEqual(EXPECTED_SKIPS_CEILING)
    const allowlist = readJson('checks/gates/lib/js-mjs-allowlist.json')
    expect(((allowlist.permanent ?? []) as unknown[]).length).toBeLessThanOrEqual(JS_MJS_PERMANENT_CEILING)
    expect(((allowlist.transitional ?? []) as unknown[]).length, '.mjs 过渡例外必须保持清零').toBe(0)
    const linkDebt = readJson('checks/gates/lib/link-debt.json')
    expect(Number(linkDebt.moved ?? 0)).toBeLessThanOrEqual(0)
    expect(Number(linkDebt.live ?? 0), '活层死链必须为 0').toBeLessThanOrEqual(0)
  })

  it('inline 豁免登记表：组集合、ceiling、reason/expiresAt/approver 全部合规且只降不升', () => {
    const groups = Object.keys(INLINE_EXEMPTION_REGISTRY).sort()
    expect(groups).toEqual([
      'archiveReadmeExempt',
      'flakeAllowedSkipFiles',
      'retiredPathAutoAllow',
      'testsLiteralsAllow',
      'toolTimeoutExemptFiles',
      'trackedPortabilityAllowPrefixes',
    ])
    let total = 0
    for (const [group, block] of Object.entries(INLINE_EXEMPTION_REGISTRY)) {
      // 钉住当前上限；新增条目必须同 diff 改这里的预期（一次显式审查）。
      expect(block.ceiling, `${group} 的 ceiling 被改动——inline 豁免只能降，不能靠上调放行`)
        .toBe(EXPECTED_INLINE_CEILINGS[group])
      expect(block.entries.length, `${group} 的 inline 豁免数超过了 ceiling`).toBeLessThanOrEqual(block.ceiling)
      const values = new Set<string>()
      for (const record of block.entries) {
        expect(values.has(record.value), `${group} 重复登记 ${record.value}`).toBe(false)
        values.add(record.value)
        // 不传 today：使用当前日期，到期后这条会红（不能用写死的 2026-12-25 让过期闸失效）。
        expect(validateExemptionRecord(`${group}:${record.value}`, record)).toEqual([])
      }
      expect([...inlineExemptionValues(group as keyof typeof INLINE_EXEMPTION_REGISTRY)].sort())
        .toEqual([...values].sort())
      total += block.entries.length
    }
    expect(total, 'inline 豁免总数只能下降；新增必须显式改 registry ceiling 并审查').toBeLessThanOrEqual(18)
  })

  it('lint 规则集指纹与 override 规则数（改规则必须显式更新指纹）', () => {
    const main = lintConfig('.oxlintrc.json')
    expect(main.sha256, '.oxlintrc.json 规则集变了（增删/降级/override 面变动）——确认不是削弱后更新指纹').toBe(LINT_CONFIG_PINS.mainSha256)
    expect(main.ruleCounts).toEqual([...LINT_CONFIG_PINS.overrideRuleCounts])
    const staged = lintConfig('.oxlintrc.staged.json')
    expect(staged.sha256, '.oxlintrc.staged.json 变了——pre-commit 快检面同样不许被静默松绑').toBe(LINT_CONFIG_PINS.stagedSha256)
  })

  it('抑制指令：四族计数不超上限，且全部带规则名与理由', () => {
    const scan = scanSuppressions()
    expect(scan.problems, scan.problems.join('\n')).toEqual([])
    for (const [family, ceiling] of Object.entries(SUPPRESSION_CEILINGS)) {
      const actual = scan.counts[family] ?? 0
      expect(actual, `${family} 从天花板 ${String(ceiling)} 增到 ${String(actual)}——新增抑制必须改本 spec 并写理由`).toBeLessThanOrEqual(ceiling)
    }
  })
})
