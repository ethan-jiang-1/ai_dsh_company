/**
 * S2 Hub docs bridge: push local owned shared docs with If-Match and pull all
 * shared role docs into both local projection roots (owner + duty workspace).
 */
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import type { HubDocRecord } from '../hub/hub-store.ts'
import { sharedDocOwner } from '../../lib/company/shared-doc-paths.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { asRecord } from '../../lib/shared/guards.ts'
import { listPlainTextFilesInside, readFileInsideState, removeTextInside, writeTextInside } from '../fs/safe-file.ts'
import { defaultCompanyHubFetch, type CompanyHubFetch } from './provider.ts'
import { sleepWithSignal } from './hub-duty.ts'

export interface HubDocsBridgeOptions {
  readonly seat: string
  readonly hubUrl: string
  readonly token: string
  readonly roots: readonly string[]
  readonly fetchImpl?: CompanyHubFetch
  readonly pollMs?: number
  readonly onError?: (error: unknown) => void
}

export interface HubDocsBridgeHandle {
  stop(): Promise<void>
}

export function startHubDocsBridge(options: HubDocsBridgeOptions): HubDocsBridgeHandle {
  if (options.seat === '' || options.hubUrl === '' || options.token === '') {
    throw new Error('Hub docs bridge needs seat, hubUrl and token')
  }
  const controller = new AbortController()
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? defaultCompanyHubFetch
  const loop = runBridge(options, fetchImpl, controller.signal)
    .catch((error: unknown) => {
      if (!controller.signal.aborted) options.onError?.(error)
    })
  return {
    async stop(): Promise<void> {
      controller.abort()
      await loop
    },
  }
}

interface SyncedDocBaseline {
  readonly version: number
  readonly sha256: string
  readonly deleted: boolean
}

/** Host-only durable pull/push baseline; never shared through sharedDocOwner. */
const SYNC_STATE_REL = RUN_BUNDLE_PATHS.collaborationDocsSync

const syncedDocBaselineSchema = z.object({
  version: z.number(),
  sha256: z.string(),
  deleted: z.boolean(),
})
const syncedBaselinesFileSchema = z.object({
  v: z.literal(1),
  docs: z.record(z.string(), z.unknown()),
})

function loadSyncedBaselines(roots: readonly string[]): Map<string, SyncedDocBaseline> {
  const map = new Map<string, SyncedDocBaseline>()
  for (const root of roots) {
    const read = readFileInsideState(root, join(root, SYNC_STATE_REL))
    if (read.kind !== 'text') continue
    try {
      const validated = syncedBaselinesFileSchema.safeParse(JSON.parse(read.text))
      if (!validated.success) continue
      for (const [path, raw] of Object.entries(validated.data.docs)) {
        const row = syncedDocBaselineSchema.safeParse(raw)
        if (!row.success) continue
        map.set(`${root}\u0000${path}`, row.data)
      }
    } catch (error: unknown) {
      // intentional-fallback: corrupt baseline is discarded; the next tick rebuilds it from observed sync state.
      if (!(error instanceof SyntaxError)) {
        console.warn(`[company-pack] hub-docs baseline read failed: ${String(error)}`)
      }
    }
  }
  return map
}

function persistSyncedBaselines(roots: readonly string[], synced: ReadonlyMap<string, SyncedDocBaseline>): boolean {
  let allOk = true
  for (const root of roots) {
    const docs: Record<string, SyncedDocBaseline> = {}
    const prefix = `${root}\u0000`
    for (const [key, value] of synced) {
      if (key.startsWith(prefix)) docs[key.slice(prefix.length)] = value
    }
    // BUG-963：检查 writeTextInside 返回值，写失败时不得推进 lastSerialized。
    if (!writeTextInside(root, join(root, SYNC_STATE_REL), `${JSON.stringify({ v: 1, docs })}\n`)) {
      allOk = false
    }
  }
  return allOk
}

async function runBridge(
  options: HubDocsBridgeOptions,
  fetchImpl: CompanyHubFetch,
  signal: AbortSignal,
): Promise<void> {
  const pollMs = options.pollMs ?? 1000
  const reported = new Set<string>()
  const conflicts = new Map<string, string>()
  const synced = loadSyncedBaselines(options.roots)
  let lastSerialized = JSON.stringify([...synced.entries()].sort())
  while (!signal.aborted) {
    try {
      await syncOnce(options, fetchImpl, signal, reported, conflicts, synced)
      const serialized = JSON.stringify([...synced.entries()].sort())
      if (serialized !== lastSerialized) {
        if (persistSyncedBaselines(options.roots, synced)) {
          lastSerialized = serialized
        } else {
          options.onError?.(new Error('Hub docs baseline persistence failed; will retry on next tick'))
        }
      }
    } catch (error) {
      if (isAborted(signal)) return
      options.onError?.(error)
    }
    await sleepWithSignal(pollMs, signal)
  }
}

async function syncOnce(
  options: HubDocsBridgeOptions,
  fetchImpl: CompanyHubFetch,
  signal: AbortSignal,
  reported: Set<string>,
  conflicts: Map<string, string>,
  synced: Map<string, SyncedDocBaseline>,
): Promise<void> {
  const base = options.hubUrl.replace(/\/+$/u, '')
  const auth = { authorization: `Bearer ${options.token}` }
  let hubDocs = await listHubDocs(fetchImpl, base, auth, signal)
  const byPath = new Map(hubDocs.map(doc => [doc.path, doc]))
  const localOwned = new Map<
    string,
    { readonly root: string; readonly text: string; readonly mtimeMs: number; readonly sha256: string; readonly matchesPulled: boolean }
  >()
  const localSnapshot = new Map<string, { readonly mtimeMs: number; readonly sha256: string }>()
  const dualRootConflicts = new Set<string>()
  for (const root of options.roots) {
    for (const file of listPlainTextFilesInside(root, join(root, RUN_BUNDLE_DIR))) {
      const fileSha = sha256Text(file.text)
      localSnapshot.set(`${root}\u0000${file.path}`, { mtimeMs: file.mtimeMs, sha256: fileSha })
      if (sharedDocOwner(file.path) !== options.seat) continue
      const prevBaseline = synced.get(`${root}\u0000${file.path}`)
      const hub = byPath.get(file.path)
      const matchesPulled = (prevBaseline !== undefined && !prevBaseline.deleted && prevBaseline.sha256 === fileSha)
        || (prevBaseline === undefined && hub !== undefined && !hub.deleted && hub.sha256 === fileSha)
      const previous = localOwned.get(file.path)
      if (previous !== undefined) {
        // BUG-965：双根均相对基线发生不同未同步编辑时判冲突并保留两边，绝不按 mtimeMs 静默丢更新。
        if (!previous.matchesPulled && !matchesPulled && previous.sha256 !== fileSha) {
          dualRootConflicts.add(file.path)
          continue
        }
        // BUG-811：已同步的远端拉取投影不得凭较新 mtimeMs 反压另一根上尚未同步的本地编辑。
        if (!previous.matchesPulled && matchesPulled) continue
        if (previous.matchesPulled === matchesPulled && file.mtimeMs <= previous.mtimeMs) continue
      }
      localOwned.set(file.path, { root, text: file.text, mtimeMs: file.mtimeMs, sha256: fileSha, matchesPulled })
    }
  }
  const localWasRecreatedAfterTombstone = (path: string): boolean => {
    for (const root of options.roots) {
      const current = readFileInsideState(root, join(root, path))
      if (current.kind !== 'text') continue
      const sha = sha256Text(current.text)
      const baseline = synced.get(`${root}\u0000${path}`)
      // BUG-966：无基线遇墓碑时不凭跨机 mtimeMs 自动判定重建或删除（保守隔离保留本地文件）。
      if (baseline == null || baseline.deleted || baseline.sha256 !== sha) return true
    }
    return false
  }
  // A push that failed (409 conflict or any transport error) must not be
  // followed by a pull over the same path: that would silently discard the
  // local edit the push was trying to publish.
  const blockedPull = new Set<string>(dualRootConflicts)
  for (const conflictPath of dualRootConflicts) {
    localOwned.delete(conflictPath)
    reportOnce(
      options,
      reported,
      `${conflictPath}\u0000dual-root-conflict`,
      new Error(`Hub docs dual-root conflict for ${conflictPath}; both local edits preserved`),
    )
  }
  for (const [path, local] of localOwned) {
    const hub = byPath.get(path)
    // BUG-773 / BUG-811：未同步删除前绝不推回旧副本；一旦墓碑版本已在所有根清理落盘，
    // owner 后续重新创建的同名文件允许带 ifMatch 升版本重建。
    if (hub?.deleted === true) {
      const baseline = synced.get(`${local.root}\u0000${path}`)
      if (baseline == null) {
        // BUG-966：无基线遇墓碑时不凭跨机 mtimeMs 复活或删除本地文件，显式告警并保留。
        blockedPull.add(path)
        reportOnce(
          options,
          reported,
          `${path}\u0000unbaselined-tombstone:${hub.version}`,
          new Error(`Hub docs unbaselined tombstone conflict for ${path}; local file preserved`),
        )
        continue
      }
      const recreated = baseline.deleted || baseline.sha256 !== local.sha256
      if (!recreated) continue
    }
    const localSha = local.sha256
    if (conflicts.get(path) === localSha) {
      // Still the same unresolved local edit that lost an earlier If-Match race:
      // keep both sides intact (do not re-push over the winner, do not pull over
      // the local edit) until the local file changes.
      blockedPull.add(path)
      continue
    }
    if (conflicts.has(path)) conflicts.delete(path)
    if (hub !== undefined && !hub.deleted && hub.sha256 === localSha) {
      for (const root of options.roots) {
        const current = readFileInsideState(root, join(root, path))
        if (current.kind === 'text' && sha256Text(current.text) === localSha) {
          synced.set(`${root}\u0000${path}`, { version: hub.version, sha256: hub.sha256, deleted: false })
        }
      }
      forgetPath(reported, path)
      continue
    }
    // BUG-870：本地内容 == 自己上次同步的 baseline（没改过）而 Hub 已前进 → 不能拿刚 list 到的版本号当
    // If-Match 把旧内容 PUT 回去（200 静默覆盖）。留给下面 pull 循环拉新版。
    const localBaseline = synced.get(`${local.root}\u0000${path}`)
    if (hub !== undefined && !hub.deleted && localBaseline !== undefined && !localBaseline.deleted
      && localBaseline.sha256 === localSha) continue
    try {
      const response = await fetchImpl(`${base}/docs/${encodeURIComponent(path)}`, {
        method: 'PUT',
        headers: {
          ...auth,
          'content-type': 'application/json',
          'if-match': String(hub?.version ?? 0),
        },
        body: JSON.stringify({ text: local.text }),
        signal,
      })
      if (response.status === 409) {
        blockedPull.add(path)
        conflicts.set(path, localSha)
        reportOnce(
          options,
          reported,
          `${path}\u0000conflict:${hub?.version ?? 0}:${hub?.sha256 ?? ''}`,
          new Error(`Hub docs conflict for ${path}; local edit preserved`),
        )
        continue
      }
      if (!response.ok) throw new Error(`Hub docs push failed: HTTP ${String(response.status)}`)
      // BUG-818：PUT /docs 返回 `{ ok: true, doc }` 信封，必须先解包 `payload.doc`。
      const putPayload = asRecord(await response.json())
      const saved = putPayload?.ok === true ? parseDoc(putPayload.doc, false) : undefined
      if (saved === undefined) throw new Error('Hub docs push response is invalid')
      byPath.set(path, saved)
      for (const root of options.roots) {
        const current = readFileInsideState(root, join(root, path))
        if (current.kind === 'text' && sha256Text(current.text) === saved.sha256) {
          synced.set(`${root}\u0000${path}`, { version: saved.version, sha256: saved.sha256, deleted: saved.deleted })
        }
      }
      conflicts.delete(path)
      forgetPath(reported, path)
    } catch (error) {
      blockedPull.add(path)
      reportOnce(options, reported, `${path}\u0000push:${errorText(error)}`, error)
    }
  }
  // Owner deleted a previously synced file locally: propagate a Hub tombstone
  // instead of letting the next pull resurrect it (BUG-841).
  for (const doc of hubDocs) {
    if (doc.deleted || blockedPull.has(doc.path) || sharedDocOwner(doc.path) !== options.seat) continue
    // BUG-869：双根（owner + duty）下 owner 根删了文件、duty 根仍留投影 → 旧 `some` 永远 true，tombstone 永不发。
    // 只按 owner 根（roots[0]，duty-host 传 [ownerWorkspace, dutyWorkspace]）判本地删除：它缺文件且自己的
    // baseline 仍等于 Hub 当前 sha ⇒ 用户删了已同步文件，duty 根只是待删的投影。
    const ownerRoot = options.roots[0]
    if (ownerRoot === undefined) continue
    // BUG-964：仅明确缺失（kind === 'missing'）才推墓碑；symlink/EACCES 等 unsafe 绝不能抹除 Hub 共享文档。
    if (readFileInsideState(ownerRoot, join(ownerRoot, doc.path)).kind !== 'missing') continue
    const ownerBaseline = synced.get(`${ownerRoot}\u0000${doc.path}`)
    if (ownerBaseline === undefined || ownerBaseline.deleted || ownerBaseline.sha256 !== doc.sha256) continue
    try {
      const response = await fetchImpl(`${base}/docs/${encodeURIComponent(doc.path)}`, {
        method: 'PUT',
        headers: { ...auth, 'content-type': 'application/json', 'if-match': String(doc.version) },
        body: JSON.stringify({ deleted: true, text: '' }),
        signal,
      })
      if (!response.ok) throw new Error(`Hub docs local-delete push failed: HTTP ${String(response.status)}`)
      const payload = asRecord(await response.json())
      const saved = payload?.ok === true ? parseDoc(payload.doc, false) : undefined
      if (saved == null) throw new Error('Hub docs local-delete response is invalid')
      byPath.set(doc.path, saved)
      for (const root of options.roots) {
        // BUG-968：仅在 removeProjection 成功后才将基线置为 deleted: true，防残留投影下轮误判重建复活墓碑。
        const problem = removeProjection(root, doc.path)
        if (problem === null) {
          synced.set(`${root}\u0000${doc.path}`, { version: saved.version, sha256: saved.sha256, deleted: true })
        } else {
          blockedPull.add(doc.path)
          reportOnce(
            options,
            reported,
            `${doc.path}\u0000local-delete-remove:${root}:${problem}`,
            new Error(`Hub docs local-delete projection remove failed for ${doc.path}: ${problem}`),
          )
        }
      }
    } catch (error) {
      blockedPull.add(doc.path)
      reportOnce(options, reported, `${doc.path}\u0000local-delete:${errorText(error)}`, error)
    }
  }
  hubDocs = await listHubDocs(fetchImpl, base, auth, signal)
  for (const doc of hubDocs) {
    if (blockedPull.has(doc.path)) continue
    const owner = sharedDocOwner(doc.path)
    // BUG-840：host-owned / 非白名单路径在墓碑分支前一律拒绝（纵深防御，不信任 Hub 覆写）。
    if (doc.ownerSeat === 'host' || owner == null) continue
    const applyTombstone = (tombstone: HubDocRecord): void => {
      if (owner === options.seat && localWasRecreatedAfterTombstone(tombstone.path)) {
        blockedPull.add(tombstone.path)
        return
      }
      for (const root of options.roots) {
        const key = `${root}\u0000${tombstone.path}`
        const problem = removeProjection(root, tombstone.path)
        if (problem !== null) {
          reportOnce(
            options,
            reported,
            `${tombstone.path}\u0000delete:${problem}`,
            new Error(`Hub docs delete failed for ${tombstone.path}: ${problem}`),
          )
        } else {
          synced.set(key, { version: tombstone.version, sha256: tombstone.sha256, deleted: true })
        }
      }
    }
    if (doc.deleted) {
      applyTombstone(doc)
      continue
    }
    // 跳过本地哈希已完全匹配的文档，避免每秒重复 GET 与覆盖写入；并按 (root, path) 记录拉取前基线 SHA（BUG-811）。
    const pullBaselines = new Map<string, string>()
    const isOwned = owner === options.seat
    const needsPullRoots = options.roots.filter((root) => {
      const current = readFileInsideState(root, join(root, doc.path))
      if (current.kind === 'text') {
        const currentSha = sha256Text(current.text)
        if (currentSha === doc.sha256) {
          synced.set(`${root}\u0000${doc.path}`, { version: doc.version, sha256: doc.sha256, deleted: false })
          return false
        }
        if (isOwned) {
          const snap = localSnapshot.get(`${root}\u0000${doc.path}`)
          if (snap == null || snap.sha256 !== currentSha) {
            blockedPull.add(doc.path)
            return false
          }
        }
        pullBaselines.set(root, currentSha)
      } else if (isOwned) {
        const snap = localSnapshot.get(`${root}\u0000${doc.path}`)
        if (snap !== undefined) {
          // File vanished mid-sync (local delete); let the next tick propagate tombstone.
          blockedPull.add(doc.path)
          return false
        }
      }
      return true
    })
    // BUG-1078：.filter() 置位 blockedPull 后必须整文档跳过，防仅向 dutyRoot 拉取造成双盘脑裂。
    if (blockedPull.has(doc.path) || needsPullRoots.length === 0) continue
    try {
      const fetched = await getHubDocWithText(fetchImpl, base, auth, doc.path, signal)
      // BUG-1079：list 与 GET 之间文件被删除时走墓碑删除分支，不写空文件也不记 deleted: false。
      if (fetched.deleted) {
        applyTombstone({ ...doc, version: fetched.version, sha256: fetched.sha256, deleted: true })
        continue
      }
      for (const root of needsPullRoots) {
        // BUG-811：写回前按该 root 自身基线哈希复检；若 owner 在异步 GET 窗口并发修改了本地文件，跳过覆写留待下轮 push。
        if (isOwned) {
          const live = readFileInsideState(root, join(root, doc.path))
          if (live.kind === 'text') {
            const liveSha = sha256Text(live.text)
            const baselineSha = pullBaselines.get(root)
            if (baselineSha !== undefined && liveSha !== baselineSha) continue
            if (baselineSha === undefined && liveSha !== fetched.sha256) continue
          }
        }
        if (!writeTextInside(root, join(root, doc.path), fetched.text)) {
          throw new Error(`Hub docs write failed for ${doc.path}`)
        }
        // BUG-967：基线记录本次 GET 实际落盘内容对应的 version / sha256，而非旧 list 快照。
        synced.set(`${root}\u0000${doc.path}`, { version: fetched.version, sha256: fetched.sha256, deleted: false })
      }
      forgetPath(reported, doc.path)
    } catch (error) {
      reportOnce(options, reported, `${doc.path}\u0000pull:${errorText(error)}`, error)
    }
  }
}

/** Report a per-file bridge failure once until the same path is healthy again. */
function reportOnce(
  options: HubDocsBridgeOptions,
  reported: Set<string>,
  key: string,
  error: unknown,
): void {
  if (reported.has(key)) return
  reported.add(key)
  options.onError?.(error)
}

function forgetPath(reported: Set<string>, path: string): void {
  const prefix = `${path}\u0000`
  for (const key of reported) {
    if (key.startsWith(prefix)) reported.delete(key)
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Remove one pulled projection file without following symlinks or crossing the root. */
function removeProjection(root: string, docPath: string): string | null {
  return removeTextInside(root, join(root, docPath)) ? null : 'remove failed'
}

async function listHubDocs(
  fetchImpl: CompanyHubFetch,
  base: string,
  auth: Readonly<Record<string, string>>,
  signal: AbortSignal,
): Promise<readonly HubDocRecord[]> {
  const response = await fetchImpl(`${base}/docs`, { method: 'GET', headers: auth, signal })
  if (!response.ok) throw new Error(`Hub docs list failed: HTTP ${String(response.status)}`)
  const payload = asRecord(await response.json())
  if (payload === undefined) throw new Error('Hub docs list response is invalid')
  if (payload.ok !== true || !Array.isArray(payload.docs)) {
    throw new Error('Hub docs list response is invalid')
  }
  return payload.docs.map(value => parseDoc(value, false)).filter((doc): doc is HubDocRecord => doc !== undefined)
}

async function getHubDocWithText(
  fetchImpl: CompanyHubFetch,
  base: string,
  auth: Readonly<Record<string, string>>,
  path: string,
  signal: AbortSignal,
): Promise<{ readonly version: number; readonly sha256: string; readonly deleted: boolean; readonly text: string }> {
  const response = await fetchImpl(`${base}/docs/${encodeURIComponent(path)}`, { method: 'GET', headers: auth, signal })
  if (!response.ok) throw new Error(`Hub docs read failed: HTTP ${String(response.status)}`)
  const payload = asRecord(await response.json())
  if (payload === undefined) throw new Error('Hub docs read response is invalid')
  if (payload.ok !== true) throw new Error('Hub docs read response is invalid')
  const doc = parseDoc(payload.doc, true)
  if (doc === undefined) throw new Error('Hub docs read response has no text')
  if (!doc.deleted && typeof doc.text !== 'string') throw new Error('Hub docs read response has no text')
  return { version: doc.version, sha256: doc.sha256, deleted: doc.deleted, text: typeof doc.text === 'string' ? doc.text : '' }
}

function parseDoc(value: unknown, includeText: boolean): HubDocRecord | undefined {
  const doc = asRecord(value)
  if (doc === undefined) return undefined
  if (
    typeof doc.path !== 'string'
    || typeof doc.ownerSeat !== 'string'
    || typeof doc.sha256 !== 'string'
    || typeof doc.version !== 'number'
    || typeof doc.updatedAt !== 'number'
    || typeof doc.deleted !== 'boolean'
    || typeof doc.scope !== 'string'
  ) return undefined
  return {
    path: doc.path,
    ownerSeat: doc.ownerSeat,
    sha256: doc.sha256,
    version: doc.version,
    updatedAt: doc.updatedAt,
    deleted: doc.deleted,
    scope: doc.scope,
    ...(includeText && typeof doc.text === 'string' ? { text: doc.text } : {}),
  }
}

function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

// Keep the import used for typing docs fetched from the store; the public bridge only returns metadata.
export type { HubDocRecord }
