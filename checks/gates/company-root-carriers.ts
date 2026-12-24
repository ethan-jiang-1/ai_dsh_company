// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import {
  CARRIERS,
  EXEMPT,
  KNOWN_GAP,
  MARKDOWN_PRIMITIVES,
  WORKSPACE_TOOLING,
  type CarrierEntry,
  type ExemptCarrierEntry,
  type KnownGapCarrierEntry,
} from '../lib/carrier-registry.ts'
import { parseFrontmatter } from '../../tools/lib/core/repo-markdown.ts'
import {
  bugFileMatchesNumber,
  bugIntervalsContain,
  derivePrunedIds,
  readBacklogArchiveLedger,
} from '../../tools/lib/repo/backlog-ledger.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 公司盘载体与治理面单原语门禁（company-root-carriers，2026-11-13 P0；2026-11-14 W2 扩禁裸解析）──
// 为什么：
//   A) 公司盘面：BUG-144/147/148/149/150 同源——写入口自拼 `.dsh-company` 绕过 company-root。
//   B) 治理文档/门禁面：BUG-175..183 同源——门禁与 tools/lib 各自手写 `/^---\r?\n/` 与 `/^##\s+/` 裸切分，
//      绕过 `repo-markdown.ts` / `markdown-shape-core.ts` 原语（门禁文件总数不净增，并入本载体垄断门）。
// 机械对账：
//   ① src/host 里任何出现 AST 写调用（`UNAMBIGUOUS_WRITE_CALLS` 或从 `node:fs*` 导入的 `AMBIGUOUS_FS_WRITE_CALLS`；
//      不再用 `COMPANY_REF` 文本预筛，防间接传参写盘逃逸；只 import 写原语不算）的模块，必须在 CARRIERS / EXEMPT / KNOWN_GAP 三档之一；
//   ② 登记项自身必须可解析：module 存在、CARRIERS 的 symbol 在文件里出现、KNOWN_GAP 的 bug 卡存在；
//   ③ checks/gates/、checks/lib/、probes/lib/、tools/lib/（排除 MARKDOWN_PRIMITIVES）的 AST 正则字面量与 RegExp 构造
//      不得出现裸 YAML frontmatter 正则或裸 Markdown `##` 节切分正则（精确报 file:line）。
//   ④ checks/gates/、checks/lib/、probes/lib/、tools/lib/（排除登记表与已登记的 WORKSPACE_TOOLING 成员）里，
//      写调用的路径实参把 `.dsh-company` 当路径段用 → 必须在 WORKSPACE_TOOLING 登记 module + symbol + reason。
//   ⑤ session-store 键派生单一家（2026-11-21，BUG-286 F3）：`sessions/<键>` 只许经 `tools/lib/session/session-store-key.ts`。
// 负例留证 2026-11-13 / 2026-11-14 / 2026-11-21 / 2026-12-24：
//   - 新建未登记 host writer → `FAIL company-root-carriers: … → 未登记的公司盘写入口`；
//   - 2026-12-24 破壁复现：新建不含 `.dsh-company`/`RUN_BUNDLE_PATHS` 字面量的间接传参 `writeTextInside`/`node:fs/promises` 写入口
//     → 红并指路 `writeCompanyAtomic` / `carrier-registry.ts`；非 fs 同名 `sessionTitle.rename`/`persistence.open` 不误红；
//   - 在任一非原语门禁植入 `/^##\s+/` 或 `/^---\r?\n/` → `FAIL company-root-carriers: … → 禁止手写裸 …`；
//   - 把 `checks/lanes/snapshot-motion.e2e.ts` 的 `sessionStoreKey(cwd)` 还原成手写 → 红，接回 → 绿。

const HOST = 'packages/company-pack/src/host'
const GOVERNANCE_DIRS = ['checks/gates', 'checks/lib', 'probes/lib', 'tools/lib']
const SRC_FRONTMATTER_DIR = 'packages/company-pack/src'
const SRC_FRONTMATTER_OWNER = 'packages/company-pack/src/lib/docs/markdown-shape-core.ts'
const RAW_FRONTMATTER_RE = new RegExp(
  String.raw`^\^(?:\(\?:(?:\\uFEFF|\\ufeff|\\xEF\\xBB\\xBF|\uFEFF)\)\?`
  + String.raw`|(?:\\uFEFF|\\ufeff|\\xEF\\xBB\\xBF|\uFEFF)\?)?---(?:\\r\?\\n|\\n|\\s|\s|\$)`,
)
const LEADING_WS_TOKEN = String.raw`(?:\(\?:|\()?(?:\\s| |\\t|\[[^\]]+\])(?:[*+?]|\\?\{\d+(?:,\d*)?\\?\})?\)?\??`
const RAW_HEADING_SPLIT_RE = new RegExp(
  String.raw`^\^(?:${LEADING_WS_TOKEN}){0,3}\(?`
  + String.raw`(?:\[#\]|#)(?:\{\d+(?:,\d*)?\}|\+|#(?:\s|\\s|\[|\^|\$|\)|#|[^#])|\{)`,
)
/** 非 `^` 锚的裸节正则：`\n## `、`(?=^## )`、`(?<=\n)## `（字面量源文本里 `\n` 是反斜杠加 n）。 */
const RAW_HEADING_ANYWHERE_RE = /(?:\\n|\(\?=\^|\(\?<=\\n|\^\|\\n\))\(?(?:\[#\]|#)(?:#|\{|\\s| |\[|\))/
/** 字符串形态的裸节判据：`'## x'` / `'\n## x'` / `'# '`（startsWith/split 的参数；URL 锚 `#` 与 includes/indexOf 存在性探测不在此列）。 */
const RAW_HEADING_STRING_RE = /^\n?(?:#{1,6} |#{2,6}$)/
const RAW_STRING_CALLS = new Set(['startsWith', 'split'])
const RAW_FRONTMATTER_PREFIX_RE = /^(?:\uFEFF)?---\r?\n/
const RAW_SCAN_SELF = 'checks/gates/company-root-carriers.ts'
const isScriptAsset = (name: string): boolean => /\.(?:mjs|ts)$/.test(name) && !name.endsWith('.d.ts')

function walkMatching(dir: string, matches: (name: string) => boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkMatching(path, matches))
    else if (matches(entry.name)) out.push(path)
  }
  return out.sort()
}

/** 明确属于 FS/safe-file 的写调用（无需模块来源消歧，任意 host 文件出现即须登记）。 */
const UNAMBIGUOUS_WRITE_CALLS = new Set([
  'writeFileSync', 'appendFileSync', 'renameSync', 'mkdirSync', 'rmSync', 'cpSync', 'unlinkSync', 'linkSync', 'writeCompanyAtomic',
  'createWriteStream', 'openSync', 'copyFileSync', 'writeSync', 'truncateSync',
  'ensureHostDir', 'writeFileExclusive', 'publishFileExclusive', 'renameHostPath', 'unlinkHostPath',
  'removeHostPath', 'removeEmptyDir', 'writeHostAtomic', 'copyHostFile', 'copyHostDirTree',
  'touchHostPath', 'writeTextInside', 'removeTextInside', 'writeHostLocalText',
])

/** 易与业务服务方法同名的短写调用（如 `sessionTitle.rename` / `persistence.open`）：仅当来自 `node:fs*` 导入或命名空间时才判写调用。 */
const AMBIGUOUS_FS_WRITE_CALLS = new Set([
  'writeFile', 'appendFile', 'rename', 'mkdir', 'rm', 'cp', 'unlink', 'link', 'open', 'copyFile', 'truncate',
])

const FS_MODULE_SPECIFIERS = new Set(['node:fs', 'node:fs/promises', 'fs', 'fs/promises'])

/** 写调用总集（供工具盘 `.dsh-company` 路径参数扫描共用）。 */
const WRITE_CALLS = new Set([...UNAMBIGUOUS_WRITE_CALLS, ...AMBIGUOUS_FS_WRITE_CALLS])

/** session-store 键派生的唯一家（BUG-286 / F3「根与键各自派生」同族）。 */
const SESSION_KEY_HOME = 'tools/lib/session/session-store-key.ts'
const SESSION_KEY_RE = /\.replaceAll\(\s*(['"])[/]\1\s*,\s*(['"])-\2\s*\)|\.split\(\s*(['"])[/]\3\s*\)\s*\.join\(\s*(['"])-\4\s*\)/

function scanSessionStoreKeyProblems(root: string): { problems: string[]; scanned: number } {
  const problems: string[] = []
  let scanned = 0
  for (const dir of ['checks', 'tools']) {
    const abs = join(root, dir)
    if (!existsSync(abs)) continue
    for (const path of walkMatching(abs, isScriptAsset)) {
      const rel = path.slice(root.length + 1)
      if (rel === SESSION_KEY_HOME || rel === RAW_SCAN_SELF) continue
      scanned += 1
      const text = readFileSync(path, 'utf8')
      if (!text.includes('replaceAll') && !text.includes('.split(')) continue
      const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true)
      // BUG-1113：基于 AST 扫描节点文本（自动忽略真注释，不受字符串内 `/*` `*/` 夹层干扰）。
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) {
          const snippet = text.slice(node.getStart(sf), node.getEnd())
          if (SESSION_KEY_RE.test(snippet)) {
            const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
            problems.push(
              `${rel}:${String(line)} → 手写 session-store 键派生`
              + `（\`-<cwd>--\` 只许经 ${SESSION_KEY_HOME}；三处各写一遍正是 BUG-286「两个根」的同族）`,
            )
            return
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }
  }
  return { problems, scanned }
}

/** 首参是「内容」而非路径的写调用：只判 args[0]（否则错误消息里出现 `.dsh-company` 会误红）。 */
const CONTENT_LAST = new Set([
  'writeFileSync', 'appendFileSync', 'writeFile', 'appendFile',
  'writeHostAtomic', 'writeFileExclusive', 'writeHostLocalText',
])

/** 收集 `import { writeFileSync as wf } from 'node:fs'` 与简单别名变量（`const wf = fs.writeFileSync` / 解构）（BUG-1113）。 */
function collectWriteAliases(sf: ts.SourceFile): Map<string, string> {
  const aliases = new Map<string, string>()
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings)) {
      for (const el of stmt.importClause.namedBindings.elements) {
        const imported = el.propertyName?.text ?? el.name.text
        if (WRITE_CALLS.has(imported)) aliases.set(el.name.text, imported)
      }
    }
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer !== undefined) {
          if (ts.isPropertyAccessExpression(decl.initializer) && WRITE_CALLS.has(decl.initializer.name.text)) {
            aliases.set(decl.name.text, decl.initializer.name.text)
          } else if (ts.isIdentifier(decl.initializer) && WRITE_CALLS.has(decl.initializer.text)) {
            aliases.set(decl.name.text, decl.initializer.text)
          }
        } else if (ts.isObjectBindingPattern(decl.name)) {
          for (const el of decl.name.elements) {
            if (!ts.isIdentifier(el.name)) continue
            const prop = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text
            if (WRITE_CALLS.has(prop)) aliases.set(el.name.text, prop)
          }
        }
      }
    }
  }
  return aliases
}

function callName(node: ts.Node, aliases?: ReadonlyMap<string, string>): string | undefined {
  if (!ts.isCallExpression(node)) return undefined
  const callee = node.expression
  if (ts.isIdentifier(callee)) return aliases?.get(callee.text) ?? callee.text
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name)) return callee.name.text
  if (ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression)) {
    return callee.argumentExpression.text
  }
  return undefined
}

interface HostFsBindings {
  readonly aliases: ReadonlyMap<string, string>
  readonly fsAmbiguousAliases: ReadonlyMap<string, string>
  readonly fsNamespaces: ReadonlySet<string>
  readonly requireFns: ReadonlySet<string>
}

function isFsImportSpecifier(spec: string): boolean {
  return FS_MODULE_SPECIFIERS.has(spec)
}

function unwrapFsExpr(expr: ts.Expression): ts.Expression {
  let cur = expr
  for (;;) {
    if (ts.isAwaitExpression(cur) || ts.isParenthesizedExpression(cur)) { cur = cur.expression; continue }
    if (ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur)) { cur = cur.expression; continue }
    return cur
  }
}

/** BUG-1141：`createRequire` / `require` / 动态 `import()` / `getBuiltinModule` 的 fs 模块来源识别。 */
function fsSpecFromCallExpr(expr: ts.Expression, requireFns: ReadonlySet<string>): string | undefined {
  const e = unwrapFsExpr(expr)
  if (!ts.isCallExpression(e) || e.arguments.length === 0) return undefined
  const firstArg = e.arguments[0]
  if (firstArg === undefined || !ts.isStringLiteralLike(firstArg) || !isFsImportSpecifier(firstArg.text)) return undefined
  if (e.expression.kind === ts.SyntaxKind.ImportKeyword) return firstArg.text
  if (ts.isIdentifier(e.expression) && requireFns.has(e.expression.text)) return firstArg.text
  if (ts.isCallExpression(e.expression) && ts.isIdentifier(e.expression.expression)
    && e.expression.expression.text === 'createRequire') return firstArg.text
  if (ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'getBuiltinModule') return firstArg.text
  return undefined
}

function collectHostFsBindings(sf: ts.SourceFile): HostFsBindings {
  const aliases = new Map<string, string>()
  const fsAmbiguousAliases = new Map<string, string>()
  const fsNamespaces = new Set<string>()
  const requireFns = new Set<string>(['require'])

  const createRequireNames = new Set<string>(['createRequire'])
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
    if (stmt.moduleSpecifier.text === 'node:module' || stmt.moduleSpecifier.text === 'module') {
      const named = stmt.importClause?.namedBindings
      if (named !== undefined && ts.isNamedImports(named)) {
        for (const el of named.elements) {
          if ((el.propertyName?.text ?? el.name.text) === 'createRequire') createRequireNames.add(el.name.text)
        }
      }
    }
    const fromFs = isFsImportSpecifier(stmt.moduleSpecifier.text)
    const clause = stmt.importClause
    if (clause === undefined) continue
    if (fromFs && clause.name !== undefined) fsNamespaces.add(clause.name.text)
    const bindings = clause.namedBindings
    if (bindings === undefined) continue
    if (ts.isNamespaceImport(bindings)) {
      if (fromFs) fsNamespaces.add(bindings.name.text)
    } else if (ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        const imported = el.propertyName?.text ?? el.name.text
        if (fromFs && imported === 'promises') {
          fsNamespaces.add(el.name.text)
        } else if (UNAMBIGUOUS_WRITE_CALLS.has(imported)) {
          aliases.set(el.name.text, imported)
        } else if (fromFs && AMBIGUOUS_FS_WRITE_CALLS.has(imported)) {
          fsAmbiguousAliases.set(el.name.text, imported)
        }
      }
    }
  }

  const collectRequireBindings = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      const init = unwrapFsExpr(node.initializer)
      if (ts.isCallExpression(init) && ts.isIdentifier(init.expression) && createRequireNames.has(init.expression.text)) {
        requireFns.add(node.name.text)
      }
    }
    ts.forEachChild(node, collectRequireBindings)
  }
  ts.forEachChild(sf, collectRequireBindings)

  const collectDecl = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer !== undefined) {
      const init = unwrapFsExpr(node.initializer)
      if (ts.isIdentifier(node.name)) {
        if (fsSpecFromCallExpr(init, requireFns) !== undefined) {
          fsNamespaces.add(node.name.text)
        } else if (ts.isPropertyAccessExpression(init)) {
          const prop = init.name.text
          const baseIsFs = (ts.isIdentifier(init.expression) && fsNamespaces.has(init.expression.text))
            || fsSpecFromCallExpr(init.expression, requireFns) !== undefined
          if (baseIsFs && prop === 'promises') {
            fsNamespaces.add(node.name.text)
          } else if (UNAMBIGUOUS_WRITE_CALLS.has(prop)) {
            aliases.set(node.name.text, prop)
          } else if (baseIsFs && AMBIGUOUS_FS_WRITE_CALLS.has(prop)) {
            fsAmbiguousAliases.set(node.name.text, prop)
          }
        } else if (ts.isIdentifier(init)) {
          if (fsNamespaces.has(init.text)) fsNamespaces.add(node.name.text)
          const mapped = aliases.get(init.text)
          if (mapped !== undefined) aliases.set(node.name.text, mapped)
          else if (UNAMBIGUOUS_WRITE_CALLS.has(init.text)) aliases.set(node.name.text, init.text)
          const amb = fsAmbiguousAliases.get(init.text)
          if (amb !== undefined) fsAmbiguousAliases.set(node.name.text, amb)
        }
      } else if (ts.isObjectBindingPattern(node.name)) {
        const fromFsInit = fsSpecFromCallExpr(init, requireFns) !== undefined
          || (ts.isIdentifier(init) && fsNamespaces.has(init.text))
          || (ts.isPropertyAccessExpression(init) && init.name.text === 'promises'
            && ((ts.isIdentifier(init.expression) && fsNamespaces.has(init.expression.text))
              || fsSpecFromCallExpr(init.expression, requireFns) !== undefined))
        for (const el of node.name.elements) {
          if (!ts.isIdentifier(el.name)) continue
          const prop = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text
          if (fromFsInit && prop === 'promises') fsNamespaces.add(el.name.text)
          else if (UNAMBIGUOUS_WRITE_CALLS.has(prop)) aliases.set(el.name.text, prop)
          else if (fromFsInit && AMBIGUOUS_FS_WRITE_CALLS.has(prop)) fsAmbiguousAliases.set(el.name.text, prop)
        }
      }
    }
    ts.forEachChild(node, collectDecl)
  }
  ts.forEachChild(sf, collectDecl)
  return { aliases, fsAmbiguousAliases, fsNamespaces, requireFns }
}

function isFsNamespaceExpr(expr: ts.Expression, fsNamespaces: ReadonlySet<string>, requireFns: ReadonlySet<string>): boolean {
  if (fsSpecFromCallExpr(expr, requireFns) !== undefined) return true
  if (ts.isIdentifier(expr)) return fsNamespaces.has(expr.text)
  if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'promises') {
    return (ts.isIdentifier(expr.expression) && fsNamespaces.has(expr.expression.text))
      || fsSpecFromCallExpr(expr.expression, requireFns) !== undefined
  }
  return false
}

/** 首个 host 写调用所在行（1-based）；明确写原语全量拦，短名仅从 `node:fs*` 导入时拦（避免 `sessionTitle.rename` / `persistence.open` 误报）。 */
function firstWriteCallLine(sf: ts.SourceFile): number | undefined {
  const { aliases, fsAmbiguousAliases, fsNamespaces, requireFns } = collectHostFsBindings(sf)
  let line: number | undefined
  const visit = (node: ts.Node): void => {
    if (line !== undefined) return
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      let matched = false
      if (ts.isIdentifier(callee)) {
        const mapped = aliases.get(callee.text) ?? callee.text
        matched = UNAMBIGUOUS_WRITE_CALLS.has(mapped) || fsAmbiguousAliases.has(callee.text)
      } else if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name)) {
        const prop = callee.name.text
        matched = UNAMBIGUOUS_WRITE_CALLS.has(prop)
          || (AMBIGUOUS_FS_WRITE_CALLS.has(prop) && isFsNamespaceExpr(callee.expression, fsNamespaces, requireFns))
      } else if (ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression)) {
        const prop = callee.argumentExpression.text
        matched = UNAMBIGUOUS_WRITE_CALLS.has(prop)
          || (AMBIGUOUS_FS_WRITE_CALLS.has(prop) && isFsNamespaceExpr(callee.expression, fsNamespaces, requireFns))
      }
      if (matched) {
        line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return line
}

/** 字面量里把 `.dsh-company` 当**路径段**用：`'.dsh-company'`、`'./.dsh-company/kb'`、`` `${ws}/.dsh-company` `` 等。 */
const RAW_COMPANY_DIR_LITERAL = /['"`](?:[^'"`\n]*?[\\/])?\.dsh-company(?:[\\/]|['"`$])/

/** 写调用**路径实参**里出现 `.dsh-company` 的位置；只在写目标上判，内容/错误消息不算。 */
function companyDirWritePos(sf: ts.SourceFile, text: string): number | undefined {
  const aliases = collectWriteAliases(sf)
  const initializers = new Map<string, string>()
  const collect = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      initializers.set(node.name.text, text.slice(node.initializer.getStart(sf), node.initializer.getEnd()))
    }
    ts.forEachChild(node, collect)
  }
  collect(sf)
  let pos: number | undefined
  const visit = (node: ts.Node): void => {
    if (pos !== undefined) return
    if (ts.isCallExpression(node)) {
      const name = callName(node, aliases)
      if (name !== undefined && WRITE_CALLS.has(name)) {
        const targets = CONTENT_LAST.has(name) ? node.arguments.slice(0, 1) : node.arguments.slice(0, 2)
        for (const arg of targets) {
          const own = text.slice(arg.getStart(sf), arg.getEnd())
          let scan = own
          if (ts.isIdentifier(arg)) scan = `${own} ${initializers.get(arg.text) ?? ''}`
          if (RAW_COMPANY_DIR_LITERAL.test(scan)) {
            pos = arg.getStart(sf)
            return
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return pos
}

function bugCardExists(root: string, id: string): boolean {
  const bugMatch = /^BUG-(\d{3,})$/.exec(id)
  const bugNumber = bugMatch?.[1] !== undefined ? Number(bugMatch[1]) : undefined
  const buckets = ['_backlog/bugs', '_backlog/_archive/fixed_bugs', '_backlog/_archive/suspended_bugs', '_backlog/_archive/settled_issues']
  for (const bucket of buckets) {
    const dir = join(root, bucket)
    if (!existsSync(dir)) continue
    if (readdirSync(dir).some(name => (
      (name.startsWith(`${id}-`) && name.endsWith('.md'))
      || (bugNumber !== undefined && bugFileMatchesNumber(name, bugNumber))
    ))) return true
  }
  if (bugNumber !== undefined) {
    const { ledger } = readBacklogArchiveLedger(root)
    if (ledger !== null && bugIntervalsContain(derivePrunedIds(ledger).bugIntervals, bugNumber)) return true
  }
  return false
}

function extractStringPattern(expr: ts.Expression | undefined): string | undefined {
  if (expr === undefined) return undefined
  if (ts.isParenthesizedExpression(expr)) return extractStringPattern(expr.expression)
  if (ts.isStringLiteralLike(expr)) return expr.text
  if (ts.isTemplateExpression(expr)) {
    return expr.head.text + expr.templateSpans.map(span => `X${span.literal.text}`).join('')
  }
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = extractStringPattern(expr.left)
    const right = extractStringPattern(expr.right)
    if (left !== undefined || right !== undefined) return `${left ?? 'X'}${right ?? 'X'}`
  }
  return undefined
}

function scanRawParsingProblems(root: string, primitives: readonly string[]): { problems: string[]; scanned: number } {
  const allowed = new Set(primitives)
  const problems: string[] = []
  let scanned = 0
  const isSrcTs = (name: string): boolean => /\.(?:ts|tsx|mts|cts)$/.test(name) && !name.endsWith('.d.ts')
  const scanDirs: ReadonlyArray<{
    readonly dirRel: string
    readonly matcher: (name: string) => boolean
    readonly frontmatterOnly: boolean
  }> = [
    ...GOVERNANCE_DIRS.map(dirRel => ({ dirRel, matcher: isScriptAsset, frontmatterOnly: false })),
    { dirRel: SRC_FRONTMATTER_DIR, matcher: isSrcTs, frontmatterOnly: true },
  ]
  for (const { dirRel, matcher, frontmatterOnly } of scanDirs) {
    const absDir = join(root, dirRel)
    if (!existsSync(absDir)) continue
    for (const absFile of walkMatching(absDir, matcher)) {
      const rel = absFile.slice(root.length + 1).replaceAll('\\', '/')
      if (allowed.has(rel) || rel === RAW_SCAN_SELF || rel === SRC_FRONTMATTER_OWNER) continue
      scanned += 1
      const sourceText = readFileSync(absFile, 'utf8')
      const sf = ts.createSourceFile(rel, sourceText, ts.ScriptTarget.Latest, true)
      const checkPattern = (pattern: string | undefined, pos: number): void => {
        if (pattern === undefined) return
        const line = sf.getLineAndCharacterOfPosition(pos).line + 1
        if (RAW_FRONTMATTER_RE.test(pattern)) {
          problems.push(
            `${rel}:${String(line)} → 禁止手写裸 frontmatter 正则 /${pattern}/`
            + '（改调 tools/lib/core/repo-markdown.ts 的 parseFrontmatter 或 markdown-shape.ts 的 splitFrontmatter）',
          )
        } else if (!frontmatterOnly && (RAW_HEADING_SPLIT_RE.test(pattern) || RAW_HEADING_ANYWHERE_RE.test(pattern))) {
          problems.push(
            `${rel}:${String(line)} → 禁止手写裸 Markdown 节切分正则 /${pattern}/`
            + '（改调 repo-markdown.ts 或 markdown-shape-core.ts）',
          )
        }
      }
      const visit = (node: ts.Node): void => {
        if (ts.isRegularExpressionLiteral(node)) {
          const text = node.text
          const lastSlash = text.lastIndexOf('/')
          checkPattern(lastSlash > 0 ? text.slice(1, lastSlash) : text, node.getStart(sf))
        } else if ((ts.isNewExpression(node) || ts.isCallExpression(node))
          && ts.isIdentifier(node.expression) && node.expression.text === 'RegExp') {
          checkPattern(extractStringPattern(node.arguments?.[0]), node.getStart(sf))
        } else if (ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)
          && RAW_STRING_CALLS.has(node.expression.name.text)) {
          const prefix = extractStringPattern(node.arguments[0])
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
          if (prefix !== undefined && node.expression.name.text === 'startsWith' && RAW_FRONTMATTER_PREFIX_RE.test(prefix)) {
            problems.push(
              `${rel}:${String(line)} → 禁止手写裸 frontmatter 前缀判据 .startsWith(${JSON.stringify(prefix)})`
              + '（改调 tools/lib/core/repo-markdown.ts 的 parseFrontmatter）',
            )
          } else if (!frontmatterOnly && prefix !== undefined && RAW_HEADING_STRING_RE.test(prefix)) {
            problems.push(
              `${rel}:${String(line)} → 禁止手写裸 Markdown 节判据 .${node.expression.name.text}(${JSON.stringify(prefix)})`
              + '（改调 repo-markdown.ts 的 headingSections）',
            )
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }
  }
  return { problems, scanned }
}

const TOOLING_SKIP = new Set([RAW_SCAN_SELF, 'checks/lib/carrier-registry.ts'])

export interface WorkspaceToolingInput {
  readonly module: string
  readonly symbol?: string | undefined
  readonly reason?: string | undefined
}

/** 维护工具直写工作区 `.dsh-company` 而未登记 → 红；登记表与已登记成员跳过。 */
function scanToolingProblems(root: string, tooling: readonly WorkspaceToolingInput[]): string[] {
  const registered = new Set(tooling.map(entry => entry.module))
  const problems: string[] = []
  for (const dirRel of GOVERNANCE_DIRS) {
    const absDir = join(root, dirRel)
    if (!existsSync(absDir)) continue
    for (const absFile of walkMatching(absDir, isScriptAsset)) {
      const rel = absFile.slice(root.length + 1).replaceAll('\\', '/')
      if (TOOLING_SKIP.has(rel) || registered.has(rel)) continue
      const text = readFileSync(absFile, 'utf8')
      if (!text.includes('.dsh-company')) continue
      const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true)
      const pos = companyDirWritePos(sf, text)
      if (pos === undefined) continue
      const line = sf.getLineAndCharacterOfPosition(pos).line + 1
      problems.push(
        `${rel}:${String(line)} → 禁止手写裸 .dsh-company 路径拼接`
        + '（登记到 checks/lib/carrier-registry.ts 的 WORKSPACE_TOOLING 并写理由）',
      )
    }
  }
  return problems
}

export interface CompanyRootCarriersContext extends GateContext {
  readonly carriers?: readonly CarrierEntry[] | undefined
  readonly exempt?: readonly ExemptCarrierEntry[] | undefined
  readonly knownGap?: readonly KnownGapCarrierEntry[] | undefined
  readonly markdownPrimitives?: readonly string[] | undefined
  readonly tooling?: readonly WorkspaceToolingInput[] | undefined
}

export function run({
  root,
  ok,
  fail,
  carriers = CARRIERS,
  exempt = EXEMPT,
  knownGap = KNOWN_GAP,
  markdownPrimitives = MARKDOWN_PRIMITIVES,
  tooling = WORKSPACE_TOOLING,
}: CompanyRootCarriersContext): void {
  const hostDir = join(root, HOST)
  if (!existsSync(hostDir)) {
    fail('company-root-carriers', `源码面缺失：${HOST}`)
    return
  }
  let files: string[]
  try { files = walkMatching(hostDir, name => name.endsWith('.ts')) } catch {
    fail('company-root-carriers', `源码面不可读：${HOST}`)
    return
  }

  const registered = new Set([
    ...carriers.filter(entry => entry.kind === 'writer').map(entry => entry.module),
    ...exempt.map(entry => entry.module),
    ...knownGap.map(entry => entry.module),
    ...tooling.map(entry => entry.module),
  ])
  const problems: string[] = []
  let writers = 0

  for (const absolute of files) {
    const rel = absolute.slice(root.length + 1)
    const text = readFileSync(absolute, 'utf8')
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true)
    const line = firstWriteCallLine(sf)
    if (line === undefined) continue
    writers += 1
    if (!registered.has(rel)) {
      problems.push(
        `${rel}:${String(line)} → 未登记的公司盘写入口（写公司盘改走 writeCompanyAtomic 并登记 CARRIERS，写盘外登记 EXEMPT — checks/lib/carrier-registry.ts）`,
      )
    }
  }

  for (const entry of [...carriers, ...exempt, ...knownGap, ...tooling]) {
    const path = join(root, entry.module)
    if (!existsSync(path)) {
      problems.push(`${entry.module} → 登记项指向的模块不存在`)
      continue
    }
    const symbol = 'symbol' in entry ? entry.symbol : undefined
    if (symbol !== undefined && !readFileSync(path, 'utf8').includes(symbol)) {
      problems.push(`${entry.module} → 登记符号 ${symbol} 不在文件里`)
    }
    const bug = 'bug' in entry ? entry.bug : undefined
    if (bug !== undefined && !bugCardExists(root, bug)) {
      problems.push(`${entry.module} → KNOWN_GAP 指向的 ${bug} 卡不存在（活跃/归档均无）`)
    }
  }

  for (const entry of tooling) {
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      problems.push(`${entry.module} → WORKSPACE_TOOLING 必须写 reason（为什么这个工具绕 company-root）`)
    }
    if (typeof entry.symbol !== 'string' || entry.symbol.trim() === '') {
      problems.push(`${entry.module} → WORKSPACE_TOOLING 必须写 symbol（登记入口里出现的锚字符串）`)
    }
  }

  for (const primRel of markdownPrimitives) {
    if (existsSync(join(root, 'tools/lib')) && !existsSync(join(root, primRel))) {
      problems.push(`${primRel} → 注册的 Markdown 原语模块不存在`)
    }
  }
  const rawScan = scanRawParsingProblems(root, markdownPrimitives)
  const keyScan = scanSessionStoreKeyProblems(root)
  problems.push(...rawScan.problems, ...keyScan.problems, ...scanToolingProblems(root, tooling))

  for (const skillRoot of ['packages/company-pack', '.agents/skills']) {
    const absSkillRoot = join(root, skillRoot)
    if (!existsSync(absSkillRoot)) continue
    for (const skillPath of walkMatching(absSkillRoot, name => name === 'SKILL.md')) {
      const rel = skillPath.slice(root.length + 1)
      const parsed = parseFrontmatter(readFileSync(skillPath, 'utf8'))
      if (!parsed.present || parsed.error !== undefined) {
        problems.push(
          `${rel}:1 → SKILL.md YAML frontmatter 不可解析`
          + `（DSH 运行时会静默丢弃该技能）：${parsed.error ?? '缺 frontmatter'}`,
        )
      }
    }
  }

  const gaps = knownGap.map(entry => entry.bug).filter((bug, index, all) => all.indexOf(bug) === index)
  const gapText = knownGap.length === 0 ? 'knownGap 0' : `knownGap ${String(knownGap.length)}：${gaps.join('、')}`
  const rawNote = rawScan.scanned > 0 ? ` / 禁裸解析 ×${String(rawScan.scanned)}` : ''
  const toolingNote = tooling.length > 0 ? ` / 工具盘入口 ${String(tooling.length)}` : ''
  const keyNote = keyScan.scanned > 0 ? ` / store 键单一家 ×${String(keyScan.scanned)}` : ''
  if (problems.length === 0) {
    ok(
      `company-root-carriers ×${String(files.length)} 文件`
      + `（写面文件 ${String(writers)} / ${gapText}${rawNote}${toolingNote}${keyNote}）`,
    )
  } else {
    fail('company-root-carriers', problems.join('；'))
  }
}
