import { describe, expect, it } from 'vitest'
import {
  buildCapabilityHeader,
  DELEGATION_PROMPT_CHANNELS,
  formatHandbookText,
  governanceInvariantsText,
  HANDBOOK_MAX_BYTES,
  languagePolicyText,
  startupSettingsText,
  supportSeatNote,
  wikiRule,
} from '../../../packages/company-pack/src/lib/prompt/host-prompt-text.ts'

describe('host-prompt-text (zero-vendor single source)', () => {
  it('formats handbook header, governance invariants, and budget constant', () => {
    expect(HANDBOOK_MAX_BYTES).toBe(32_768)
    const wrapped = formatHandbookText('/opt/content', '# Company handbook\n')
    expect(wrapped).toContain('Company content (read-only): /opt/content')
    expect(wrapped.endsWith('# Company handbook\n')).toBe(true)
    expect(governanceInvariantsText()).toContain('Company governance invariants')
  })

  it('acknowledges both English and Chinese pack sources in languagePolicyText', () => {
    expect(languagePolicyText('en')).toContain('English or Chinese')
    expect(languagePolicyText('zh')).toContain('英文或中文')
    expect(languagePolicyText('zh')).toContain('productType')
  })

  it('builds delegation header without bash polling advice and formats support seat notes', () => {
    expect(buildCapabilityHeader({ spawn: false, fork: false, workflow: false, team: false, retry: false })).toBeUndefined()
    const all = Object.fromEntries(DELEGATION_PROMPT_CHANNELS.map(ch => [ch, true])) as Record<
      (typeof DELEGATION_PROMPT_CHANNELS)[number],
      boolean
    >
    const header = buildCapabilityHeader(all)
    expect(header).toContain('sleep or polling loops')
    expect(header).not.toContain('bash/sleep')
    expect(supportSeatNote(undefined)).toContain('support capability seat,')
    expect(supportSeatNote('quality-loop-producer')).toContain('preset "quality-loop-producer"')
  })

  it('renders startupSettingsText and all wikiRule tiers in both zh and en', () => {
    const wikiFail = (problem: 'missing' | 'not-directory' | 'no-index') => ({
      value: '../wiki',
      ok: false,
      problem,
      location: null,
      checkedAt: null,
    })
    const wikiOk = (location: 'inside' | 'outside') => ({
      value: '../wiki',
      ok: true,
      problem: null,
      location,
      checkedAt: null,
    })
    const empty = startupSettingsText(
      { v: 1, productType: null, deliveryMode: null, wiki: null, updatedAt: null },
      wikiFail('missing'),
      'zh',
    )
    expect(empty).toBe('')
    const settings = { v: 1 as const, productType: 'business-software', deliveryMode: 'project-services', wiki: '../wiki', updatedAt: null }
    expect(startupSettingsText(settings, wikiOk('inside'), 'zh')).toContain('wiki 的维护协议')
    expect(startupSettingsText(settings, wikiOk('outside'), 'zh')).toContain('**只读**知识')
    expect(startupSettingsText(settings, wikiFail('missing'), 'zh')).toContain('目录不存在')
    expect(startupSettingsText(settings, wikiFail('not-directory'), 'zh')).toContain('不是目录')
    expect(startupSettingsText(settings, wikiFail('no-index'), 'zh')).toContain('没有 index.md')
    expect(startupSettingsText(settings, wikiOk('inside'), 'en')).toContain('wiki maintenance protocol')
    expect(startupSettingsText(settings, wikiOk('outside'), 'en')).toContain('**read-only** knowledge')
    expect(wikiRule(wikiFail('missing'), 'en')).toContain('does not exist')
    expect(wikiRule(wikiFail('not-directory'), 'en')).toContain('not a directory')
    expect(wikiRule(wikiFail('no-index'), 'en')).toContain('no index.md')
  })
})
