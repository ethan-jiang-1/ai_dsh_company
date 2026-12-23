// 公司页签 / 公司视图共用的数据面工厂（2026-10-20 审计：client/index.ts 两处重复构造同一组闭包）。
//
// 接口只暴露四个闭包；session/remote 的命名空间细节留在实现里。两个注入块拿同一个工厂，
// 避免「页签看到的 follow 流」与「公司视图看到的 follow 流」各接一次、各自漂。
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createCompanySessionAdapters } from './company-session-adapters.ts'
import {
  makeCultivationActions,
  type CultivationActionsFactory,
  type CultivationLanguage,
} from './cultivation-actions.ts'
import type { FollowLike } from './cultivation-context-data.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { makeCultivationFiles, makeWorkspaceTextReader, type CultivationFiles } from './cultivation-data.ts'

type CompanyRemote = Parameters<typeof makeCultivationFiles>[0]
type SessionRemote = Parameters<typeof createCompanySessionAdapters>[1]
type CommandRemote = Parameters<typeof makeCultivationActions>[0]

/** 数据面只要求这两个服务 + 三个 remote 命名空间。 */
export interface CompanyDataPlaneContext {
  readonly sessions: ClientContext['sessions']
  readonly remote: CompanyRemote & {
    readonly session: SessionRemote
    readonly commands: CommandRemote
  }
}

/** 两个静态页签的数据面路径（唯一家；面板只读这两份，不自己扫盘——BUG-025 的连线判据）。 */
export const WORKSPACE_TEXT_PATHS = {
  ledger: RUN_BUNDLE_PATHS.ledger,
  catalog: RUN_BUNDLE_PATHS.catalog,
  company: RUN_BUNDLE_PATHS.company,
  policyLines: RUN_BUNDLE_PATHS.policyLines,
  startup: RUN_BUNDLE_PATHS.startup,
  startupOptions: RUN_BUNDLE_PATHS.startupOptions,
} as const

/** 数据面输出（页签与公司视图共用同一实现）。 */
export interface CompanyDataPlane {
  readonly leadOf: ReturnType<typeof createCompanySessionAdapters>['leadOf']
  readonly follow: ReturnType<typeof createCompanySessionAdapters>['follow']
  readonly cultivationFiles: CultivationFiles
  readonly cultivationActions: CultivationActionsFactory
  /** raw session follow（背景预览只取第一帧；不是 Lead 归并的 `follow`）。 */
  readonly rawFollow: FollowLike
  /** 读工作区文本（失败 null）；`(path, limit) => (sessionId, signal) => text`。 */
  readonly readWorkspaceText: ReturnType<typeof makeWorkspaceTextReader>
}

/**
 * 培养人侧动作的命令面（BUG-691）：命令必须发往所属 Lead 根会话——子代理会话上的
 * `remote.commands.execute` 会被 `session/subagent-ownership` 拒。
 * @param commands - 命令远端。
 * @param leadOf - 会话 → 所属 Lead 根会话。
 * @param sessionId - 触发源会话（子代理或根）。
 * @param options - 语言。
 */
export function cultivationActionsFor(
  commands: Parameters<typeof makeCultivationActions>[0],
  leadOf: (sessionId: SessionId) => SessionId,
  sessionId: SessionId,
  options: { readonly language?: () => CultivationLanguage } = {},
): ReturnType<typeof makeCultivationActions> {
  return makeCultivationActions(commands, leadOf(sessionId), { language: options.language })
}

/**
 * 从已注入的 client context 造公司数据面。
 * @param scoped - 已注入 sessions / remote.session / remote.commands 的 scoped context。
 * @returns 四个闭包（Lead 寻址、follow 流、培养文件、人侧动作工厂）。
 */
export function createCompanyDataPlane(
  scoped: CompanyDataPlaneContext,
  options: { readonly language?: () => CultivationLanguage } = {},
): CompanyDataPlane {
  const { leadOf, follow } = createCompanySessionAdapters(scoped.sessions, scoped.remote.session)
  return {
    leadOf,
    follow,
    cultivationFiles: makeCultivationFiles(scoped.remote, leadOf),
    // BUG-691：子代理会话上的 remote.commands.execute 会被 session/subagent-ownership 拒绝；
    // 命令必须发往所属 Lead 根会话（角色仍由 defaultRole/触发源决定）。
    cultivationActions: sessionId => cultivationActionsFor(scoped.remote.commands, leadOf, sessionId, options),
    rawFollow: (request, signal) => scoped.remote.session.follow({
      address: request.address,
      maxMessages: request.maxMessages,
      turnWindow: request.turnWindow,
      ...(request.assistantStream === true ? { assistantStream: true as const } : {}),
    }, signal),
    readWorkspaceText: makeWorkspaceTextReader(scoped.remote, leadOf),
  }
}
