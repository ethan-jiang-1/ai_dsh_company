import { signoffReason, parseSignoffReason } from '../../../../../packages/company-pack/src/lib/accounting/signoff.ts'

const weird = ['', 'a', 'a|b', 'a\nb', 'a：b', 'a: b', '(x)', '（x）', 'x）', 'x)', 'a|b|c', ' lead ', '[detail] x', '[stance] x | y | z']
let bad = 0
let n = 0
for (const line of weird) for (const summary of weird) for (const detail of weird.slice(0, 8)) for (const metric of [undefined, { label: 'L', actual: 'A', threshold: 'T' }]) for (const stances of [undefined, [{ role: 'CFO', verdict: 'oppose', summary: 'no' }]]) {
  n++
  const req = { line, summary, detail, ...(metric ? { metric } : {}), ...(stances ? { stances } : {}) }
  const text = signoffReason(req)
  const p = parseSignoffReason(text)
  const wantLine = line.replace(/[\r\n]+/g, ' ').trim()
  const wantSummary = summary.replace(/[\r\n]+/g, ' ').trim()
  const wantDetail = detail.replace(/[\r\n]+/g, ' ').trim()
  if (p.line !== wantLine || p.summary !== wantSummary || p.detail !== wantDetail) {
    bad++
    if (bad <= 12) console.log(JSON.stringify({ line, summary, detail, text, parsed: p }))
  }
  if (metric && JSON.stringify(p.metric) !== JSON.stringify(metric)) { bad++; if (bad <= 20) console.log('metric mismatch', JSON.stringify({text, got: p.metric, want: metric})) }
  if (stances && JSON.stringify(p.stances) !== JSON.stringify(stances)) { bad++; if (bad <= 20) console.log('stance mismatch', JSON.stringify({text, got: p.stances, want: stances})) }
}
console.log('cases', n, 'bad', bad)
