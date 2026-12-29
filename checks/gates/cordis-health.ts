// 状态：常驻
// 何时跑：pnpm verify（合并 gate 覆盖 Cordis patch/preset/slot/tool 与 vendor-client 接缝健康度）
// 负例留证 2026-12-14：tests/checks/cordis-health.test.ts 逐项证明 5 条子门禁先红后绿 + 分支变异即杀。
// 负例留证 2026-12-15：在 UPSTREAM_CLIENT_SEAMS 的 conversation-shell 临时插入不存在的 token →
//   cordis-client-seams 红并点名 token/文件；删除 → 绿；fixture 版本住 tests/checks/cordis-health.test.ts。
// 同日补 file-anchor 精确校验与未登记 data-token/data-slot 发现；fixture 覆盖缺 token/缺文件/注入盲区。
// 负例留证 2026-12-27（破壁 1 收口）：非对象字面量 `defineTool(makeSpec())`、`tools.register(importedTool)`
//   与 `registerCompanySlot(slots, buildDesc(), Comp)` 均 fail-closed 报错；`src/index.ts` 纳入工具超时扫描。

import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import ts from 'typescript'
import { type GateContext } from './lib/worktree-files.ts'
import { inlineExemptionValues } from '../../tools/lib/core/inline-exemption-registry.ts'
import {
  UPSTREAM_CLIENT_SEAMS,
  UPSTREAM_DOM_ANCHORS,
} from '../../packages/company-pack/src/client/contract/dom-anchors.ts'
import {
  isCordisJsExpr,
  loadCordisYamlPreservingJs,
} from '../../tools/lib/core/repo-markdown.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

const FORBIDDEN_JS_META_KEYS = new Set(['id', 'name', 'group', 'inject', 'intercept', 'isolate'])
const EXECUTOR_NAMES = new Set([
  '@deepseek-ai/dsh-tool-registry-native',
  '@deepseek-ai/dsh-tool-registry-ptc',
])
const SLOT_MODULE_NAMES = new Set([
  '@deepseek-ai/dsh-client-ui-slots/client',
  '@deepseek-ai/dsh-client-ui-slots',
])
const COMPACTION_BASIC = '@deepseek-ai/dsh-compaction-basic'
const COMPACTION_PRUNER = '@deepseek-ai/dsh-compaction-tool-result-pruner'
const PLAYWRIGHT_MCP = '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'
const TOOL_TIMEOUT_EXEMPT_FILES = new Set(inlineExemptionValues('toolTimeoutExemptFiles'))

interface JsonObject {
  readonly [key: string]: unknown
}

function isPlainRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function posixRel(root: string, absPath: string): string {
  return relative(root, absPath).split('\\').join('/')
}

function containsJsExpr(value: unknown): boolean {
  if (isCordisJsExpr(value)) return true
  if (Array.isArray(value)) return value.some(item => containsJsExpr(item))
  if (isPlainRecord(value)) return Object.values(value).some(item => containsJsExpr(item))
  return false
}

function collectCordisYamlTargets(root: string): {
  metaFiles: string[]
  presetFiles: string[]
  hostFiles: string[]
} {
  const pkgPath = join(root, 'packages/company-pack/package.json')
  const metaSet = new Set<string>()
  const presetSet = new Set<string>()
  const rootPatch = join(root, 'packages/company-pack/cordis.patch.yml')
  if (existsSync(rootPatch)) metaSet.add(rootPatch)

  if (existsSync(pkgPath)) {
    const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'))
    const dsh = isPlainRecord(parsed) ? parsed.dsh : undefined
    const bundle = isPlainRecord(dsh) ? dsh.bundle : undefined
    const patches = isPlainRecord(bundle) && Array.isArray(bundle.patch) ? bundle.patch : []
    for (const relPatch of patches) {
      if (typeof relPatch !== 'string') continue
      const absPatch = join(root, 'packages/company-pack', relPatch)
      if (!existsSync(absPatch)) continue
      metaSet.add(absPatch)
      if (relPatch.includes('presets/')) presetSet.add(absPatch)
    }
  }

  for (const presetPath of globSync('packages/company-pack/presets/*/agent.cordis.yml', { cwd: root })) {
    const abs = join(root, presetPath)
    metaSet.add(abs)
    presetSet.add(abs)
  }

  for (const overlayRel of globSync('tools/dev/overlays/*.yml', { cwd: root })) {
    metaSet.add(join(root, overlayRel))
  }

  const vendorRoot = existsSync(join(root, 'vendor/dsh/packages')) ? join(root, 'vendor/dsh') : join(REPO_ROOT, 'vendor/dsh')
  const hostFiles: string[] = []
  for (const candidate of [
    join(vendorRoot, 'packages/bundle/base/cordis.patch.yml'),
    join(vendorRoot, 'packages/bundle/web-app/cordis.patch.yml'),
    rootPatch,
    join(root, 'tools/dev/overlays/company.overlay.yml'),
  ]) {
    if (existsSync(candidate)) hostFiles.push(candidate)
  }

  return {
    metaFiles: [...metaSet].sort(),
    presetFiles: [...presetSet].sort(),
    hostFiles,
  }
}

function validateCordisMetaTree(root: string, absFile: string, doc: unknown, fail: (msg: string) => void): void {
  const rel = posixRel(root, absFile)
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) walk(node[i], `${path}[${String(i)}]`)
      return
    }
    if (!isPlainRecord(node)) return
    for (const key of FORBIDDEN_JS_META_KEYS) {
      if (key in node && containsJsExpr(node[key])) {
        fail(`cordis-meta: ${rel}${path}.${key} 禁止使用 !!js 表达式（仅允许可解析字面量）`)
      }
    }
    if ('disabled' in node) {
      const disabled = node.disabled
      if (isCordisJsExpr(disabled)) {
        try {
          new Script(`(\n${disabled.__jsExpr}\n)`)
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          fail(`cordis-meta: ${rel}${path}.disabled !!js 语法非法：${reason}`)
        }
      } else if (containsJsExpr(disabled)) {
        fail(`cordis-meta: ${rel}${path}.disabled 非顶层表达式内不允许嵌套 !!js`)
      }
    }
    for (const [k, v] of Object.entries(node)) {
      if (k !== 'disabled' && !FORBIDDEN_JS_META_KEYS.has(k)) walk(v, `${path}.${k}`)
    }
  }
  walk(doc, '')
}

function applyHostRows(
  rows: unknown,
  activeIds: Set<string>,
  hostRowNames: Map<string, string>,
): void {
  if (!Array.isArray(rows)) return
  for (const row of rows) {
    if (!isPlainRecord(row)) continue
    if (typeof row.id === 'string') {
      if (typeof row.name === 'string') hostRowNames.set(row.id, row.name)
      const effectiveName = typeof row.name === 'string' ? row.name : hostRowNames.get(row.id)
      if (row.disabled === true) {
        activeIds.delete(row.id)
      } else if (effectiveName !== undefined && !EXECUTOR_NAMES.has(effectiveName)) {
        activeIds.add(row.id)
      }
    }
    if (row.group === true && Array.isArray(row.config)) {
      applyHostRows(row.config, activeIds, hostRowNames)
    }
  }
}

function collectActiveHostIds(hostFiles: readonly string[]): Set<string> {
  const activeIds = new Set<string>()
  const hostRowNames = new Map<string, string>()
  for (const file of hostFiles) {
    const doc = loadCordisYamlPreservingJs(readFileSync(file, 'utf8'))
    if (!Array.isArray(doc)) continue
    for (const op of doc) {
      if (!isPlainRecord(op)) continue
      if (Array.isArray(op.insert)) {
        applyHostRows(op.insert, activeIds, hostRowNames)
      } else {
        applyHostRows([op], activeIds, hostRowNames)
      }
    }
  }
  return activeIds
}

function collectExclusivePlaneRowIds(rows: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(rows)) {
    for (const item of rows) collectExclusivePlaneRowIds(item, out)
    return out
  }
  if (!isPlainRecord(rows)) return out
  if (
    typeof rows.id === 'string' &&
    typeof rows.name === 'string' &&
    !EXECUTOR_NAMES.has(rows.name)
  ) {
    out.add(rows.id)
  }
  if ('insert' in rows) collectExclusivePlaneRowIds(rows.insert, out)
  if (rows.group === true && 'config' in rows) collectExclusivePlaneRowIds(rows.config, out)
  return out
}

interface PresetPluginInfo {
  readonly presetId: string
  readonly plugins: readonly unknown[]
}

function extractPresetEntries(doc: unknown): PresetPluginInfo[] {
  const presets: PresetPluginInfo[] = []
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item)
      return
    }
    if (!isPlainRecord(node)) return
    if (Array.isArray(node.insert)) visit(node.insert)
    if (
      node.name === '@deepseek-ai/dsh-agent-preset' &&
      isPlainRecord(node.config) &&
      Array.isArray(node.config.plugins)
    ) {
      const presetId = typeof node.config.id === 'string'
        ? node.config.id
        : (typeof node.id === 'string' ? node.id : 'unknown')
      presets.push({ presetId, plugins: node.config.plugins })
    }
  }
  visit(doc)
  return presets
}

function collectActivePlugins(rows: readonly unknown[], out: JsonObject[] = []): JsonObject[] {
  for (const row of rows) {
    if (!isPlainRecord(row)) continue
    if (row.disabled === true) continue
    out.push(row)
    if (row.group === true && Array.isArray(row.config)) {
      collectActivePlugins(row.config, out)
    }
  }
  return out
}

function validatePresetFile(
  root: string,
  absFile: string,
  doc: unknown,
  activeHostIds: ReadonlySet<string>,
  fail: (msg: string) => void,
): number {
  const rel = posixRel(root, absFile)
  const presets = extractPresetEntries(doc)
  for (const preset of presets) {
    const presetRowIds = collectExclusivePlaneRowIds(preset.plugins)
    for (const rowId of presetRowIds) {
      if (activeHostIds.has(rowId)) {
        fail(`cordis-plane: preset=${preset.presetId} (${rel}) 声明了与活跃宿主行冲突的 id=${rowId}`)
      }
    }
    const activePlugins = collectActivePlugins(preset.plugins)
    const activeNames = new Set(
      activePlugins.map(plugin => plugin.name).filter((n): n is string => typeof n === 'string'),
    )
    if (!activeNames.has(COMPACTION_BASIC) || !activeNames.has(COMPACTION_PRUNER)) {
      fail(
        `cordis-preset-config: preset=${preset.presetId} (${rel}) 必须同时启用 ${COMPACTION_BASIC} 与 ${COMPACTION_PRUNER}`,
      )
    }
    for (const plugin of activePlugins) {
      if (plugin.name !== PLAYWRIGHT_MCP) continue
      const timeout = isPlainRecord(plugin.config) ? plugin.config.toolCallTimeoutMs : undefined
      if (typeof timeout !== 'number' || !Number.isInteger(timeout) || timeout <= 0) {
        fail(
          `cordis-preset-config: preset=${preset.presetId} (${rel}) 启用了 ${PLAYWRIGHT_MCP} 但缺少正整数 config.toolCallTimeoutMs`,
        )
      }
    }
  }
  return presets.length
}

function resolveScriptKind(filePath: string): ts.ScriptKind {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX
  return ts.ScriptKind.TS
}

function propertyNameText(name: ts.PropertyName | undefined): string | undefined {
  if (!name) return undefined
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text
  return undefined
}

function unwrapExpr(expr: ts.Expression): ts.Expression {
  let cur = expr
  for (;;) {
    if (
      ts.isParenthesizedExpression(cur) ||
      ts.isAsExpression(cur) ||
      ts.isTypeAssertionExpression(cur) ||
      ts.isSatisfiesExpression(cur) ||
      ts.isNonNullExpression(cur)
    ) {
      cur = cur.expression
      continue
    }
    return cur
  }
}

function expressionPropFromObjectLiteral(
  obj: ts.ObjectLiteralExpression,
  key: string,
): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop) && propertyNameText(prop.name) === key) {
      return prop.initializer
    }
    if (ts.isShorthandPropertyAssignment(prop) && propertyNameText(prop.name) === key) {
      return prop.name
    }
  }
  return undefined
}

function stringPropFromObjectLiteral(obj: ts.ObjectLiteralExpression, key: string): string | undefined {
  const init = expressionPropFromObjectLiteral(obj, key)
  if (!init) return undefined
  const unwrapped = unwrapExpr(init)
  return ts.isStringLiteralLike(unwrapped) ? unwrapped.text : undefined
}

function bindingHasName(name: ts.BindingName, target: string): boolean {
  if (ts.isIdentifier(name)) return name.text === target
  return name.elements.some(el => ts.isBindingElement(el) && bindingHasName(el.name, target))
}

function resolveLexicalConst(from: ts.Node, name: string): { expr: ts.Expression; decl: ts.VariableDeclaration } | undefined {
  let current: ts.Node = from
  for (;;) {
    if (ts.isFunctionLike(current)) {
      for (const param of current.parameters) {
        if (bindingHasName(param.name, name)) return undefined
      }
    }
    if (ts.isBlock(current) || ts.isSourceFile(current) || ts.isModuleBlock(current)) {
      const stmts = current.statements
      for (const stmt of [...stmts].reverse()) {
        if (!ts.isVariableStatement(stmt)) continue
        const isConst = (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0
        for (const decl of stmt.declarationList.declarations) {
          if (!bindingHasName(decl.name, name)) continue
          if (!isConst || !ts.isIdentifier(decl.name) || decl.initializer === undefined) return undefined
          return { expr: unwrapExpr(decl.initializer), decl }
        }
      }
    }
    if (ts.isSourceFile(current)) break
    current = current.parent
  }
  return undefined
}

function evalPositiveFiniteTimeoutExpr(expr: ts.Expression, scopeNode: ts.Node, seen = new Set<string>()): number | undefined {
  const init = unwrapExpr(expr)
  if (ts.isNumericLiteral(init)) {
    const n = Number(init.text)
    return Number.isFinite(n) && n > 0 ? n : undefined
  }
  if (ts.isBinaryExpression(init) && init.operatorToken.kind === ts.SyntaxKind.AsteriskToken) {
    const left = evalPositiveFiniteTimeoutExpr(init.left, scopeNode, new Set(seen))
    if (left === undefined) return undefined
    const right = evalPositiveFiniteTimeoutExpr(init.right, scopeNode, new Set(seen))
    if (right === undefined) return undefined
    const product = left * right
    return Number.isFinite(product) && product > 0 ? product : undefined
  }
  if (ts.isIdentifier(init)) {
    if (init.text === 'undefined' || init.text === 'Infinity' || init.text === 'NaN') return undefined
    if (seen.has(init.text)) return undefined
    const resolved = resolveLexicalConst(scopeNode, init.text)
    if (resolved === undefined) return undefined
    const nextSeen = new Set(seen)
    nextSeen.add(init.text)
    return evalPositiveFiniteTimeoutExpr(resolved.expr, resolved.decl, nextSeen)
  }
  return undefined
}

function hasValidTimeoutMs(obj: ts.ObjectLiteralExpression): boolean {
  for (const prop of obj.properties) {
    // BUG-1116：简写 `{ timeoutMs }` / `Infinity` / `NaN` / `let`/`var` / 跨作用域遮蔽均 fail-closed。
    if (ts.isShorthandPropertyAssignment(prop) && propertyNameText(prop.name) === 'timeoutMs') {
      const resolved = resolveLexicalConst(prop, 'timeoutMs')
      return resolved !== undefined && evalPositiveFiniteTimeoutExpr(resolved.expr, resolved.decl) !== undefined
    }
    if (!ts.isPropertyAssignment(prop) || propertyNameText(prop.name) !== 'timeoutMs') continue
    return evalPositiveFiniteTimeoutExpr(prop.initializer, prop) !== undefined
  }
  return false
}

function collectSlotDeclarations(sourceFiles: readonly string[]): Set<string> {
  const declared = new Set<string>()
  for (const file of sourceFiles) {
    const text = readFileSync(file, 'utf8')
    if (![...SLOT_MODULE_NAMES].some(name => text.includes(name))) continue
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, resolveScriptKind(file))
    const visitModule = (node: ts.Node): void => {
      if (
        ts.isModuleDeclaration(node) &&
        ts.isStringLiteral(node.name) &&
        SLOT_MODULE_NAMES.has(node.name.text) &&
        node.body &&
        ts.isModuleBlock(node.body)
      ) {
        for (const stmt of node.body.statements) {
          if (!ts.isInterfaceDeclaration(stmt) || stmt.name.text !== 'SlotMap') continue
          for (const member of stmt.members) {
            if (ts.isPropertySignature(member)) {
              const key = propertyNameText(member.name)
              if (key) declared.add(key)
            }
          }
        }
      }
      ts.forEachChild(node, visitModule)
    }
    visitModule(sf)
  }
  return declared
}

function isSlotsRegisterCall(expr: ts.LeftHandSideExpression): boolean {
  if (!ts.isPropertyAccessExpression(expr)) return false
  const method = expr.name.text
  if (method !== 'register' && method !== 'registerFactory') return false
  if (ts.isIdentifier(expr.expression)) return expr.expression.text === 'slots'
  if (ts.isPropertyAccessExpression(expr.expression)) return expr.expression.name.text === 'slots'
  return false
}

interface StaticSlotBindings {
  readonly constStrings: ReadonlyMap<string, readonly string[]>
  readonly constArrayProps: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>
  readonly constObjectProps: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>
}

function extractStringArrayFromExpr(
  expr: ts.Expression,
  constStrings: ReadonlyMap<string, readonly string[]>,
): string[] | undefined {
  const unwrapped = unwrapExpr(expr)
  if (ts.isStringLiteralLike(unwrapped)) return [unwrapped.text]
  if (ts.isIdentifier(unwrapped)) {
    const bound = constStrings.get(unwrapped.text)
    return bound ? [...bound] : undefined
  }
  if (ts.isConditionalExpression(unwrapped)) {
    const left = extractStringArrayFromExpr(unwrapped.whenTrue, constStrings)
    const right = extractStringArrayFromExpr(unwrapped.whenFalse, constStrings)
    if (left && right) return [...new Set([...left, ...right])]
  }
  return undefined
}

function collectObjectArrayPropMap(
  arr: ts.ArrayLiteralExpression,
  constStrings: ReadonlyMap<string, readonly string[]>,
): Map<string, string[]> | undefined {
  const propMap = new Map<string, string[]>()
  for (const el of arr.elements) {
    const obj = unwrapExpr(el)
    if (!ts.isObjectLiteralExpression(obj)) continue
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue
      const key = propertyNameText(prop.name)
      if (!key) continue
      const vals = extractStringArrayFromExpr(prop.initializer, constStrings)
      if (!vals) continue
      const existing = propMap.get(key) ?? []
      for (const v of vals) {
        if (!existing.includes(v)) existing.push(v)
      }
      propMap.set(key, existing)
    }
  }
  return propMap.size > 0 ? propMap : undefined
}

function collectStaticSlotBindings(companySources: readonly string[]): StaticSlotBindings {
  const constStrings = new Map<string, string[]>()
  const constArrayProps = new Map<string, Map<string, string[]>>()
  const constObjectProps = new Map<string, Map<string, string[]>>()
  const parsedFiles = companySources.map((file) => {
    const text = readFileSync(file, 'utf8')
    return {
      sf: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, resolveScriptKind(file)),
    }
  })

  for (const { sf } of parsedFiles) {
    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt)) continue
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue
        const vals = extractStringArrayFromExpr(decl.initializer, constStrings)
        if (vals) {
          const existing = constStrings.get(decl.name.text) ?? []
          for (const v of vals) {
            if (!existing.includes(v)) existing.push(v)
          }
          constStrings.set(decl.name.text, existing)
        }
      }
    }
  }

  for (const { sf } of parsedFiles) {
    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt)) continue
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue
        const unwrapped = unwrapExpr(decl.initializer)
        if (ts.isArrayLiteralExpression(unwrapped)) {
          const propMap = collectObjectArrayPropMap(unwrapped, constStrings)
          if (propMap) constArrayProps.set(decl.name.text, propMap)
          continue
        }
        // Also resolve `const OBJ = { prop: 'literal' }` (e.g. the shared slot-id manifest) so
        // `OBJ.prop` in a registration can be statically checked instead of blind-skipped.
        if (!ts.isObjectLiteralExpression(unwrapped)) continue
        const props = new Map<string, string[]>()
        for (const prop of unwrapped.properties) {
          if (!ts.isPropertyAssignment(prop)) continue
          const key = propertyNameText(prop.name)
          if (!key) continue
          const vals = extractStringArrayFromExpr(prop.initializer, constStrings)
          if (vals) props.set(key, vals)
        }
        if (props.size > 0) constObjectProps.set(decl.name.text, props)
      }
    }
  }

  return { constStrings, constArrayProps, constObjectProps }
}

function resolveArrayPropsForIterable(
  expr: ts.Expression,
  bindings: StaticSlotBindings,
): ReadonlyMap<string, readonly string[]> | undefined {
  const unwrapped = unwrapExpr(expr)
  if (ts.isIdentifier(unwrapped)) return bindings.constArrayProps.get(unwrapped.text)
  if (ts.isArrayLiteralExpression(unwrapped)) return collectObjectArrayPropMap(unwrapped, bindings.constStrings)
  return undefined
}

function collectLocalLoopArrayBindings(
  sf: ts.SourceFile,
  bindings: StaticSlotBindings,
): Map<string, ReadonlyMap<string, readonly string[]>> {
  const loopVars = new Map<string, ReadonlyMap<string, readonly string[]>>()
  const visit = (node: ts.Node): void => {
    if (ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer)) {
      const decl = node.initializer.declarations[0]
      if (decl && ts.isIdentifier(decl.name)) {
        const props = resolveArrayPropsForIterable(node.expression, bindings)
        if (props) loopVars.set(decl.name.text, props)
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === 'map' || node.expression.name.text === 'forEach')
    ) {
      const cb = node.arguments[0]
      if (cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) {
        const param = cb.parameters[0]
        if (param && ts.isIdentifier(param.name)) {
          const props = resolveArrayPropsForIterable(node.expression.expression, bindings)
          if (props) loopVars.set(param.name.text, props)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return loopVars
}

function resolveSlotNames(
  expr: ts.Expression,
  loopVars: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>,
  bindings: StaticSlotBindings,
): readonly string[] | undefined {
  const unwrapped = unwrapExpr(expr)
  if (ts.isStringLiteralLike(unwrapped)) return [unwrapped.text]
  if (ts.isIdentifier(unwrapped)) return bindings.constStrings.get(unwrapped.text)
  if (ts.isPropertyAccessExpression(unwrapped) && ts.isIdentifier(unwrapped.expression)) {
    const objectProps = bindings.constObjectProps.get(unwrapped.expression.text)
    const objectVals = objectProps?.get(unwrapped.name.text)
    if (objectVals && objectVals.length > 0) return objectVals
    const objProps = loopVars.get(unwrapped.expression.text)
    const vals = objProps?.get(unwrapped.name.text)
    if (vals && vals.length > 0) return vals
  }
  if (ts.isConditionalExpression(unwrapped)) {
    const left = resolveSlotNames(unwrapped.whenTrue, loopVars, bindings)
    const right = resolveSlotNames(unwrapped.whenFalse, loopVars, bindings)
    if (left && right) return [...new Set([...left, ...right])]
  }
  return undefined
}

const SLOT_WRAPPER_OWNER_FILE = 'packages/company-pack/src/client/contract/company-slot-register.ts'

function resolveDescriptorObject(arg: ts.Expression | undefined): ts.ObjectLiteralExpression | undefined {
  if (arg === undefined) return undefined
  const unwrapped = unwrapExpr(arg)
  if (ts.isObjectLiteralExpression(unwrapped)) return unwrapped
  if (ts.isIdentifier(unwrapped)) {
    const resolved = resolveLexicalConst(unwrapped, unwrapped.text)
    if (resolved !== undefined && ts.isObjectLiteralExpression(resolved.expr)) return resolved.expr
  }
  return undefined
}

function enclosingFunctionName(node: ts.Node): string | undefined {
  let cur: ts.Node = node.parent
  while (!ts.isSourceFile(cur)) {
    if (ts.isFunctionDeclaration(cur) && cur.name !== undefined) {
      return cur.name.text
    }
    cur = cur.parent
  }
  return undefined
}

function isCompanySlotWrapperCall(node: ts.CallExpression): boolean {
  const fnName = enclosingFunctionName(node)
  if (fnName === 'registerCompanySlotEntry' && isSlotsRegisterCall(node.expression)) {
    const firstArg = node.arguments[0]
    return firstArg !== undefined
      && ts.isCallExpression(firstArg)
      && ts.isIdentifier(firstArg.expression)
      && firstArg.expression.text === 'buildCompanySlotRecord'
  }
  if (
    fnName === 'registerCompanySlot'
    && ts.isIdentifier(node.expression)
    && node.expression.text === 'registerCompanySlotEntry'
  ) {
    const secondArg = node.arguments[1]
    return secondArg !== undefined && ts.isIdentifier(secondArg) && secondArg.text === 'definition'
  }
  return false
}

function checkSlotWalk(root: string, fail: (msg: string) => void): { declared: number; registrations: number } {
  const vendorRoot = existsSync(join(root, 'vendor/dsh/packages')) ? join(root, 'vendor/dsh') : join(REPO_ROOT, 'vendor/dsh')
  const vendorSources = globSync('packages/**/src/**/*.{ts,tsx}', { cwd: vendorRoot }).map(rel =>
    join(vendorRoot, rel),
  )
  const companySources = globSync('packages/company-pack/src/**/*.{ts,tsx}', { cwd: root }).map(rel =>
    join(root, rel),
  )
  const declaredSlots = collectSlotDeclarations([...vendorSources, ...companySources])
  if (declaredSlots.size === 0) {
    fail('cordis-slot-walk: 未解析到任何 SlotMap 槽位声明（fail-closed）')
    return { declared: 0, registrations: 0 }
  }

  const staticBindings = collectStaticSlotBindings(companySources)
  let registrationCount = 0
  for (const file of companySources) {
    const text = readFileSync(file, 'utf8')
    if (!text.includes('register')) continue
    const rel = posixRel(root, file)
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, resolveScriptKind(file))
    const loopVars = collectLocalLoopArrayBindings(sf, staticBindings)
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        if (rel === SLOT_WRAPPER_OWNER_FILE && isCompanySlotWrapperCall(node)) {
          ts.forEachChild(node, visit)
          return
        }
        let isSlotRegistration = false
        let descriptorArg: ts.Expression | undefined
        if (isSlotsRegisterCall(node.expression)) {
          isSlotRegistration = true
          descriptorArg = node.arguments[0]
        } else if (
          ts.isIdentifier(node.expression) &&
          (node.expression.text === 'registerCompanySlot' || node.expression.text === 'registerCompanySlotEntry')
        ) {
          isSlotRegistration = true
          descriptorArg = node.arguments[1]
        }
        if (isSlotRegistration) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          const descriptorObj = resolveDescriptorObject(descriptorArg)
          if (descriptorObj === undefined) {
            const rawText = descriptorArg?.getText(sf) ?? '(missing)'
            fail(
              `cordis-slot-walk: ${rel}:${String(line + 1)} 槽位描述符 '${rawText}' 无法静态解析为对象字面量（禁止非字面量/工厂返回值盲跳过）`,
            )
          } else {
            const nameExpr = expressionPropFromObjectLiteral(descriptorObj, 'name')
            if (nameExpr === undefined) {
              fail(`cordis-slot-walk: ${rel}:${String(line + 1)} 槽位描述符缺少 name 属性（禁止盲跳过）`)
            } else {
              registrationCount += 1
              const slotNames = resolveSlotNames(nameExpr, loopVars, staticBindings)
              if (!slotNames || slotNames.length === 0) {
                fail(
                  `cordis-slot-walk: ${rel}:${String(line + 1)} 槽位 name '${nameExpr.getText(sf)}' 无法静态解析为字面量（禁止动态盲跳过）`,
                )
              } else {
                for (const slotName of slotNames) {
                  if (!declaredSlots.has(slotName)) {
                    fail(
                      `cordis-slot-walk: ${rel}:${String(line + 1)} 注册了未在 SlotMap 声明的槽位 '${slotName}'`,
                    )
                  }
                }
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  if (registrationCount === 0) {
    fail('cordis-slot-walk: packages/company-pack/src 未扫描到任何静态槽位注册调用（fail-closed）')
  }
  return { declared: declaredSlots.size, registrations: registrationCount }
}

/** 包内自建属性与 vendor 通用名撞车、但并不读取 vendor 的 token；显式豁免并留给评审修改。 */
const NON_SEAM_VENDOR_DATA_TOKENS = new Set([
  'data-highlighted',
  'data-markdown-variant',
  'data-selected',
  'data-state',
  'data-status',
  'data-tone',
])

const DATA_TOKEN_RE = /data-[a-z0-9-]+/g
const DATA_SLOT_VALUE_RE = /data-slot\s*=\s*['"]([^'"]+)['"]/g

/** 递归收集源码（排除构建产物、测试与依赖）。 */
function seamSourceFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'tests' || entry.name === 'lib' || entry.name === 'dist') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      seamSourceFiles(full, out)
      continue
    }
    if (!/\.(?:ts|tsx|css)$/.test(entry.name)) continue
    if (/\.(?:spec|test)\.(?:ts|tsx)$/.test(entry.name)) continue
    out.push(full)
  }
  return out
}

function addDataTokens(text: string, into: Set<string>): void {
  for (const match of text.matchAll(DATA_TOKEN_RE)) into.add(match[0])
}

function addSlotValues(text: string, into: Set<string>): void {
  for (const match of text.matchAll(DATA_SLOT_VALUE_RE)) {
    if (match[1] !== undefined) into.add(match[1])
  }
}

/**
 * 产品客户端里“读 vendor DOM”的字符串/CSS 面。
 * 只收 string literal / template span / CSS：JSX 上的 `data-*` 多是包内自建写面，不属于读缝。
 */
function productStringAndCssSeams(root: string): {
  readonly files: number
  readonly tokens: ReadonlyMap<string, ReadonlySet<string>>
  readonly slots: ReadonlyMap<string, ReadonlySet<string>>
} {
  const productRoot = join(root, 'packages/company-pack/src/client')
  const files = seamSourceFiles(productRoot)
  const tokens = new Map<string, Set<string>>()
  const slots = new Map<string, Set<string>>()
  const record = (map: Map<string, Set<string>>, value: string, file: string): void => {
    const set = map.get(value) ?? new Set<string>()
    set.add(file)
    map.set(value, set)
  }
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    const rel = relative(root, file).split('\\').join('/')
    const consume = (part: string): void => {
      const foundTokens = new Set<string>()
      addDataTokens(part, foundTokens)
      for (const token of foundTokens) record(tokens, token, rel)
      const foundSlots = new Set<string>()
      addSlotValues(part, foundSlots)
      for (const slot of foundSlots) record(slots, slot, rel)
    }
    if (file.endsWith('.css')) {
      consume(text.replace(/\/\*[\s\S]*?\*\//g, ''))
      continue
    }
    const sf = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    )
    const visit = (node: ts.Node): void => {
      if (
        ts.isStringLiteralLike(node)
        || ts.isNoSubstitutionTemplateLiteral(node)
        || ts.isTemplateHead(node)
        || ts.isTemplateMiddle(node)
        || ts.isTemplateTail(node)
      ) consume(node.text)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return { files: files.length, tokens, slots }
}

/** vendor 客户端源里出现过的全部 `data-*` token（用于发现未登记的读取面）。 */
function vendorClientDataTokens(root: string): Set<string> {
  const tokens = new Set<string>()
  for (const file of seamSourceFiles(join(root, 'vendor/dsh/packages/client'))) {
    addDataTokens(readFileSync(file, 'utf8'), tokens)
  }
  return tokens
}

/**
 * 包内客户端读到的上游接缝必须逐个在 pinned vendor 的精确文件里存在。
 * 清单唯一家 = `packages/company-pack/src/client/contract/dom-anchors.ts`；这里只读校验，
 * 不会修改 vendor。
 */
function checkClientSeams(root: string, fail: (msg: string) => void): { seams: number; tokens: number } {
  const covered = new Set<string>()
  let checkedTokens = 0
  for (const seam of UPSTREAM_CLIENT_SEAMS) {
    if (seam.id.trim() === '' || seam.anchors.length === 0) {
      fail(`cordis-client-seams: seam '${seam.id}' 缺 id/文件锚（fail-closed）`)
      continue
    }
    for (const anchor of seam.anchors) {
      if (!anchor.file.startsWith('vendor/dsh/')) {
        fail(`cordis-client-seams: ${seam.id} 的文件锚越出 pinned vendor：${anchor.file}`)
        continue
      }
      if (anchor.tokens.length === 0) {
        fail(`cordis-client-seams: ${seam.id} 的 ${anchor.file} 缺 token（fail-closed）`)
        continue
      }
      const abs = join(root, anchor.file)
      if (!existsSync(abs)) {
        fail(`cordis-client-seams: ${seam.id} 声明的上游文件缺失：${anchor.file}`)
        continue
      }
      const text = readFileSync(abs, 'utf8')
      for (const token of anchor.tokens) {
        if (token.trim() === '') {
          fail(`cordis-client-seams: ${seam.id} 的 ${anchor.file} 含空 token`)
          continue
        }
        checkedTokens += 1
        covered.add(token)
        if (!text.includes(token)) {
          fail(
            `cordis-client-seams: ${seam.id} 的 token '${token}' 在 ${anchor.file} 中找不到`
            + '（pin 变更后复核或退役对应降级）',
          )
        }
      }
    }
  }
  if (UPSTREAM_CLIENT_SEAMS.length === 0) {
    fail('cordis-client-seams: UPSTREAM_CLIENT_SEAMS 为空（fail-closed）')
  }
  for (const [name, value] of Object.entries(UPSTREAM_DOM_ANCHORS)) {
    if (!covered.has(value)) {
      fail(`cordis-client-seams: UPSTREAM_DOM_ANCHORS.${name} ('${value}') 未登记进 UPSTREAM_CLIENT_SEAMS`)
    }
  }

  const usage = productStringAndCssSeams(root)
  if (usage.files === 0) {
    fail('cordis-client-seams: packages/company-pack/src/client 未扫描到任何源码（fail-closed）')
  }
  const vendorTokens = vendorClientDataTokens(root)
  if (vendorTokens.size === 0) {
    fail('cordis-client-seams: vendor/dsh/packages/client 未扫描到任何 data-* token（fail-closed）')
  }
  for (const [token, files] of usage.tokens) {
    if (covered.has(token) || NON_SEAM_VENDOR_DATA_TOKENS.has(token) || !vendorTokens.has(token)) continue
    fail(
      `cordis-client-seams: 产品客户端读取了未登记的上游 data token '${token}'`
      + `（${[...files].slice(0, 3).join('、')}）；登记到 UPSTREAM_CLIENT_SEAMS 或显式加入非接缝豁免`,
    )
  }
  for (const [slot, files] of usage.slots) {
    if (covered.has(slot)) continue
    fail(
      `cordis-client-seams: 产品客户端使用了未登记的 data-slot '${slot}'`
      + `（${[...files].slice(0, 3).join('、')}）；登记到 UPSTREAM_CLIENT_SEAMS`,
    )
  }
  return { seams: UPSTREAM_CLIENT_SEAMS.length, tokens: checkedTokens }
}

function isToolsRegisterCall(expr: ts.LeftHandSideExpression): boolean {
  if (!ts.isPropertyAccessExpression(expr) || expr.name.text !== 'register') return false
  if (ts.isIdentifier(expr.expression)) return expr.expression.text === 'tools'
  if (ts.isPropertyAccessExpression(expr.expression)) return expr.expression.name.text === 'tools'
  return false
}

function isDefineToolCall(expr: ts.Expression): expr is ts.CallExpression {
  const unwrapped = unwrapExpr(expr)
  return ts.isCallExpression(unwrapped)
    && ts.isIdentifier(unwrapped.expression)
    && unwrapped.expression.text === 'defineTool'
}

function functionReturnsDefineTool(fn: ts.FunctionLikeDeclaration | undefined): boolean {
  if (fn === undefined || fn.body === undefined) return false
  const isToolExpr = (expr: ts.Expression): boolean => {
    const u = unwrapExpr(expr)
    if (isDefineToolCall(u)) return true
    if (ts.isIdentifier(u)) {
      const resolved = resolveLexicalConst(u, u.text)
      return resolved !== undefined && isDefineToolCall(resolved.expr)
    }
    if (ts.isCallExpression(u) && ts.isIdentifier(u.expression) && u.expression.text === 'defineCompanyHostTool') {
      const toolArg = u.arguments[2]
      return toolArg !== undefined && isToolExpr(toolArg)
    }
    return false
  }
  if (!ts.isBlock(fn.body)) return isToolExpr(fn.body)
  const state = { foundReturn: false, allDefineTool: true }
  const visitBody = (node: ts.Node): void => {
    if (node !== fn.body && ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node)) {
      state.foundReturn = true
      if (node.expression === undefined || !isToolExpr(node.expression)) state.allDefineTool = false
    }
    ts.forEachChild(node, visitBody)
  }
  visitBody(fn.body)
  return state.foundReturn && state.allDefineTool
}

function collectLocalDefineToolFactories(sf: ts.SourceFile): Set<string> {
  const factories = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name !== undefined && functionReturnsDefineTool(node)) {
      factories.add(node.name.text)
    } else if (
      ts.isVariableDeclaration(node)
      && ts.isIdentifier(node.name)
      && node.initializer !== undefined
    ) {
      const init = unwrapExpr(node.initializer)
      if ((ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && functionReturnsDefineTool(init)) {
        factories.add(node.name.text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return factories
}

function isTraceableToolRegisterArg(arg: ts.Expression, factories: ReadonlySet<string>): boolean {
  const unwrapped = unwrapExpr(arg)
  if (isDefineToolCall(unwrapped)) return true
  if (ts.isIdentifier(unwrapped)) {
    const resolved = resolveLexicalConst(unwrapped, unwrapped.text)
    return resolved !== undefined && isDefineToolCall(resolved.expr)
  }
  if (ts.isCallExpression(unwrapped) && ts.isIdentifier(unwrapped.expression)) {
    if (unwrapped.expression.text === 'defineCompanyHostTool' && unwrapped.arguments[2] !== undefined) {
      return isTraceableToolRegisterArg(unwrapped.arguments[2], factories)
    }
    return factories.has(unwrapped.expression.text)
  }
  return false
}

function checkHostToolTimeouts(root: string, fail: (msg: string) => void): number {
  const hostSet = new Set(
    globSync('packages/company-pack/src/host/**/*.ts', { cwd: root })
      .filter(rel => !rel.endsWith('.spec.ts') && !rel.endsWith('.test.ts')),
  )
  if (existsSync(join(root, 'packages/company-pack/src/index.ts'))) {
    hostSet.add('packages/company-pack/src/index.ts')
  }
  const hostFiles = [...hostSet].sort()

  let checkedCount = 0
  for (const rel of hostFiles) {
    if (TOOL_TIMEOUT_EXEMPT_FILES.has(rel)) continue
    const abs = join(root, rel)
    const text = readFileSync(abs, 'utf8')
    if (!text.includes('defineTool') && !text.includes('tools.register')) continue
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const localFactories = collectLocalDefineToolFactories(sf)
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const isDefineTool = ts.isIdentifier(node.expression) && node.expression.text === 'defineTool'
        const isDirectRegister = isToolsRegisterCall(node.expression)
        const arg = node.arguments[0]
        const { line } = sf.getLineAndCharacterOfPosition((arg ?? node).getStart(sf))
        if (isDefineTool) {
          if (arg === undefined) {
            fail(`cordis-tool-timeout: ${rel}:${String(line + 1)} defineTool() 缺少参数，无法校验 timeoutMs`)
          } else {
            const resolvedArg = ts.isIdentifier(arg) ? resolveLexicalConst(arg, arg.text)?.expr : unwrapExpr(arg)
            const targetObj = resolvedArg !== undefined && ts.isObjectLiteralExpression(resolvedArg) ? resolvedArg : undefined
            if (targetObj === undefined) {
              fail(
                `cordis-tool-timeout: ${rel}:${String(line + 1)} defineTool(${arg.getText(sf)}) 参数无法静态解析为对象字面量，无法校验 timeoutMs（改为内联对象字面量或同文件 const）`,
              )
            } else {
              checkedCount += 1
              if (!hasValidTimeoutMs(targetObj)) {
                const toolName = stringPropFromObjectLiteral(targetObj, 'name') ?? 'unknown'
                fail(
                  `cordis-tool-timeout: ${rel}:${String(line + 1)} 工具 '${toolName}' 缺少显式 timeoutMs（仅有人工签批 tool 例外允许无限等待）`,
                )
              }
            }
          }
        } else if (isDirectRegister) {
          if (arg === undefined) {
            fail(`cordis-tool-timeout: ${rel}:${String(line + 1)} tools.register() 缺少参数，无法校验 timeoutMs`)
          } else {
            const resolvedArg = ts.isIdentifier(arg) ? resolveLexicalConst(arg, arg.text)?.expr : unwrapExpr(arg)
            if (resolvedArg !== undefined && ts.isObjectLiteralExpression(resolvedArg)) {
              checkedCount += 1
              if (!hasValidTimeoutMs(resolvedArg)) {
                const toolName = stringPropFromObjectLiteral(resolvedArg, 'name') ?? 'unknown'
                fail(
                  `cordis-tool-timeout: ${rel}:${String(line + 1)} 工具 '${toolName}' 缺少显式 timeoutMs（仅有人工签批 tool 例外允许无限等待）`,
                )
              }
            } else if (!isTraceableToolRegisterArg(arg, localFactories)) {
              fail(
                `cordis-tool-timeout: ${rel}:${String(line + 1)} tools.register(${arg.getText(sf)}) 传入不可在同文件静态追溯到 defineTool 字面量的工具定义，无法校验 timeoutMs`,
              )
            }
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  if (checkedCount === 0) {
    fail('cordis-tool-timeout: packages/company-pack/src/host 未扫描到任何工具定义（fail-closed）')
  }
  return checkedCount
}

export function run(ctx: GateContext): void {
  const { root, ok, fail } = ctx
  let failureCount = 0
  const reportFailure = (detail: string): void => {
    failureCount += 1
    fail('cordis-health', detail)
  }
  const targets = collectCordisYamlTargets(root)

  for (const file of targets.metaFiles) {
    let doc: unknown
    try {
      doc = loadCordisYamlPreservingJs(readFileSync(file, 'utf8'))
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      reportFailure(`cordis-meta: ${posixRel(root, file)} YAML 解析失败：${reason}`)
      continue
    }
    validateCordisMetaTree(root, file, doc, reportFailure)
  }

  if (targets.hostFiles.length === 0) {
    reportFailure('cordis-plane: 未扫描到任何宿主 patch YAML（fail-closed）')
  }

  let presetCount = 0
  if (targets.presetFiles.length === 0) {
    reportFailure('cordis-preset-config: 未扫描到任何 packages/company-pack 角色 preset YAML（fail-closed）')
  } else {
    let activeHostIds = new Set<string>()
    try {
      activeHostIds = collectActiveHostIds(targets.hostFiles)
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      reportFailure(`cordis-plane: 宿主 patch 解析失败：${reason}`)
    }
    for (const presetFile of targets.presetFiles) {
      let doc: unknown
      try {
        doc = loadCordisYamlPreservingJs(readFileSync(presetFile, 'utf8'))
      } catch {
        continue
      }
      presetCount += validatePresetFile(root, presetFile, doc, activeHostIds, reportFailure)
    }
    if (presetCount === 0) {
      reportFailure('cordis-preset-config: preset YAML 中未解析到 @deepseek-ai/dsh-agent-preset 条目（fail-closed）')
    }
  }

  const slotStats = checkSlotWalk(root, reportFailure)
  const toolCount = checkHostToolTimeouts(root, reportFailure)
  const seamStats = checkClientSeams(root, reportFailure)
  if (failureCount < 1) {
    ok(
      `cordis-health ×${String(targets.metaFiles.length)} YAML / ${String(presetCount)} preset / `
      + `${String(slotStats.registrations)} slot (${String(slotStats.declared)} SlotMap) / ${String(toolCount)} tool / `
      + `${String(seamStats.seams)} client-seam (${String(seamStats.tokens)} token)`,
    )
  }
}
