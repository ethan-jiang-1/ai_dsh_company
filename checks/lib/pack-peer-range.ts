import { errorMessage } from '../../tools/lib/core/window-contract.ts'

/** The semver surface used by the pack compatibility range check. */
export interface SemverLike {
  satisfies(version: string, range: string, options?: { includePrerelease?: boolean }): boolean
  subset(range: string, other: string, options?: { includePrerelease?: boolean }): boolean
  minVersion(range: string): { readonly version: string } | null
  lt(left: string, right: string): boolean
}

/**
 * DSH 安装器只读 `engines.dsh`，存在它时完全忽略 DSH peers。因此安装窗口必须与每个
 * DSH peer 的范围双向对齐：不能放行 peer 不接受的下界，也不能放行 peer 不接受的上界
 * （尤其 `<0.4.0` 在 includePrerelease 语义下会包含 0.4.0 prerelease）。
 */
export function findDshPeerRangeProblems(
  peerDependencies: Readonly<Record<string, unknown>> | undefined,
  semver: SemverLike,
  dshRange: string,
): string[] {
  const problems: string[] = []
  let engineMin
  try {
    engineMin = semver.minVersion(dshRange)
  } catch (error: unknown) {
    return [`engines.dsh ${JSON.stringify(dshRange)} 不是合法 semver range：${errorMessage(error)}`]
  }
  if (engineMin === null) return [`engines.dsh ${JSON.stringify(dshRange)} 不是合法 semver range`]
  for (const [name, value] of Object.entries(peerDependencies ?? {})) {
    if (!name.startsWith('@deepseek-ai/dsh-') || typeof value !== 'string') continue
    try {
      if (!semver.subset(value, dshRange, { includePrerelease: true })) {
        problems.push(`${name}@${value} 的 peer 范围不被 engines.dsh ${dshRange} 覆盖`)
        continue
      }
      const peerMin = semver.minVersion(value)
      if (peerMin !== null && semver.lt(engineMin.version, peerMin.version)) {
        problems.push(`${name}@${value} 的下界 ${peerMin.version} 高于 engines.dsh 下界 ${engineMin.version}`)
        continue
      }
      if (!semver.subset(dshRange, value, { includePrerelease: true })) {
        problems.push(`engines.dsh ${dshRange} 放行了 ${name}@${value} 不接受的版本（窗口上界/形状未对齐）`)
      }
    } catch (error: unknown) {
      problems.push(`${name}@${value} 无法与 engines.dsh 比较：${errorMessage(error)}`)
    }
  }
  return problems
}
