/**
 * 会话公司脉冲（`companySessionPulse`）的单一共享类型与零依赖边界解析器。
 *
 * 为什么住 `src/lib/` 而不引入 `zod`：Host 与 Client 共用同一数据契约，且 `lib/client.js`
 * 保持零 runtime 外部依赖（不把 Zod 打进浏览器包）。Host 侧仍用 Zod 校验自身落盘/投影写面，
 * Client/共享消费侧通过 `parseCompanySessionPulse` 一次完成边界收窄，杜绝全可选接口穿透。
 */
import { isRecord } from '../shared/guards.ts'

export type CompanySessionPulseSeatStatus = 'running' | 'done' | 'failed'
export type CompanySessionPulseSeatMode = 'continuable' | 'one-shot' | 'external' | 'unknown'

export interface CompanySessionPulseSeatSnapshot {
  readonly id: string
  readonly roleId?: string
  readonly label?: string
  readonly status: CompanySessionPulseSeatStatus
  readonly mode: CompanySessionPulseSeatMode
  readonly childSessionId?: string
}

export interface CompanySessionPulseSnapshot {
  readonly revision?: number
  readonly pendingSignoffs?: number
  readonly activeDelegations?: number
  readonly delegationCount?: number
  readonly signoffCount?: number
  readonly presentedCount?: number
  readonly lastTurnEnd?: string
  readonly seats?: readonly CompanySessionPulseSeatSnapshot[]
  readonly activeSince?: number
  readonly activeMotionSlug?: string
  readonly motionSlugs?: readonly string[]
  readonly presentedAtRevision?: number
  readonly postDeliveryFailedCount?: number
}

const VALID_SEAT_STATUS = new Set<string>(['running', 'done', 'failed'])
const VALID_SEAT_MODE = new Set<string>(['continuable', 'one-shot', 'external', 'unknown'])

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function parsePulseSeat(value: unknown): CompanySessionPulseSeatSnapshot | undefined {
  if (!isRecord(value)) return undefined
  if (!Object.hasOwn(value, 'id') || typeof value.id !== 'string') return undefined
  if (!Object.hasOwn(value, 'status') || typeof value.status !== 'string' || !VALID_SEAT_STATUS.has(value.status)) return undefined
  if (!Object.hasOwn(value, 'mode') || typeof value.mode !== 'string' || !VALID_SEAT_MODE.has(value.mode)) return undefined
  const roleId = Object.hasOwn(value, 'roleId') ? value.roleId : undefined
  const label = Object.hasOwn(value, 'label') ? value.label : undefined
  const childSessionId = Object.hasOwn(value, 'childSessionId') ? value.childSessionId : undefined
  if (roleId !== undefined && typeof roleId !== 'string') return undefined
  if (label !== undefined && typeof label !== 'string') return undefined
  if (childSessionId !== undefined && typeof childSessionId !== 'string') return undefined
  return {
    id: value.id,
    status: value.status as CompanySessionPulseSeatStatus,
    mode: value.mode as CompanySessionPulseSeatMode,
    ...(roleId === undefined ? {} : { roleId }),
    ...(label === undefined ? {} : { label }),
    ...(childSessionId === undefined ? {} : { childSessionId }),
  }
}

/**
 * 严格校验 `companySessionPulse` 原始载荷：
 * - 拒绝非纯对象（数组 / null / 原语）、负数、浮点数、非法枚举与任意字段错类型；
 * - 至少包含 1 个合法已知脉冲字段才返回规范只读快照（空对象或无关袋子返回 undefined）。
 */
export function parseCompanySessionPulse(value: unknown): CompanySessionPulseSnapshot | undefined {
  if (!isRecord(value)) return undefined
  let matched = false

  let revision: number | undefined
  if (Object.hasOwn(value, 'revision') && value.revision !== undefined) {
    if (!isNonNegativeSafeInt(value.revision)) return undefined
    revision = value.revision
    matched = true
  }

  let pendingSignoffs: number | undefined
  if (Object.hasOwn(value, 'pendingSignoffs') && value.pendingSignoffs !== undefined) {
    if (!isNonNegativeSafeInt(value.pendingSignoffs)) return undefined
    pendingSignoffs = value.pendingSignoffs
    matched = true
  }

  let activeDelegations: number | undefined
  if (Object.hasOwn(value, 'activeDelegations') && value.activeDelegations !== undefined) {
    if (!isNonNegativeSafeInt(value.activeDelegations)) return undefined
    activeDelegations = value.activeDelegations
    matched = true
  }

  let delegationCount: number | undefined
  if (Object.hasOwn(value, 'delegationCount') && value.delegationCount !== undefined) {
    if (!isNonNegativeSafeInt(value.delegationCount)) return undefined
    delegationCount = value.delegationCount
    matched = true
  }

  let signoffCount: number | undefined
  if (Object.hasOwn(value, 'signoffCount') && value.signoffCount !== undefined) {
    if (!isNonNegativeSafeInt(value.signoffCount)) return undefined
    signoffCount = value.signoffCount
    matched = true
  }

  let presentedCount: number | undefined
  if (Object.hasOwn(value, 'presentedCount') && value.presentedCount !== undefined) {
    if (!isNonNegativeSafeInt(value.presentedCount)) return undefined
    presentedCount = value.presentedCount
    matched = true
  }

  let lastTurnEnd: string | undefined
  if (Object.hasOwn(value, 'lastTurnEnd') && value.lastTurnEnd !== undefined) {
    if (typeof value.lastTurnEnd !== 'string') return undefined
    lastTurnEnd = value.lastTurnEnd
    matched = true
  }

  let seats: CompanySessionPulseSeatSnapshot[] | undefined
  if (Object.hasOwn(value, 'seats') && value.seats !== undefined) {
    if (!Array.isArray(value.seats)) return undefined
    const parsedSeats: CompanySessionPulseSeatSnapshot[] = []
    for (const item of value.seats) {
      const seat = parsePulseSeat(item)
      if (seat === undefined) return undefined
      parsedSeats.push(seat)
    }
    seats = parsedSeats
    matched = true
  }

  let activeSince: number | undefined
  if (Object.hasOwn(value, 'activeSince') && value.activeSince !== undefined) {
    if (!isPositiveSafeInt(value.activeSince)) return undefined
    activeSince = value.activeSince
    matched = true
  }

  let activeMotionSlug: string | undefined
  if (Object.hasOwn(value, 'activeMotionSlug') && value.activeMotionSlug !== undefined) {
    if (typeof value.activeMotionSlug !== 'string' || value.activeMotionSlug.trim() === '') return undefined
    activeMotionSlug = value.activeMotionSlug
    matched = true
  }

  let motionSlugs: string[] | undefined
  if (Object.hasOwn(value, 'motionSlugs') && value.motionSlugs !== undefined) {
    if (!Array.isArray(value.motionSlugs)) return undefined
    const parsedSlugs: string[] = []
    for (const item of value.motionSlugs) {
      if (typeof item !== 'string' || item.trim() === '') return undefined
      parsedSlugs.push(item)
    }
    motionSlugs = parsedSlugs
    matched = true
  }

  let presentedAtRevision: number | undefined
  if (Object.hasOwn(value, 'presentedAtRevision') && value.presentedAtRevision !== undefined) {
    if (!isNonNegativeSafeInt(value.presentedAtRevision)) return undefined
    presentedAtRevision = value.presentedAtRevision
    matched = true
  }

  let postDeliveryFailedCount: number | undefined
  if (Object.hasOwn(value, 'postDeliveryFailedCount') && value.postDeliveryFailedCount !== undefined) {
    if (!isNonNegativeSafeInt(value.postDeliveryFailedCount)) return undefined
    postDeliveryFailedCount = value.postDeliveryFailedCount
    matched = true
  }

  if (!matched) return undefined

  return {
    ...(revision === undefined ? {} : { revision }),
    ...(pendingSignoffs === undefined ? {} : { pendingSignoffs }),
    ...(activeDelegations === undefined ? {} : { activeDelegations }),
    ...(delegationCount === undefined ? {} : { delegationCount }),
    ...(signoffCount === undefined ? {} : { signoffCount }),
    ...(presentedCount === undefined ? {} : { presentedCount }),
    ...(lastTurnEnd === undefined ? {} : { lastTurnEnd }),
    ...(seats === undefined ? {} : { seats }),
    ...(activeSince === undefined ? {} : { activeSince }),
    ...(activeMotionSlug === undefined ? {} : { activeMotionSlug }),
    ...(motionSlugs === undefined ? {} : { motionSlugs }),
    ...(presentedAtRevision === undefined ? {} : { presentedAtRevision }),
    ...(postDeliveryFailedCount === undefined ? {} : { postDeliveryFailedCount }),
  }
}
