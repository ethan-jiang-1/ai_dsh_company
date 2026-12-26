// @vitest-environment happy-dom
/** probe D: useCompanyData streamWindow is not session-scoped -> old-session events merge into the new session's board for one render. */
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { useCompanyData } from '../../../../../packages/company-pack/src/client/contract/use-company-data.ts'
import type { TeamStreamFrame } from '../../../../../packages/company-pack/src/lib/presence/presence.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const useProjection = () => undefined

function makeSessions(lead: string) {
  return (sel: (s: unknown) => unknown) => sel({
    byId: { [lead]: { id: lead } },
    projectionsBySession: {
      [lead]: {
        values: {
          agentPreset: 'ceo',
          agentTeam: {
            enabled: true,
            members: [],
            tasks: [
              { id: 'T1', subject: 'NEW SESSION TASK', status: 'pending' },
            ],
          },
        },
      },
    },
  })
}

function followA(): AsyncIterable<TeamStreamFrame> {
  return (async function* () {
    yield {
      kind: 'history',
      events: [
        { type: 'team/task', time: 1, seq: 1, data: { task: { id: 'OLD-TASK', revision: 1, subject: 'OLD SESSION TASK', status: 'pending' } } },
      ],
      hasMore: false,
    } as unknown as TeamStreamFrame
  })()
}

const followB = async function* (): AsyncIterable<TeamStreamFrame> {}
const followStable = (sid: string) => (sid === 'A' ? followA : followB)

const snapshots: Array<{ sid: string; subjects: string[] }> = []

function Probe({ sid }: { sid: string }) {
  const data = useCompanyData(
    { leadOf: id => id, follow: followStable(sid) },
    sid as never,
    useProjection as never,
    makeSessions(sid) as never,
    { stream: true },
  )
  snapshots.push({ sid, subjects: data.tasks.map(t => t.subject) })
  return createElement('div', null, data.tasks.map(t => t.subject).join('|'))
}

describe('probe D: useCompanyData streamWindow leaks old session events into the new session render', () => {
  it('after switching A -> B, the first B render still contains A events', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => { root.render(createElement(Probe, { sid: 'A' })) })
    await act(async () => { await Promise.resolve() })
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    console.log('D after A:', JSON.stringify(snapshots.at(-1)))

    snapshots.length = 0
    await act(async () => { root.render(createElement(Probe, { sid: 'B' })) })
    const firstB = snapshots.find(s => s.sid === 'B')
    console.log('D first B render:', JSON.stringify(firstB))
    console.log('D last B render:', JSON.stringify(snapshots.at(-1)))
    expect(firstB?.subjects).toContain('OLD SESSION TASK')
    expect(snapshots.at(-1)?.subjects).not.toContain('OLD SESSION TASK')
    act(() => root.unmount())
    host.remove()
  })
})
