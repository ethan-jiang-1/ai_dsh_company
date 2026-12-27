import { readFileSync } from 'node:fs'
import { parseMotionLedger } from '../../../../../packages/company-pack/src/lib/accounting/ledger.ts'
import { ROLE_CANONICAL, ROLE_COPY, ROLE_IDS } from '../../../../../packages/company-pack/src/lib/shared/role-copy.ts'

const text = readFileSync('company-workspace/.dsh-company/kb/motion-ledger.md', 'utf8')
const parsed = parseMotionLedger(text)
const CANON: Record<string, string> = { CEO: 'ceo', 'VP-Eng': 'vp-eng', 'VP-Sales': 'vp-sales', COO: 'coo', CFO: 'cfo', CMO: 'cmo' }
const HIST = new Set(['ceo','vp-eng','vp-sales','coo','cfo'])
function expected(row: { roles: string }): Set<string> | null {
  if (row.roles.includes('全员六人')) return new Set(ROLE_IDS)
  if (row.roles.includes('全员五人')) return new Set(HIST)
  const parts = row.roles.split('+').map(s => s.trim())
  const set = new Set<string>()
  for (const p of parts) { const id = CANON[p]; if (!id) return null; set.add(id) }
  return set
}
function matches(row: { roles: string }, roleId: string): boolean {
  const compact = row.roles.replace(/[-_\s]/g, '').toLowerCase()
  if (row.roles.includes('全员六人')) return true
  if (row.roles.includes('全员五人')) return HIST.has(roleId)
  if (/\ball\b/i.test(row.roles)) return true
  const copy = ROLE_COPY[roleId as keyof typeof ROLE_COPY]
  const aliases = new Set<string>()
  const addToken = (raw: string): void => { const compact = raw.replace(/[-_\s]/g, '').toLowerCase(); if (compact !== '') aliases.add(compact) }
  addToken(roleId); addToken(ROLE_CANONICAL[roleId as keyof typeof ROLE_CANONICAL])
  for (const loc of [copy.zh, copy.en]) { addToken(loc.short); addToken(loc.full); for (const part of loc.label.split('·')) addToken(part) }
  for (const token of aliases) if (compact.includes(token)) return true
  return false
}
let mismatches = 0
for (const row of parsed.rows) {
  const exp = expected(row)
  if (exp === null) { console.log('UNPARSED participants:', JSON.stringify(row.roles)); continue }
  for (const roleId of ROLE_IDS) {
    const got = matches(row, roleId)
    if (got !== exp.has(roleId)) { mismatches++; console.log('MISMATCH', row.slug, row.roles, roleId, 'expected', exp.has(roleId), 'got', got) }
  }
}
console.log('rows', parsed.rows.length, 'mismatches', mismatches, 'badRows', parsed.badRows.length, 'headerOk', parsed.headerOk)
