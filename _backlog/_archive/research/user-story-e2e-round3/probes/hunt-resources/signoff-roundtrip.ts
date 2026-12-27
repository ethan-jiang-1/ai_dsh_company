import { signoffReason, parseSignoffReason } from '../../../../../packages/company-pack/src/lib/accounting/signoff.ts'

const lines = ['毛利线双签', '毛利线：双签', '', 'line with: colon', 'line：full', 'plain']
const summaries = ['需要批', '需要批（附条件）', '需要批: 数字 12%', '成本: 100 万', '尾括号) ', 'a（b）', '**粗体** 结论', '结尾:)']
const details = ['', 'Option A (26%) vs Option B (31%)', '未闭合 (括号', '含：冒号', '含 | 竖线', '多行\n第二行', '结尾（括号）', '带 [detail] 标记']
let bad = 0
for (const line of lines) for (const summary of summaries) for (const detail of details) {
  const req = { line, summary, detail }
  const text = signoffReason(req)
  const p = parseSignoffReason(text)
  const wantLine = line.replace(/[\r\n]+/g, ' ').trim()
  const wantSummary = summary.replace(/[\r\n]+/g, ' ').trim()
  const wantDetail = detail.replace(/[\r\n]+/g, ' ').trim()
  if (p.line !== wantLine || p.summary !== wantSummary || p.detail !== wantDetail) {
    bad += 1
    if (bad <= 25) console.log(JSON.stringify({ line, summary, detail, text, parsed: p }))
  }
}
console.log('bad', bad)
