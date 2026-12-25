/**
 * YAML 标量解析（`/req check` 与 bootstrap 的共用口径）。
 *
 * 判据：`productType: "business-software" # 默认` 这类合法 YAML 必须解析为 `business-software`；
 * 引号内的 `#` 不算注释。红配方 = 退回落 `\S+` 正则（引号/注释被算进 id）。
 */
import { describe, expect, it } from 'vitest'
import { yamlScalar, yamlScalarOrProblem } from '../../../packages/company-pack/src/lib/docs/yaml-scalar.ts'

describe('yamlScalar', () => {
  it('去成对引号与行尾注释', () => {
    expect(yamlScalar('"business-software" # 默认')).toBe('business-software')
    expect(yamlScalar("'hardware-software'")).toBe('hardware-software')
    expect(yamlScalar('business-software # 默认')).toBe('business-software')
    expect(yamlScalar('  business-software  ')).toBe('business-software')
    expect(yamlScalar('"a # b"')).toBe('a # b')
  })

  it('空值与模板占位原样返回（占位判定归调用方）', () => {
    expect(yamlScalar('')).toBe('')
    expect(yamlScalar('   ')).toBe('')
    expect(yamlScalar('<类型 id>')).toBe('<类型 id>')
  })
})

// 负例留证 2026-11-24：让 yamlScalarOrProblem 对未闭合/带尾巴引号报 null ⇒ 本组红。BUG-368
describe('yamlScalar 坏引号（BUG-368）', () => {
  it('未闭合 / 带非注释尾巴 → problem，宽松版按未声明返回空串', () => {
    expect(yamlScalarOrProblem("'abc")).toEqual({ value: "'abc", problem: 'unbalanced-quote' })
    expect(yamlScalarOrProblem("'a' trailing")).toEqual({ value: 'a', problem: 'trailing-after-quote' })
    expect(yamlScalarOrProblem('a "unbalanced')).toEqual({ value: 'a "unbalanced', problem: null })
    expect(yamlScalar("'abc")).toBe('')
    expect(yamlScalar("'a' trailing")).toBe('')
  })

  // 负例留证 2026-12-23：BUG-1041 —— yamlScalarOrProblem 漏反转义、漏支持 Tab/# 注释且误放行 "foo"#bar。
  it('闭合后接注释仍合法；转义引号正确反转义；支持 Tab/# 与拒 "foo"#bar（BUG-1041）', () => {
    expect(yamlScalarOrProblem("'a' # note")).toEqual({ value: 'a', problem: null })
    expect(yamlScalarOrProblem('"a \\"quoted\\" b"')).toEqual({ value: 'a "quoted" b', problem: null })
    // 单引号成对转义（YAML `''`）应反转义为单引号。
    expect(yamlScalarOrProblem("'It''s a'")).toEqual({ value: "It's a", problem: null })
    // 合法反斜杠转义（Windows 路径）正确反转义。
    expect(yamlScalarOrProblem('"C:\\\\Tools\\\\"')).toEqual({ value: 'C:\\Tools\\', problem: null })
    expect(yamlScalarOrProblem('identity\t# note')).toEqual({ value: 'identity', problem: null })
    expect(yamlScalarOrProblem('# comment')).toEqual({ value: '', problem: null })
    expect(yamlScalarOrProblem('"foo"#bar').problem).toBe('trailing-after-quote')
  })

  // 负例留证 2026-12-23：BUG-1074 —— unescapeQuotedScalar 静默将 \uXXXX/\xXX/\0 剥除反斜杠且 problem 为 null，且放行孤立代理项。
  it('BUG-1074：\\u0041 / \\x41 / \\0 / \\U0001F600 正确解码，非法转义与孤立代理项报 problem', () => {
    expect(yamlScalarOrProblem('"\\u0041"')).toEqual({ value: 'A', problem: null })
    expect(yamlScalarOrProblem('"\\x41"')).toEqual({ value: 'A', problem: null })
    expect(yamlScalarOrProblem('"\\0"')).toEqual({ value: '\0', problem: null })
    expect(yamlScalarOrProblem('"\\U0001F600"')).toEqual({ value: '😀', problem: null })
    expect(yamlScalarOrProblem('"\\q"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\u12"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\xZZ"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\uD800"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\U0000DFFF"').problem).toBe('invalid-escape')
    expect(yamlScalarOrProblem('"\\U00110000"').problem).toBe('invalid-escape')
  })
})


// 负例留证 2026-12-25：encodeYamlScalar 快速路径/转义漏 U+2028/U+2029 与控制字符 → 写盘后 parseFrontmatterScalars 读不回。BUG-1162 修复前红，修复后绿。
describe('R8-F8 BUG-1162 encodeYamlScalar control chars', () => {
  it('BUG-1162 复核：控制字符与 U+2028/U+2029 必须转义且 yamlScalarOrProblem 读回原值', async () => {
    const { encodeYamlScalar, yamlScalarOrProblem } = await import('../../../packages/company-pack/src/lib/docs/yaml-scalar.ts')
    const values = ['a\u2028b', '\u2028lead', 'a\u2029b', 'a\u0000b', 'a\u0001b', 'a\u007fb', 'a\u0085b']
    for (const value of values) {
      const enc = encodeYamlScalar(value)
      expect(enc.startsWith('"'), JSON.stringify(value)).toBe(true)
      expect(enc, JSON.stringify(value)).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/)
      expect(yamlScalarOrProblem(enc)).toEqual({ value, problem: null })
    }
  })
})

// 2026-12-25 覆盖率补齐：encodeYamlScalar 的引号/反斜杠/换行/回车/制表符/非 BMP 转义分支。
describe('encodeYamlScalar escape branches', () => {
  it('引号、反斜杠、换行、回车、制表符与非 BMP 码点逐字读回', async () => {
    const { encodeYamlScalar } = await import('../../../packages/company-pack/src/lib/docs/yaml-scalar.ts')
    const cases: Array<[string, string]> = [
      ['a\\b # c', '"a\\\\b # c"'],
      ['a"b: c', '"a\\"b: c"'],
      ['a\nb', '"a\\nb"'],
      ['a\rb', '"a\\rb"'],
      ['a\tb: c', '"a\\tb: c"'],
      ['a😀b: c', '"a\\U0001f600b: c"'],
    ]
    for (const [value, expected] of cases) {
      const enc = encodeYamlScalar(value)
      expect(enc, JSON.stringify(value)).toBe(expected)
      expect(yamlScalarOrProblem(enc)).toEqual({ value, problem: null })
    }
  })
})
