/**
 * revoke 的跨 store 恢复日志（2026-10-27 R4）。
 *
 * revoke 要同时改两处：公司盘 records 的 `revokedAt`，以及 profile 方法层的 `SKILL.md`。两处
 * 没有事务；进程若在中间崩溃，会留下“记录已撤销/方法还在”或相反。这里在动手前写一份
 * `cultivation/.pending-revoke.json`（旧记录全文 + 目标角色/slug/时间），下次启动或下次 revoke
 * 时用“方法还在 ⇒ 回滚记录；方法已不在 ⇒ 补完记录”的规则恢复。
 *
 * 边界：只处理本包自己写出的 pending；外部手改过的记录不覆盖（报 conflict，留日志给人看）。
 */
import { assertCompanyWritesAllowed } from '../run-bundle/write-gate.ts'
import { ensureCompanyDir, readCompanyText, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { lstatSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { applyRecordUpdates, isSafeRecordId, type CultivationStorage } from './cultivation-storage.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'

export interface PendingRevokeRecord {
  readonly id: string
  readonly text: string
}

export interface PendingRevoke {
  readonly schema: 1
  readonly role: string
  readonly slug: string
  readonly revokedAt: string
  readonly createdAt: string
  readonly records: readonly PendingRevokeRecord[]
}

export type RecoverRevokeResult =
  | { readonly status: 'none' }
  | { readonly status: 'rolled-back'; readonly count: number }
  | { readonly status: 'completed'; readonly count: number }
  | { readonly status: 'conflict'; readonly problem: string; readonly problemEn: string }
  | { readonly status: 'error'; readonly problem: string; readonly problemEn: string }

export const pendingRevokePath = (companyRoot: string): string => join(companyRoot, RUN_BUNDLE_PATHS.cultivation, '.pending-revoke.json')

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/

function isSingleLineIso(value: unknown): value is string {
  return typeof value === 'string'
    && ISO_TIMESTAMP_RE.test(value)
    && Number.isFinite(Date.parse(value))
}

export function readPendingRevoke(companyRoot: string): PendingRevoke | null {
  const text = readCompanyText(companyRoot, `${RUN_BUNDLE_PATHS.cultivation}/.pending-revoke.json`)
  if (text === undefined) return null
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw) || raw.schema !== 1) return null
    if (typeof raw.role !== 'string' || typeof raw.slug !== 'string') return null
    if (!isSingleLineIso(raw.revokedAt) || typeof raw.createdAt !== 'string' || /[\r\n\0]/.test(raw.createdAt)) return null
    if (!Array.isArray(raw.records)) return null
    const records: PendingRevokeRecord[] = []
    for (const entry of raw.records) {
      // BUG-886：与记录读取面 isSafeRecordId 同一条判据（legacy 中文/空格 id 的日志必须能读回，不能当损坏永久 conflict）。
      if (!isRecord(entry) || typeof entry.id !== 'string' || !isSafeRecordId(entry.id) || typeof entry.text !== 'string') return null
      records.push({ id: entry.id, text: entry.text })
    }
    return {
      schema: 1,
      role: raw.role,
      slug: raw.slug,
      revokedAt: raw.revokedAt,
      createdAt: raw.createdAt,
      records,
    }
  } catch {
    return null
  }
}

export function writePendingRevoke(companyRoot: string, pending: PendingRevoke): void {
  assertCompanyWritesAllowed()
  writeCompanyAtomic(companyRoot, `${RUN_BUNDLE_PATHS.cultivation}/.pending-revoke.json`, `${JSON.stringify(pending, null, 2)}\n`)
}

export function clearPendingRevoke(companyRoot: string): void {
  assertCompanyWritesAllowed()
  ensureCompanyDir(companyRoot, RUN_BUNDLE_PATHS.cultivation, { create: true })
  rmSync(pendingRevokePath(companyRoot), { force: true })
}

/**
 * 恢复 pending revoke。规则只有两条：方法还在 ⇒ 记录回滚到旧全文（撤销未完成）；方法已不在
 * ⇒ 把仍是旧全文的记录补上 `revokedAt`（撤销已越过删除点）。记录被外部改成第三种形状 ⇒ conflict。
 * @param companyRoot - 公司盘根。
 * @param methodRoot - 方法层根（profile 下）。
 * @param storage - 培养存储。
 */
function lstatExists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ENOENT'
  }
}

export function recoverPendingRevoke(
  companyRoot: string,
  methodRoot: string,
  storage: CultivationStorage,
): RecoverRevokeResult {
  const pending = readPendingRevoke(companyRoot)
  if (pending === null) {
    // BUG-948：用 lstat 判断存在性，悬空 symlink 日志不得误报 status: 'none'。
    return lstatExists(pendingRevokePath(companyRoot))
      ? {
        status: 'conflict',
        problem: 'revoke 恢复日志损坏，未自动处理',
        problemEn: 'the pending revoke recovery journal is corrupted and was left untouched',
      }
      : { status: 'none' }
  }
  let methodRootInfo
  try {
    methodRootInfo = lstatSync(methodRoot)
  } catch {
    // intentional-fallback: missing or unreadable method root
    methodRootInfo = null
  }
  if (methodRootInfo === null || methodRootInfo.isSymbolicLink() || !methodRootInfo.isDirectory()) {
    return {
      status: 'conflict',
      problem: `method layer root is missing or not a regular directory: ${methodRoot}`,
      problemEn: `method layer root is missing or not a regular directory: ${methodRoot}`,
    }
  }
  const recordsDir = join(companyRoot, RUN_BUNDLE_PATHS.records)
  // BUG-948：records/ 目录本身缺失/非普通目录时不得静默清除日志并报 completed；
  // （单个记录在 healthy records/ 中已删除仍按旧合同与 BUG-800 跳过。）
  let recordsDirInfo
  try {
    recordsDirInfo = lstatSync(recordsDir)
  } catch {
    // intentional-fallback: missing or unreadable records dir
    recordsDirInfo = null
  }
  if (recordsDirInfo === null || recordsDirInfo.isSymbolicLink() || !recordsDirInfo.isDirectory()) {
    return {
      status: 'conflict',
      problem: `records directory is missing or not a regular directory; recovery journal preserved: ${recordsDir}`,
      problemEn: `records directory is missing or not a regular directory; recovery journal preserved: ${recordsDir}`,
    }
  }
  try {
    const methodExists = storage.readMethod(methodRoot, pending.role, pending.slug) !== null
    let changed = 0
    for (const record of pending.records) {
      const target = applyRecordUpdates(record.text, { revokedAt: pending.revokedAt })
      if (target === null) {
        return {
          status: 'conflict',
          problem: `记录 ${record.id} 的旧全文没有 frontmatter`,
          problemEn: `previous text of record ${record.id} lacks frontmatter`,
        }
      }
      const current = storage.readRecord(recordsDir, record.id)
      if (current === null) continue
      const isOld = current.text === record.text
      const isTarget = current.text === target
      if (!isOld && !isTarget) {
        return {
          status: 'conflict',
          problem: `记录 ${record.id} 已被外部改动（既不是旧全文也不是目标全文），未动`,
          problemEn: `record ${record.id} was modified externally and was left untouched`,
        }
      }
      if (methodExists) {
        if (isTarget) {
          if (!storage.restoreRecord(recordsDir, record.id, record.text)) {
            return {
              status: 'error',
              problem: `记录 ${record.id} 回滚失败`,
              problemEn: `failed to roll back record ${record.id}`,
            }
          }
          changed += 1
        }
      } else if (isOld) {
        if (!storage.updateRecord(recordsDir, record.id, { revokedAt: pending.revokedAt }, record.text)) {
          return {
            status: 'conflict',
            problem: `记录 ${record.id} 在恢复时被改动`,
            problemEn: `record ${record.id} changed concurrently during recovery`,
          }
        }
        changed += 1
      }
    }
    clearPendingRevoke(companyRoot)
    return methodExists
      ? { status: 'rolled-back', count: changed }
      : { status: 'completed', count: changed }
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error)
    const problemEn = error instanceof Error && 'messageEn' in error && typeof error.messageEn === 'string'
      ? error.messageEn
      : problem
    return { status: 'error', problem, problemEn }
  }
}
