// 运行时数据清扫的**纯判据**（2026-10-23 P7；2026-12-03 升级分层 TTL 与未登记审计，撤销 README 豁免）。IO 留给 tools/repo/prune-runtime.ts。
//
// 口径：默认 >7 天会话/输出与 >1 天临时/日志且**无 tracked markdown 引用**、**非 tracked** 才删。
// 2026-10-23 实证：删 runtime 证据目录不查引用会直接打红 `md-links` 门禁，因此引用检查是前置硬条件。

export interface PrunableCandidate {
  path: string
  mtimeMs: number
  referenced?: boolean
  tracked?: boolean
  days?: number
  tier?: string
}

export interface PruneSelection {
  drop: { path: string; tier?: string }[]
  keep: { path: string; reason: string }[]
}

/**
 * 从候选里挑出可删的运行时条目。
 */
export function selectPrunable(
  entries: readonly PrunableCandidate[] | undefined,
  { now, days }: { now: number; days: number },
): PruneSelection {
  const drop: { path: string; tier?: string }[] = []
  const keep: { path: string; reason: string }[] = []
  for (const entry of entries ?? []) {
    if (entry.tracked === true) { keep.push({ path: entry.path, reason: 'tracked' }); continue }
    if (entry.referenced === true) { keep.push({ path: entry.path, reason: 'referenced' }); continue }
    const effectiveDays = entry.days ?? days
    const cutoff = now - effectiveDays * 86_400_000
    if (effectiveDays > 0 && !(entry.mtimeMs < cutoff)) { keep.push({ path: entry.path, reason: 'fresh' }); continue }
    drop.push(entry.tier === undefined ? { path: entry.path } : { path: entry.path, tier: entry.tier })
  }
  return { drop, keep }
}

/**
 * 找出 `runtime/` 顶层未登记在封闭槽位表的异常目录/文件。
 */
export function findUnregisteredRuntimeEntries(
  topEntries: readonly string[] | undefined,
  allowedTopDirs: readonly string[] | undefined,
): string[] {
  const allowed = new Set(allowedTopDirs ?? [])
  return (topEntries ?? [])
    .filter(name => !allowed.has(name))
    .sort()
}

/** BUG-1143：未登记顶层项里的显式保护名单（备份 / 部署与凭据）：任何文档措辞变化都不得自动删。 */
export const PROTECTED_UNREGISTERED_RUNTIME: ReadonlySet<string> = new Set(['backups', 'deploy', 'credentials', 'secrets'])

/** BUG-1143：未登记顶层项的最小年龄门槛（天）；未到门槛不删。 */
export const UNREGISTERED_RUNTIME_MIN_DAYS = 30

export function isProtectedUnregisteredRuntimeEntry(name: string): boolean {
  return PROTECTED_UNREGISTERED_RUNTIME.has(name)
}

/**
 * BUG-1143：真实路径引用匹配——relPath 必须作为完整路径 token 出现（前后是边界字符），不再做任意子串命中
 * （`runtime/backups-old` 不该保护 `runtime/backups`，文档措辞变化也不该决定生死）。
 */
export function markdownReferencesPath(mdText: string, relPath: string): boolean {
  if (relPath === '') return false
  const escaped = relPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // 只做**后边界**：relPath 之后不能紧跟路径字符（否则是更长路径的前缀，如 runtime/backups-old 不是 runtime/backups）。
  // 前边界不限（`./runtime/x`、(runtime/x)、中文标点/加粗星号/句末句号前的引用都算）——宁可多留，不可漏留。
  return new RegExp(`${escaped}(?![A-Za-z0-9_-])`).test(mdText)
}
