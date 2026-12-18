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
