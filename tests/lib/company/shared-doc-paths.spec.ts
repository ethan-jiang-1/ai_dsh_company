import { describe, expect, it } from 'vitest'
import { sharedDocOwner } from '../../../packages/company-pack/src/lib/company/shared-doc-paths.ts'

describe('S2 shared docs 2B ownership', () => {
  it('maps writable shared projections to their role', () => {
    expect(sharedDocOwner('.dsh-company/deliverables/2026-acme/drafts/cfo.md')).toBe('cfo')
    expect(sharedDocOwner('.dsh-company/deliverables/2026-acme/final.md')).toBe('ceo')
    expect(sharedDocOwner('.dsh-company/deliverables/2026-acme/meta.md')).toBe('ceo')
    expect(sharedDocOwner('.dsh-company/deliverables/2026-acme/signoffs/cfo.md')).toBe('cfo')
    expect(sharedDocOwner('.dsh-company/kb/cfo/interface.md')).toBe('cfo')
    expect(sharedDocOwner('.dsh-company/signoffs/cfo.md')).toBe('cfo')
  })

  it('marks company policy and charters as host-owned (not node-writable)', () => {
    expect(sharedDocOwner('.dsh-company/kb/policy-lines.md')).toBe('host')
    expect(sharedDocOwner('.dsh-company/kb/cfo/CHARTER.md')).toBe('host')
    expect(sharedDocOwner('.dsh-company/kb/company.md')).toBe('host')
  })

  it('never exposes private, unknown or traversal paths', () => {
    for (const path of [
      '.dsh-company/kb/cfo/journal/2026-12-18.md',
      '.dsh-company/kb/cfo/methods/foo.md',
      '.dsh-company/cultivation/records/x.json',
      '.dsh-company/deliverables/2026-acme/drafts/unknown.md',
      '.dsh-company/deliverables/2026-acme/drafts/../cfo.md',
      '.dsh-company/deliverables/2026-acme/drafts/cfo.md/',
      '.dsh-company/deliverables/2026-acme/drafts/cfo.md\0',
      '../outside.md',
      '',
    ]) {
      expect(sharedDocOwner(path), path).toBeUndefined()
    }
  })
})


// 负例留证 2026-12-21：BUG-839 —— 草稿白名单只认 <role>.md 漏掉 mrd/prd/strs，多节点 PRD 链路必断。
describe('BUG-839：named draft 所有权', () => {
  it('BUG-839：mrd/strs 归 cmo，prd 归 vp-eng，未知仍拒绝', () => {
    expect(sharedDocOwner('.dsh-company/deliverables/demo/drafts/mrd.md')).toBe('cmo')
    expect(sharedDocOwner('.dsh-company/deliverables/demo/drafts/strs.md')).toBe('cmo')
    expect(sharedDocOwner('.dsh-company/deliverables/demo/drafts/prd.md')).toBe('vp-eng')
    expect(sharedDocOwner('.dsh-company/deliverables/demo/drafts/unknown.md')).toBeUndefined()
  })
})

// 负例留证 2026-12-23：BUG-1033 —— sharedDocOwner 未用 Object.hasOwn，原型键返回 Function。
describe('BUG-1033：sharedDocOwner 原型键返回 undefined', () => {
  it('BUG-1033：constructor / toString / __proto__ 均返回 undefined', () => {
    for (const key of ['constructor', 'toString', 'valueOf', '__proto__']) {
      expect(sharedDocOwner(`.dsh-company/deliverables/s/drafts/${key}`), key).toBeUndefined()
    }
  })
})
