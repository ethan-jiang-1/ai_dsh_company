// 状态：常驻
// 何时跑：改 company-root-carriers 判据或 carrier-registry 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/company-root-carriers.test.ts`
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { run } from '../../checks/gates/company-root-carriers.ts'

const MODULE = 'packages/company-pack/src/host/writer.ts'

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'carriers-'))
  const path = join(root, MODULE)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, ["import { writeFileSync } from 'node:fs'", "const p = '.dsh-company/kb/x'", "writeFileSync(p, 'x')"].join('\n'))
  return root
}

type CarrierEntry = { id: string; module: string; symbol: string; kind: string; companyRoot: boolean; coveredBy: string }
type ExemptEntry = { module: string; reason: string }
type ToolingEntry = { module: string; symbol: string; reason: string }

interface GateRegistryOptions {
  readonly carriers?: CarrierEntry[]
  readonly exempt?: ExemptEntry[]
  readonly knownGap?: Array<{ kind: string; module: string; bug: string }>
  readonly markdownPrimitives?: string[]
  readonly tooling?: ToolingEntry[]
}

const makeCarrier = (module: string): CarrierEntry => ({
  id: 'test-writer',
  module,
  symbol: 'writeFileSync',
  kind: 'writer',
  companyRoot: true,
  coveredBy: 'test',
})

function gate(root: string, registry: GateRegistryOptions = {}): { readonly problems: string[]; readonly okLine: string } {
  const problems: string[] = []
  let okLine = ''
  run({
    root,
    carriers: [],
    exempt: [],
    knownGap: [],
    tooling: [],
    ...registry,
    ok: (line: string) => { okLine = line },
    fail: (_name: string, detail: string) => problems.push(detail),
  })
  return { problems, okLine }
}

test('未登记的公司盘写入口 → 红（报 file:line）', () => {
  const root = fixture()
  try {
    assert.match(gate(root).problems.join(), /writer\.ts:3 → 未登记的公司盘写入口/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('登记为 writer → 绿', () => {
  const root = fixture()
  try {
    const result = gate(root, { carriers: [makeCarrier(MODULE)] })
    assert.deepEqual(result.problems, [])
    assert.match(result.okLine, /company-root-carriers ×1 文件/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('登记项模块不存在 / KNOWN_GAP 卡不存在 → 红', () => {
  const root = fixture()
  try {
    const missing = gate(root, { carriers: [makeCarrier('packages/company-pack/src/host/missing.ts')] })
    assert.match(missing.problems.join(), /missing\.ts → 登记项指向的模块不存在/)
    const badGap = gate(root, { knownGap: [{ kind: 'writer', module: MODULE, bug: 'BUG-999' }] })
    assert.match(badGap.problems.join(), /BUG-999 卡不存在/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('host 只读模块不误红、多行 import 不算写、promises 写调用判红（AST 写调用，复审 S1/S2 跟进）', () => {
  const root = fixture()
  try {
    writeFileSync(join(root, 'packages/company-pack/src/host/readonly.ts'), [
      'import {',
      '  writeFileSync,',
      '  readFileSync,',
      "} from 'node:fs'",
      "export const r = p => readFileSync(`${p}/.dsh-company/x`, 'utf8')",
    ].join('\n'))
    writeFileSync(join(root, 'packages/company-pack/src/host/promises-writer.ts'), [
      "import { mkdir } from 'node:fs/promises'",
      'export const w = ws => mkdir(`${ws}/.dsh-company/kb`, { recursive: true })',
    ].join('\n'))
    const problems = gate(root, { markdownPrimitives: [] }).problems.join('；')
    assert.doesNotMatch(problems, /readonly\.ts/) // 只读模块 + 多行 import 不再误红
    assert.match(problems, /promises-writer\.ts:2 → 未登记的公司盘写入口/)
    assert.match(problems, /writer\.ts:3 → 未登记的公司盘写入口/) // 行号仍指真写调用，不是 :0
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('非注册原语植入裸 frontmatter 正则/前缀或裸 Markdown `##` 节切分（含子目录、BOM 前缀、量词空格、拼接构造）→ 报 file:line 红（W2.2）', () => {
  const root = fixture()
  try {
    mkdirSync(join(root, 'checks/gates/lib'), { recursive: true })
    mkdirSync(join(root, 'tools/lib/core'), { recursive: true })
    writeFileSync(join(root, 'tools/lib/core/repo-markdown.ts'), 'export const FRONTMATTER = /^---\\n([\\s\\S]*?)\\n---/\n')
    writeFileSync(join(root, 'tools/lib/core/markdown-links.ts'), 'export const ok = true\n')
    writeFileSync(join(root, 'checks/gates/bad-gate.mjs'), [
      '// comment /^##\\s+/ does not trigger',
      'export function run(text) {',
      '  const fm = /^---\\r?\\n([\\s\\S]*?)\\r?\\n---/.exec(text)',
      '  const sec = text.split("\\n").findIndex(l => /^##\\s+/.test(l))',
      '  const bomFm = /^(?:\\uFEFF)?---\\r?\\n/.test(text)',
      '  const prefix = text.startsWith("---\\n")',
      '  const spaced = /^\\s{0,3}##\\s+/.test(text) || /^ {0,3}##\\s+/.test(text)',
      '  return { fm, sec, bomFm, prefix, spaced }',
      '}',
    ].join('\n'))
    writeFileSync(join(root, 'checks/gates/lib/sub-bad.mjs'), 'export const r = new RegExp("^##\\\\s+" + name)\n')
    writeFileSync(join(root, 'tools/lib/bad-helper.mjs'), 'export const r = new RegExp(`^\\\\s{0,3}##\\\\s+${name}$`)\n')
    const result = gate(root, { carriers: [makeCarrier(MODULE)] })
    const joined = result.problems.join('；')
    assert.match(joined, /checks\/gates\/bad-gate\.mjs:3 → 禁止手写裸 frontmatter 正则/)
    assert.match(joined, /checks\/gates\/bad-gate\.mjs:4 → 禁止手写裸 Markdown 节切分正则/)
    assert.match(joined, /checks\/gates\/bad-gate\.mjs:5 → 禁止手写裸 frontmatter 正则/)
    assert.match(joined, /checks\/gates\/bad-gate\.mjs:6 → 禁止手写裸 frontmatter 前缀判据/)
    assert.match(joined, /checks\/gates\/bad-gate\.mjs:7 → 禁止手写裸 Markdown 节切分正则/)
    assert.match(joined, /checks\/gates\/lib\/sub-bad\.mjs:1 → 禁止手写裸 Markdown 节切分正则/)
    assert.match(joined, /tools\/lib\/bad-helper\.mjs:1 → 禁止手写裸 Markdown 节切分正则/)
    assert.doesNotMatch(joined, /repo-markdown\.mjs:\d+/)

    // 逃逸形态：startsWith/split 字符串前缀、非 ^ 锚正则必须判红；URL 锚 `#` 与 includes/indexOf 探测不误报
    writeFileSync(join(root, 'checks/gates/escape-gate.mjs'), [
      "export const a = l => l.startsWith('## 合成')",
      "export const b = t => t.split('\\n## 尾')",
      'export const c = /\\n## /',
      'export const d = /(?=^## )/m',
      'export const e = /(?:^|\\n)## /',
      'export const f = /\\n#{2} /',
      'export const g = /^[#]{2}/',
      "export const h = t => t.startsWith('##')",
      "export const ok1 = u => u.startsWith('#') || u.indexOf('#') || u.includes('# 标题')",
    ].join('\n'))
    const escaped = gate(root, { carriers: [makeCarrier(MODULE)] }).problems.join('；')
    for (const line of [1, 2, 3, 4, 5, 6, 7, 8]) {
      assert.match(escaped, new RegExp(`escape-gate\\.mjs:${String(line)} → 禁止手写裸 Markdown 节`))
    }
    assert.doesNotMatch(escaped, /escape-gate\.mjs:9/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工具盘直写 .dsh-company 未登记 → 红（file:line）；登记（含理由）→ 绿；无/只读/间接形态不误报（B2+复审）', () => {
  const root = fixture()
  try {
    mkdirSync(join(root, 'tools/lib'), { recursive: true })
    writeFileSync(join(root, 'tools/lib/scaffold.mjs'), [
      "import { mkdirSync } from 'node:fs'",
      "import { join } from 'node:path'",
      'export function scaffold(ws) {',
      "  mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })",
      '  mkdirSync(join(ws, `./.dsh-company/${deliverables}`), { recursive: true })',
      "  return '.dsh-company' + '/exports'",
      '}',
    ].join('\n'))
    // 逃逸形态：`./` 前缀 / 模板 `${ws}/` 前缀 / 模板后缀插值 / promises 写 API → 都必须红
    writeFileSync(
      join(root, 'tools/lib/dot-prefix.mjs'),
      ["import { mkdirSync } from 'node:fs'", "mkdirSync(join(ws, './.dsh-company/kb'), { recursive: true })"].join('\n'),
    )
    writeFileSync(
      join(root, 'tools/lib/template-prefix.mjs'),
      ["import { mkdirSync } from 'node:fs'", 'mkdirSync(`${ws}/.dsh-company/kb`, { recursive: true })'].join('\n'),
    )
    writeFileSync(
      join(root, 'tools/lib/template-suffix.mjs'),
      ["import { mkdirSync } from 'node:fs'", 'mkdirSync(`${ws}/.dsh-company${sub}`, { recursive: true })'].join('\n'),
    )
    writeFileSync(
      join(root, 'tools/lib/promises-writer.mjs'),
      ["import { mkdir } from 'node:fs/promises'", "await mkdir(join(ws, '.dsh-company/kb'), { recursive: true })"].join('\n'),
    )
    // 无字面量 / 只 import 写原语但只读（含多行 import）/ 变量拼接（声明边界外）→ 都不红
    writeFileSync(join(root, 'tools/lib/plain-writer.mjs'), ["import { writeFileSync } from 'node:fs'", "writeFileSync('x', 'y')"].join('\n'))
    writeFileSync(
      join(root, 'tools/lib/reader.mjs'),
      [
        "import { readFileSync, writeFileSync } from 'node:fs'",
        "export const read = ws => readFileSync(join(ws, '.dsh-company/kb/x'), 'utf8')",
      ].join('\n'),
    )
    writeFileSync(
      join(root, 'tools/lib/multiline-reader.mjs'),
      [
        'import {',
        '  writeFileSync,',
        '  readFileSync,',
        "} from 'node:fs'",
        "export const read = ws => readFileSync(join(ws, '.dsh-company/kb/x'), 'utf8')",
      ].join('\n'),
    )
    writeFileSync(
      join(root, 'tools/lib/indirect.mjs'),
      [
        "import { mkdirSync } from 'node:fs'",
        "const NAME = '.dsh' + '-company'",
        'mkdirSync(`${ws}/${NAME}/kb`, { recursive: true })',
      ].join('\n'),
    )
    // 错误消息/内容里出现 `.dsh-company`、实际写别处 → 不红（只判写调用路径实参）
    writeFileSync(
      join(root, 'tools/lib/error-message.mjs'),
      [
        "import { writeFileSync } from 'node:fs'",
        "writeFileSync('/tmp/log', 'see ' + ws + '/.dsh-company/x')",
        "export const msg = ws => 'blocked: ' + ws + '/.dsh-company/x'",
      ].join('\n'),
    )
    const carriers = [makeCarrier(MODULE)]
    const opened = gate(root, { carriers, markdownPrimitives: [] }).problems.join('；')
    assert.match(opened, /tools\/lib\/scaffold\.mjs:4 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.match(opened, /tools\/lib\/dot-prefix\.mjs:2 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.match(opened, /tools\/lib\/template-prefix\.mjs:2 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.match(opened, /tools\/lib\/template-suffix\.mjs:2 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.match(opened, /tools\/lib\/promises-writer\.mjs:2 → 禁止手写裸 \.dsh-company 路径拼接/)
    assert.doesNotMatch(opened, /plain-writer\.mjs/)
    assert.doesNotMatch(opened, /reader\.mjs/) // 只读模块不因 import 写原语被误红
    assert.doesNotMatch(opened, /multiline-reader\.mjs/) // 多行 import 也不误红
    assert.doesNotMatch(opened, /indirect\.mjs/) // 变量拼接 = 头注声明的开放边界
    assert.doesNotMatch(opened, /error-message\.mjs/) // 内容/错误消息里的路径不算写目标
    const registered = gate(root, {
      carriers,
      markdownPrimitives: [],
      tooling: [
        { module: 'tools/lib/scaffold.mjs', symbol: '.dsh-company', reason: '测试夹具：演练盘' },
        { module: 'tools/lib/dot-prefix.mjs', symbol: './.dsh-company', reason: '测试夹具：点前缀' },
        { module: 'tools/lib/template-prefix.mjs', symbol: '/.dsh-company/', reason: '测试夹具：模板前缀' },
        { module: 'tools/lib/template-suffix.mjs', symbol: '/.dsh-company$', reason: '测试夹具：模板后缀' },
        { module: 'tools/lib/promises-writer.mjs', symbol: '.dsh-company', reason: '测试夹具：promises' },
      ],
    })
    assert.deepEqual(registered.problems, [])
    assert.match(registered.okLine, /工具盘入口 5/)
    // 登记缺 reason / 缺 symbol / 符号不在文件里 → 红（登记项自身必须可解析）
    const noReason = gate(root, {
      carriers,
      markdownPrimitives: [],
      tooling: JSON.parse('[{"module":"tools/lib/scaffold.mjs","symbol":".dsh-company"}]') as ToolingEntry[],
    })
    assert.match(noReason.problems.join('；'), /scaffold\.mjs → WORKSPACE_TOOLING 必须写 reason/)
    const noSymbol = gate(root, {
      carriers,
      markdownPrimitives: [],
      tooling: JSON.parse('[{"module":"tools/lib/scaffold.mjs","reason":"测试夹具"}]') as ToolingEntry[],
    })
    assert.match(noSymbol.problems.join('；'), /scaffold\.mjs → WORKSPACE_TOOLING 必须写 symbol/)
    const broken = gate(root, {
      carriers,
      markdownPrimitives: [],
      tooling: [{ module: 'tools/lib/scaffold.mjs', symbol: 'not-in-file', reason: '测试夹具' }],
    })
    assert.match(broken.problems.join('；'), /scaffold\.mjs → 登记符号 not-in-file 不在文件里/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ⑤ session-store 键派生单一家（BUG-286 / F3）：`-<cwd 去斜杠>--` 在三个脚本里各写过一遍，
// 换个根就换个键的漂移有了 N 个入口。规则 = 只许经 tools/lib/session/session-store-key.ts。
test('checks/ 下手写 session-store 键 → 红（报 file:line）；唯一家自身豁免', () => {
  const root = fixture()
  try {
    mkdirSync(join(root, 'checks/lanes'), { recursive: true })
    writeFileSync(join(root, 'checks/lanes/hand-rolled.mjs'), [
      "const cwd = '/ws'",
      'const slug = `-${cwd.replaceAll(\'/\', \'-\')}--`',
      'export { slug }',
    ].join('\n'))
    const red = gate(root)
    assert.match(red.problems.join(), /checks\/lanes\/hand-rolled\.mjs:2 → 手写 session-store 键派生/)

    // 唯一家自身写这个形状是它的职责，不红
    mkdirSync(join(root, 'tools/lib/session'), { recursive: true })
    writeFileSync(join(root, 'tools/lib/session/session-store-key.ts'), "export const k = cwd => `-${cwd.replaceAll('/', '-')}--`\n")
    assert.doesNotMatch(gate(root).problems.join(), /session-store-key\.mjs:\d+ → 手写/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('split().join() 形态的等价手写也算红（换个写法不等于换了实现）', () => {
  const root = fixture()
  try {
    mkdirSync(join(root, 'tools/repo'), { recursive: true })
    writeFileSync(join(root, 'tools/repo/x.mjs'), "export const s = '-' + cwd.split('/').join('-') + '--'\n")
    assert.match(gate(root).problems.join(), /tools\/repo\/x\.mjs:1 → 手写 session-store 键派生/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-21：BUG-867 —— createWriteStream 与局部变量路径曾逃过 company-root-carriers。
test('BUG-867：createWriteStream + 局部变量公司盘路径仍判未登记写入口', () => {
  const root = fixture()
  try {
    writeFileSync(join(root, 'packages/company-pack/src/host/local-writer.ts'), [
      "import { createWriteStream } from 'node:fs'",
      "export function save() { const target = '.dsh-company/kb/x'; return createWriteStream(target) }",
    ].join('\n'))
    assert.match(gate(root).problems.join(), /local-writer\.ts:2 → 未登记的公司盘写入口/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：L1 盲审 Blocker 1 —— safe-file 写入包装器须被 company-root-carriers 识别。
test('company-root-carriers 识别 safe-file.ts 写入包装器（ensureHostDir / writeHostAtomic / writeTextInside）', () => {
  const root = fixture()
  try {
    writeFileSync(join(root, 'packages/company-pack/src/host/wrapper-writer.ts'), [
      "import { writeTextInside } from './fs/safe-file.ts'",
      "export function save(r: string) { return writeTextInside(r, '.dsh-company/kb/x', 'ok') }",
    ].join('\n'))
    assert.match(gate(root).problems.join(), /wrapper-writer\.ts:2 → 未登记的公司盘写入口/)
    writeFileSync(join(root, 'packages/company-pack/src/host/wrapper-atomic.ts'), [
      "import { writeHostAtomic } from './fs/safe-file.ts'",
      "export function save() { writeHostAtomic('.dsh-company/kb/y', 'ok') }",
    ].join('\n'))
    assert.match(gate(root).problems.join(), /wrapper-atomic\.ts:2 → 未登记的公司盘写入口/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：取消 COMPANY_REF 文本预筛后，间接传参写盘（不含 `.dsh-company`/RUN_BUNDLE_PATHS）
// 无论走 safe-file 还是 node:fs/promises 均被拦，且非 fs 的 `.rename()`/`.open()` 不误报。
test('2026-12-24：无 COMPANY_REF 字面量的间接传参 host 写入口仍被拦，非 fs 的 rename/open 不误红', () => {
  const root = fixture()
  try {
    writeFileSync(join(root, 'packages/company-pack/src/host/indirect-safe.ts'), [
      "import { writeTextInside } from './fs/safe-file.ts'",
      "export function save(base: string, rel: string) { return writeTextInside(base, rel, 'ok') }",
    ].join('\n'))
    writeFileSync(join(root, 'packages/company-pack/src/host/indirect-fsp.ts'), [
      "import { writeFile } from 'node:fs/promises'",
      "export async function save(target: string) { await writeFile(target, 'ok') }",
    ].join('\n'))
    writeFileSync(join(root, 'packages/company-pack/src/host/nested-alias.ts'), [
      "import * as fsp from 'node:fs/promises'",
      "export async function save(target: string) { const { writeFile } = fsp; await writeFile(target, 'ok') }",
    ].join('\n'))
    writeFileSync(join(root, 'packages/company-pack/src/host/non-fs-calls.ts'), [
      'export async function touch(svc: { rename(a: string, b: string): void; open(id: string): Promise<void> }) {',
      "  svc.rename('s1', 'title')",
      "  await svc.open('s1')",
      '}',
    ].join('\n'))
    const joined = gate(root, { carriers: [makeCarrier(MODULE)] }).problems.join('；')
    assert.match(joined, /indirect-safe\.ts:2 → 未登记的公司盘写入口.*writeCompanyAtomic/)
    assert.match(joined, /indirect-fsp\.ts:2 → 未登记的公司盘写入口.*carrier-registry\.ts/)
    assert.match(joined, /nested-alias\.ts:2 → 未登记的公司盘写入口/)
    assert.doesNotMatch(joined, /non-fs-calls\.ts/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：createRequire / 动态 import 命名空间与解构别名下的 fs 写盘逃逸写入口对账 → BUG-1141 修复前漏检，修复后全部拦下。
test('BUG-1141：createRequire 与动态 import 的 fs 命名空间/解构别名写盘必须登记为写入口', () => {
  const root = mkdtempSync(join(tmpdir(), 'carriers-b1141-'))
  try {
    const hostDir = join(root, 'packages/company-pack/src/host')
    mkdirSync(hostDir, { recursive: true })
    const writers: Array<[string, string]> = [
      ['req-ns.ts', "import { createRequire } from 'node:module'\nconst require = createRequire(import.meta.url)\nconst fsp = require('node:fs/promises')\nexport const w = (p: string, d: string) => fsp.writeFile(p, d)\n"],
      ['req-inline.ts', "import { createRequire } from 'node:module'\nexport const w = (p: string, d: string) => createRequire(import.meta.url)('node:fs/promises').writeFile(p, d)\n"],
      ['dyn-ns.ts', "export const w = async (p: string, d: string) => { const fsp = await import('node:fs/promises'); return fsp.writeFile(p, d) }\n"],
      ['dyn-destruct.ts', "export const w = async (p: string, d: string) => { const { writeFile: wf } = await import('node:fs/promises'); return wf(p, d) }\n"],
      ['double-hop-ns.ts', "import * as fsp from 'node:fs/promises'\nconst f = fsp\nexport const w = (p: string, d: string) => f.writeFile(p, d)\n"],
      ['cr-aliased.ts', "import { createRequire as cr } from 'node:module'\nconst req = cr(import.meta.url)\nconst fsp = req('node:fs/promises')\nexport const w = (p: string, d: string) => fsp.writeFile(p, d)\n"],
      ['builtin-module.ts', "const fsp = (globalThis.process as unknown as { getBuiltinModule(s: string): { writeFile(p: string, d: string): Promise<void> } }).getBuiltinModule('node:fs/promises')\nexport const w = (p: string, d: string) => fsp.writeFile(p, d)\n"],
    ]
    for (const [name, body] of writers) writeFileSync(join(hostDir, name), body, 'utf8')
    writeFileSync(join(hostDir, 'non-fs-service.ts'), "export function w(svc: { writeFile(a: string, b: string): void }, p: string) { svc.writeFile(p, 'x') }\n", 'utf8')

    const problems = gate(root).problems.join('；')
    for (const [name] of writers) {
      assert.ok(problems.includes(`${name}:`), `${name} 的未登记写盘必须被 company-root-carriers 报红，实际：${problems}`)
    }
    assert.ok(!problems.includes('non-fs-service.ts'), `普通服务对象的方法调用不得误报：${problems}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
