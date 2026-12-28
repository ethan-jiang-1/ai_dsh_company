/**
 * 培养数据面（2026-10-13 培养卡）：`workspaceFiles` 闭包工厂 + 三个容器（公司页第四子页、
 * 侧栏页签、浮窗——同一领域视图不同壳）共用的加载 hook。
 *
 * 数据面 = `remote.workspaceFiles`（list/read 经会话身份读工作区；子代理会话归到 Lead）。
 * **不可达 ≠ 0**（V2）：单角色 journal 目录缺失/读取失败 → null → 行呈「不可达」；记录目录
 * 不可达 → records 保持 null → 面板呈「尚未读到」，都不折成 0 或空。
 * keyless 判据 = `tests/client/cultivation/cultivation-board.spec.ts`（纯渲染）+ `tests/host/cultivation/`
 * （读模型）。
 */
import { RECORD_READ_LIMIT } from './read-limits.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { CULTIVATION_CHANGED_EVENT } from './cultivation-actions.ts'
import {
  CULTIVATION_ROLES,
  feedbackItems,
  hasHeading,
  inboxRows,
  parseRecord,
  type CultivationRecord,
  type CultivationRow,
  type FeedbackItem,
} from '../../lib/cultivation/cultivation.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'

/** `workspaceFiles` remote 的最小结构面（本地声明——照 RoleBadge 惯例不为此引包）。 */
export interface WorkspaceFilesFace {
  list(sessionId: SessionId, path: string, signal: AbortSignal): Promise<
    | { readonly ok: true; readonly value: { readonly entries: readonly { readonly type: string; readonly name: string }[] } }
    | { readonly ok: false }
  >
  read(sessionId: SessionId, path: string, options: { readonly limit: number }, signal: AbortSignal): Promise<
    | { readonly ok: true; readonly value: { readonly text: string; readonly eof?: boolean } }
    | { readonly ok: false }
  >
}

/** 远端命名空间的最小面（注册处注入 `scoped.remote`，本文件只取 workspaceFiles一格）。 */
export interface RemoteNamespaceFace {
  readonly workspaceFiles: WorkspaceFilesFace
}

/** 读一个工作区文本的结果：内容 + 是否读到末尾 + 失败原因（BUG-298 的读面契约）。 */
export type WorkspaceTextRead =
  | { readonly ok: true; readonly text: string; readonly eof: boolean }
  | { readonly ok: false; readonly reason: string }

/**
 * 列目录的结果：**成功空清单与失败必须可区分**（F2 可诊断失败，BUG-291）。
 * 只给 `string[] | null` 时，「这个盘确实没有记录」和「读不到」在 UI 上不可分——正是上一轮误判的根源。
 */
export type DirListing =
  | { readonly ok: true; readonly names: readonly string[] }
  | { readonly ok: false; readonly reason: CultivationReadReason }

/** 培养面板要读的四件：journal 清单/首段 + 记录清单/全文（全部失败给 null，见头注）。 */
export interface CultivationFiles {
  /** 列某角色 journal 目录的 .md 文件名；不可达给 null。 */
  readonly listJournal: (sessionId: SessionId, role: string, signal: AbortSignal) => Promise<readonly string[] | null>
  /** 读工作区文本文件首窗口；失败给 null。 */
  readonly readHead: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>
  /** 预览窗口里没有标题时的补读（更大窗口，BUG-322）。 */
  readonly readJournalMore: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>
  /** 列培养记录目录（cultivation/records）的 .md 文件名；不可达带原因（不折成空清单）。 */
  readonly listRecords: (sessionId: SessionId, signal: AbortSignal) => Promise<DirListing>
  /** 列 records-archive/（BUG-711：归档不等于从读模型消失；不可达/缺省按空集处理）。 */
  readonly listArchivedRecords?: (sessionId: SessionId, signal: AbortSignal) => Promise<DirListing>
  /** 读记录头部（frontmatter + 少量正文）；摘要全扫用，失败给 null。 */
  readonly readRecordHead: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>
  /** 读培养记录全文：带 eof（截断必须说得出，BUG-298）。 */
  readonly readRecord: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>
}

/**
 * 「读一个工作区文本、失败即 null」的唯一闭包工厂（2026-10-23 架构评审候选 5）。
 *
 * 此前同一段 try/ok/catch 在三处各写一遍：本文件的 readText、client/index.ts 的 readLedger 与 readCatalog。
 * 读取经 Lead 的工作区身份（子代理会话归到 Lead），任何失败（不可读/异常）都退化成 null，
 * 由调用方决定文案——工厂不替调用方编错误话术。
 * @param remote - 注册处的 remote 命名空间（至少含 workspaceFiles）。
 * @param leadOf - 子会话归 Lead。
 * @returns `(path, limit) => (sessionId, signal) => Promise<string | null>`。
 */
export function makeWorkspaceTextReader(
  remote: RemoteNamespaceFace,
  leadOf: (sessionId: SessionId) => SessionId,
): (path: string, limit: number) => (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead> {
  return (path, limit) => async (sessionId, signal) => {
    try {
      const result = await remote.workspaceFiles.read(leadOf(sessionId), path, { limit }, signal)
      if (!result.ok) return { ok: false, reason: `read-denied: ${path}` }
      // vendor 的 `eof` 是「这一页读到了文件末尾」——**这正是此前丢掉的那一位**（BUG-298）：
      // 丢掉它 ⇒ 每个消费方自己猜「读完了吗」，于是台账少报、记录把截断当全文、大索引被判坏形状。
      return { ok: true, text: result.value.text, eof: result.value.eof !== false }
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
  }
}

/**
 * 「这个工作区文件在不在」——只在**读取失败之后**用，用来区分「文件不存在」（合法的空）与
 * 「存在但读不到」（权限/是目录）。读面本身不告诉我们失败原因，只能补这一探（BUG-297 的缺失/不可读之分）。
 * @param remote - 注册处的 remote 命名空间。
 * @param leadOf - 子会话归 Lead。
 * @param sessionId - 面板所在会话。
 * @param path - 相对工作区根的路径。
 * @param signal - 中止信号。
 * @returns 目录列得出来且其中确有该文件 = true；任何失败 = false（不把探针失败说成存在）。
 */
export async function workspaceFileExists(
  remote: RemoteNamespaceFace,
  leadOf: (sessionId: SessionId) => SessionId,
  sessionId: SessionId,
  path: string,
  signal: AbortSignal,
): Promise<boolean> {
  const cut = path.lastIndexOf('/')
  const dir = cut === -1 ? '' : path.slice(0, cut)
  const name = cut === -1 ? path : path.slice(cut + 1)
  try {
    const listed = await remote.workspaceFiles.list(leadOf(sessionId), dir, signal)
    return listed.ok && listed.value.entries.some(entry => entry.name === name)
  } catch (error: unknown) {
    if (!signal.aborted) {
      console.warn(`[company] fileExists check failed: ${dir}/${name} (${error instanceof Error ? error.message : String(error)})`)
    }
    return false
  }
}

/**
 * 结果态 → `string | null`（唯一允许「丢掉失败原因」的地方：调用方会把 null 当作「没有内容」，
 * **不再**兼任「读完了」的判断）。放在这里而不是各调用点，是为了让 composition 里不再多出分支。
 * @param read - 结果态。
 * @returns 正文；失败 null。
 */
export function textOrNull(read: WorkspaceTextRead): string | null {
  return read.ok ? read.text : null
}

/**
 * 只当「摘要窗」用的空值版：**有意的**固定窗（journal 预览/记录摘要）不需要 eof，
 * 它们的截断由「摘要/未展开」文案表达，不算 BUG-298 的静默截断。
 * @param read - `makeWorkspaceTextReader` 的产物。
 * @returns 失败给 null 的读取闭包。
 */
export function asWindowReader(
  read: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>,
): (sessionId: SessionId, signal: AbortSignal) => Promise<string | null> {
  return async (sessionId, signal) => {
    const result = await read(sessionId, signal)
    if (!result.ok) return null
    const { text, eof: _windowOnly } = result
    return text
  }
}

/**
 * 造培养文件闭包（两个注册块——侧栏页签与公司整页——各造一份，同一工厂保证同语义）。
 * @param remote - 注册处的 remote 命名空间（至少含 workspaceFiles）。
 * @param leadOf - 子代理会话归到 Lead（读取经 Lead 的工作区身份）。
 */
export function makeCultivationFiles(remote: RemoteNamespaceFace, leadOf: (sessionId: SessionId) => SessionId): CultivationFiles {
  const listDir = async (
    sessionId: SessionId,
    dir: string,
    signal: AbortSignal,
    options?: { readonly optional?: boolean },
  ): Promise<DirListing> => {
    try {
      const result = await remote.workspaceFiles.list(leadOf(sessionId), dir, signal)
      // 静默 null 曾让「面板说读不到、盘上明明有」无从诊断（BUG-291）：失败必须点名目录与原因。
      if (!result.ok) {
        // React 切页签/卸载触发的 AbortController 取消（gateway/cancelled）属于正常中断；
        // 可选目录（如按需创建的 records-archive/）的 workspace-file/not-found 属于合法空态，不刷告警。
        const code = (result as { readonly error?: { readonly code?: unknown } }).error?.code
        const optionalMissing = options?.optional === true && code === 'workspace-file/not-found'
        if (!signal.aborted && code !== 'gateway/cancelled' && !optionalMissing) {
          // 代号而不是中文（BUG-302）：这里的结果会进面板文案，翻译必须由字典做。
          console.warn(`[company] dir listing denied: ${dir}`, JSON.stringify(result))
        }
        return { ok: false, reason: 'dir-denied' }
      }
      return {
        ok: true,
        names: result.value.entries
          .filter(entry => entry.type === 'file' && entry.name.endsWith('.md'))
          .map(entry => entry.name),
      }
    } catch (error) {
      if (!signal.aborted) {
        // 抛出的异常也不把原文塞给面板（可能是中英混杂的底层报错）：统一代号，细节进 console。
        console.warn(`[company] dir listing error: ${dir}`, error instanceof Error ? error.message : String(error))
      }
      return { ok: false, reason: 'dir-denied' }
    }
  }
  const readText = makeWorkspaceTextReader(remote, leadOf)
  return {
    listJournal: async (sessionId, role, signal) => {
      const listing = await listDir(sessionId, `${RUN_BUNDLE_PATHS.kb}/${role}/journal`, signal)
      return listing.ok ? listing.names : null
    },
    readHead: (sessionId, path, signal) => asWindowReader(readText(path, 240))(sessionId, signal),
    readJournalMore: (sessionId, path, signal) => asWindowReader(readText(path, JOURNAL_MORE_LIMIT))(sessionId, signal),
    listRecords: (sessionId, signal) => listDir(sessionId, RUN_BUNDLE_PATHS.records, signal),
    listArchivedRecords: (sessionId, signal) => listDir(sessionId, RUN_BUNDLE_PATHS.recordsArchive, signal, { optional: true }),
    readRecordHead: (sessionId, path, signal) => asWindowReader(readText(path, 60))(sessionId, signal),
    readRecord: (sessionId, path, signal) => readText(path, RECORD_READ_LIMIT)(sessionId, signal),
  }
}

/** journal 面板数据：行 + 首段预览（null = 首读未完成；行内 reach 表达单角色不可达）。 */
export interface CultivationPanelData {
  /** 五角色 journal 待审行（首读完成前 null；单角色不可达在行内）。 */
  readonly journalRows: readonly CultivationRow[] | null
  /** 培养记录（null = 目录不可达或首读未完成——不折成 0 条）。 */
  readonly records: readonly CultivationRecord[] | null
  /** 记录目录读不到时的「读的是哪 + 为什么」；null = 没有失败（加载中或已读到）。 */
  readonly recordsProblem: CultivationReadProblem | null
  /** 读不动的记录文件名（坏形状/读取失败；不静默丢掉，由面板明确提示）。 */
  readonly brokenRecords: readonly string[]
  /** 只读了摘要、未读全文的记录数（旧记录；用 archive 控制规模）。 */
  readonly unexpandedRecords: number
  /** 立即重读（动作/创作成功后台账已变，不等 30s 轮询）。 */
  readonly refresh: () => void
}

/** 读失败的原因代号（面板按字典翻译；不在这里写人话——BUG-302）。 */
export type CultivationReadReason = 'dir-denied'

/** 一次读失败的说明（面板必须说得出「哪个目录、什么原因」，F2）。 */
export interface CultivationReadProblem {
  readonly path: string
  /** 原因代号：翻译在面板（zh/en 共用同一份读模型，不能带死中文）。 */
  readonly reason: CultivationReadReason
}

/** 刷新间隔（journal/记录都不高频变化；30s 足够）——**导出**：页签头文案要照它说真话（别再写死"5 秒"）。 */
export const CULTIVATION_REFRESH_MS = 30_000

/** 预览条数（与读模型 PREVIEW_LIMIT 同口径：只读每角色前 3 篇的首段）。 */
const HEAD_LIMIT = 3
/** 预览窗口里找不到标题时的补读窗口（行数；BUG-322）。 */
const JOURNAL_MORE_LIMIT = 2000

/** 非 open 记录默认只给最近这么多条读全文；更早的只留摘要，避免面板全量读。 */
export const FULL_RECORD_LIMIT = 120

/**
 * 加载培养面板数据（journal 行 + 记录）。`enabled=false` 时不发任何请求（公司页只在
 * 培养子页激活时才读盘）。
 */
interface CultivationPanelSnapshot {
  readonly syncedSessionId: SessionId | null
  readonly journalRows: readonly CultivationRow[] | null
  readonly records: readonly CultivationRecord[] | null
  readonly brokenRecords: readonly string[]
  readonly unexpandedRecords: number
  readonly recordsProblem: CultivationReadProblem | null
}

const EMPTY_PANEL_SNAPSHOT: CultivationPanelSnapshot = {
  syncedSessionId: null,
  journalRows: null,
  records: null,
  brokenRecords: [],
  unexpandedRecords: 0,
  recordsProblem: null,
}

export function useCultivationPanelData(
  files: CultivationFiles,
  sessionId: SessionId,
  options: { readonly enabled?: boolean } = {},
): CultivationPanelData {
  const enabled = options.enabled ?? true
  const [panelState, setPanelState] = useState<CultivationPanelSnapshot>(EMPTY_PANEL_SNAPSHOT)
  // 动作后立即重读的抓手（2026-10-17 GUI 行动面 S2）：bump 一次 = 重跑下面的读盘 effect。
  const [nonce, setNonce] = useState(0)
  const refresh = useCallback(() => { setNonce(value => value + 1) }, [])
  // 同一 effect 内 timer/focus/广播会并发 load()：只让最新代次提交状态（BUG-355）。
  const loadSeq = useRef(0)

  useEffect(() => {
    if (!enabled) {
      setPanelState(EMPTY_PANEL_SNAPSHOT)
      return
    }
    const controller = new AbortController()
    const load = async (): Promise<void> => {
      const seq = ++loadSeq.current
      const stale = (): boolean => controller.signal.aborted || seq !== loadSeq.current
      // journal 面：单角色失败 → null（行呈「不可达」）；整体异常保持上次态。
      const listings: Record<string, readonly string[] | null> = {}
      const heads: Record<string, string> = {}
      for (const role of CULTIVATION_ROLES) {
        const names = await files.listJournal(sessionId, role, controller.signal)
        if (stale()) return
        listings[role] = names
        if (names !== null) {
          // BUG-1227：展示取文件名倒序最新 3 篇（与 inboxRows 同源）——不可拿升序最旧 3 篇的 head。
          for (const name of [...names].sort().reverse().slice(0, HEAD_LIMIT)) {
            const path = `${RUN_BUNDLE_PATHS.kb}/${role}/journal/${name}`
            const text = await files.readHead(sessionId, path, controller.signal)
            if (stale()) return
            if (text === null) continue
            // 标题可能被 240 字窗口吞掉（BUG-322）：解析不到 `# 标题` 时补读一次更大的窗口。
            if (!hasHeading(text)) {
              const wider = await files.readJournalMore(sessionId, path, controller.signal)
              if (stale()) return
              heads[`${role}/${name}`] = wider ?? text
            } else {
              heads[`${role}/${name}`] = text
            }
          }
        }
      }
      // 记录面：清单不可达 → null；可读则逐条读全文（记录小，2000 字窗足够）。
      let nextRecords: readonly CultivationRecord[] | null = null
      const broken: string[] = []
      let unexpanded = 0
      const { live, paths } = await loadRecordPaths(files, sessionId, controller.signal)
      // 中止/过期时不写 problem（BUG-355）：AbortError 会被 listDir 折成 dir-denied。
      if (stale()) return
      const nextProblem: CultivationReadProblem | null = live.ok
        ? null
        : { path: RUN_BUNDLE_PATHS.records, reason: live.reason }
      const recordEntries = live.ok ? paths : null
      if (recordEntries !== null) {
        const summaries: CultivationRecord[] = []
        const pathById = new Map<string, string>()
        for (const { name, path } of [...recordEntries].sort((a, b) => b.name.localeCompare(a.name))) {
          const id = name.replace(/\.md$/, '')
          pathById.set(id, path)
          const head = await files.readRecordHead(sessionId, path, controller.signal)
          if (stale()) return
          let summary = head === null ? null : parseRecord(id, head)
          let summaryTruncated = true
          if (summary === null && head !== null) {
            // 头窗口解析不出来**不等于**记录坏了（BUG-321）：frontmatter 可能比窗口更长。
            // 补读一次全文再判；能解析就按合法记录收（正文另按 FULL_RECORD_LIMIT 决定是否读全文）。
            const whole = await files.readRecord(sessionId, path, controller.signal)
            if (stale()) return
            if (whole.ok) {
              summary = parseRecord(id, whole.text)
              summaryTruncated = !whole.eof
            }
          }
          if (summary === null) { broken.push(name); continue }
          summaries.push({ ...summary, bodyTruncated: summaryTruncated })
        }
        // open 全部读全文（不能藏旧待办）；非 open 只给最近 FULL_RECORD_LIMIT 条。
        const full = new Set<string>(summaries.filter(record => record.status === 'open').map(record => record.id))
        let nonOpen = 0
        for (const record of summaries) {
          if (record.status === 'open') continue
          if (nonOpen < FULL_RECORD_LIMIT) { full.add(record.id); nonOpen += 1 }
        }
        const fullyRead = new Set<string>()
        for (let index = 0; index < summaries.length; index += 1) {
          const summary = summaries[index]
          if (summary === undefined || !full.has(summary.id)) continue
          // BUG-829：沿用第一轮解析出的真实路径（含 records-archive/），避免归档记录正文 ENOENT 截断。
          const fullPath = pathById.get(summary.id) ?? `${RUN_BUNDLE_PATHS.records}/${summary.id}.md`
          const read = await files.readRecord(sessionId, fullPath, controller.signal)
          if (stale()) return
          const record = read.ok ? parseRecord(summary.id, read.text) : null
          if (record !== null) {
            // 截断 ≠ 全文（BUG-298）：`!eof` 时保留「只加载了前 N 行」的状态，面板才说得出真话。
            summaries[index] = { ...record, bodyTruncated: !(read.ok && read.eof) }
            fullyRead.add(summary.id)
          }
        }
        nextRecords = summaries
        unexpanded = summaries.filter(record => !fullyRead.has(record.id)).length
      }
      if (stale()) return
      // BUG-452：待新会话读取全量完成才按 syncedSessionId 原子落盘，切会话瞬间不残留旧会话数据。
      setPanelState({
        syncedSessionId: sessionId,
        journalRows: [...inboxRows(listings, heads)],
        records: nextRecords,
        brokenRecords: broken,
        unexpandedRecords: unexpanded,
        recordsProblem: nextProblem,
      })
    }
    void load()
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void load()
    }, CULTIVATION_REFRESH_MS)
    // 注意力回来就刷新（2026-10-18 走查抓到：只靠 30s 轮询时，外部刚提的记录最长要等 30s 才出现）。
    // 只读、幂等、跟着 effect 的 abort 走——不是第二个轮询源，是"人看向面板"这个事件的一次触发。
    const wake = (): void => { if (!controller.signal.aborted) void load() }
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') wake()
    }
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', onVisibilityChange)
    // 兄弟实例的动作广播（同页多实例：侧栏页签 + 公司页 + 浮窗）⇒ 秒级同步，不等轮询
    window.addEventListener(CULTIVATION_CHANGED_EVENT, wake)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener(CULTIVATION_CHANGED_EVENT, wake)
    }
  }, [enabled, sessionId, files, nonce])

  const active = enabled && panelState.syncedSessionId === sessionId ? panelState : EMPTY_PANEL_SNAPSHOT
  return {
    journalRows: active.journalRows,
    records: active.records,
    recordsProblem: active.recordsProblem,
    brokenRecords: active.brokenRecords,
    unexpandedRecords: active.unexpandedRecords,
    refresh,
  }
}

/**
 * 记录清单 + 物理路径（BUG-711）：live `records/` 优先，`records-archive/` 只补 live 没有的 id。
 * 归档里的记录仍要能被面板/规矩库看见，否则撤回/验证入口会随 archive 消失。
 */
async function loadRecordPaths(
  files: CultivationFiles,
  sessionId: SessionId,
  signal: AbortSignal,
): Promise<{ readonly live: DirListing; readonly paths: ReadonlyArray<{ readonly name: string; readonly path: string }> }> {
  const live = await files.listRecords(sessionId, signal)
  if (!live.ok) return { live, paths: [] }
  const archived = files.listArchivedRecords === undefined
    ? undefined
    : await files.listArchivedRecords(sessionId, signal)
  const seen = new Set<string>()
  const paths: Array<{ name: string; path: string }> = []
  for (const name of live.names) {
    seen.add(name)
    paths.push({ name, path: `${RUN_BUNDLE_PATHS.records}/${name}` })
  }
  if (archived?.ok === true) {
    for (const name of archived.names) {
      if (seen.has(name)) continue
      seen.add(name)
      paths.push({ name, path: `${RUN_BUNDLE_PATHS.recordsArchive}/${name}` })
    }
  }
  return { live, paths }
}

export interface CultivationRecordSummariesData {
  readonly records: readonly CultivationRecord[] | null
  readonly loading: boolean
  readonly unreadable: boolean
  readonly refresh: () => void
}

/**
 * 轻量规矩摘要加载器（仅扫 `cultivation/records` 头部，不扫 6 路角色 journal 也不起 30s 轮询）。
 * 供总部「今日早报」高管生效规矩计数与「底牌与规矩」规矩库共用，订阅 `CULTIVATION_CHANGED_EVENT` 秒级同步。
 */
export function useCultivationRecordSummaries(
  files: CultivationFiles,
  sessionId: SessionId,
  options: { readonly enabled?: boolean } = {},
): CultivationRecordSummariesData {
  const enabled = options.enabled ?? true
  const [state, setState] = useState<{
    readonly syncedSessionId: SessionId | null
    readonly records: readonly CultivationRecord[] | null
  }>({ syncedSessionId: null, records: null })
  const [nonce, setNonce] = useState(0)
  const refresh = useCallback(() => { setNonce(value => value + 1) }, [])
  const loadSeq = useRef(0)

  useEffect(() => {
    if (!enabled) {
      setState({ syncedSessionId: null, records: null })
      return
    }
    const controller = new AbortController()
    const load = async (): Promise<void> => {
      const seq = ++loadSeq.current
      const stale = (): boolean => controller.signal.aborted || seq !== loadSeq.current
      try {
        const { live, paths } = await loadRecordPaths(files, sessionId, controller.signal)
        if (stale()) return
        let nextRecords: readonly CultivationRecord[] | null = null
        if (live.ok) {
          const summaries: CultivationRecord[] = []
          for (const { name, path } of [...paths].sort((a, b) => b.name.localeCompare(a.name))) {
            const id = name.replace(/\.md$/, '')
            const head = await files.readRecordHead(sessionId, path, controller.signal)
            if (stale()) return
            let summary = head === null ? null : parseRecord(id, head)
            if (summary === null && head !== null) {
              const whole = await files.readRecord(sessionId, path, controller.signal)
              if (stale()) return
              if (whole.ok) {
                const parsed = parseRecord(id, whole.text)
                if (parsed !== null) summary = { ...parsed, bodyTruncated: !whole.eof }
              }
            }
            if (summary !== null) summaries.push(summary)
          }
          nextRecords = summaries
        }
        if (stale()) return
        setState({ syncedSessionId: sessionId, records: nextRecords })
      } catch (error: unknown) {
        if (stale()) return
        const name: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : undefined
        if (name !== 'AbortError') {
          console.warn(`[company] cultivation record summaries load failed: ${error instanceof Error ? error.message : String(error)}`)
        }
        setState({ syncedSessionId: sessionId, records: null })
      }
    }
    void load()
    const wake = (): void => { if (!controller.signal.aborted) void load() }
    window.addEventListener(CULTIVATION_CHANGED_EVENT, wake)
    return () => {
      controller.abort()
      window.removeEventListener(CULTIVATION_CHANGED_EVENT, wake)
    }
  }, [enabled, sessionId, files, nonce])

  return {
    records: enabled && state.syncedSessionId === sessionId ? state.records : null,
    loading: enabled && state.syncedSessionId !== sessionId,
    unreadable: enabled && state.syncedSessionId === sessionId && state.records === null,
    refresh,
  }
}

/**
 * 会话 cwd → 工作区显示名（面板点名「看的是哪个盘」用；F2/BUG-291）。
 * 纯函数：末段即工作区目录名；空/缺席给 null（面板退回不点名，而不是编一个名字）。
 * @param cwd - 会话 header 的 cwd（绝对路径，POSIX 或 Windows）。
 * @returns 工作区目录名，取不到时 null。
 */
export function workspaceLabelOf(cwd: string | null | undefined): string | null {
  if (typeof cwd !== 'string') return null
  const trimmed = cwd.replace(/[\\/]+$/, '')
  if (trimmed === '') return null
  const name = trimmed.split(/[\\/]/).pop() ?? ''
  return name === '' ? null : name
}

/** 事件流闭包的形状（`session/follow`：快照给历史、其后实时；侧栏与公司页共用）。 */
export type CultivationFollowEvents = (
  sessionId: SessionId,
  signal: AbortSignal,
) => AsyncIterable<{ readonly kind: 'history'; readonly events: readonly unknown[] } | { readonly kind: 'event'; readonly event: unknown }>

/**
 * 本会话赞/踩（feedback 读模型半边）：历史快照折当前态、实时追加重折；注入缺席或首连
 * 失败给 null（块内降级文案，不影响 journal/记录面）。
 */
export interface CultivationFeedbackState {
  readonly items: readonly FeedbackItem[] | null
  readonly reachable: boolean
}

/** 含可达性信号的赞/踩读模型（BUG-962：首连失败或零帧断开时置 reachable=false，不永久加载）。 */
export function useCultivationFeedbackState(
  followEvents: CultivationFollowEvents | undefined,
  sessionId: SessionId,
  enabled = true,
): CultivationFeedbackState {
  const [state, setState] = useState<CultivationFeedbackState>({ items: null, reachable: true })
  useEffect(() => {
    // BUG-1013：enabled 为真但宿主缺 followEvents 流时显式置 reachable=false，不永久停在加载态。
    if (!enabled || followEvents === undefined) {
      setState({ items: null, reachable: !enabled })
      return
    }
    setState({ items: null, reachable: true })
    const controller = new AbortController()
    const consume = async (): Promise<void> => {
      const events: unknown[] = []
      let receivedAny = false
      try {
        for await (const frame of followEvents(sessionId, controller.signal)) {
          receivedAny = true
          // BUG-962：重连 history 帧应替换旧缓冲，避免赞/踩事件重复追加。
          if (frame.kind === 'history') {
            events.length = 0
            events.push(...frame.events)
          } else {
            events.push(frame.event)
          }
          if (controller.signal.aborted) return
          setState({ items: [...feedbackItems(events)], reachable: true })
        }
        if (!controller.signal.aborted && !receivedAny) setState({ items: null, reachable: false })
      } catch (error: unknown) {
        if (!controller.signal.aborted && !receivedAny) {
          console.warn(`[company] cultivation event stream failed: ${error instanceof Error ? error.message : String(error)}`)
          setState({ items: null, reachable: false })
        }
      }
    }
    void consume()
    return () => { controller.abort() }
  }, [enabled, sessionId, followEvents])
  return state
}

export function useCultivationFeedback(
  followEvents: CultivationFollowEvents | undefined,
  sessionId: SessionId,
  enabled = true,
): readonly FeedbackItem[] | null {
  return useCultivationFeedbackState(followEvents, sessionId, enabled).items
}
