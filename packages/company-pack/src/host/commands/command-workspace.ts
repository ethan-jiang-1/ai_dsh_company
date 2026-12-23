/**
 * 只读/写命令的 workspace 解析（2026-11-10 BUG-060；2026-12-14 收家到会话公司盘根）。
 *
 * `/req`、`/prd` 是**只读**操作员命令；它们不需要 writer lease，也不该被启动时的 `dataBlocked`
 * 永久挡住。写命令（`/deliverables`、`/company-settings`）仍走停写守卫。
 *
 * 2026-12-14（BUG-685）：不再信任裸 `session.header.cwd`——子目录会话必须锚回**所属公司盘根**
 * （启动盘 / bundle 盘根 / 已初始化次盘），否则：
 * - 根盘 `bundle.json` 为 v99/corrupt 时，子目录会绕过停写闸门并在子目录造第二份 `.dsh-company`；
 * - 健康盘子的子目录会把 `/req check` 等只读命令锚错目录；
 * - 盘外普通项目会被当成可写公司盘（`targetWorkspaceWriteBlockReason` 对 missing 返回 null）。
 * 盘外会话返回空串，由调用方给可操作错误；只有无会话 cwd 时才回退启动 workspace。
 */
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { sessionHeaderCwd } from '../../lib/shared/session-header.ts'

export interface CommandAgent {
  readonly session?: {
    readonly header?: {
      readonly cwd?: string
    }
  }
}

/**
 * 当前命令会话的可信公司盘根优先；无会话 cwd 时退回启动 workspace；
 * 盘外/危险落点返回空串（BUG-465 / BUG-685）。
 */
export function commandWorkspace(workspace: string, agent: CommandAgent | undefined): string {
  const cwd = sessionHeaderCwd(agent?.session)
  if (cwd !== undefined) {
    return resolveCompanySessionRoot({ cwd, bootWorkspace: workspace }).root ?? ''
  }
  return resolveCompanySessionRoot({ bootWorkspace: workspace }).root ?? ''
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
