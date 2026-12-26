import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { formatBusinessBrief } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'

describe('hunt: copy brief internal path leak', () => {
  it('real final preview leaks drafts/*.md references', () => {
    const p = 'company-workspace/.dsh-company/deliverables/2026-12-16-daughter-ai-income-2026/final.md'
    const text = readFileSync(p, 'utf8')
    const preview = text.split('\n').slice(0, 240).join('\n')
    const brief = formatBusinessBrief({ slug: '2026-12-16-daughter-ai-income-2026', summary: '主线收敛', finalPreview: preview })
    const lines = brief.split('\n').filter(l => /drafts\/|\.md\b/.test(l))
    console.log('LEAK', lines.slice(0, 8))
    expect(lines.length).toBeGreaterThan(0)
  })
  it('synthetic case', () => {
    const brief = formatBusinessBrief({ slug: '2026-12-06-pricing', summary: '定价', finalPreview: '详见 drafts/cfo.md#毛利底线 的测算。' })
    console.log('BRIEF', JSON.stringify(brief))
    expect(brief).toContain('drafts/cfo.md#毛利底线')
  })
})
