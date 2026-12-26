/** Read-only local import checks; package internals and computed module names are not proven. */
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const FORBIDDEN_MODULES = new Set(['child_process', 'http', 'https', 'net', 'dgram'])
const FORBIDDEN_CALLS = new Set(['spawn', 'spawnSync', 'execSync', 'execFile', 'execFileSync', 'fork', 'fetch'])
const FORBIDDEN_DIRECT_CALLS = new Set(['exec'])

export interface ParsedImportRef {
  readonly specifier: string
  readonly kind: 'static' | 'dynamic' | 'require'
}

export interface ParsedKeylessImports {
  readonly imports: ParsedImportRef[]
  readonly forbiddenCalls: string[]
  readonly unresolvedImports: string[]
  readonly syntaxErrors: string[]
}

export interface KeylessViolation {
  readonly file: string
  readonly reason: string
  readonly chain: string[]
}

export interface UnresolvedKeylessImport {
  readonly file: string
  readonly expression: string
}

export interface InspectKeylessOptions {
  readonly libRoot: string
  readonly extraAllowedRoots?: readonly string[]
  readonly readSource?: (file: string) => string
  readonly canonicalPath?: (file: string) => string
}

export interface KeylessGraphReport {
  readonly files: string[]
  readonly violations: KeylessViolation[]
  readonly unresolvedImports: UnresolvedKeylessImport[]
}

interface SourceFileWithDiagnostics extends ts.SourceFile {
  readonly parseDiagnostics?: readonly ts.Diagnostic[]
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Parse source without evaluating it; string fixtures and comments are not executable imports/calls.
 */
export function parseKeylessImports(text: string, fileName = 'module.mjs'): ParsedKeylessImports {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true) as SourceFileWithDiagnostics
  const imports: ParsedImportRef[] = []
  const forbiddenCalls: string[] = []
  const unresolvedImports: string[] = []
  const add = (argument: ts.Expression | undefined, kind: ParsedImportRef['kind']): void => {
    if (argument !== undefined && ts.isStringLiteralLike(argument)) imports.push({ specifier: argument.text, kind })
    else unresolvedImports.push(argument?.getText(source) ?? '<missing>')
  }
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier !== undefined) add(node.moduleSpecifier, 'static')
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression
      if (callee.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0], 'dynamic')
      else if (ts.isIdentifier(callee) && callee.text === 'require') add(node.arguments[0], 'require')
      const name = ts.isIdentifier(callee) ? callee.text
        : ts.isPropertyAccessExpression(callee) ? callee.name.text
          : ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression)
            ? callee.argumentExpression.text
            : undefined
      const forbidden = name !== undefined && (ts.isIdentifier(callee)
        ? FORBIDDEN_DIRECT_CALLS.has(name) || FORBIDDEN_CALLS.has(name)
        : FORBIDDEN_CALLS.has(name))
      if (forbidden) forbiddenCalls.push(name)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return {
    imports,
    forbiddenCalls,
    unresolvedImports,
    syntaxErrors: (source.parseDiagnostics ?? []).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  }
}

/** Reject process/network builtin imports, including Node's unprefixed spelling. */
export function isForbiddenKeylessModule(specifier: string): boolean {
  const head = specifier.replace(/^node:/, '').split('/')[0] ?? ''
  return FORBIDDEN_MODULES.has(head)
}

const inside = (root: string, path: string): boolean => {
  const part = relative(root, path)
  return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part)
}

/** Resolve only local literal module references; package names stay outside this bounded graph. */
export function localImportPath(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('file:')) return fileURLToPath(specifier)
  if (!specifier.startsWith('.') && !isAbsolute(specifier)) return undefined
  return resolve(dirname(file), specifier.replace(/[?#].*$/, ''))
}

/**
 * Inspect each reachable local file once, following static/dynamic literals and re-exports.
 * Defaults read bytes and real paths only; injected readers permit pure fixture graphs.
 * Returned unresolved expressions are observations, not certified-safe dependencies.
 */
export function inspectKeylessGraph(entries: readonly string[], {
  libRoot,
  extraAllowedRoots = [],
  readSource = (file: string) => readFileSync(file, 'utf8'),
  canonicalPath = (file: string) => realpathSync(file),
}: InspectKeylessOptions): KeylessGraphReport {
  const root = canonicalPath(resolve(libRoot))
  const allowedRoots = [root, ...extraAllowedRoots.map(dir => canonicalPath(resolve(dir)))]
  const visited = new Set<string>()
  const violations: KeylessViolation[] = []
  const unresolvedImports: UnresolvedKeylessImport[] = []
  const visit = (candidate: string, chain: readonly string[]): void => {
    let file: string
    try {
      file = canonicalPath(candidate)
    } catch (error: unknown) {
      violations.push({
        file: candidate,
        reason: `unreadable local dependency: ${errorMessage(error)}`,
        chain: [...chain, candidate],
      })
      return
    }
    const report = (reason: string): void => {
      violations.push({ file, reason, chain: [...chain, file] })
    }
    /* canonicalPath is applied before containment so filesystem aliases cannot
       make an external dependency look like a lib-local file. */
    if (!allowedRoots.some(allowed => inside(allowed, file))) {
      report('local dependency leaves tools/lib')
      return
    }
    if (visited.has(file)) return
    visited.add(file)
    let text: string
    try {
      text = readSource(file)
    } catch (error: unknown) {
      report(`unreadable local dependency: ${errorMessage(error)}`)
      return
    }
    const parsed = parseKeylessImports(text, file)
    for (const error of parsed.syntaxErrors) report(`syntax error: ${error}`)
    for (const name of parsed.forbiddenCalls) report(`forbidden runtime call: ${name}`)
    for (const expression of parsed.unresolvedImports) unresolvedImports.push({ file, expression })
    for (const { specifier } of parsed.imports) {
      if (isForbiddenKeylessModule(specifier)) report(`forbidden builtin: ${specifier}`)
      const target = localImportPath(file, specifier)
      if (target !== undefined) visit(target, [...chain, file])
    }
  }
  for (const entry of entries) visit(resolve(entry), [])
  return { files: [...visited], violations, unresolvedImports }
}
