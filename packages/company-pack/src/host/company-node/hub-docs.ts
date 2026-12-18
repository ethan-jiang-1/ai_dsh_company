/**
 * S2 Hub docs bridge: push local owned shared docs with If-Match and pull all
 * shared role docs into both local projection roots (owner + duty workspace).
 */
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { HubDocRecord } from '../hub/hub-store.ts'
import { sharedDocOwner } from '../../lib/company/shared-doc-paths.ts'
import { listPlainTextFilesInside, writeTextInside } from '../fs/safe-file.ts'
import type { CompanyHubFetch } from './provider.ts'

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
  const fetchImpl: CompanyHubFetch = options.fetchImpl ?? ((url, init) => fetch(url, {
    method: init.method,
    headers: init.headers,
    ...(init.body === undefined ? {} : { body: init.body }),
    signal: init.signal,
  }))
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

async function runBridge(
  options: HubDocsBridgeOptions,
  fetchImpl: CompanyHubFetch,
  signal: AbortSignal,
): Promise<void> {
  const pollMs = options.pollMs ?? 1000
  while (!signal.aborted) {
    try {
      await syncOnce(options, fetchImpl, signal)
    } catch (error) {
      if (isAborted(signal)) return
      options.onError?.(error)
    }
    await sleep(pollMs)
  }
}

async function syncOnce(
  options: HubDocsBridgeOptions,
  fetchImpl: CompanyHubFetch,
  signal: AbortSignal,
): Promise<void> {
  const base = options.hubUrl.replace(/\/+$/u, '')
  const auth = { authorization: `Bearer ${options.token}` }
  let hubDocs = await listHubDocs(fetchImpl, base, auth, signal)
  const byPath = new Map(hubDocs.map(doc => [doc.path, doc]))
  const localOwned = new Map<string, { readonly text: string; readonly mtimeMs: number }>()
  for (const root of options.roots) {
    for (const file of listPlainTextFilesInside(root, join(root, '.dsh-company'))) {
      if (sharedDocOwner(file.path) !== options.seat) continue
      const previous = localOwned.get(file.path)
      if (previous !== undefined && file.mtimeMs <= previous.mtimeMs) continue
      localOwned.set(file.path, { text: file.text, mtimeMs: file.mtimeMs })
    }
  }
  for (const [path, local] of localOwned) {
    const hub = byPath.get(path)
    if (hub !== undefined && hub.sha256 === sha256Text(local.text)) continue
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
    if (response.status === 409) continue
    if (!response.ok) throw new Error(`Hub docs push failed: HTTP ${String(response.status)}`)
    const saved = parseDoc(await response.json(), false)
    if (saved === undefined) throw new Error('Hub docs push response is invalid')
    byPath.set(path, saved)
  }
  hubDocs = await listHubDocs(fetchImpl, base, auth, signal)
  for (const doc of hubDocs) {
    if (doc.deleted) continue
    if (doc.ownerSeat === 'host') continue
    if (sharedDocOwner(doc.path) === undefined) continue
    const text = await getHubDocText(fetchImpl, base, auth, doc.path, signal)
    for (const root of options.roots) writeTextInside(root, join(root, doc.path), text)
  }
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

async function getHubDocText(
  fetchImpl: CompanyHubFetch,
  base: string,
  auth: Readonly<Record<string, string>>,
  path: string,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetchImpl(`${base}/docs/${encodeURIComponent(path)}`, { method: 'GET', headers: auth, signal })
  if (!response.ok) throw new Error(`Hub docs read failed: HTTP ${String(response.status)}`)
  const payload = asRecord(await response.json())
  if (payload === undefined) throw new Error('Hub docs read response is invalid')
  if (payload.ok !== true) throw new Error('Hub docs read response is invalid')
  const doc = parseDoc(payload.doc, true)
  if (doc === undefined) throw new Error('Hub docs read response has no text')
  if (typeof doc.text !== 'string') throw new Error('Hub docs read response has no text')
  return doc.text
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

function asRecord(value: unknown): { readonly [key: string]: unknown } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as { readonly [key: string]: unknown }
}

function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

// Keep the import used for typing docs fetched from the store; the public bridge only returns metadata.
export type { HubDocRecord }
