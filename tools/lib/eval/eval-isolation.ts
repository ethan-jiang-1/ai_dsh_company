/**
 * Pure offline eval isolation helpers (R4 Wave 0).
 * Keeps `buildDisableWebToolsPatch` in `tools/lib/eval/` so keyless specs satisfy `layering.spec.ts`
 * without importing `tools/drivers/`. Zero mutations to `vendor/dsh/` or `packages/company-pack/`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Build a Cordis launch patch that restates `preset-<id>` with `tool-web` switched off (`disabled: true`),
 * keeping all `!!js "..."` expressions syntactically valid by pinning `baseUrl` as a single-quoted JS string literal.
 */
export function buildDisableWebToolsPatch(
  root: string,
  preset: string,
  profilePackageJsonPath: string,
): string | undefined {
  const presetFile = join(root, 'packages/company-pack/presets', preset, 'agent.cordis.yml')
  if (!existsSync(presetFile)) return undefined
  const raw = readFileSync(presetFile, 'utf8')
  if (!/^\s*-\s*id:\s*tool-web\s*$/m.test(raw)) return undefined
  const lines = raw.split('\n')
  const insertIdx = lines.findIndex(line => /^- insert:\s*$/.test(line))
  if (insertIdx < 0) return undefined
  const pinnedHref = pathToFileURL(profilePackageJsonPath).href
    .replaceAll('\\', '\\\\')
    .replaceAll("'", '%27')
    .replaceAll('"', '%22')
  const pinnedBaseUrl = `'${pinnedHref}'`
  const bodyLines = lines.slice(insertIdx + 1)
    .map(line => (line.startsWith('    ') ? line.slice(4) : line))
    .map(line => (line.includes('!!js') ? line.replace(/\bbaseUrl\b/g, pinnedBaseUrl) : line))
  const out: string[] = []
  let inToolWeb = false
  let toolWebIndent = 0
  for (const line of bodyLines) {
    const startMatch = /^(\s*)-\s*id:\s*tool-web\s*$/.exec(line)
    if (startMatch !== null) {
      inToolWeb = true
      toolWebIndent = line.length - line.trimStart().length
      out.push(line)
      out.push(`${' '.repeat(toolWebIndent + 2)}disabled: true`)
      continue
    }
    if (inToolWeb) {
      const nextSibling = new RegExp(`^\\s{${String(toolWebIndent)}}-\\s*id:`)
      if (nextSibling.test(line) || (line.trim() !== '' && !line.trimStart().startsWith('#') && (line.length - line.trimStart().length) <= toolWebIndent)) {
        inToolWeb = false
        out.push(line)
        continue
      }
      if (/^\s*disabled:/.test(line)) continue
    }
    out.push(line)
  }
  return `${out.join('\n').trimEnd()}\n`
}
