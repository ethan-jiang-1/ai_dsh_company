/**
 * CLI `--help` + bounded-scan guard for all `probes/` and `tools/dev/` entry scripts.
 *
 * Why: Recent dev-tool regressions (`9404aed1` ReferenceError in `window.mjs`, `c911b715` 4GB OOM in
 * unbounded session scanning) escaped static checks because scripts were only import-graphed, never
 * executed through top-level initialization and CLI arg parsing.
 *
 * Proves (keyless, fast):
 * 1. Every `.mjs` entry script under `probes/analyze/`, `probes/browser-visual/`, and `tools/dev/`
 *    (plus `checks/lanes/ui-scene.entry.mjs`) boots cleanly with `--help`, exits 0, prints non-empty
 *    usage text, and throws zero `ReferenceError`/`SyntaxError`/`TypeError`.
 * 2. Every session-decompressing probe (`explore-evidence-probe.mjs`, `ask-latency-probe.mjs`)
 *    declares an explicit bounded scan limit (preventing unbounded full-home OOM).
 *
 * Does NOT prove: end-to-end network/browser/LLM execution of each tool.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'

function collectMjs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.mjs'))
    .map(entry => join(dir, entry.name))
    .sort()
}

const CLI_ENTRIES = [
  ...collectMjs(join(ROOT, 'probes/analyze')),
  ...collectMjs(join(ROOT, 'probes/browser-visual')),
  ...collectMjs(join(ROOT, 'tools/dev')),
  join(ROOT, 'checks/lanes/ui-scene.entry.mjs'),
]

describe('probes/ & tools/dev/ CLI --help & bounded-scan guards', () => {
  it('discovers all probe & dev CLI entry scripts (fail-closed >= 15)', () => {
    expect(CLI_ENTRIES.length).toBeGreaterThanOrEqual(15)
  })

  it('every discovered CLI script handles --help cleanly (exit 0, non-empty usage, zero top-level ReferenceError)', () => {
    const failures: string[] = []
    for (const file of CLI_ENTRIES) {
      const rel = relative(ROOT, file)
      const res = spawnSync(process.execPath, [file, '--help'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 10_000,
      })
      const stdout = (res.stdout ?? '').trim()
      const stderr = (res.stderr ?? '').trim()
      if (res.status !== 0) {
        failures.push(`${rel}: exit=${String(res.status)} stderr=${stderr.slice(0, 180)}`)
        continue
      }
      if (stdout === '') {
        failures.push(`${rel}: --help produced empty stdout`)
      } else if (!/用法|usage|options|--[a-z]/i.test(stdout)) {
        failures.push(`${rel}: --help output does not look like usage text (possible side-effect run): ${stdout.slice(0, 120)}`)
      }
      if (/ReferenceError|SyntaxError|TypeError|Cannot find module/.test(stderr)) {
        failures.push(`${rel}: stderr error=${stderr.slice(0, 180)}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('session-scanning probes declare explicit bounded scan caps (preventing full-home zstd OOM)', () => {
    const scanners: ReadonlyArray<{ readonly file: string; readonly pattern: RegExp; readonly maxCap: number }> = [
      { file: 'probes/analyze/explore-evidence-probe.mjs', pattern: /const\s+RECENT_CANDIDATES\s*=\s*(\d+)/, maxCap: 100 },
      { file: 'probes/analyze/ask-latency-probe.mjs', pattern: /const\s+DEFAULT_MAX_LOGS\s*=\s*(\d+)/, maxCap: 500 },
    ]
    expect(scanners.length).toBeGreaterThanOrEqual(2)
    for (const item of scanners) {
      const text = readFileSync(join(ROOT, item.file), 'utf8')
      const match = item.pattern.exec(text)
      expect(match, `${item.file} missing bounded scan constant`).not.toBeNull()
      const cap = Number(match![1])
      expect(cap, `${item.file} cap must be positive`).toBeGreaterThan(0)
      expect(cap, `${item.file} cap ${String(cap)} exceeds ${String(item.maxCap)}`).toBeLessThanOrEqual(item.maxCap)
    }
  })
})
