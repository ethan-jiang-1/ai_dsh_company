/**
 * Duty session identity (S1): deterministic duty-<hash>-g<n> ids, an in-memory
 * generation pointer seeded from archived session ids, and a readable title.
 */
import { createHash } from 'node:crypto'
import { SessionId } from '@deepseek-ai/dsh-session'
import { isRoleId, ROLE_CANONICAL } from '../../lib/shared/role-copy.ts'
import { shortSessionId } from '../../lib/shared/text.ts'
import { DUTY_WORKSPACE_DIRNAME } from '../../lib/company/duty-session.ts'

export interface DutyThreadIdentity {
  readonly self: string
  readonly from: string
  readonly threadKey: string
}

export interface DutyGenerationPlan {
  readonly kind: 'ready' | 'archived-rotated'
  readonly id: SessionId
  readonly generation: number
}

const DUTY_LABEL = String.fromCodePoint(0x503c, 0x73ed)
const DUTY_DOT = String.fromCodePoint(0xb7)

export { DUTY_WORKSPACE_DIRNAME }

/** Stable 32-hex duty root for a requester/thread pair on this node. */
export function dutyThreadBase(identity: DutyThreadIdentity): string {
  return createHash('sha256')
    .update(`${identity.self}:${identity.from}:${identity.threadKey}`)
    .digest('hex')
    .slice(0, 32)
}

/** Duty session id for one generation. */
export function dutySessionId(identity: DutyThreadIdentity, generation: number): SessionId {
  return SessionId(`duty-${dutyThreadBase(identity)}-g${String(generation)}`)
}

/**
 * Per-thread generation pointer. The archive list is the persistent source of
 * the highest archived generation; new threads start above it. A live thread
 * whose current generation is archived rotates and asks the caller to fail
 * this delivery.
 */
export class DutyGenerationBook {
  private readonly generations = new Map<string, number>()

  constructor(private readonly archivedIds: () => readonly SessionId[]) {}

  /** BUG-973：只读查询当前代次，不修改内部代次指针（供 abort 路径使用，避免吞掉 archived-rotated）。 */
  peek(identity: DutyThreadIdentity): { readonly id: SessionId; readonly generation: number } {
    const base = dutyThreadBase(identity)
    const generation = this.generations.get(base) ?? highestArchivedGeneration(base, this.archivedIds()) + 1
    return { id: SessionId(`duty-${base}-g${String(generation)}`), generation }
  }

  plan(identity: DutyThreadIdentity): DutyGenerationPlan {
    const base = dutyThreadBase(identity)
    const archived = this.archivedIds()
    const highest = highestArchivedGeneration(base, archived)
    let generation = this.generations.get(base)
    if (generation === undefined) {
      generation = highest + 1
      this.generations.set(base, generation)
    }
    const current = SessionId(`duty-${base}-g${String(generation)}`)
    if (archived.some(id => String(id) === String(current))) {
      // BUG-977：跳越全部已归档代次，避免 g1/g2 均归档时仅 +1 落入已归档的 g2。
      generation = Math.max(generation, highest) + 1
      this.generations.set(base, generation)
      return {
        kind: 'archived-rotated',
        id: SessionId(`duty-${base}-g${String(generation)}`),
        generation,
      }
    }
    return { kind: 'ready', id: current, generation }
  }
}

/** Readable title: duty label, seat, requester, short thread. */
export function dutySessionTitle(identity: DutyThreadIdentity): string {
  const seat = isRoleId(identity.self) ? ROLE_CANONICAL[identity.self] : identity.self
  const requester = isRoleId(identity.from) ? ROLE_CANONICAL[identity.from] : identity.from
  return [DUTY_LABEL, seat, requester, shortSessionId(identity.threadKey)].join(` ${DUTY_DOT} `)
}

/** Readable workspace title for the independent duty projection disk. */
export function dutyWorkspaceTitle(self: string): string {
  return [DUTY_LABEL, isRoleId(self) ? ROLE_CANONICAL[self] : self].join(` ${DUTY_DOT} `)
}

function highestArchivedGeneration(base: string, archived: readonly SessionId[]): number {
  const prefix = `duty-${base}-g`
  let highest = 0
  for (const id of archived) {
    const text = String(id)
    if (!text.startsWith(prefix)) continue
    const value = Number(text.slice(prefix.length))
    if (Number.isSafeInteger(value) && value > highest) highest = value
  }
  return highest
}
