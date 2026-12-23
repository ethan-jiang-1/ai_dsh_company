/**
 * Single seam for reading immutable session header fields (`cwd` and `agentPreset`).
 *
 * Host callers that need live mutable state must still prefer `ctx.workingDirectory` or
 * `composedPresetOf(agent.ctx)` first and only fall back to these immutable bootstrap fields.
 */
export interface SessionHeaderLike {
  readonly cwd?: unknown
  readonly agentPreset?: unknown
}

export interface SessionHeaderCarrier {
  readonly header?: SessionHeaderLike | undefined
}

/**
 * Read the raw `session.header.cwd` string without trimming (preserves callers that compare
 * `cwd !== ''` or trim downstream). Returns `undefined` when absent or not a string.
 */
export function rawSessionHeaderCwd(session: SessionHeaderCarrier | undefined): string | undefined {
  const cwd = session?.header?.cwd
  return typeof cwd === 'string' ? cwd : undefined
}

/**
 * Read the non-empty `session.header.cwd` string (returns `undefined` when missing, non-string,
 * or whitespace-only).
 */
export function sessionHeaderCwd(session: SessionHeaderCarrier | undefined): string | undefined {
  const cwd = rawSessionHeaderCwd(session)
  return cwd !== undefined && cwd.trim() !== '' ? cwd : undefined
}

/**
 * Read the non-empty `session.header.agentPreset` string (returns `undefined` when missing,
 * non-string, or empty).
 */
export function sessionHeaderAgentPreset(session: SessionHeaderCarrier | undefined): string | undefined {
  const preset = session?.header?.agentPreset
  return typeof preset === 'string' && preset !== '' ? preset : undefined
}
