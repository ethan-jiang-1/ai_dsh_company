/**
 * Zero-disk-write in-memory hotspot mutant definitions consumed by `vitest.config.ts`
 * when `HOTSPOT_MUTANT_ID` is set; `generative.e2e.ts` runs them by default (`shouldRunHotspotMutants`).
 * 负例留证 2026-12-24（BUG-1177）：`shouldRunHotspotMutants({})` 若改为 false →
 *   BUG-1177 守卫用例立即红；恢复默认 true → 绿。
 */
/** BUG-1177：默认开启热点变异；只有显式 `MUTATION_FULL=0` 或 `MUTATION_SKIP_HOTSPOT=1` 才跳过。 */
export function shouldRunHotspotMutants(
  env: Readonly<{ MUTATION_FULL?: string | undefined; MUTATION_SKIP_HOTSPOT?: string | undefined }> = process.env,
): boolean {
  return env.MUTATION_FULL !== '0' && env.MUTATION_SKIP_HOTSPOT !== '1'
}

export interface HotspotMutantSpec {
  readonly id: string
  readonly description: string
  readonly fileSuffix: string
  readonly target: string
  readonly replacement: string
  readonly targetSpecs: readonly string[]
}

export const HOTSPOT_MUTANTS: readonly HotspotMutantSpec[] = [
  {
    id: 'M1',
    description: 'tool-diet.ts: skip tools.restrict({ deny }) (RES-REM)',
    fileSuffix: 'packages/company-pack/src/host/delegation/tool-diet.ts',
    target: 'if (canRestrict && deny.length > 0 && tools.restrict !== undefined)',
    replacement: 'if (false && canRestrict && deny.length > 0 && tools.restrict !== undefined)',
    targetSpecs: ['tests/host/delegation/compliance-guards.spec.ts'],
  },
  {
    id: 'M2',
    description: 'workspace-fence.ts: disable verdict.kind === deny enforcement',
    fileSuffix: 'packages/company-pack/src/host/fs/workspace-fence.ts',
    target: "if (verdict.kind === 'deny') {",
    replacement: "if (verdict.kind === 'deny' && false) {",
    targetSpecs: ['tests/host/fs/workspace-fence.spec.ts'],
  },
  {
    id: 'M3',
    description: 'prd-gate.ts: restore BUG-702 skip when reqDocs.length === 0',
    fileSuffix: 'packages/company-pack/src/host/commands/prd-gate.ts',
    target: 'else if (!isCustomLayeredProductType(typeResolution.rules)) {',
    replacement: 'else if (!isCustomLayeredProductType(typeResolution.rules) && reqDocs.length > 0) {',
    targetSpecs: ['tests/host/commands/prd-gate.spec.ts'],
  },
  {
    id: 'M4',
    description: 'compliance-guards.ts: restore BUG-700 drop subagent_research from GENERIC_SPAWN_TOOLS',
    fileSuffix: 'packages/company-pack/src/host/delegation/compliance-guards.ts',
    target: "const GENERIC_SPAWN_TOOLS: ReadonlySet<string> = new Set(['subagent', 'subagent_fork', 'subagent_research'])",
    replacement: "const GENERIC_SPAWN_TOOLS: ReadonlySet<string> = new Set(['subagent', 'subagent_fork'])",
    targetSpecs: ['tests/host/delegation/compliance-guards.spec.ts'],
  },
  {
    id: 'M5',
    description: 'compliance-guards.ts: restore BUG-688 single-key path shadowing file_path',
    fileSuffix: 'packages/company-pack/src/host/delegation/compliance-guards.ts',
    target: [
      '  for (const key of WRITE_PATH_KEYS) {',
      '    const value = record[key]',
      "    if (typeof value !== 'string') continue",
      '    const trimmed = value.trim()',
      "    if (trimmed !== '' && !paths.includes(trimmed)) paths.push(trimmed)",
      '  }',
    ].join('\n'),
    replacement: [
      "  for (const key of ['path', 'file_path', 'filePath'] as const) {",
      '    const value = record[key]',
      "    if (typeof value !== 'string') continue",
      '    const trimmed = value.trim()',
      "    if (trimmed !== '') return [trimmed]",
      '  }',
    ].join('\n'),
    targetSpecs: [
      'tests/host/delegation/compliance-guards.spec.ts',
      'tests/host/contract/authority-write-pipeline.spec.ts',
    ],
  },
  {
    id: 'M6',
    description: 'retry-policy.ts: ignore !idempotent guard on subagent retry (RES-REM)',
    fileSuffix: 'packages/company-pack/src/lib/delegation/retry-policy.ts',
    target: "if (!idempotent) return { retry: false, reason: 'non-idempotent' }",
    replacement: "if (!idempotent && false) return { retry: false, reason: 'non-idempotent' }",
    targetSpecs: ['tests/host/delegation/subagent-retry.spec.ts'],
  },
  {
    id: 'M7',
    description: 'cultivation-data.ts: restore BUG-711 drop records-archive/ client merge',
    fileSuffix: 'packages/company-pack/src/client/contract/cultivation-data.ts',
    target: [
      '  const archived = files.listArchivedRecords === undefined',
      '    ? undefined',
      '    : await files.listArchivedRecords(sessionId, signal)',
    ].join('\n'),
    replacement: [
      '  const archived = false',
      '    ? await files.listArchivedRecords?.(sessionId, signal)',
      '    : undefined',
    ].join('\n'),
    targetSpecs: ['tests/client/cultivation/cultivation-data.spec.ts'],
  },
  {
    id: 'M8',
    description: 'prd-gate.ts: restore BUG-714 drop sanitizeHostPath in denyShape',
    fileSuffix: 'packages/company-pack/src/host/commands/prd-gate.ts',
    target: 'const redacted = sanitizeHostPath(detail)',
    replacement: 'const redacted = detail',
    targetSpecs: ['tests/host/commands/prd-gate.spec.ts'],
  },
  {
    id: 'M9b',
    description: 'register-s1-ux.ts: restore BUG-691 vs inline-coaching-overlay.spec.ts + register-s1-ux.spec.ts',
    fileSuffix: 'packages/company-pack/src/client/ux/register-s1-ux.ts',
    target: 'leadOf(sessionId),',
    replacement: 'sessionId,',
    targetSpecs: [
      'tests/client/ux/register-s1-ux.spec.ts',
      'tests/client/ux/inline-coaching-overlay.spec.ts',
    ],
  },
]

const MUTANT_BY_ID: ReadonlyMap<string, HotspotMutantSpec> = new Map(
  HOTSPOT_MUTANTS.map(spec => [spec.id, spec]),
)

/** Apply an in-memory source transform for `HOTSPOT_MUTANT_ID` during Vite module loading. */
export function applyHotspotMutantTransform(
  mutantId: string | undefined,
  code: string,
  moduleId: string,
  onApplied: (cleanId: string) => void,
): { readonly code: string; readonly map: null } | null {
  if (mutantId === undefined || mutantId === '') return null
  const rule = MUTANT_BY_ID.get(mutantId)
  if (rule === undefined) return null
  const cleanId = (moduleId.split('?')[0] ?? '').replaceAll('\\', '/')
  if (!cleanId.endsWith(rule.fileSuffix)) return null
  if (!code.includes(rule.target)) {
    throw new Error(`[HOTSPOT-MUTANT-TARGET-NOT-FOUND:${mutantId}] ${cleanId}`)
  }
  onApplied(cleanId)
  return {
    code: code.replaceAll(rule.target, rule.replacement),
    map: null,
  }
}
