/**
 * Duty consult-only allowlist (S1). The pre-execute guard denies everything
 * except the read/skill/ask surface, with a clear alternative in the reason.
 */
import { isRelativeEscape } from '../../lib/shared/path-sanitize.ts'
import { isAbsolute, relative, sep } from 'node:path'
import { resolvePhysicalPath } from '../run-bundle/paths.ts'

const DUTY_ALLOWED_TOOLS: ReadonlySet<string> = new Set([
  'read',
  'glob',
  'grep',
  'skill',
  'ask_user_question',
])

/** A duty consult has a 120s request budget, so an owner question must leave room to finish. */
export const DUTY_ASK_TIMEOUT_MAX_SECONDS = 60

/** Return a readable denial for a non-allowlisted tool, or undefined when allowed. */
export function dutyToolDenialReason(tool: string): string | undefined {
  if (DUTY_ALLOWED_TOOLS.has(tool)) return undefined
  return `Tool "${tool}" is unavailable in a duty consult. Use shared material with read/glob/grep/skill, `
    + 'or call ask_user_question to leave a decision for the owner; otherwise state in your answer what needs the owner.'
}

/** Duty-specific ask timeout budget; omitted defaults to vendor 120s and is therefore denied. */
export function dutyAskTimeoutDenial(args: unknown): string | undefined {
  if (typeof args !== 'object' || args === null) {
    return askTimeoutReason()
  }
  const timeout = (args as { readonly timeout?: unknown }).timeout
  if (
    typeof timeout !== 'number'
    || !Number.isInteger(timeout)
    || timeout < 1
    || timeout > DUTY_ASK_TIMEOUT_MAX_SECONDS
  ) return askTimeoutReason()
  return undefined
}

/** Draft-tier duty writes may touch only this seat's own draft file under the duty workspace. */
export function dutyDraftWriteProblem(args: unknown, self: string, dutyWorkspace: string): string | undefined {
  // BUG-984：空 dutyWorkspace 必须 fail-closed，绝不回退 process.cwd()。
  if (dutyWorkspace.trim() === '') return draftWriteReason(self)
  if (typeof args !== 'object' || args === null) return draftWriteReason(self)
  const filePath = (args as { readonly file_path?: unknown }).file_path
  if (typeof filePath !== 'string' || filePath.trim() === '') return draftWriteReason(self)
  const workspaceRoot = resolvePhysicalPath(dutyWorkspace, dutyWorkspace)
  let targetPath: string
  try {
    targetPath = resolvePhysicalPath(filePath, workspaceRoot)
  } catch {
    // BUG-1080：软链循环（ELOOP）等物理路径解析失败必须 fail-closed 拒绝写入。
    return draftWriteReason(self)
  }
  const rel = relative(workspaceRoot, targetPath).split(sep).join('/')
  if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) return draftWriteReason(self)
  // BUG-884 / BUG-984：同步词法路径段校验，防止相对路径经符号链接跳回前误过检查。
  const lexParts = filePath.replace(/\\/gu, '/').split('/').filter(Boolean)
  if (lexParts.includes('..')) return draftWriteReason(self)
  const parts = rel.split('/')
  if (
    parts.length !== 5
    || parts[0] !== '.dsh-company'
    || parts[1] !== 'deliverables'
    || parts[3] !== 'drafts'
    || parts[4] !== `${self}.md`
    || parts[2] === ''
    || parts[2] === '.'
    || parts[2] === '..'
  ) return draftWriteReason(self)
  return undefined
}

function draftWriteReason(self: string): string {
  return `Draft duty writes are limited to .dsh-company/deliverables/<slug>/drafts/${self}.md inside the duty workspace.`
}

function askTimeoutReason(): string {
  return `Duty sessions may wait at most ${String(DUTY_ASK_TIMEOUT_MAX_SECONDS)} seconds for the owner `
    + 'within the 120-second consult budget. Call ask_user_question with timeout between 1 and '
    + `${String(DUTY_ASK_TIMEOUT_MAX_SECONDS)} seconds, or state the pending decision in your answer.`
}
