// 负例留证 2026-12-23：若任一查找字典退回普通对象下标访问导致 `__proto__` / `constructor` / `toString`
// 命中原型链属性或被 `Object.assign` 吞键，本原型污染负例立即转红；全量 `ReadonlyMap` / `null-prototype` 均返回安全未命中。
import { describe, expect, it } from 'vitest'
import { sharedDocOwner } from '../../../packages/company-pack/src/lib/company/shared-doc-paths.ts'
import { parseLegacyCharterFields } from '../../../packages/company-pack/src/lib/company/charter-docs.ts'
import {
  normalizeMetaResult,
  normalizeMetaType,
} from '../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts'
import {
  catalogResultLabel,
  catalogTypeLabel,
  resultTone,
} from '../../../packages/company-pack/src/client/contract/deliverables-index.ts'
import { DELEGATION_TOOL_ROLES } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { normalizeSeatRoleId } from '../../../packages/company-pack/src/lib/presence/session-events.ts'
import { applyAuditToLedger, presentedFromLegacyCatalog } from '../../../packages/company-pack/src/host/ledger/presented-ledger.ts'
import { defaultCompanyT } from '../../../packages/company-pack/src/client/locales.ts'

const PROTO_KEYS = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'] as const

describe('L1 ReadonlyMap / null-prototype lookup immunity', () => {
  it.each(PROTO_KEYS)('rejects prototype key %s across shared/deliverable/role/ledger lookups', (key) => {
    expect(sharedDocOwner(`.dsh-company/deliverables/s/drafts/${key}`)).toBeUndefined()
    expect(normalizeMetaType(key)).toBe(key)
    expect(normalizeMetaResult(key)).toBe(key)
    expect(resultTone(key)).toBe('outline')
    expect(catalogTypeLabel(key, defaultCompanyT)).toBe(key)
    expect(catalogResultLabel(key, defaultCompanyT)).toBe(key)
    expect(DELEGATION_TOOL_ROLES[key]).toBeUndefined()
    expect(normalizeSeatRoleId(key)).toBeUndefined()
    expect(parseLegacyCharterFields(`${key}: value\n`)).toBeNull()
  })

  it('DELEGATION_TOOL_ROLES has null prototype and preserves direct role mappings', () => {
    expect(Object.getPrototypeOf(DELEGATION_TOOL_ROLES)).toBeNull()
    expect(DELEGATION_TOOL_ROLES.vp_eng).toBe('vp-eng')
    expect(DELEGATION_TOOL_ROLES.cfo).toBe('cfo')
  })

  it('presented-ledger stores __proto__/constructor safely as own data properties on null-prototype maps', () => {
    const empty = presentedFromLegacyCatalog(null)
    expect(Object.getPrototypeOf(empty.paths)).toBeNull()
    expect(Object.getPrototypeOf(empty.slugs)).toBeNull()
    const next = applyAuditToLedger('/nonexistent', empty, '.dsh-company/deliverables-archive/__proto__/final.md', true)
    expect(Object.getPrototypeOf(next.paths)).toBeNull()
    expect(Object.hasOwn(next.paths, '.dsh-company/deliverables-archive/__proto__/final.md')).toBe(true)
    expect(next.paths['.dsh-company/deliverables-archive/__proto__/final.md']).toBe(true)
  })
})
