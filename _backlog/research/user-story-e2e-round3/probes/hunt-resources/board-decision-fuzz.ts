import { formatBoardDecisionDetail, formatBoardDecisionQuestion, parseBoardDecisionMeta } from '../../../../../packages/company-pack/src/lib/accounting/board-decision.ts'

const metas = [
  { topic: 't', metrics: [{ label: 'L', actual: 'A' }], stances: [{ role: 'CFO', stance: 'oppose' as const, summary: 'no' }] },
  { metrics: [{ label: 'L', actual: 'A', threshold: 'T', tone: 'warn' as const }], stances: [], notes: '备注' },
  { topic: 't', metrics: [], stances: [{ role: 'CEO', stance: 'support' as const, summary: 'yes', label: '支持' }], notes: 'n1\nn2' },
]
let bad = 0
for (const meta of metas) {
  const detail = formatBoardDecisionDetail(meta)
  const a = parseBoardDecisionMeta({ detail })
  console.log('DETAIL', JSON.stringify(meta), '->', JSON.stringify(a))
  const q = formatBoardDecisionQuestion('请拍板', meta)
  const b = parseBoardDecisionMeta({ question: q })
  console.log('QUESTION', JSON.stringify(q), '->', JSON.stringify(b))
}
// HTML marker path
const marked = `请拍板\n<!-- company-board-decision -->\ntopic: t\nmetric: L | A | T | warn\nstance: CFO | oppose | 反对 | no\n备注行`
console.log('MARKED', JSON.stringify(parseBoardDecisionMeta({ question: marked })))
