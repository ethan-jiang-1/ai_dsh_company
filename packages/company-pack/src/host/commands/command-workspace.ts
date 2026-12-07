/**
 * 只读命令的 workspace 解析（2026-11-10 BUG-060）。
 *
 * `/req`、`/prd` 是**只读**操作员命令；它们不需要 writer lease，也不该被启动时的 `dataBlocked`
 * 永久挡住。启动时没有 workspace、后来在侧栏选了 workspace 的会话，命令应能用**会话 cwd**
 * 找到 `.dsh-company/deliverables`。写命令（`/deliverables`、`/cultivation`）仍走停写守卫。
 *
 * 只读：不校验 cwd 是否为 bundle 根；路径解析失败由命令自己的 `resolveDeliverablePath`
 * 给出可操作错误，不在这里猜。
 */
import { isDangerousRoot } from '../workspace/dangerous-roots.ts'

export interface CommandAgent {
  readonly session?: {
    readonly header?: {
      readonly cwd?: string
    }
  }
}

/** 当前命令会话的安全 cwd 优先；无会话 cwd 或落点危险时退回启动 workspace；都没有返回空串（BUG-465）。 */
export function commandWorkspace(workspace: string, agent: CommandAgent | undefined): string {
  const cwd = agent?.session?.header?.cwd
  if (typeof cwd === 'string' && cwd !== '' && !isDangerousRoot(cwd)) return cwd
  return workspace
}

/** 解析命令行中可消费的 workspace；缺失或启动未选时统一返回错误回执。 */
export function resolveCommandWorkspaceOrError(
  options: {
    readonly workspace: string
    readonly dataBlocked: boolean
    readonly pausedText: string
    readonly missingText: string
  },
  agent: CommandAgent | undefined,
): { readonly ok: true; readonly workspace: string } | { readonly ok: false; readonly error: { readonly kind: 'error'; readonly text: string } } {
  const workspace = commandWorkspace(options.workspace, agent)
  if (workspace === '') {
    return {
      ok: false,
      error: {
        kind: 'error',
        text: options.dataBlocked ? options.pausedText : options.missingText,
      },
    }
  }
  return { ok: true, workspace }
}
