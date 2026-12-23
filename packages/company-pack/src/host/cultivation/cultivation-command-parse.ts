/**
 * Pure command-line parsing helpers for `/cultivation` subcommands (zero I/O, zero Cordis).
 *
 * Kept separate from `cultivation.ts` so client/host roundtrip property tests can exercise
 * `--context=` / `--work=` / `--slug=` and `::` body splitting without booting host storage.
 */

export interface ParsedCultivationFlags {
  readonly nextIndex: number
  readonly contextToken: string | undefined
  readonly workToken: string | undefined
  readonly explicitSlug: string | undefined
}

/** Split `<head> :: <body>` on the first `::` delimiter. */
export function splitBody(raw: string): { readonly head: string; readonly body: string } {
  const at = raw.indexOf('::')
  if (at === -1) return { head: raw.trim(), body: '' }
  return { head: raw.slice(0, at).trim(), body: raw.slice(at + 2).trim() }
}

/**
 * Consume leading `--context=`, `--work=`, and (when `allowSlug`) `--slug=` flags starting at
 * `startIndex`. Stops on `--` (consuming it) or the first non-flag / unrecognized token.
 */
export function parseCultivationCommandFlags(
  tokens: readonly string[],
  startIndex: number,
  allowSlug: boolean,
): ParsedCultivationFlags {
  let from = startIndex
  let contextToken: string | undefined
  let workToken: string | undefined
  let explicitSlug: string | undefined
  while (from < tokens.length) {
    const flag = tokens[from]
    if (flag === undefined || flag === '') break
    if (!flag.startsWith('--')) break
    if (flag === '--') {
      from += 1
      break
    }
    if (flag.startsWith('--context=')) {
      contextToken = flag.slice('--context='.length)
      from += 1
      continue
    }
    if (flag.startsWith('--work=')) {
      workToken = flag.slice('--work='.length)
      from += 1
      continue
    }
    if (allowSlug && flag.startsWith('--slug=')) {
      explicitSlug = flag.slice('--slug='.length)
      from += 1
      continue
    }
    break
  }
  return { nextIndex: from, contextToken, workToken, explicitSlug }
}
