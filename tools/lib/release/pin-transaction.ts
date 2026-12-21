import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { errorMessage } from '../core/window-contract.ts'

export interface PinUpdate {
  path: string
  content: string
}

export interface PinTransactionOptions {
  updates: readonly PinUpdate[]
  observedPaths?: readonly string[] | undefined
  /**
   * Publish the staged bookkeeping before candidate validation. Used by the explicitly requested
   * cross-major `--staged` migration, where tests and gates read the new `expectedTag`; a failed
   * validation still restores the exact old bytes before calling rollback.
   */
  publishBeforeValidate?: boolean | undefined
  validate: (ctx: { observe: (path: string) => void }) => unknown
  verify: () => unknown
  rollback: () => unknown
}

/** Require exactly one bookkeeping marker; never silently publish a partial update. */
export function replaceOne(text: string, pattern: RegExp, replacement: string): string {
  const matches = [...text.matchAll(new RegExp(pattern.source, 'g'))]
  if (matches.length !== 1) throw new Error(`pin marker must occur once (found ${matches.length}): ${pattern.source}`)
  return text.replace(pattern, replacement)
}

/** Validate a human's recorded assertion, not the semantic quality of that review. */
export function assertProcessReview(review: unknown, fromSha: string, toSha: string): void {
  const rec = review as {
    fromSha?: unknown
    toSha?: unknown
    reviewedBy?: unknown
    reviewedAt?: unknown
    processContractReview?: unknown
  } | null | undefined
  if (rec?.fromSha !== fromSha || rec.toSha !== toSha) throw new Error('process-review must name the exact fromSha and toSha')
  for (const field of ['reviewedBy', 'reviewedAt', 'processContractReview'] as const) {
    const val = rec[field]
    if (typeof val !== 'string' || val.trim() === '') throw new Error(`process-review missing ${field}`)
  }
  const reviewedAt = String(rec.reviewedAt)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewedAt) || !Number.isFinite(Date.parse(reviewedAt))) {
    throw new Error('process-review reviewedAt must be YYYY-MM-DD')
  }
}

const read = (path: string): Buffer | null => (existsSync(path) ? readFileSync(path) : null)
const same = (a: Buffer | null, b: Buffer | null): boolean => (a === null || b === null ? a === b : a.equals(b))
const restore = (path: string, value: Buffer | null): void => {
  if (value === null) rmSync(path, { force: true })
  else writeFileSync(path, value)
}

/**
 * Validate before publishing staged metadata. On caught failure restore only owned bytes.
 * observe() records an install-owned lockfile immediately after the install command settles.
 * Refuse rollback over a later edit. No reset/clean, and no node_modules/build rollback.
 */
export async function pinTransaction({
  updates,
  observedPaths = [],
  publishBeforeValidate = false,
  validate,
  verify,
  rollback,
}: PinTransactionOptions): Promise<void> {
  const entries = updates.map(({ path, content }) => ({ path, before: read(path), after: Buffer.from(content), applied: false }))
  const observed: { path: string; before: Buffer | null; after: Buffer | null | undefined }[] = observedPaths.map(
    path => ({ path, before: read(path), after: undefined }),
  )
  const observe = (path: string): void => {
    const entry = observed.find(item => item.path === path)
    if (!entry) throw new Error(`unowned observed path: ${path}`)
    entry.after = read(path)
  }
  const publish = (): void => {
    for (const entry of entries) {
      if (!same(read(entry.path), entry.before)) throw new Error(`concurrent metadata edit; refusing publish: ${entry.path}`)
    }
    for (const entry of entries) {
      const temporary = `${entry.path}.pin-tmp-${String(process.pid)}-${String(Date.now())}`
      try {
        writeFileSync(temporary, entry.after)
        renameSync(temporary, entry.path)
        // BUG-866: mark ownership only after the atomic rename succeeded.
        entry.applied = true
      } catch (error) {
        rmSync(temporary, { force: true })
        throw error
      }
    }
  }
  try {
    if (publishBeforeValidate) {
      publish()
      await validate({ observe })
    } else {
      await validate({ observe })
      publish()
    }
    await verify()
  } catch (cause) {
    const errors: unknown[] = []
    for (const entry of [...entries].reverse().filter(item => item.applied)) {
      try {
        const current = read(entry.path)
        if (same(current, entry.before)) continue
        if (!same(current, entry.after)) throw new Error(`concurrent metadata edit retained; restore manually: ${entry.path}`)
        restore(entry.path, entry.before)
      } catch (error) { errors.push(error) }
    }
    for (const entry of observed.filter(
      (item): item is { path: string; before: Buffer | null; after: Buffer | null } => item.after !== undefined,
    )) {
      try {
        const current = read(entry.path)
        if (same(current, entry.before)) continue
        if (!same(current, entry.after)) throw new Error(`concurrent lockfile edit retained; restore manually: ${entry.path}`)
        restore(entry.path, entry.before)
      } catch (error) { errors.push(error) }
    }
    try { await rollback() } catch (error) { errors.push(error) }
    if (errors.length > 0) {
      const detail = errors.map(errorMessage).join('; ')
      throw new AggregateError([cause, ...errors], `pin failed; rollback incomplete: ${detail}`, { cause })
    }
    throw cause
  }
}
