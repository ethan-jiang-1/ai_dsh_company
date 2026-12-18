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

/** Return a readable denial for a non-allowlisted tool, or undefined when allowed. */
export function dutyToolDenialReason(tool: string): string | undefined {
  if (DUTY_ALLOWED_TOOLS.has(tool)) return undefined
  return `Tool "${tool}" is unavailable in a duty consult. Use shared material with read/glob/grep/skill, `
    + 'or call ask_user_question to leave a decision for the owner; otherwise state in your answer what needs the owner.'
}
