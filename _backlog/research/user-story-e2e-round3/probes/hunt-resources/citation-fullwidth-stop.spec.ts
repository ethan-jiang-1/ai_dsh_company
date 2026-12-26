import { describe, expect, it } from 'vitest'
import { extractDraftCitations } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'

describe('hunt: citation section swallows fullwidth ! ?', () => {
  it('section hint stops at 。 but not at ！', () => {
    const drafts = [{ name: 'cfo.md', path: 'drafts/cfo.md' }]
    const a = extractDraftCitations('见 drafts/cfo.md#毛利底线。后文', drafts)
    const b = extractDraftCitations('见 drafts/cfo.md#毛利底线！后文', drafts)
    const c = extractDraftCitations('见 drafts/cfo.md#毛利底线？后文', drafts)
    console.log('A', JSON.stringify(a), 'B', JSON.stringify(b), 'C', JSON.stringify(c))
    expect(a[0]?.section).toBe('毛利底线')
    expect(b[0]?.section).toBe('毛利底线')
    expect(c[0]?.section).toBe('毛利底线')
  })
})
