import { mergeConfig, defineConfig, type Plugin } from 'vitest/config'
import rootConfig from '../../../../vitest.config.ts'

interface MutantRule {
  readonly fileSuffix: string
  readonly target: string
  readonly replacement: string
}

const MUTANTS: Readonly<Record<string, MutantRule>> = {
  M1: {
    fileSuffix: 'packages/company-pack/src/host/delegation/tool-diet.ts',
    target: 'if (deny.length === 0) return',
    replacement: 'if (deny.length >= 0) return',
  },
  M2: {
    fileSuffix: 'packages/company-pack/src/host/fs/workspace-fence.ts',
    target: "if (verdict.kind === 'deny') {",
    replacement: "if (verdict.kind === 'deny' && false) {",
  },
  M3: {
    fileSuffix: 'packages/company-pack/src/host/commands/prd-gate.ts',
    target: 'else if (!isCustomLayeredProductType(typeResolution.rules)) {',
    replacement: 'else if (!isCustomLayeredProductType(typeResolution.rules) && reqDocs.length > 0) {',
  },
  M4: {
    fileSuffix: 'packages/company-pack/src/host/delegation/compliance-guards.ts',
    target: "const GENERIC_SPAWN_TOOLS: ReadonlySet<string> = new Set(['subagent', 'subagent_fork', 'subagent_research'])",
    replacement: "const GENERIC_SPAWN_TOOLS: ReadonlySet<string> = new Set(['subagent', 'subagent_fork'])",
  },
  M5: {
    fileSuffix: 'packages/company-pack/src/host/delegation/compliance-guards.ts',
    target: `  for (const key of WRITE_PATH_KEYS) {
    const value = record[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed !== '' && !paths.includes(trimmed)) paths.push(trimmed)
  }`,
    replacement: `  for (const key of ['path', 'file_path', 'filePath'] as const) {
    const value = record[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed !== '') return [trimmed]
  }`,
  },
  M6: {
    fileSuffix: 'packages/company-pack/src/lib/delegation/retry-policy.ts',
    target: "if (!idempotent) return { retry: false, reason: 'non-idempotent' }",
    replacement: "if (!idempotent && false) return { retry: false, reason: 'non-idempotent' }",
  },
  M7: {
    fileSuffix: 'packages/company-pack/src/client/contract/cultivation-data.ts',
    target: `  const archived = files.listArchivedRecords === undefined
    ? undefined
    : await files.listArchivedRecords(sessionId, signal)`,
    replacement: `  const archived = false
    ? await files.listArchivedRecords?.(sessionId, signal)
    : undefined`,
  },
  M8: {
    fileSuffix: 'packages/company-pack/src/host/commands/prd-gate.ts',
    target: 'const redacted = redactHostPaths(detail)',
    replacement: 'const redacted = detail',
  },
  M9: {
    fileSuffix: 'packages/company-pack/src/client/ux/register-s1-ux.ts',
    target: 'leadOf(sessionId),',
    replacement: 'sessionId,',
  },
  M9b: {
    fileSuffix: 'packages/company-pack/src/client/ux/register-s1-ux.ts',
    target: 'leadOf(sessionId),',
    replacement: 'sessionId,',
  },
}

function inMemoryMutantPlugin(): Plugin {
  const mutantId = process.env.EXP4_MUTANT_ID ?? ''
  const rule = MUTANTS[mutantId]
  let applied = false
  return {
    name: 'exp4-inmemory-resrem-mutant',
    enforce: 'pre',
    transform(code, id) {
      if (rule === undefined) return null
      const cleanId = id.split('?')[0]?.replaceAll('\\', '/') ?? ''
      if (!cleanId.endsWith(rule.fileSuffix)) return null
      if (!code.includes(rule.target)) {
        throw new Error(`[EXP4-MUTANT-TARGET-NOT-FOUND:${mutantId}] ${cleanId}`)
      }
      if (!applied) {
        applied = true
        console.error(`[EXP4-MUTANT-APPLIED:${mutantId}] ${cleanId}`)
      }
      return {
        code: code.replaceAll(rule.target, rule.replacement),
        map: null,
      }
    },
  }
}

export default mergeConfig(
  rootConfig,
  defineConfig({
    plugins: [inMemoryMutantPlugin()],
  }),
)
