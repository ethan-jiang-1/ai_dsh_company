/**
 * 工作区门投影 + `workspace_doors` 工具（BUG-002；2026-10-28 R4 自 `src/index.ts` 的 apply 拆出）。
 *
 * 同 cwd 的根会话 × preset 聚合；同 preset ≥2 = duplicateWarning。会话增删/运行态变化只更新
 * 进程内事实表，工具按当前 agent 的 cwd 过滤后读纯函数 `doorsFromSessions`。
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { doorsFromSessions } from '../../lib/presence/doors.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { abortable } from '../../lib/shared/abortable.ts'
import { rawSessionHeaderCwd, sessionHeaderAgentPreset } from '../../lib/shared/session-header.ts'
import { defineCompanyHostTool } from '../shared/company-host-tool.ts'

/** 门投影需要的会话事实（api-session/added|removed|status + 冷会话回填 + agent-preset/selected 维护）。 */
interface DoorFact {
  readonly cwd: string
  agentPreset: string | undefined
  running: boolean
}

interface SessionObservationLike {
  readonly projections?: { readonly values?: { readonly agentPreset?: unknown } }
  readonly events?: readonly { readonly type?: unknown; readonly data?: { readonly agentPreset?: unknown } }[]
  readonly [Symbol.dispose]?: () => void
}

interface SessionQueryListLike {
  listSessions?: () => Promise<readonly {
    readonly header?: {
      readonly id?: unknown
      readonly cwd?: unknown
      readonly origin?: unknown
      readonly agentPreset?: unknown
    }
    readonly live?: boolean
  }[]>
  observeSession?: (sessionId: string, options?: { readonly projectionMode?: 'all' | 'none' }) => Promise<SessionObservationLike>
}

interface WorkspaceRegistryArchivedLike {
  readonly archivedSessionIds?: readonly unknown[]
}

function normDoorCwd(raw: unknown): string {
  return typeof raw === 'string' && raw !== '' ? canonicalPath(raw) : ''
}

function projectedPresetOf(
  projections: { readonly values?: object } | undefined,
): string | undefined {
  const values = projections?.values
  const preset: unknown = values !== undefined ? Reflect.get(values, 'agentPreset') : undefined
  return typeof preset === 'string' && preset !== '' ? preset : undefined
}

function sessionCwdOf(agent: { readonly session?: { readonly header?: { readonly cwd?: unknown } } }): unknown {
  return rawSessionHeaderCwd(agent.session)
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

/** 注册门投影监听与 `workspace_doors` 工具。 */
export function registerWorkspaceDoors(ctx: Context): void {
  const doorFacts = new Map<string, DoorFact>()
  const removedIds = new Set<string>()
  interface HydrationBatch {
    readonly controller: AbortController
    readonly waiters: Set<AbortSignal>
    readonly promise: Promise<void>
  }
  let coldHydrated = false
  let activeBatch: HydrationBatch | null = null

  ctx.on('api-session/added', (summary) => {
    if (summary.origin === 'subagent' || summary.origin === 'side') return // 只追根会话（subagent/side 是派生子会话）
    const sid = String(summary.sessionId)
    removedIds.delete(sid)
    doorFacts.set(sid, {
      cwd: normDoorCwd(summary.cwd),
      agentPreset: projectedPresetOf(summary.projections),
      running: summary.running,
    })
  })
  ctx.on('api-session/removed', (sessionId) => {
    const sid = String(sessionId)
    doorFacts.delete(sid)
    removedIds.add(sid)
  })
  ctx.on('api-session/status', (sessionId, running) => {
    const fact = doorFacts.get(String(sessionId))
    if (fact !== undefined) fact.running = running
  })
  ctx.on('session/event', (session, event) => {
    if ((event as { readonly type?: unknown } | undefined)?.type !== 'agent-preset/selected') return
    const sid = (session as { readonly id?: unknown } | undefined)?.id
    const preset = (event as { readonly data?: { readonly agentPreset?: unknown } } | undefined)?.data?.agentPreset
    if (typeof sid !== 'string' || typeof preset !== 'string' || preset === '') return
    const fact = doorFacts.get(sid)
    if (fact !== undefined) fact.agentPreset = preset
  })

  const hydrateColdSessions = async (signal: AbortSignal): Promise<void> => {
    const abortReasonOf = (sig: AbortSignal): Error => (
      sig.reason instanceof Error ? sig.reason : new Error('workspace_doors aborted')
    )
    const throwIfAborted = (sig: AbortSignal): void => {
      if (sig.aborted) throw abortReasonOf(sig)
    }
    throwIfAborted(signal)
    if (coldHydrated) return

    let batch = activeBatch
    if (batch === null || batch.controller.signal.aborted) {
      const getService = (ctx as { get?: (name: string) => unknown }).get
      const query = typeof getService === 'function' ? getService.call(ctx, 'sessionQuery') as SessionQueryListLike | undefined : undefined
      const listSessions = query?.listSessions
      if (typeof listSessions !== 'function') return

      const controller = new AbortController()
      const waiters = new Set<AbortSignal>()
      const batchSignal = controller.signal
      const created: HydrationBatch = {
        controller,
        waiters,
        promise: (async () => {
          try {
            const records = await abortable(listSessions.call(query), batchSignal, 'workspace_doors listSessions')
            for (const record of records) {
              throwIfAborted(batchSignal)
              const header = record.header
              if (header?.origin === 'subagent' || header?.origin === 'side') continue
              const sid = typeof header?.id === 'string' ? header.id : ''
              if (sid === '' || removedIds.has(sid) || doorFacts.has(sid)) continue
              const cwd = normDoorCwd(rawSessionHeaderCwd(record))
              if (cwd === '') continue
              let preset: string | undefined = sessionHeaderAgentPreset(record)
              if (typeof query?.observeSession === 'function') {
                let observation: SessionObservationLike | undefined
                try {
                  const obsPromise = query.observeSession(sid, { projectionMode: 'all' })
                  obsPromise.then((late) => {
                    if (batchSignal.aborted) late[Symbol.dispose]?.()
                  }, () => undefined)
                  observation = await abortable(obsPromise, batchSignal, 'workspace_doors observeSession')
                  const projected = observation.projections?.values?.agentPreset
                  if (typeof projected === 'string') {
                    preset = projected !== '' ? projected : undefined
                  } else if (isUnknownArray(observation.events)) {
                    for (let idx = observation.events.length - 1; idx >= 0; idx -= 1) {
                      const ev = observation.events[idx] as {
                        readonly type?: unknown
                        readonly data?: { readonly agentPreset?: unknown }
                      } | null | undefined
                      if (ev?.type === 'agent-preset/selected' && typeof ev.data?.agentPreset === 'string') {
                        preset = ev.data.agentPreset !== '' ? ev.data.agentPreset : undefined
                        break
                      }
                    }
                  }
                } catch (error) {
                  if (batchSignal.aborted) throw error
                  /* intentional-fallback: 单会话观察失败时退回 header.agentPreset */
                } finally {
                  observation?.[Symbol.dispose]?.()
                }
              }
              throwIfAborted(batchSignal)
              // BUG-1022：await observeSession 期间会话可能被删除或转为实时态，丢弃过期冷水合结果。
              if (removedIds.has(sid) || doorFacts.has(sid)) continue
              doorFacts.set(sid, {
                cwd,
                agentPreset: preset,
                running: false,
              })
            }
            if (!batchSignal.aborted) coldHydrated = true
          } catch (error) {
            if (batchSignal.aborted) throw error
            /* intentional-fallback: sessionQuery 读失败保留现有实时门事实并在下次重试，不阻断工具 */
          } finally {
            if (activeBatch?.controller === controller) activeBatch = null
          }
        })(),
      }
      activeBatch = created
      batch = created
    }

    batch.waiters.add(signal)
    const onCallerAbort = (): void => {
      batch.waiters.delete(signal)
      if (batch.waiters.size === 0 && !batch.controller.signal.aborted) {
        if (activeBatch === batch) activeBatch = null
        batch.controller.abort(abortReasonOf(signal))
      }
    }
    signal.addEventListener('abort', onCallerAbort, { once: true })
    try {
      await abortable(batch.promise, signal, 'workspace_doors cold hydration')
      throwIfAborted(signal)
    } finally {
      signal.removeEventListener('abort', onCallerAbort)
      batch.waiters.delete(signal)
    }
  }

  ctx.tools.register(defineCompanyHostTool(ctx, { tier: 'eng-and-ceo', mutating: false }, defineTool({
    name: 'workspace_doors',
    description: 'Show which role presets currently have root sessions (doors) open on this workspace. '
      + 'A duplicate warning means two or more sessions share the same preset — for example two CEO doors '
      + '(the default preset is ceo; forgetting to select your role creates a second CEO). '
      + 'Use this before closing a motion or presenting final.md to detect silent supersession.',
    parameters: {},
    timeoutMs: 30_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          hasDuplicate: { type: 'boolean', required: true },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                preset: { type: 'string' },
                sessionCount: { type: 'number', required: true },
                duplicateWarning: { type: 'boolean', required: true },
              },
            },
          },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(_args, exec) {
      if (exec.agent === undefined) {
        return { hasDuplicate: false, rows: [] }
      }
      const callSignal = (Reflect.get(exec, 'signal') as AbortSignal | undefined) ?? new AbortController().signal
      await hydrateColdSessions(callSignal)
      const getService = (ctx as { get?: (name: string) => unknown }).get
      const registry = typeof getService === 'function'
        ? getService.call(ctx, 'workspaceRegistry') as WorkspaceRegistryArchivedLike | undefined
        : undefined
      const archived = new Set<string>(
        Array.isArray(registry?.archivedSessionIds)
          ? registry.archivedSessionIds.filter((id): id is string => typeof id === 'string' && id !== '')
          : [],
      )
      // 用当前 agent 的规范化 cwd 过滤门投影（macOS symlink 别名同源匹配，BUG-462），并排除已归档会话（BUG-475）
      const cwd = normDoorCwd(sessionCwdOf(exec.agent))
      const facts = [...doorFacts.entries()]
        .filter(([sessionId, fact]) => fact.cwd === cwd && !archived.has(sessionId))
        .map(([sessionId, fact]) => ({ sessionId, cwd: fact.cwd, agentPreset: fact.agentPreset, running: fact.running }))
      const model = doorsFromSessions(facts)
      return {
        hasDuplicate: model.hasDuplicate,
        rows: model.rows.map(row => ({
          // 未设置 = 省略该键（null 也行；schema 不要求必填），不给展示串充当数据（BUG-369）。
          ...(row.preset === null ? {} : { preset: row.preset }),
          sessionCount: row.sessionCount,
          duplicateWarning: row.duplicateWarning,
        })),
      }
    },
  })))
}
