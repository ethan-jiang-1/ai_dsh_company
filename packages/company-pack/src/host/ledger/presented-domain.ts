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
import { createHash } from 'node:crypto'
import { pathExists, readHostTextStrict, writeHostAtomic } from '../fs/safe-file.ts'
import { join } from 'node:path'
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
import { parsePresentedLedgerRecord, presentedLedgerRecordSchema } from './presented-schema.ts'
import { cordisEffectFn, cordisGetService, isCordisFiberInactive } from '../shared/cordis-introspect.ts'
import { ledgerText, type LedgerLang } from './ledger-language.ts'
import { writeFailureClause } from '../fs/write-failure.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'

/** 新 domain 的存储文件名。 */
export const PRESENTED_DOMAIN_FILE = 'company_run_bundle_ledger.json'

export const presentedDomain = defineDomain({
  name: 'company_run_bundle_ledger',
  version: 1,
  tables: { ledgers: domainTable(presentedLedgerRecordSchema) },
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

function stateFromRecord(record: unknown, path: string): PresentedLedgerState {
  return parsePresentedLedgerRecord(record, path)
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
        if (!pathExists(path)) return { status: 'missing', path }
        return stateFromRecord(JSON.parse(readHostTextStrict(path)), path)
      } catch (error) {
        return { status: 'corrupt', path, error: writeFailureClause(error, zh => zh) }
      }
    },
    write(ledger) {
      try {
        assertCompanyWritesAllowed()
        writeHostAtomic(path, `${JSON.stringify({ workspace, ...ledger }, null, 2)}\n`, { ensureParentDir: true })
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
  onCloseError?: (error: unknown) => void,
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
    close: () => {
      if (closeHandle) {
        void handle.close().catch((error: unknown) => {
          // intentional-fallback: best-effort domain handle close
          onCloseError?.(error)
        })
      }
    },
  }
}

/** 取 `ctx.storageDomain`（可选服务；缺席/迟到都不抛）。 */
export function storageDomainOf(ctx: Context): DomainFacility | undefined {
  return cordisGetService(ctx, 'storageDomain') as DomainFacility | undefined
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
  const effect = cordisEffectFn(ctx)
  if (effect !== undefined) {
    try {
      effect.call(ctx, () => () => {
        disposed = true
        const opened = handleRef
        handleRef = undefined
        if (opened !== undefined) {
          void opened.close().catch((error: unknown) => {
            // intentional-fallback: best-effort handle close on dispose
            logDomain(ctx, `company-pack: presented domain close on dispose failed (${errorMessage(error)})`)
          })
        }
      })
    } catch (error: unknown) {
      logDomain(ctx, `company-pack: presented domain lifecycle hook failed (${errorMessage(error)}); falling back to host-only file`)
      return Promise.resolve(undefined)
    }
  }
  return facility.open(presentedDomain)
    .then(async (handle) => {
      if (disposed || isCordisFiberInactive(ctx)) {
        await handle.close().catch((error: unknown) => {
          // intentional-fallback: best-effort handle close after late open
          logDomain(ctx, `company-pack: presented domain close after late open failed (${errorMessage(error)})`)
        })
        return undefined
      }
      handleRef = handle
      return handle
    })
    .catch((error: unknown) => {
      logDomain(ctx, `company-pack：presented domain 打开失败（${errorMessage(error)}）；回退 host-only 文件`)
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
  return handle === undefined
    ? fileStore(dshHome, workspace)
    : domainStore(handle, dshHome, workspace, true, (error) => {
      logDomain(ctx, `company-pack: presented domain close failed (${errorMessage(error)})`)
    })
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

async function recordLedgerUnlocked(
  store: PresentedLedgerStore,
  observation: PresentedObservation,
  now: Date = new Date(),
): Promise<{ readonly ledger?: PresentedLedger; readonly warning?: string }> {
  const state = store.read()
  if (state.status === 'corrupt' || state.status === 'unsupported') {
    return { warning: `presented 账本损坏（${'error' in state ? state.error : '未知'}），本次 present 不写账本` }
  }
  const base = state.status === 'ok' ? state.ledger : (await ensureLedgerUnlocked(store, now)).ledger
  const ledger = mergePresented(base, observation, now)
  const written = await store.write(ledger)
  return written.ledger === undefined ? { warning: written.warning ?? 'presented 账本写入失败' } : { ledger }
}

async function auditLedgerUnlocked(
  workspace: string,
  store: PresentedLedgerStore,
  rel: string,
  presented: boolean,
  now: Date = new Date(),
  lang: LedgerLang = 'zh',
): Promise<{ readonly ledger?: PresentedLedger; readonly path?: string; readonly warning?: string }> {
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

/** 在同一 store 串行临界区内完成 ensure 与派生索引/导出同步，避免并发写错序覆盖。 */
export function ensureLedgerAndSync<T>(
  store: PresentedLedgerStore,
  onCommitted: (bootstrap: LedgerBootstrap) => T | Promise<T>,
  now: Date = new Date(),
): Promise<{ readonly bootstrap: LedgerBootstrap; readonly synced: T }> {
  return serializeStore(store, async () => {
    const bootstrap = await ensureLedgerUnlocked(store, now)
    const synced = await onCommitted(bootstrap)
    return { bootstrap, synced }
  })
}

/** 记录一次 live present；坏账本不覆盖。 */
export function recordLedger(
  store: PresentedLedgerStore,
  observation: PresentedObservation,
  now: Date = new Date(),
): Promise<{ readonly ledger?: PresentedLedger; readonly warning?: string }> {
  return serializeStore(store, () => recordLedgerUnlocked(store, observation, now))
}

/** 在同一 store 串行临界区内完成 record 与派生索引/导出同步；账本未写入时跳过 onCommitted。 */
export function recordLedgerAndSync<T>(
  store: PresentedLedgerStore,
  observation: PresentedObservation,
  onCommitted: (ledger: PresentedLedger) => T | Promise<T>,
  now: Date = new Date(),
): Promise<{ readonly ledger?: PresentedLedger; readonly warning?: string; readonly synced?: T }> {
  return serializeStore(store, async () => {
    const recorded = await recordLedgerUnlocked(store, observation, now)
    if (recorded.ledger === undefined) return recorded
    const synced = await onCommitted(recorded.ledger)
    return { ...recorded, synced }
  })
}

function resolveAuditRel(
  workspace: string,
  rawPath: string,
  lang: LedgerLang,
): { readonly rel: string } | { readonly warning: string } {
  const resolved = auditRelPath(workspace, rawPath, lang)
  if (resolved.rel === undefined) {
    return { warning: resolved.warning ?? ledgerText(lang, '审计路径不合法', 'Invalid audit path') }
  }
  const targetProblem = auditTargetProblem(workspace, resolved.rel, lang)
  if (targetProblem !== undefined) return { warning: targetProblem }
  return { rel: resolved.rel }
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
  const resolved = resolveAuditRel(workspace, rawPath, lang)
  if ('warning' in resolved) return resolved
  return await serializeStore(store, () => auditLedgerUnlocked(workspace, store, resolved.rel, presented, now, lang))
}

/** 在同一 store 串行临界区内完成 audit 与派生索引/导出同步；校验失败或账本未写入时跳过 onCommitted。 */
export async function auditLedgerAndSync<T>(
  workspace: string,
  store: PresentedLedgerStore,
  rawPath: string,
  presented: boolean,
  onCommitted: (ledger: PresentedLedger, path: string) => T | Promise<T>,
  now: Date = new Date(),
  lang: LedgerLang = 'zh',
): Promise<{ readonly ledger?: PresentedLedger; readonly path?: string; readonly warning?: string; readonly synced?: T }> {
  const resolved = resolveAuditRel(workspace, rawPath, lang)
  if ('warning' in resolved) return resolved
  return await serializeStore(store, async () => {
    const result = await auditLedgerUnlocked(workspace, store, resolved.rel, presented, now, lang)
    if (result.ledger === undefined) return result
    const synced = await onCommitted(result.ledger, result.path ?? resolved.rel)
    return { ...result, synced }
  })
}
