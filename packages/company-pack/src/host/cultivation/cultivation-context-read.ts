/**
 * 培养背景读取（2026-10-27 R3-21 自 `cultivation.ts` 拆出）：会话/成品两种背景的 host 只读面。
 *
 * 为什么单开：这三段（sessionQuery 懒取、会话背景折算、成品背景折算）此前住在一个 340 行的
 * 命令闭包里，读背景的判据与命令分发混在一起；拆出后命令处理器只留「命令语义 + 分发」，
 * 背景读取的错误文案与证据口径在这里一处维护。
 *
 * 边界：只读（sessionQuery 观测 / `RUN_BUNDLE_PATHS.catalog`），不写任何文件、不碰方法层。
 */
import { isRecord } from '../../lib/shared/guards.ts'
import type { Context } from '@deepseek-ai/cordis'
import { cordisGetService } from '../shared/cordis-introspect.ts'
import { readFileInsideState } from '../fs/safe-file.ts'
import { join } from 'node:path'
import {
  clipExcerpt,
  pickSessionTurn,
  type CultivationContext,
  type CultivationContextRef,
  type SessionEventLike,
} from '../../lib/cultivation/cultivation-context.ts'
import { roleLabel as defaultRoleLabel } from '../../lib/cultivation/cultivation.ts'
import { ROSTER } from './cultivation-storage.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { sessionHeaderAgentPreset } from '../../lib/shared/session-header.ts'

/** 背景读取的 host 最小读面（sessionQuery 懒取；缺席 = 明确报错，不静默降级）。 */
interface SessionObservationLike {
  readonly header: {
    readonly id?: string
    readonly parentSession?: string
    readonly origin?: string
    readonly agentPreset?: string
  }
  readonly events: readonly SessionEventLike[]
  readonly [Symbol.dispose]?: () => void
  readonly [Symbol.asyncDispose]?: () => Promise<void> | void
}

interface SessionQueryLike {
  observeSession(
    sessionId: string,
    options?: { readonly projectionMode?: 'all' | 'none'; readonly signal?: AbortSignal },
  ): Promise<SessionObservationLike>
  readTitleSnapshots?(ids: readonly string[], signal?: AbortSignal): Promise<readonly unknown[]>
}

type ContextRead = { readonly context: CultivationContext } | { readonly problem: string }
type ContextText = (zh: string, en: string) => string

function errorMessage(error: unknown, t: ContextText): string {
  try {
    return error instanceof Error ? error.message : String(error)
  } catch {
    return t('未知原因', 'unknown error')
  }
}

function sessionQueryOf(ctx: Context): SessionQueryLike | undefined {
  return cordisGetService(ctx, 'sessionQuery') as SessionQueryLike | undefined
}

// BUG-498：observeSession 返回带 Symbol.dispose 的会话观察租约，读完/提前返回必须释放以免钉死冷会话。
type DisposableObservation = {
  [Symbol.asyncDispose]?: () => Promise<void> | void
  [Symbol.dispose]?: () => void
}

async function releaseObservation(observation: DisposableObservation | undefined): Promise<void> {
  await observation?.[Symbol.asyncDispose]?.()
  observation?.[Symbol.dispose]?.()
}

/** 会话背景：host 非激活读一轮文字，填自包含 `contexts`。 */
async function readSessionContext(
  query: SessionQueryLike,
  ref: CultivationContextRef,
  roleLabel: (role: string) => string,
  t: ContextText,
  callerSessionId?: string,
): Promise<ContextRead> {
  const observation = await query.observeSession(ref.ref, {
    projectionMode: 'none',
    signal: AbortSignal.timeout(5_000),
  })
  try {
    // BUG-949 / BUG-1007：origin=subagent 时必须匹配真实调用会话 ID，绝不回退信任 ref.parentSessionId。
    if (observation.header.origin === 'subagent') {
      if (
        !callerSessionId
        || observation.header.parentSession !== callerSessionId
        || (ref.parentSessionId !== undefined && ref.parentSessionId !== callerSessionId)
      ) {
        return { problem: t('背景会话不是这个 parent 的子会话。', 'This context session is not a child of the current parent session.') }
      }
    } else if (ref.parentSessionId !== undefined) {
      return { problem: t('背景会话不是子会话（origin 不是 subagent）。', 'This context session is not a subagent session (origin is not subagent).') }
    }
    const lang = t('zh', 'en') === 'en' ? 'en' : 'zh'
    const picked = pickSessionTurn(observation.events, ref.turn, lang)
    if (picked === null) {
      return {
        problem: ref.turn === undefined
          ? t('这段会话没有可用的文字背景（可能只有工具调用）。', 'This session has no usable text context (it may contain only tool calls).')
          : t(`第 ${String(ref.turn)} 轮没有可用的文字背景。`, `Turn ${String(ref.turn)} has no usable text context.`),
      }
    }
    let title = ref.label?.trim() ?? ''
    if (title === '' && typeof query.readTitleSnapshots === 'function') {
      try {
        const results = await query.readTitleSnapshots([ref.ref], AbortSignal.timeout(2_000))
        const first = results[0]
        if (isRecord(first) && first.status === 'fulfilled' && isRecord(first.value) && typeof first.value.title === 'string') {
          title = first.value.title.trim()
        }
      } catch (error: unknown) {
        // intentional-fallback: title is presentation-only; the turn text is the evidence.
        console.warn(`[company-pack] cultivation context title read failed: ${String(error)}`)
      }
    }
    const turnLabel = t(`第 ${String(picked.turn)} 轮`, `Turn ${String(picked.turn)}`)
    if (title === '') title = turnLabel
    // BUG-952：写端对齐读端 title 上限（200 码点）与控制字符过滤，避免落盘后自损坏。
    title = Array.from(title.replace(/[\u0000-\u001f\u007f]/gu, ' ')).slice(0, 200).join('').trim() || turnLabel
    const preset = sessionHeaderAgentPreset(observation)
    const role = ref.role !== undefined && ref.role.trim() !== ''
      ? ref.role.trim()
      : preset !== undefined && ROSTER.has(preset) ? preset : undefined
    const subtitle = [role === undefined ? '' : roleLabel(role), turnLabel]
      .filter(part => part !== '').join(' · ')
    const clipped = clipExcerpt(picked.text, 1_200)
    const context: CultivationContext = {
      kind: 'session',
      ref: ref.ref,
      title,
      subtitle,
      excerpt: clipped.text,
      truncated: clipped.truncated,
      turn: picked.turn,
      ...(ref.parentSessionId === undefined ? {} : { parentSessionId: ref.parentSessionId }),
      ...(ref.mode === undefined ? {} : { mode: ref.mode }),
      ...(role === undefined ? {} : { role }),
      ...(picked.at === undefined ? {} : { at: picked.at }),
    }
    return { context }
  } finally {
    await releaseObservation(observation)
  }
}

/** 成品背景：只认 `RUN_BUNDLE_PATHS.catalog` 里的条目（不做任意文件读）。 */
function readDeliverableContext(
  companyRoot: string,
  ref: CultivationContextRef,
  resultLabel: (result: string) => string,
  t: ContextText,
): ContextRead {
  let raw: unknown
  // BUG-950：走 readFileInsideState 校验驻留与非 symlink，防止 catalog.json 软链读取仓外 JSON。
  const catalogRead = readFileInsideState(companyRoot, join(companyRoot, RUN_BUNDLE_PATHS.catalog))
  if (catalogRead.kind !== 'text') {
    return {
      problem: t(
        '读不到成品目录（生成器未跑、索引缺失或路径不安全）——仍可选会话，或直接手写。',
        'Cannot read the deliverables catalog (generator has not run, index missing, or unsafe path) — you can still pick a session or write directly.',
      ),
    }
  }
  try {
    raw = JSON.parse(catalogRead.text)
  } catch {
    return {
      problem: t(
        '读不到成品目录（生成器未跑或索引缺失）——仍可选会话，或直接手写。',
        'Cannot read the deliverables catalog (generator has not run or the index is missing) — you can still pick a session or write directly.',
      ),
    }
  }
  if (!isRecord(raw) || !Array.isArray(raw.entries)) {
    return { problem: t('成品目录形状不符（schema/entries 缺失）。', 'Malformed deliverables catalog (missing schema/entries).') }
  }
  const entriesList: readonly unknown[] = raw.entries
  const entry = entriesList.find((value): value is {
    readonly path?: unknown
    readonly slug?: unknown
    readonly result?: unknown
    readonly summary?: unknown
    readonly kickoff?: unknown
  } => isRecord(value) && value.path === ref.ref)
  if (entry === undefined) {
    return { problem: t('成品目录里没有这个成品（可能已归档/移动）。', 'This deliverable is not in the deliverables catalog (it may have been archived or moved).') }
  }
  const entrySlug = typeof entry.slug === 'string' ? entry.slug.trim() : ''
  const labelTrimmed = ref.label?.trim() ?? ''
  const slug = entrySlug !== '' ? entrySlug : (labelTrimmed !== '' ? labelTrimmed : t('成品', 'Deliverable'))
  const result = typeof entry.result === 'string' && entry.result !== '' ? entry.result : undefined
  const summary = typeof entry.summary === 'string' && entry.summary.trim() !== ''
    ? entry.summary.trim()
    : t(`成品 ${slug}`, `Deliverable ${slug}`)
  const clipped = clipExcerpt(summary, 600)
  const role = ref.role !== undefined && ref.role.trim() !== '' ? ref.role.trim() : undefined
  const context: CultivationContext = {
    kind: 'deliverable',
    ref: ref.ref,
    title: slug,
    excerpt: clipped.text,
    ...(result === undefined ? {} : { subtitle: resultLabel(result) }),
    ...(typeof entry.kickoff === 'string' && entry.kickoff !== '' ? { at: entry.kickoff } : {}),
    ...(role === undefined ? {} : { role }),
    ...(clipped.truncated ? { truncated: true } : {}),
  }
  return { context }
}

export async function readContext(
  ctx: Context,
  companyRoot: string,
  ref: CultivationContextRef,
  roleLabel: (role: string) => string = defaultRoleLabel,
  resultLabel: (result: string) => string = result => result,
  t: ContextText = zh => zh,
  callerSessionId?: string,
): Promise<ContextRead> {
  if (ref.kind === 'session') {
    const query = sessionQueryOf(ctx)
    if (query === undefined) {
      return { problem: t('这个界面读不了会话历史（sessionQuery 未挂）。', 'This surface cannot read session history (sessionQuery is not mounted).') }
    }
    try {
      return await readSessionContext(query, ref, roleLabel, t, callerSessionId)
    } catch (error) {
      return { problem: t(`这段背景读不到：${errorMessage(error, t)}。`, `Unable to read this background context: ${errorMessage(error, t)}.`) }
    }
  }
  const kind: string = ref.kind
  if (kind === 'deliverable') {
    try {
      return readDeliverableContext(companyRoot, ref, resultLabel, t)
    } catch (error) {
      return { problem: t(`这段背景读不到：${errorMessage(error, t)}。`, `Unable to read this background context: ${errorMessage(error, t)}.`) }
    }
  }
  return { problem: t('背景格式坏：不支持的 kind。', 'Malformed background context: unsupported kind.') }
}

/** 把 `head :: body` 切开（分隔符两侧留白皆可；无分隔符 = body 空）。 */
