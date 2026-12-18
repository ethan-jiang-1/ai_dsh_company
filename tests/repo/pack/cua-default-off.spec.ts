/**
 * DSH 0.3.0-rc.4 flips `ui-cua.config.enabled` and `offerSkill` to true on macOS/Windows.
 *
 * The company presets never declare Computer Use. Without an explicit bundle-level off
 * switch, the upgraded host would expose `cua` / `cua_run_code` and the `computer-use`
 * skill to company sessions, silently widening the V6.5 tool surface. This is a
 * composition-shape guard; the real mount is covered by checks/lanes/preset.entry.ts.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const PACK_PATCH = readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')
const WEB_APP_CUA_PATCH = readFileSync(join(ROOT, 'vendor/dsh/packages/bundle/web-app/cua.patch.yml'), 'utf8')

/** 取一个顶层替换行（`- id: <id>` 到下一个顶层 `- ` 行）；找不到返回空串。 */
function topLevelRow(text: string, id: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(line => line === `- id: ${id}`)
  if (start === -1) return ''
  const out = [lines[start] as string]
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] as string
    if (line.startsWith('- ')) break
    out.push(line)
  }
  return out.join('\n')
}

describe('company profile keeps Computer Use off after the rc.4 default flip', () => {
  it('web-app cua.patch.yml inserts the ui-cua row this pack replaces', () => {
    expect(WEB_APP_CUA_PATCH).toMatch(/^\s+- id: ui-cua$/m)
  })

  it('company cordis.patch.yml explicitly sets ui-cua.enabled: false', () => {
    const row = topLevelRow(PACK_PATCH, 'ui-cua')
    expect(row, '缺顶层 ui-cua 替换行').not.toBe('')
    expect(row).toMatch(/^\s+enabled: false$/m)
  })
})
