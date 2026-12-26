import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  correctLine,
  resolveDraftProblem,
  cultivationCopyFor,
} from '../../../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import {
  contextRowsFromStore,
  projectContextSessions,
  makeCultivationContextSources,
} from '../../../../../packages/company-pack/src/client/contract/cultivation-context-data.ts'
import { inboxRows } from '../../../../../packages/company-pack/src/lib/cultivation/cultivation-inbox.ts'
import { CultivationBoard } from '../../../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import type { CultivationRecord } from '../../../../../packages/company-pack/src/lib/cultivation/cultivation.ts'

describe('HUNT A: body > 16000 shows the 2000-char work-fact message', () => {
  it('correctLine rejects but resolveDraftProblem renders the WRONG copy', () => {
    const draft = correctLine('期望行为', 'a'.repeat(16_001), undefined, undefined, 'zh')
    expect(draft.ok).toBe(false)
    if (draft.ok) return
    console.log('CODE=', draft.problem.code, 'RAW MESSAGE=', draft.problem.message)
    const shown = resolveDraftProblem(draft.problem, 'zh')
    console.log('SHOWN=', shown)
    // raw message is the 16k body message...
    expect(draft.problem.message).toContain('16000')
    // ...but the rendered copy is the 2000-char work-fact message (workTooLong code reused)
    expect(shown).toBe(cultivationCopyFor('zh').problemWorkTooLong)
    expect(shown).not.toContain('16000')
  })
})

describe('HUNT B: journal preview reads the alphabetical FIRST 3, UI shows the LAST 3', () => {
  it('heads exist only for the oldest names; newest visible rows fall back to filename', () => {
    // vendor fs listDir sorts ascending (fs-local file-operations list op), the hook slices [0,3)
    const names = ['2026-10-01-a.md', '2026-10-02-b.md', '2026-10-03-c.md', '2026-10-04-d.md', '2026-10-05-e.md']
    const heads: Record<string, string> = {}
    for (const name of names.slice(0, 3)) heads[`ceo/${name}`] = `# heading of ${name}`
    const rows = inboxRows({ ceo: names }, heads)
    const ceo = rows.find(r => r.role === 'ceo')!
    console.log(JSON.stringify(ceo.entries, null, 2))
    expect(ceo.entries.map(e => e.name)).toEqual(['2026-10-05-e.md', '2026-10-04-d.md', '2026-10-03-c.md'])
    // newest 3 all show raw filenames, not headings
    expect(ceo.entries[0]!.title).toBe('2026-10-05-e')
    expect(ceo.entries[1]!.title).toBe('2026-10-04-d')
  })
})

describe('HUNT C: rejected record in "mine" does not show its expectation', () => {
  it('rejected suggestion (proposer=viewer) loses the expectation text entirely', () => {
    const rec: CultivationRecord = {
      id: 'r-rej', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', proposerKind: 'human',
      source: '', expectation: 'UNIQUE_EXPECTATION_MARKER', title: 'UNIQUE_TITLE_MARKER', body: 'UNIQUE_BODY_MARKER',
      status: 'rejected', reason: 'UNIQUE_REASON_MARKER', decidedAt: new Date().toISOString(),
    }
    const markup = renderToStaticMarkup(createElement(CultivationBoard, {
      viewerRole: 'ceo', viewerLabel: 'CEO', journalRows: [], records: [rec], feedback: null, feedbackReachable: true,
    }))
    console.log('contains expectation?', markup.includes('UNIQUE_EXPECTATION_MARKER'))
    console.log('contains title?', markup.includes('UNIQUE_TITLE_MARKER'))
    console.log('contains body?', markup.includes('UNIQUE_BODY_MARKER'))
    expect(markup).toContain('UNIQUE_REASON_MARKER')
    expect(markup).not.toContain('UNIQUE_EXPECTATION_MARKER')
    expect(markup).not.toContain('UNIQUE_TITLE_MARKER')
    expect(markup).not.toContain('UNIQUE_BODY_MARKER')
  })
})

describe('HUNT E: context picker lists subagent sessions host refuses for this caller', () => {
  it('projectContextSessions includes a child whose parent is another session', () => {
    const rows = contextRowsFromStore({
      rootA: { id: 'rootA', displayTitle: 'Root A', cwd: '/w', running: false, blank: false, updatedAt: 3 },
      childA: { id: 'childA', displayTitle: 'Child of A', cwd: '/w', parentId: 'rootA', origin: 'subagent', running: false, blank: false, updatedAt: 4, projectionValues: { agentPreset: 'cfo' } },
      rootB: { id: 'rootB', displayTitle: 'Root B', cwd: '/w', running: false, blank: false, updatedAt: 5 },
    })
    const projected = projectContextSessions(rows, 'rootB', undefined, 'zh')
    console.log(projected.items.map(i => ({ id: i.sessionId, parent: i.ref.parentSessionId, role: i.role })))
    const child = projected.items.find(i => i.sessionId === 'childA')
    expect(child).toBeDefined()
    // Host (cultivation-context-read.ts:87-98) requires child.parentSession === callerSessionId (rootB here)
    expect(child!.ref.parentSessionId).toBe('rootA')
    expect(child!.ref.parentSessionId).not.toBe('rootB')
  })
})

describe('HUNT F: empty inbox copy calls an OPEN suggestion-to-other-role "已处理"', () => {
  it('viewer ceo has only an open suggestion to cfo; inbox says handled records are below', () => {
    const rec: CultivationRecord = {
      id: 'r-open-sug', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', proposerKind: 'human',
      source: '', expectation: 'x', title: 't', body: '', status: 'open',
    }
    const markup = renderToStaticMarkup(createElement(CultivationBoard, {
      viewerRole: 'ceo', viewerLabel: 'CEO', journalRows: [], records: [rec], feedback: null, feedbackReachable: true,
    }))
    const text = markup.replace(/<[^>]+>/g, ' ')
    console.log('contains handled copy?', text.includes('已处理'))
    console.log(text.slice(0, 500))
    expect(text).toContain('没有需要你处理的记录')
    expect(text).toContain('已处理的在下面')
    expect(text).toContain('待对方处理')
  })
})
