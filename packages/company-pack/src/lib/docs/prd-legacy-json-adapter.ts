/**
 * Isolated read-only adapter for legacy `definition: json-ledger` PRD documents (2026-11-07).
 *
 * New PRDs use `definition: headings` (validated strictly with ISO 29148 methods in `prd-check.ts`).
 * MRD templates still use `json-ledger` and are validated directly in `prd-check.ts`.
 * Diagnostic strings are supplied via `LegacyPrdMessages` so this adapter stays locale-neutral.
 */
import { isRecord } from '../shared/guards.ts'

export type LegacyPrdDocStatus = 'draft' | 'ready' | 'in-dev' | 'accepted'
export type LegacyReqType = 'functional' | 'non-functional' | 'constraint'
export type LegacyReqPriority = 'P0' | 'P1' | 'P2'
export type LegacyReqStatus = 'draft' | 'ready' | 'in-dev' | 'accepted' | 'deferred' | 'withdrawn'
export type LegacyVerification = 'test' | 'demo' | 'review'

export interface LegacyPrdSlice {
  readonly id: string
  readonly goal: string
  readonly requirements: readonly string[]
}

export interface LegacyPrdAcceptanceCriterion {
  readonly id: string
  readonly given: string
  readonly when: string
  readonly then: string
}

export interface LegacyPrdRequirement {
  readonly id: string
  readonly title: string
  readonly type: LegacyReqType
  readonly priority: LegacyReqPriority
  readonly status: LegacyReqStatus
  readonly source: readonly string[]
  readonly slice: string
  readonly userStory: string
  readonly acceptance: readonly LegacyPrdAcceptanceCriterion[]
  readonly dependsOn: readonly string[]
  readonly verification: LegacyVerification
  readonly openQuestions?: readonly string[]
  readonly changeLog?: readonly { readonly at: string; readonly by: string; readonly change: string }[]
}

export interface LegacyPrdDoc {
  readonly version: string
  readonly status: LegacyPrdDocStatus
  readonly slices: readonly LegacyPrdSlice[]
  readonly requirements: readonly LegacyPrdRequirement[]
}

export interface LegacyPrdMessages {
  readonly missingRoot: string
  readonly invalidStatus: (status: string) => string
  readonly sliceNotObject: (index: number) => string
  readonly sliceMissingId: (index: number) => string
  readonly sliceDuplicateId: (index: number, id: string) => string
  readonly sliceMissingGoal: (index: number) => string
  readonly sliceEmptyRequirements: (index: number) => string
  readonly missingSlice: string
  readonly reqNotObject: (index: number) => string
  readonly reqInvalidId: (where: string) => string
  readonly reqDuplicateId: (where: string, id: string) => string
  readonly reqMissingTitle: (where: string) => string
  readonly reqMissingUserStory: (where: string) => string
  readonly reqMissingSlice: (where: string) => string
  readonly reqInvalidType: (where: string) => string
  readonly reqInvalidPriority: (where: string) => string
  readonly reqInvalidStatus: (where: string) => string
  readonly reqInvalidVerification: (where: string) => string
  readonly reqEmptySource: (where: string) => string
  readonly reqInvalidSourceId: (where: string, sourceId: string) => string
  readonly reqInvalidDependsOn: (where: string, dep: string) => string
  readonly reqSelfDependsOn: (where: string) => string
  readonly acNotObject: (where: string, acIndex: number) => string
  readonly acInvalidId: (acWhere: string) => string
  readonly acDuplicateId: (acWhere: string, acId: string) => string
  readonly acMissingGiven: (acWhere: string) => string
  readonly acMissingWhen: (acWhere: string) => string
  readonly acMissingThen: (acWhere: string) => string
  readonly acParentMismatch: (acWhere: string, acId: string, reqId: string) => string
  readonly reqEmptyAcceptance: (where: string) => string
  readonly reqEmptyChangeLog: (where: string) => string
  readonly missingRequirements: string
  readonly requireArray: (value: unknown, where: string, name: string, errors: string[]) => void
}

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Parse and validate a legacy `json-ledger` PRD JSON payload. */
export function coerceLegacyJsonLedgerPrd(
  root: unknown,
  messages: LegacyPrdMessages,
): { readonly doc?: LegacyPrdDoc; readonly errors: string[] } {
  const errors: string[] = []
  if (!isRecord(root) || !isRecord(root.prd)) return { errors: [messages.missingRoot] }
  const prd = root.prd
  const version = asString(prd.version) ?? '0.1'
  const status = asString(prd.status) ?? 'draft'
  if (!['draft', 'ready', 'in-dev', 'accepted'].includes(status)) {
    errors.push(messages.invalidStatus(status))
  }
  const slices: LegacyPrdSlice[] = []
  messages.requireArray(prd.slices, 'prd', 'slices', errors)
  messages.requireArray(prd.requirements, 'prd', 'requirements', errors)
  const sliceSeen = new Set<string>()
  for (const [index, item] of asArray(prd.slices).entries()) {
    if (!isRecord(item)) { errors.push(messages.sliceNotObject(index)); continue }
    const id = asString(item.id)
    const goal = asString(item.goal)
    if (id === undefined) errors.push(messages.sliceMissingId(index))
    else if (sliceSeen.has(id)) errors.push(messages.sliceDuplicateId(index, id))
    else sliceSeen.add(id)
    if (goal === undefined) errors.push(messages.sliceMissingGoal(index))
    messages.requireArray(item.requirements, `slices[${index}]`, 'requirements', errors)
    const requirements = asArray(item.requirements).map(value => asString(value)).filter((value): value is string => value !== undefined)
    if (requirements.length === 0) errors.push(messages.sliceEmptyRequirements(index))
    if (id !== undefined && goal !== undefined && requirements.length > 0) slices.push({ id, goal, requirements })
  }
  if (slices.length === 0) errors.push(messages.missingSlice)
  const requirements: LegacyPrdRequirement[] = []
  const reqSeen = new Set<string>()
  for (const [index, item] of asArray(prd.requirements).entries()) {
    if (!isRecord(item)) { errors.push(messages.reqNotObject(index)); continue }
    const where = `requirements[${index}]`
    const id = asString(item.id)
    if (id === undefined || !/^REQ-\d{3}$/.test(id)) errors.push(messages.reqInvalidId(where))
    else if (reqSeen.has(id)) errors.push(messages.reqDuplicateId(where, id))
    else reqSeen.add(id)
    const title = asString(item.title)
    const userStory = asString(item.userStory)
    const slice = asString(item.slice)
    const type = asString(item.type)
    const priority = asString(item.priority)
    const statusValue = asString(item.status)
    const verification = asString(item.verification)
    if (title === undefined) errors.push(messages.reqMissingTitle(where))
    if (userStory === undefined) errors.push(messages.reqMissingUserStory(where))
    if (slice === undefined) errors.push(messages.reqMissingSlice(where))
    if (type !== 'functional' && type !== 'non-functional' && type !== 'constraint') errors.push(messages.reqInvalidType(where))
    if (priority !== 'P0' && priority !== 'P1' && priority !== 'P2') errors.push(messages.reqInvalidPriority(where))
    if (statusValue !== 'draft' && statusValue !== 'ready' && statusValue !== 'in-dev'
      && statusValue !== 'accepted' && statusValue !== 'deferred' && statusValue !== 'withdrawn') {
      errors.push(messages.reqInvalidStatus(where))
    }
    if (verification !== 'test' && verification !== 'demo' && verification !== 'review') errors.push(messages.reqInvalidVerification(where))
    messages.requireArray(item.source, where, 'source', errors)
    const source = asArray(item.source).map(value => asString(value)).filter((value): value is string => value !== undefined)
    if (source.length === 0) errors.push(messages.reqEmptySource(where))
    for (const sourceId of source) {
      if (!/^MR-\d{3}$/.test(sourceId)) errors.push(messages.reqInvalidSourceId(where, sourceId))
    }
    messages.requireArray(item.dependsOn, where, 'dependsOn', errors)
    const dependsOn = asArray(item.dependsOn).map(value => asString(value)).filter((value): value is string => value !== undefined)
    for (const dep of dependsOn) {
      if (!/^REQ-\d{3}$/.test(dep)) errors.push(messages.reqInvalidDependsOn(where, dep))
      if (dep === id) errors.push(messages.reqSelfDependsOn(where))
    }
    messages.requireArray(item.acceptance, where, 'acceptance', errors)
    const acceptance: LegacyPrdAcceptanceCriterion[] = []
    const acSeen = new Set<string>()
    for (const [acIndex, acRaw] of asArray(item.acceptance).entries()) {
      if (!isRecord(acRaw)) { errors.push(messages.acNotObject(where, acIndex)); continue }
      const acWhere = `${where}.acceptance[${acIndex}]`
      const acId = asString(acRaw.id)
      const given = asString(acRaw.given)
      const when = asString(acRaw.when)
      const then = asString(acRaw.then)
      if (acId === undefined || !/^AC-\d{3}-\d+$/.test(acId)) errors.push(messages.acInvalidId(acWhere))
      else if (acSeen.has(acId)) errors.push(messages.acDuplicateId(acWhere, acId))
      else acSeen.add(acId)
      if (given === undefined) errors.push(messages.acMissingGiven(acWhere))
      if (when === undefined) errors.push(messages.acMissingWhen(acWhere))
      if (then === undefined) errors.push(messages.acMissingThen(acWhere))
      if (acId !== undefined && id !== undefined && /^AC-(\d{3})-\d+$/.exec(acId)?.[1] !== id.slice(4, 7)) {
        errors.push(messages.acParentMismatch(acWhere, acId, id))
      }
      if (acId !== undefined && given !== undefined && when !== undefined && then !== undefined) {
        acceptance.push({ id: acId, given, when, then })
      }
    }
    if (asArray(item.acceptance).length === 0) errors.push(messages.reqEmptyAcceptance(where))
    messages.requireArray(item.changeLog, where, 'changeLog', errors)
    const changeLog = asArray(item.changeLog).map((entry) => {
      if (!isRecord(entry)) return undefined
      const at = asString(entry.at)
      const by = asString(entry.by)
      const change = asString(entry.change)
      return at !== undefined && by !== undefined && change !== undefined ? { at, by, change } : undefined
    }).filter((entry): entry is { at: string; by: string; change: string } => entry !== undefined)
    messages.requireArray(item.openQuestions, where, 'openQuestions', errors)
    const openQuestions = asArray(item.openQuestions).map(value => asString(value)).filter((value): value is string => value !== undefined)
    if (statusValue !== undefined && statusValue !== 'draft' && changeLog.length === 0) {
      errors.push(messages.reqEmptyChangeLog(where))
    }
    if (id !== undefined && title !== undefined && userStory !== undefined && slice !== undefined
      && (type === 'functional' || type === 'non-functional' || type === 'constraint')
      && (priority === 'P0' || priority === 'P1' || priority === 'P2')
      && (statusValue === 'draft' || statusValue === 'ready' || statusValue === 'in-dev'
        || statusValue === 'accepted' || statusValue === 'deferred' || statusValue === 'withdrawn')
      && (verification === 'test' || verification === 'demo' || verification === 'review')) {
      requirements.push({
        id, title, type, priority, status: statusValue, source, slice,
        userStory, acceptance, dependsOn, verification, openQuestions, changeLog,
      })
    }
  }
  if (requirements.length === 0) errors.push(messages.missingRequirements)
  return { doc: { version, status: status as LegacyPrdDocStatus, slices, requirements }, errors }
}
