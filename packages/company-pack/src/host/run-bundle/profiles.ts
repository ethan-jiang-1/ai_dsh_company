/**
 * profile 体检（2026-10-27 G7；2026-10-28 M3 起方法层公司级共享）：列出同 home 装了本包的 profile。
 *
 * 一个公司 = 一个 web profile 仍是建议；用户可以在同 home 再装。方法层/记录/公司盘都是公司级共享，
 * 多 profile 不再造成方法分叉，只会分叉会话与偏好。这里只读 `profiles/<profile>/package.json` 的
 * `dsh.profile.bundles`，供 host 启动点名——不改变任何 profile。
 */
import { listDirectoryEntries, pathExists, readHostTextStrict } from '../fs/safe-file.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { join } from 'node:path'

/** 列出装了本包的 profile（按名字排序；坏 package.json 跳过）。 */
export function profilesWithCompanyPack(profilesDir: string, packName = 'dsh-company-pack'): string[] {
  if (!pathExists(profilesDir)) return []
  const found: string[] = []
  for (const entry of listDirectoryEntries(profilesDir)) {
    if (!entry.isDirectory()) continue
    try {
      const raw: unknown = JSON.parse(readHostTextStrict(join(profilesDir, entry.name, 'package.json')))
      const dsh = isRecord(raw) && isRecord(raw.dsh) ? raw.dsh : undefined
      const profile = dsh !== undefined && isRecord(dsh.profile) ? dsh.profile : undefined
      const bundles = profile?.bundles
      if (Array.isArray(bundles) && bundles.includes(packName)) found.push(entry.name)
    } catch (error: unknown) {
      // intentional-fallback: malformed sibling profile package.json is skipped during discovery
      if (!(error instanceof SyntaxError)) {
        console.warn(`[company-pack] profile discovery skipped unreadable manifest: ${String(error)}`)
      }
    }
  }
  return found.sort()
}
