import { streamAttention } from '../../../../../packages/company-pack/src/lib/presence/attention.ts'
const items = streamAttention([{ type: 'tool/call', time: 1, seq: 1, data: { callId: 'c1', name: 'present', arguments: JSON.stringify({ files: [{ path: '/ws/.dsh-company/deliverables/x/final.md' }] }) } }], 'lead-1', 'CEO')
console.log(JSON.stringify(items.map(i => ({ kind: i.kind, what: i.what, token: i.whatToken })), null, 2))
