import { describe, expect, it } from 'vitest'
import { subagentChatTitleFromSnapshot } from '../../../../../packages/company-pack/src/client/ux/subagent-chat-title.tsx'
import { defaultCompanyT } from '../../../../../packages/company-pack/src/client/locales.ts'
describe('root subagentchat title', () => {
  it('root address with displayTitle only', () => {
    const snap = { byId: { 's-root': { displayTitle: 'company-workspace' } }, projectionsBySession: {} }
    console.log('TITLE=', JSON.stringify(subagentChatTitleFromSnapshot('dsh-resource://subagentchat/session/s-root', snap, defaultCompanyT)))
  })
})
