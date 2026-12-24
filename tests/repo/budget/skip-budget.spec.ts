/**
 * skip 预算守卫（R5-16；2026-11-03 A- 批次）。
 *
 * 病类：`describe.skipIf` / `it.skip` / `it.todo` 静默增长，跳过 = 假绿。规则（docs/testing.md §3.6）：
 * 自跳过不是成本信号；新增 skip 须配「预期 N 个真跑」守卫，全跳 = 假绿。
 * 2026-12-09（FAQ 32 借鉴 A2）：`it.todo` 与 skip 同族——没跑但看起来绿，一并纳管。
 * 本档是**声明守卫**：允许的 skip 文件必须登记在这里并写明预期；新 skip 未登记即红。
 * 它不证明被跳过用例真跑过——那由 dev home 的 `pnpm test`（0 skipped）与各 spec 头注负责。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

/** 允许的 skip/todo：dev-only live 台账；另一条是源码解析夹具里的字符串（非真 todo，预期 0 例）。 */
const ALLOWED = new Map([
  ['tests/lib/accounting/ledger.spec.ts', 'dev-only live 台账：预期 3 例（dev home）/ 0 例（fresh clone）'],
  ['tests/tools/refactor-drift.spec.ts', '源码解析夹具字符串里的 it.todo（非真用例）：预期 0 例'],
])
export const SKIP_BUDGET_TOKENS: readonly RegExp[] = [
  /\b(?:describe|it|test|[A-Za-z0-9_]*[Tt]est)\.(?:skipIf|runIf|skip|todo|only)\(/,
]
/** 登记文件里 `it.todo(` 的**声明**出现次数（0 = 只允许夹具字符串那一处由 fixture 计数声明）。 */
const DECLARED_TODO = new Map([
  ['tests/lib/accounting/ledger.spec.ts', 0],
  ['tests/tools/refactor-drift.spec.ts', 1],
])

function specFiles(): string[] {
  const out: string[] = []
  const walk = (rel: string): void => {
    for (const entry of readdirSync(join(ROOT, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`
      if (entry.isDirectory()) walk(child)
      else if (/\.(?:spec\.tsx?|test\.ts)$/.test(entry.name) && child !== 'tests/repo/budget/skip-budget.spec.ts') {
        out.push(child)
      }
    }
  }
  walk('tests')
  return out
}

/** `describe.skipIf(...)` 回调体（从 `=> {` 到匹配的 `}`）；找不到返回空串。 */
function skippedBlock(text: string): string {
  const at = text.search(/describe\.skipIf\(/)
  if (at < 0) return ''
  const arrow = text.indexOf('=>', at)
  if (arrow < 0) return ''
  const open = text.indexOf('{', arrow)
  if (open < 0) return ''
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') {
      depth--
      if (depth === 0) return text.slice(open + 1, i)
    }
  }
  return ''
}

describe('skip 预算（新增 skip 必须登记预期 N）', () => {
  it('只有登记过的 spec 允许 skip，且登记文件写明预期', () => {
    const offenders = specFiles().filter((rel) => {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      return SKIP_BUDGET_TOKENS.some(token => token.test(text))
    })
    expect([...offenders].sort()).toEqual([...ALLOWED.keys()].sort())
    for (const [rel, expectation] of ALLOWED) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      expect(text, `${rel} 缺“skip 预期”注释`).toContain('skip 预期')
      expect(text, `${rel} 的 skip 预期注释缺“预期 N 例”`).toMatch(/skip 预期：[^\n]*?\d+\s*例/)
      expect(expectation.length).toBeGreaterThan(0)
    }
  })

  it('todo 出现次数必须与声明一致（血统登记：夹具 1 处；往登记文件里加真 todo 会红）', () => {
    for (const [rel, declared] of DECLARED_TODO) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      const occurrences = (text.match(/\b(?:describe|it|test)\.todo\(/g) ?? []).length
      expect(occurrences, `${rel} 的 todo 出现次数从声明值 ${String(declared)} 变为 ${String(occurrences)}——新增/删除都要同步 DECLARED_TODO`).toBe(declared)
    }
  })

  it('登记的 skip 块里 it 数必须等于注释的预期 N（防静默加例）', () => {
    for (const rel of ALLOWED.keys()) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      const count = (skippedBlock(text).match(/\bit\(/g) ?? []).length
      const expected = /skip 预期：[^\n]*?(\d+)\s*例/.exec(text)?.[1]
      expect(expected, `${rel} 缺“预期 N 例”`).toBeDefined()
      expect(count, `${rel} 的 skip 块有 ${String(count)} 个 it，注释预期 ${String(expected)} 例`).toBe(Number(expected))
    }
  })

  it('扩展正则捕获 .only / .runIf 与自定义 *Test.skip，同时放行 check.skip', () => {
    const matchesBudget = (sample: string): boolean => SKIP_BUDGET_TOKENS.some(token => token.test(sample))
    expect(matchesBudget(['it', ".only('focused', () => {})"].join(''))).toBe(true)
    expect(matchesBudget(['describe', ".runIf(flag)('cond', () => {})"].join(''))).toBe(true)
    expect(matchesBudget(['clientTest', ".skip('bypassed', () => {})"].join(''))).toBe(true)
    expect(matchesBudget(['fullCompanyClientTest', ".todo('deferred')"].join(''))).toBe(true)
    expect(matchesBudget("check.skip('V3 跳过', '无输入面')")).toBe(false)
  })

  it('全层禁 retry：vitest 配置显式 retry: 0，且 spec/test 用例选项禁设正整数/布尔/对象 retry', () => {
    const positiveRetryConfig = /\bretry\s*:\s*(?:[1-9]\d*|true|\{[^{}]*\bcount\s*:\s*[1-9]\d*)/
    for (const cfg of ['vitest.config.ts', 'vitest.checks.config.ts']) {
      const text = readFileSync(join(ROOT, cfg), 'utf8')
      expect(text, `${cfg} 必须显式声明 retry: 0`).toMatch(/\bretry\s*:\s*0\b/)
      expect(text, `${cfg} 禁止设置正整数/布尔/对象 retry`).not.toMatch(positiveRetryConfig)
    }

    const files = specFiles()
    expect(files.length, 'specFiles 不得为空（防空集假绿）').toBeGreaterThan(0)
    const caseRetryRe = new RegExp([
      String.raw`\b(?:describe|it|test|[A-Za-z0-9_]*[Tt]est)(?:\.[A-Za-z]+)*\s*\(\s*`,
      String.raw`(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\x60(?:\\.|[^\x60\\])*\x60)\s*,\s*`,
      String.raw`\{[^{}]*\bretry\s*:\s*(?:[1-9]\d*|true|\{[^{}]*\bcount\s*:\s*[1-9]\d*)`,
    ].join(''))
    const offenders = files.filter(rel => caseRetryRe.test(readFileSync(join(ROOT, rel), 'utf8')))
    expect(offenders, '禁止在用例选项中设置正整数/布尔/对象 retry 洗绿').toEqual([])

    // 负控自证：覆盖单行/多行/标题含逗号/修饰符/Vitest 4 对象写法，同时放行回调体对象字段与 retry: 0
    expect(positiveRetryConfig.test('retry: { count: 2, delay: 100 }')).toBe(true)
    expect(positiveRetryConfig.test('retry: { count: 0 }')).toBe(false)
    expect(caseRetryRe.test(['it', "('flaky', { retry: 2 }, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['test', "('flaky', { timeout: 5000, retry: 1 }, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['it', "('flaky', {\n  retry: 2\n}, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['it', "('a, b', { retry: 2 }, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['it', ".concurrent('flaky', { retry: 2 }, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['it', "('flaky', { retry: { count: 2, delay: 50 } }, () => {})"].join(''))).toBe(true)
    expect(caseRetryRe.test(['it', "('zero', { retry: 0 }, () => {})"].join(''))).toBe(false)
    expect(caseRetryRe.test(['it', "('zero-obj', { retry: { count: 0 } }, () => {})"].join(''))).toBe(false)
    expect(caseRetryRe.test("it('domain', () => { const cfg = { retry: 2 }; expect(cfg.retry).toBe(2) })")).toBe(false)
    expect(caseRetryRe.test("it('domain-opts', { timeout: 5000 }, () => { const cfg = { retry: 2 }; expect(cfg.retry).toBe(2) })")).toBe(false)
  })
})
