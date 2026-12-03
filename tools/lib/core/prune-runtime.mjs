// 运行时数据清扫的**纯判据**（2026-10-23 P7；2026-12-03 升级分层 TTL 与未登记审计，撤销 README 豁免）。IO 留给 tools/repo/prune-runtime.mjs。
//
// 口径：默认 >7 天会话/输出与 >1 天临时/日志且**无 tracked markdown 引用**、**非 tracked** 才删。
// 2026-10-23 实证：删 runtime 证据目录不查引用会直接打红 `md-links` 门禁，因此引用检查是前置硬条件。

/**
 * 从候选里挑出可删的运行时条目。
 * @param {ReadonlyArray<{ path: string, mtimeMs: number, referenced?: boolean, tracked?: boolean, days?: number, tier?: string }>} entries
 * @param {{ now: number, days: number }} options
 * @returns {{ drop: Array<{ path: string, tier?: string }>, keep: Array<{ path: string, reason: string }> }}
 */
export function selectPrunable(entries, { now, days }) {
  const drop = []
  const keep = []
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
 * @param {readonly string[]} topEntries
 * @param {readonly string[]} allowedTopDirs
 * @returns {string[]}
 */
export function findUnregisteredRuntimeEntries(topEntries, allowedTopDirs) {
  const allowed = new Set(allowedTopDirs ?? [])
  return (topEntries ?? [])
    .filter(name => !allowed.has(name))
    .sort()
}
