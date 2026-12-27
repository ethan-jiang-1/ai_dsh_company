import { readFileSync } from 'node:fs'
import { formatBusinessBrief } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'
const p = 'company-workspace/.dsh-company/deliverables/2026-12-16-daughter-ai-income-2026/final.md'
const text = readFileSync(p, 'utf8')
const preview = text.split('\n').slice(0, 240).join('\n')
const brief = formatBusinessBrief({ slug: '2026-12-16-daughter-ai-income-2026', summary: '主线收敛', finalPreview: preview })
const lines = brief.split('\n').filter(l => /drafts\/|\.md\b/.test(l))
console.log('leak lines:', lines.length)
console.log(lines.slice(0, 8).join('\n'))
