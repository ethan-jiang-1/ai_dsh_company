/**
 * startup settings 的项目 workspace 解析（2026-11-13，BUG-120；2026-12-14 收家到会话公司盘根）。
 *
 * 会话 cwd 必须解析到**可信公司盘根**（启动盘 / bundle 盘根 / 已初始化次盘），子目录锚回盘根；
 * 盘外、危险落点、未初始化目录返回空串（只装只读 section，不写派生文件）。
 * 不再「cwd 不安全就回退 boot」：盘外会话把设置写回启动盘同样是错盘（BUG-685）。
 */
import { startupWorkspace, type StartupAgentLike } from '../../lib/startup/startup-settings.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'

export function resolveStartupWorkspace(bootWorkspace: string, agent: StartupAgentLike | undefined): string {
  const candidate = startupWorkspace(bootWorkspace, agent)
  const resolution = resolveCompanySessionRoot({
    ...(candidate === '' ? {} : { cwd: candidate }),
    ...(bootWorkspace === '' ? {} : { bootWorkspace }),
  })
  return resolution.root ?? ''
}
