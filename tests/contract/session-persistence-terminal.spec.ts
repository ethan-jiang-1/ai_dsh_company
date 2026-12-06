// 状态：常驻
// 层契约钉子（BUG-042 / DSH 0.2.2）：child 终止态直接经 root 可用的真实 `sessionPersistence`
// 持久化读写并经 `delegationTerminalDefinition` 折叠（不再依赖已退役的 `delegation-control.ts`）。
//
// 钉什么：真实 `JsonlSessionPersistence` 的 create → append → close → open('read') → read(0)
//   保留 durable header 身份（`agentPreset`/`delegationDepth`）及 `turn/end` 终态，
//   并由 `delegationTerminalDefinition` 精确折叠 `interrupted`/`completed`/`CONTENT_REFUSED -> refusal`。
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import * as JsonlSessionPersistence from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { SESSION_FORMAT_VERSION, SessionId, SessionLogOffset, type SessionEvent } from '../../vendor/dsh/packages/core/session/src/types.ts'
import { delegationTerminalDefinition } from '../../packages/company-pack/src/host/delegation/delegation-terminal.ts'

/** Mount the real JSONL persistence on a temp root. */
async function mount(root: string): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(JsonlSessionPersistence, { root })
  return ctx
}

/** Persist a child log through the real write handle: create → append → close. */
async function writeChildLog(
  persistence: Context['sessionPersistence'],
  root: string,
  id: string,
  events: readonly SessionEvent[],
): Promise<void> {
  const handle = await persistence.create({
    version: SESSION_FORMAT_VERSION,
    id: SessionId(id),
    createdAt: 1,
    cwd: root,
    isSeeded: false,
    delegationDepth: 1,
    agentPreset: 'worker',
  })
  try {
    await handle.append(events)
  } finally {
    await handle.close()
  }
}

async function readAndFoldTerminal(persistence: Context['sessionPersistence'], id: string) {
  const handle = await persistence.open(SessionId(id), 'read')
  try {
    const page = await handle.read(SessionLogOffset(0))
    let state = delegationTerminalDefinition.init(handle.header, 0)
    for (const event of page.events) {
      const data = event.data as { readonly reason?: { readonly kind?: string; readonly error?: { readonly code?: string } } } | undefined
      const turnEndLike = {
        seq: event.seq,
        type: event.type,
        ...(data === undefined ? {} : { data }),
      }
      state = delegationTerminalDefinition.apply(state, turnEndLike)
    }
    return {
      header: {
        agentPreset: handle.header.agentPreset,
        delegationDepth: handle.header.delegationDepth,
      },
      view: delegationTerminalDefinition.wire.view(state),
    }
  } finally {
    await handle.close()
  }
}

const turnStart = { type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } } as unknown as SessionEvent
const turnEnd = (reason: Record<string, unknown>): SessionEvent =>
  ({ type: 'turn/end', seq: 1, time: 2, data: { turn: 1, reason } }) as unknown as SessionEvent

describe('child terminal via the real session persistence + delegationTerminalDefinition', () => {
  it('reads durable header and folds interrupted / completed / CONTENT_REFUSED from stored child logs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-terminal-persist-'))
    const ctx = await mount(root)
    try {
      await writeChildLog(ctx.sessionPersistence, root, 'child-1', [turnStart, turnEnd({ kind: 'interrupted' })])
      await expect(readAndFoldTerminal(ctx.sessionPersistence, 'child-1')).resolves.toEqual({
        header: { agentPreset: 'worker', delegationDepth: 1 },
        view: { lastTurnEnd: 'interrupted' },
      })

      await writeChildLog(ctx.sessionPersistence, root, 'child-2', [turnStart, turnEnd({ kind: 'completed' })])
      await expect(readAndFoldTerminal(ctx.sessionPersistence, 'child-2')).resolves.toEqual({
        header: { agentPreset: 'worker', delegationDepth: 1 },
        view: { lastTurnEnd: 'completed' },
      })

      await writeChildLog(ctx.sessionPersistence, root, 'child-3', [
        turnStart,
        turnEnd({ kind: 'error', error: { code: 'CONTENT_REFUSED', message: 'blocked' } }),
      ])
      await expect(readAndFoldTerminal(ctx.sessionPersistence, 'child-3')).resolves.toEqual({
        header: { agentPreset: 'worker', delegationDepth: 1 },
        view: { lastTurnEnd: 'refusal' },
      })

      await writeChildLog(ctx.sessionPersistence, root, 'child-4', [turnStart])
      await expect(readAndFoldTerminal(ctx.sessionPersistence, 'child-4')).resolves.toEqual({
        header: { agentPreset: 'worker', delegationDepth: 1 },
        view: {},
      })
    } finally {
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects for a session that was never stored', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-terminal-persist-'))
    const ctx = await mount(root)
    try {
      await expect(readAndFoldTerminal(ctx.sessionPersistence, 'missing-child')).rejects.toThrow()
    } finally {
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    }
  })
})
