import { describe, expect, it } from 'vitest'
import { formatBusinessBrief } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'

describe('hunt: formatBusinessBrief path strip swallows adjacent CJK', () => {
  it('drops trailing sentence text when a path is not followed by whitespace/punctuation', () => {
    const brief = formatBusinessBrief({ slug: 'pricing', summary: '见 .dsh-company/deliverables/x/final.md后按此执行', finalPreview: null })
    console.log('BRIEF', JSON.stringify(brief))
    expect(brief).not.toContain('后按此执行')
  })
  it('keeps the text when separated by punctuation', () => {
    const brief = formatBusinessBrief({ slug: 'pricing', summary: '见 .dsh-company/deliverables/x/final.md，后按此执行', finalPreview: null })
    console.log('BRIEF2', JSON.stringify(brief))
    expect(brief).toContain('后按此执行')
  })
})
