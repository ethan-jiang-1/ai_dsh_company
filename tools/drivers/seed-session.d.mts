export interface SeedSessionSpec {
  readonly header: Record<string, unknown> & { readonly id: string }
  readonly events: readonly Record<string, unknown>[]
}

export interface CeoDemoSessionOptions {
  readonly cwd: string
  readonly title: string
  readonly promptText: string
  readonly step1Text: string
  readonly finalText: string
  readonly baseMs: number
  readonly id?: string
}

export interface DeliveredThenBlockedOptions {
  readonly cwd: string
  readonly lang?: string
  readonly nowMs?: number
  readonly deliverablePath?: string
}

export interface DeliveredThenBlockedResult {
  readonly specs: readonly SeedSessionSpec[]
  readonly rootSessionId: string
  readonly ids: {
    readonly deliveredBlockedId: string
    readonly vpEngChildId: string
    readonly oneShotChildId: string
    readonly grandchildId: string
  }
  readonly title: string
}

export interface SeededEscapeWorldOptions {
  readonly cwd: string
  readonly lang?: string
  readonly nowMs?: number
}

export interface SeededEscapeWorldResult {
  readonly specs: readonly SeedSessionSpec[]
  readonly rootSessionIds: readonly string[]
  readonly ids: {
    readonly interruptedCeoId: string
    readonly cmoChildId: string
    readonly extChildId: string
    readonly forkId: string
    readonly deliveredBlockedId: string
    readonly deliveredVpEngChildId: string
    readonly deliveredOneShotChildId: string
    readonly deliveredGrandchildId: string
    readonly vpEngId: string
    readonly standardId: string
  }
  readonly titles: {
    readonly interruptedCeo: string
    readonly ordinaryFork: string
    readonly deliveredBlocked: string
    readonly vpEng: string
    readonly standard: string
  }
}

export function persistSeedSessions(sessionsRoot: string, specs: readonly SeedSessionSpec[]): Promise<string[]>
export function buildCeoDemoSessionSpec(options: CeoDemoSessionOptions): SeedSessionSpec
export function buildDeliveredThenBlockedSessionSpecs(options: DeliveredThenBlockedOptions): DeliveredThenBlockedResult
export function buildSeededEscapeWorldSpecs(options: SeededEscapeWorldOptions): SeededEscapeWorldResult
