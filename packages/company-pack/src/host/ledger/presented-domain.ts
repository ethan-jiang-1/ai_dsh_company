/**
 * presented 审计账本的宿主状态通道（2026-10-28 M2；2026-11-01 v3 per-workspace）。
 *
 * 为什么住 home：账本是操作员审计权威，不能让模型的 workspace fs/bash 改写（M2）。
 *
 * 形状（v3）：
 * - 新 domain `company_run_bundle_ledger` v1，`ledgers` 表按 **workspace key** 一条记录；
 *   记录内是 `{ schema:1, workspace, updatedAt, paths, slugs }`；
 * - 同一 home 顺序服务多个 workspace 时，各自账本不串；
 * - `storageDomain` 缺席/打不开时回退 `<DSH_HOME>/company/ledger/<hash>.json`（host-only 文件，
 *   仍不在 workspace）；
 * - 旧 `company_deliverables` domain / workspace `kb/deliverables-presented.json` 不做迁移
 *   （0.6.0 破坏性）；旧文件保留，不读不写。
 */
import type { Context } from '@deepseek-ai/cordis'
import {
  defineDomain,
  domainTable,
  type Domain,
  type DomainFacility,
} from '@deepseek-ai/dsh-storage-domain'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { canonicalOf } from '../workspace/dangerous-roots.ts'
import { assertCompanyWritesAllowed } from '../run-bundle/write-gate.ts'
import {
  applyAuditToLedger,
  auditRelPath,
  auditTargetProblem,
  emptyPresentedLedger,
  mergePresented,
  type LedgerBootstrap,
  type PresentedLedger,
  type PresentedLedgerState,
  type PresentedObservation,
} from './presented-ledger.ts'
import { ledgerText, type LedgerLang } from './ledger-language.ts'
import { writeFailureClause } from '../fs/write-failure.ts'

/** 新 domain 的存储文件名。 */
export const PRESENTED_DOMAIN_FILE = 'company_run_bundle_ledger.json'

/** 一段 workspace 在 domain 里的记录 schema。 */
const ledgerRecordSchema = z.object({
  schema: z.literal(1),
  workspace: z.string(),
  updatedAt: z.string(),
  paths: z.record(z.string(), z.boolean()),
  slugs: z.record(z.string(), z.boolean()),
  dirSlugs: z.record(z.string(), z.boolean()).optional(),
  legacySlugs: z.record(z.string(), z.boolean()).optional(),
  dirVeto: z.record(z.string(), z.boolean()).optional(),
})

export const presentedDomain = defineDomain({
  name: 'company_run_bundle_ledger',
  version: 1,
  tables: { ledgers: domainTable(ledgerRecordSchema) },
})

/** domain 文件的人可读路径（storage-json 默认根 = `<DSH_HOME>/storages`）。 */
export const presentedDomainPath = (dshHome: string): string => join(dshHome, 'storages', PRESENTED_DOMAIN_FILE)

/** workspace key：稳定、文件名安全、不泄露路径。 */
export function ledgerKey(workspace: string): string {
  return createHash('sha256').update(workspace).digest('hex').slice(0, 32)
}

/** 文件 fallback 路径（host-only）。 */
export const ledgerFilePath = (dshHome: string, workspace: string): string =>
  join(dshHome, 'company/ledger', `${ledgerKey(workspace)}.json`)

/** 账本读写面：domain 或 host-only 文件；读同步、写 async。 */
export interface PresentedLedgerStore {
  readonly kind: 'domain' | 'file'
  readonly workspace: string
  read(): PresentedLedgerState
  write(ledger: PresentedLedger): Promise<{
    readonly ledger?: PresentedLedger
    readonly warning?: string
    /** 同一写败的英文文案（BUG-552：由调用方按当前语言选）。 */
    readonly warningEn?: string
  }>
  close(): void
}

function isBoolMap(value: unknown): value is Record<string, boolean> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every(entry => typeof entry === 'boolean')
}

function stateFromRecord(record: unknown, path: string): PresentedLedgerState {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return { status: 'corrupt', path, error: '记录不是对象' }
  }
  const value = record as Record<string, unknown>
  if (value.schema !== 1
    || typeof value.updatedAt !== 'string'
    || !isBoolMap(value.paths)
    || !isBoolMap(value.slugs)) {
    return { status: 'corrupt', path, error: '记录形状不符（schema/paths/slugs）' }
  }
  if (value.dirSlugs !== undefined && !isBoolMap(value.dirSlugs)) {
    return { status: 'corrupt', path, error: 'invalid dirSlugs map' }
  }
  if (value.legacySlugs !== undefined && !isBoolMap(value.legacySlugs)) {
    return { status: 'corrupt', path, error: 'invalid legacySlugs map' }
  }
  if (value.dirVeto !== undefined && !isBoolMap(value.dirVeto)) {
    return { status: 'corrupt', path, error: 'invalid dirVeto map' }
  }
  return {
    status: 'ok',
    path,
    ledger: {
      schema: 1,
      updatedAt: value.updatedAt,
      paths: value.paths,
      slugs: value.slugs,
      ...(value.dirSlugs === undefined ? {} : { dirSlugs: value.dirSlugs }),
      ...(value.legacySlugs === undefined ? {} : { legacySlugs: value.legacySlugs }),
      ...(value.dirVeto === undefined ? {} : { dirVeto: value.dirVeto }),
    },
  }
}

function logDomain(ctx: { readonly logger?: { warn?: (msg: string) => void } }, message: string): void {
  ctx.logger?.warn?.(message)
}

function fileStore(dshHome: string, workspace: string): PresentedLedgerStore {
  const path = ledgerFilePath(dshHome, workspace)
  return {
    kind: 'file',
    workspace,
    read: () => {
      try {
        if (!existsSync(path)) return { status: 'missing', path }
        return stateFromRecord(JSON.parse(readFileSync(path, 'utf8')), path)
      } catch (error) {
        return { status: 'corrupt', path, error: writeFailureClause(error, zh => zh) }
      }
    },
    write(ledger) {
      try {
        assertCompanyWritesAllowed()
        mkdirSync(dirname(path), { recursive: true })
        const temporary = `${path}.${String(process.pid)}.${randomUUID()}.tmp`
        try {
          writeFileSync(temporary, `${JSON.stringify({ workspace, ...ledger }, null, 2)}\n`, { flag: 'wx' })
          renameSync(temporary, path)
        } catch (error) {
          try { rmSync(temporary, { force: true }) } catch { /* intentional-fallback: preserve original write error */ }
          throw error
        }
        return Promise.resolve({ ledger })
      } catch (error) {
        return Promise.resolve({
          // BUG-652：只留 errno 码，不回显主机绝对路径与临时文件名。
          warning: `presented 账本文件写入失败（${writeFailureClause(error, zh => zh)}）`,
          warningEn: `Writing the presented ledger file failed (${writeFailureClause(error, (_zh, en) => en)})`,
        })
      }
    },
    close: () => {},
  }
}

function domainStore(
  handle: Domain<typeof presentedDomain>,
  dshHome: string,
  workspace: string,
  closeHandle = true,
): PresentedLedgerStore {
  const table = handle.table('ledgers')
  const key = ledgerKey(workspace)
  const path = presentedDomainPath(dshHome)
  return {
    kind: 'domain',
    workspace,
    read: () => {
      try {
        const record = table.get(key)
        return record === undefined ? { status: 'missing', path } : stateFromRecord(record, path)
      } catch (error) {
        return { status: 'corrupt', path, error: writeFailureClause(error, zh => zh) }
      }
    },
    async write(ledger) {
      try {
        assertCompanyWritesAllowed()
        await table.put(key, { workspace, ...ledger })
        return { ledger }
      } catch (error) {
        return {
          warning: `presented 账本 domain 写入失败（${writeFailureClause(error, zh => zh)}）`,
          warningEn: `Writing the presented ledger domain failed (${writeFailureClause(error, (_zh, en) => en)})`,
        }
      }
    },
    close: () => { if (closeHandle) void handle.close().catch(() => { /* intentional-fallback: best-effort domain handle close */ }) },
  }
}

/** 取 `ctx.storageDomain`（可选服务；缺席/迟到都不抛）。 */
export function storageDomainOf(ctx: Context): DomainFacility | undefined {
  try {
    const get = (ctx as unknown as { get?: (name: string) => unknown }).get
    return typeof get === 'function' ? get.call(ctx, 'storageDomain') as DomainFacility | undefined : undefined
  } catch {
    return undefined
  }
}

/** Cordis `FiberState` 失活阈值（`vendor/cordis/src/fiber.ts`：FAILED=3 / DISPOSED=4 / UNLOADING=5；LOADING=1 / ACTIVE=2 属正常活跃态）。 */
const FIBER_STATE_INACTIVE = 3

function isFiberDisposingOrDead(ctx: Context): boolean {
  const fiber = (ctx as unknown as {
    readonly fiber?: { readonly uid?: unknown; readonly state: number }
  }).fiber
  return fiber !== undefined && (fiber.uid === null || fiber.state >= FIBER_STATE_INACTIVE)
}

function openPresentedDomainHandle(
  ctx: Context,
): Promise<Domain<typeof presentedDomain> | undefined> {
  const facility = storageDomainOf(ctx)
  if (facility === undefined) {
    logDomain(ctx, 'company-pack：storageDomain 未就绪；presented 账本回退 host-only 文件（仍不在 workspace）')
    return Promise.resolve(undefined)
  }
  // BUG-479：cleanup 必须在同步期用 ctx.effect 建档，否则 open() 期间卸载会抛 INACTIVE_EFFECT 且漏关 handle。
  let disposed = false
  let handleRef: Domain<typeof presentedDomain> | undefined
  const effect = (ctx as unknown as { effect?: (callback: () => () => void) => unknown }).effect
  if (typeof effect === 'function') {
    try {
      effect.call(ctx, () => () => {
        disposed = true
        const opened = handleRef
        handleRef = undefined
        if (opened !== undefined) void opened.close().catch(() => { /* intentional-fallback: best-effort handle close on dispose */ })
      })
    } catch (error: unknown) {
      logDomain(ctx, `company-pack: presented domain lifecycle hook failed (${(error as Error).message}); falling back to host-only file`)
      return Promise.resolve(undefined)
    }
  }
  return facility.open(presentedDomain)
    .then(async (handle) => {
      if (disposed || isFiberDisposingOrDead(ctx)) {
        await handle.close().catch(() => { /* intentional-fallback: best-effort handle close after late open */ })
        return undefined
      }
      handleRef = handle
      return handle
    })
    .catch((error: unknown) => {
      logDomain(ctx, `company-pack：presented domain 打开失败（${(error as Error).message}）；回退 host-only 文件`)
      return undefined
    })
}

/**
 * 为同一 Host `ctx` 构造单次打开的多工作区账本工厂（BUG-466）：
 * `storageDomain.open(presentedDomain)` 同一实例只调一次（二次会抛 already-open），
 * 随后按 `canonicalOf(workspace)` 复用共享句柄并隔离表内 key。
 */
export function createPresentedLedgerOpener(
  ctx: Context,
  dshHome: string,
): (workspace: string) => Promise<PresentedLedgerStore> {
  let handlePromise: Promise<Domain<typeof presentedDomain> | undefined> | undefined
  const stores = new Map<string, Promise<PresentedLedgerStore>>()
  // BUG-1032：ctx dispose 时清空已关闭的 domain handle 与 store 缓存，防止重开复用死句柄。
  ctx.effect(() => () => {
    handlePromise = undefined
    stores.clear()
  })

  return (workspace: string): Promise<PresentedLedgerStore> => {
    const key = canonicalOf(workspace)
    const cached = stores.get(key)
    if (cached !== undefined) return cached
    handlePromise ??= openPresentedDomainHandle(ctx)
    const storePromise = handlePromise.then(handle => (
      handle === undefined ? fileStore(dshHome, key) : domainStore(handle, dshHome, key, false)
    ))
    stores.set(key, storePromise)
    return storePromise
  }
}

/**
 * 打开账本 store；domain 优先，失败回退 host-only 文件并告警。
 * @param ctx - Host 上下文。
 * @param dshHome - DSH home。
 * @param workspace - 当前 workspace（canonical）。
 */
export async function createPresentedLedgerStore(
  ctx: Context,
  dshHome: string,
  workspace: string,
): Promise<PresentedLedgerStore> {
  const handle = await openPresentedDomainHandle(ctx)
  return handle === undefined ? fileStore(dshHome, workspace) : domainStore(handle, dshHome, workspace)
}

const storeQueues = new WeakMap<PresentedLedgerStore, Promise<void>>()

function serializeStore<T>(store: PresentedLedgerStore, task: () => Promise<T>): Promise<T> {
  const prev = storeQueues.get(store) ?? Promise.resolve()
  const next = prev.then(task, task)
  storeQueues.set(store, next.then(() => undefined, () => undefined))
  return next
}

async function ensureLedgerUnlocked(
  store: PresentedLedgerStore,
  now: Date = new Date(),
): Promise<LedgerBootstrap> {
  const state = store.read()
  if (state.status === 'ok') return { ledger: state.ledger, needsScan: false, migrated: false }
  if (state.status === 'missing') {
    const empty = emptyPresentedLedger(now)
    const written = await store.write(empty)
    return {
      ledger: empty,
      needsScan: true,
      migrated: false,
      ...(written.warning === undefined ? {} : { warning: written.warning }),
    }
  }
  return {
    ledger: emptyPresentedLedger(now),
    needsScan: false,
    migrated: false,
    // BUG-652：不回显 DSH_HOME 下的绝对账本路径；错误原因已归一为无路径短句。
    warning: `presented 审计账本损坏（${state.error}）；已保留原文件，presented 暂按未核处理`,
  }
}

/**
 * 启动时准备账本：现有值优先；缺时给空账本并标记回扫。坏/更高 schema 保留原文件。
 * @param store - 账本 store。
 * @param now - 时钟（测试注入）。
 */
export function ensureLedger(
  store: PresentedLedgerStore,
  now: Date = new Date(),
): Promise<LedgerBootstrap> {
  return serializeStore(store, () => ensureLedgerUnlocked(store, now))
}

/** 记录一次 live present；坏账本不覆盖。 */
export function recordLedger(
  store: PresentedLedgerStore,
  observation: PresentedObservation,
  now: Date = new Date(),
): Promise<{ readonly ledger?: PresentedLedger; readonly warning?: string }> {
  return serializeStore(store, async () => {
    const state = store.read()
    if (state.status === 'corrupt' || state.status === 'unsupported') {
      return { warning: `presented 账本损坏（${'error' in state ? state.error : '未知'}），本次 present 不写账本` }
    }
    const base = state.status === 'ok' ? state.ledger : (await ensureLedgerUnlocked(store, now)).ledger
    const ledger = mergePresented(base, observation, now)
    const written = await store.write(ledger)
    return written.ledger === undefined ? { warning: written.warning ?? 'presented 账本写入失败' } : { ledger }
  })
}

/** 人侧交付审计：写 true/false；路径校验只认 `.dsh-company/deliverables/<dir>/final.md`。 */
export async function auditLedger(
  workspace: string,
  store: PresentedLedgerStore,
  rawPath: string,
  presented: boolean,
  now: Date = new Date(),
  lang: LedgerLang = 'zh',
): Promise<{ readonly ledger?: PresentedLedger; readonly path?: string; readonly warning?: string }> {
  const resolved = auditRelPath(workspace, rawPath, lang)
  if (resolved.rel === undefined) {
    return { warning: resolved.warning ?? ledgerText(lang, '审计路径不合法', 'Invalid audit path') }
  }
  const rel = resolved.rel
  const targetProblem = auditTargetProblem(workspace, rel, lang)
  if (targetProblem !== undefined) return { warning: targetProblem }
  return await serializeStore(store, async () => {
    const state = store.read()
    if (state.status === 'corrupt' || state.status === 'unsupported') {
      const problem = 'error' in state ? state.error : ledgerText(lang, '未知', 'unknown')
      // BUG-552：读取层的 state.error 是中文诊断串；en 面用语言中立的分类，不把中文拼进英文回执。
      const neutral = state.status === 'corrupt' ? 'corrupt record' : 'unsupported schema'
      return {
        warning: ledgerText(
          lang,
          `presented 账本损坏（${problem}），未写`,
          `The presented ledger is unreadable (${neutral}); nothing was written`,
        ),
      }
    }
    const base = state.status === 'ok' ? state.ledger : (await ensureLedgerUnlocked(store, now)).ledger
    const next = applyAuditToLedger(workspace, base, rel, presented, now)
    const written = await store.write(next)
    if (written.ledger !== undefined) return { ledger: next, path: rel }
    return {
      warning: lang === 'en'
        ? (written.warningEn ?? 'Writing the presented ledger failed')
        : (written.warning ?? 'presented 账本写入失败'),
    }
  })
}
