/**
 * Duty consult-only allowlist (S1). The pre-execute guard denies everything
 * except the read/skill/ask surface, with a clear alternative in the reason.
 */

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

function askTimeoutReason(): string {
  return `Duty sessions may wait at most ${String(DUTY_ASK_TIMEOUT_MAX_SECONDS)} seconds for the owner `
    + 'within the 120-second consult budget. Call ask_user_question with timeout between 1 and '
    + `${String(DUTY_ASK_TIMEOUT_MAX_SECONDS)} seconds, or state the pending decision in your answer.`
}
