/**
 * Pin React and ReactDOM module resolution to the root workspace copies via Node `module.registerHooks`.
 *
 * After `pnpm -C vendor/dsh install`, CJS test dependencies under `vendor/dsh/node_modules/.pnpm/`
 * (such as `@testing-library/react/dist/pure.js`) resolve `require('react-dom')` inside vendor's
 * `.pnpm` store and load a second ReactDOM dispatcher while Vite loads root `react`, throwing
 * `TypeError: Cannot read properties of null (reading 'useContext')`.
 */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const VENDOR_REACT_RE = new RegExp(
  String.raw`/vendor/dsh/node_modules/\.pnpm/(?:react|react-dom)@[^/]+`
  + String.raw`/node_modules/((?:react|react-dom)(?:/[^?#]*)?)(?:[?#].*)?$`,
)
const HOOK_KEY = Symbol.for('ai_dsh_company.single_react_hooks')

const resolvedSpecCache = new Map<string, string>()
const rootRequireCache = new Map<string, NodeJS.Require>()

function rootRequireFor(repoRoot: string): NodeJS.Require {
  const existing = rootRequireCache.get(repoRoot)
  if (existing !== undefined) return existing
  const created = createRequire(join(repoRoot, 'package.json'))
  rootRequireCache.set(repoRoot, created)
  return created
}

function toFsPath(urlOrPath: string): string | undefined {
  if (!urlOrPath.startsWith('file://')) return urlOrPath
  try {
    return fileURLToPath(urlOrPath)
  } catch (error) {
    // Malformed `file://` URLs intentionally fall through so callers observe Node's own resolution error.
    void error
    return undefined
  }
}

/**
 * Determine whether a module specifier targets `react`, `react-dom`, or one of their subpaths.
 * @param specifier - Bare specifier passed to `import`/`require`.
 * @returns `true` when the specifier belongs to `react` or `react-dom`.
 */
export function isReactSpecifier(specifier: string): boolean {
  return specifier === 'react'
    || specifier === 'react-dom'
    || specifier.startsWith('react/')
    || specifier.startsWith('react-dom/')
}

/**
 * Resolve a React/ReactDOM bare specifier strictly against the repository root workspace.
 * @param specifier - Candidate module specifier.
 * @param repoRoot - Repository root containing root `package.json`.
 * @returns Canonical `file://` URL under root `node_modules`, or `undefined` when not applicable.
 */
export function resolveSingleReactUrl(specifier: string, repoRoot = DEFAULT_REPO_ROOT): string | undefined {
  if (!isReactSpecifier(specifier)) return undefined
  const cacheKey = `${repoRoot}\0${specifier}`
  const cached = resolvedSpecCache.get(cacheKey)
  if (cached !== undefined) return cached === '' ? undefined : cached
  try {
    const resolved = rootRequireFor(repoRoot).resolve(specifier)
    const url = pathToFileURL(realpathSync(resolved)).href
    resolvedSpecCache.set(cacheKey, url)
    return url
  } catch (error) {
    // Non-exported subpaths intentionally fall through to `nextResolve` so standard module errors trigger.
    void error
    resolvedSpecCache.set(cacheKey, '')
    return undefined
  }
}

/**
 * Remap any resolved `vendor/dsh/node_modules/.pnpm/{react,react-dom}@...` path or URL back to root.
 * @param urlOrPath - Resolved module URL or filesystem path.
 * @param repoRoot - Repository root containing root `node_modules`.
 * @returns Canonical root `file://` URL when a matching root file exists, otherwise `undefined`.
 */
export function remapVendorReactUrl(urlOrPath: string, repoRoot = DEFAULT_REPO_ROOT): string | undefined {
  const fsPath = toFsPath(urlOrPath)
  if (fsPath === undefined) return undefined
  const normalized = fsPath.replace(/\\/g, '/')
  const match = VENDOR_REACT_RE.exec(normalized)
  const subpath = match?.[1]
  if (subpath === undefined || subpath === '') return undefined
  const candidate = join(repoRoot, 'node_modules', subpath)
  if (!existsSync(candidate)) return undefined
  return pathToFileURL(realpathSync(candidate)).href
}

/**
 * Install process-wide synchronous Node module hooks pinning `react`/`react-dom` to root copies.
 * @param repoRoot - Repository root containing root `package.json` and `node_modules`.
 * @returns `true` if registered in this call, `false` if already installed in the current process.
 */
export function pinSingleReactModules(repoRoot = DEFAULT_REPO_ROOT): boolean {
  if (Reflect.get(globalThis, HOOK_KEY) === true) return false
  Reflect.set(globalThis, HOOK_KEY, true)
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const direct = resolveSingleReactUrl(specifier, repoRoot)
      if (direct !== undefined) return { url: direct, shortCircuit: true }
      const remappedSpec = remapVendorReactUrl(specifier, repoRoot)
      if (remappedSpec !== undefined) return { url: remappedSpec, shortCircuit: true }
      const result = nextResolve(specifier, context)
      const remappedUrl = remapVendorReactUrl(result.url, repoRoot)
      if (remappedUrl !== undefined) return { ...result, url: remappedUrl }
      return result
    },
  })
  return true
}

pinSingleReactModules()
