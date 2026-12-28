/**
 * 启动策略的 client 读写动作工厂（tabs 与 Wave S3 全局总部共用，零重复）。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  STARTUP_OPTIONS_READ_LIMIT,
  STARTUP_SETTINGS_READ_LIMIT,
  type StartupField,
} from '../../lib/startup/startup-settings.ts'
import { workspaceFileExists, type WorkspaceTextRead } from '../contract/cultivation-data.ts'
import { WORKSPACE_TEXT_PATHS } from '../contract/company-data-plane.ts'
import type { SaveResult, StartupHandlers, StartupHandlersRemote } from '../contract/startup-types.ts'
import { startupFaceFromReads } from './startup-load.ts'
import type { StartupStore } from '../contract/startup-store.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'

export type { StartupHandlers }

/** 构造共享一份 `StartupStore` 的读写动作闭包包。 */
const isAborted = (sig: { readonly aborted: boolean }): boolean => sig.aborted
const COMMAND_TIMEOUT_MS = 20_000

export function createStartupHandlers(deps: {
  readonly remote: StartupHandlersRemote
  readonly leadOf: (sessionId: SessionId) => SessionId
  readonly readWorkspaceText: (path: string, limit: number) => (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly startupStore: StartupStore
}): StartupHandlers {
  const { remote, leadOf, readWorkspaceText, startupStore } = deps
  const readStartupText = readWorkspaceText(WORKSPACE_TEXT_PATHS.startup, STARTUP_SETTINGS_READ_LIMIT)
  const readStartupOptionsText = readWorkspaceText(WORKSPACE_TEXT_PATHS.startupOptions, STARTUP_OPTIONS_READ_LIMIT)

  const loadStartup = async (sessionId: SessionId, signal: AbortSignal): Promise<void> => {
    if (isAborted(signal)) return
    const [settingsRead, optionsRead] = await Promise.all([
      readStartupText(sessionId, signal),
      readStartupOptionsText(sessionId, signal),
    ])
    if (isAborted(signal)) return
    const nextFace = await startupFaceFromReads(
      { settings: settingsRead, options: optionsRead },
      () => workspaceFileExists(remote, leadOf, sessionId, WORKSPACE_TEXT_PATHS.startup, signal),
    )
    if (isAborted(signal)) return
    startupStore.set(nextFace, sessionId)
  }

  const runSettingsCommand = async (sessionId: SessionId, line: string): Promise<SaveResult> => {
    const target = leadOf(sessionId)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { reject(new Error('settings command timed out')) }, COMMAND_TIMEOUT_MS)
      })
      const settled = await Promise.race([remote.commands.execute(target, line, []), timeout])
      if (!settled.ok) return { ok: false, message: settled.error.message }
      const result = settled.value?.result
      if (result === undefined) return { ok: false, message: 'command unavailable' }
      return result.kind === 'success' ? { ok: true } : { ok: false, message: result.text ?? result.kind }
    } catch (cause) {
      return { ok: false, message: errorMessage(cause) }
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  const saveStartup = (sessionId: SessionId, field: StartupField, value: string | null): Promise<SaveResult> => {
    // BUG-1051：拒绝换行与空字节穿透命令边界。
    if (value !== null && /[\r\n\u0000]/.test(value)) {
      return Promise.resolve({ ok: false, message: 'invalid control character in value' })
    }
    // BUG-1240：字面值 "auto" 用双引号与清空哨兵区分（host 解析后保留成真的目录名）。
    // 2026-12-28：会被 host 误读的值（auto / 双引号包住 / 带首尾空白）一律走 JSON 字符串编码。
    const needsQuotes = value !== null && (value === 'auto' || value !== value.trim() || value.startsWith('"') || value.endsWith('"'))
    const encoded = value === null ? 'auto' : needsQuotes ? JSON.stringify(value) : value
    return runSettingsCommand(sessionId, `/company-settings set ${field} ${encoded}`)
  }

  const resetStartup = (sessionId: SessionId): Promise<SaveResult> =>
    runSettingsCommand(sessionId, '/company-settings reset')

  return { loadStartup, saveStartup, resetStartup }
}
