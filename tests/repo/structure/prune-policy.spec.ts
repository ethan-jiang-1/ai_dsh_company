import { describe, expect, it } from 'vitest'
import {
  findUnregisteredRuntimeEntries,
  isProtectedUnregisteredRuntimeEntry,
  markdownReferencesPath,
  selectPrunable,
  UNREGISTERED_RUNTIME_MIN_DAYS,
} from '../../../tools/lib/core/prune-runtime.ts'

// 2026-10-23（P7）：运行时数据清扫的判据——>N 天 + 无 markdown 引用 + 非 tracked 才删。
// 2026-12-03：支持条目级 days（短 TTL tmp / 0 天 cache）、未登记顶层项审计，并撤销旧 runtime README 豁免。
describe('runtime prune policy', () => {
  const now = Date.parse('2026-10-23T00:00:00Z')
  const entry = (path: string, daysAgo: number, extra: Record<string, unknown> = {}) =>
    ({ path, mtimeMs: now - daysAgo * 86_400_000, ...extra })

  it('超过天数、无引用、未跟踪 ⇒ 删（保留 tier 标记）', () => {
    const { drop, keep } = selectPrunable([entry('runtime/tmp/old', 10, { tier: 'tmp' })], { now, days: 7 })
    expect(drop).toEqual([{ path: 'runtime/tmp/old', tier: 'tmp' }])
    expect(keep).toEqual([])
  })

  it('未到天数 / 被 markdown 引用 / tracked ⇒ 留，并说原因', () => {
    const rows = [
      entry('runtime/tmp/fresh', 3),
      entry('runtime/reports/eval/pinned.json', 30, { referenced: true }),
      entry('runtime/cache/tracked-fixture', 30, { tracked: true }),
    ]
    const { drop, keep } = selectPrunable(rows, { now, days: 7 })
    expect(drop).toEqual([])
    expect(keep.map(row => `${row.path}:${row.reason}`)).toEqual([
      'runtime/tmp/fresh:fresh',
      'runtime/reports/eval/pinned.json:referenced',
      'runtime/cache/tracked-fixture:tracked',
    ])
  })

  it('已退役的 runtime/README.md 不再特殊豁免：未跟踪且超期或 0d 未登记时照常清理', () => {
    const { drop } = selectPrunable([entry('runtime/README.md', 999, { days: 0, tier: 'unregistered' })], { now, days: 7 })
    expect(drop).toEqual([{ path: 'runtime/README.md', tier: 'unregistered' }])
  })

  it('支持条目级 days（短 TTL 1d 与 cache 0d 立即到期，空输入安全返回）', () => {
    const rows = [
      entry('runtime/tmp/stale-probe', 2, { days: 1, tier: 'tmp' }),
      entry('runtime/tmp/today-probe', 0.2, { days: 1, tier: 'tmp' }),
      entry('runtime/cache/tsc', 0, { days: 0, tier: 'cache' }),
    ]
    const { drop, keep } = selectPrunable(rows, { now, days: 7 })
    expect(drop).toEqual([
      { path: 'runtime/tmp/stale-probe', tier: 'tmp' },
      { path: 'runtime/cache/tsc', tier: 'cache' },
    ])
    expect(keep).toEqual([{ path: 'runtime/tmp/today-probe', reason: 'fresh' }])
    expect(selectPrunable(undefined as never, { now, days: 7 })).toEqual({ drop: [], keep: [] })
  })

  it('识别未登记在封闭槽位表的 runtime/ 顶层项（含误留的 README.md）', () => {
    const allowed = ['harness-home', 'rehearsal-workspace', 'tmp', 'cache']
    const entries = ['README.md', 'harness-home', 'backups', 'lifecycle-lab', 'tmp']
    expect(findUnregisteredRuntimeEntries(entries, allowed)).toEqual(['README.md', 'backups', 'lifecycle-lab'])
    expect(findUnregisteredRuntimeEntries(undefined as never, undefined as never)).toEqual([])
  })
})

// 负例留证 2026-12-25：未登记项 days:0 无年龄门槛、backups/deploy 只靠 md 子串巧合保护 → BUG-1143 修复前红，修复后绿。
describe('R8-F10 BUG-1143 unregistered runtime prune gates', () => {
  const now = Date.parse('2026-10-23T00:00:00Z')
  const entry = (path: string, daysAgo: number, extra: Record<string, unknown> = {}) =>
    ({ path, mtimeMs: now - daysAgo * 86_400_000, ...extra })
  it('BUG-1143：backups/deploy 属显式保护名单；未登记项有最小年龄门槛；引用匹配按路径边界', () => {
    expect(isProtectedUnregisteredRuntimeEntry('backups')).toBe(true)
    expect(isProtectedUnregisteredRuntimeEntry('deploy')).toBe(true)
    expect(isProtectedUnregisteredRuntimeEntry('random-scratch')).toBe(false)
    expect(UNREGISTERED_RUNTIME_MIN_DAYS).toBeGreaterThan(0)
    expect(markdownReferencesPath('see runtime/backups/x.md', 'runtime/backups')).toBe(true)
    expect(markdownReferencesPath('see runtime/backups-old/x.md', 'runtime/backups')).toBe(false)
    expect(markdownReferencesPath('path `runtime/deploy` here', 'runtime/deploy')).toBe(true)
    // 复核 blocker：前边界不限（中文标点 / ./ / 加粗 / 句末句号都是引用），只有后边界防更长路径前缀。
    expect(markdownReferencesPath('见：runtime/backups（已脱敏）', 'runtime/backups')).toBe(true)
    expect(markdownReferencesPath('(./runtime/foo)', 'runtime/foo')).toBe(true)
    expect(markdownReferencesPath('**runtime/foo**', 'runtime/foo')).toBe(true)
    expect(markdownReferencesPath('... runtime/foo。', 'runtime/foo')).toBe(true)
    // 未登记项：新近文件在年龄门槛内不删（days 取正值）
    const recent = entry('runtime/backups', 1, { days: UNREGISTERED_RUNTIME_MIN_DAYS, tier: 'unregistered' })
    expect(selectPrunable([recent], { now, days: 7 }).drop).toEqual([])
  })
})

// 2026-12-25 覆盖率补齐：无 tier 的候选与空 relPath。
describe('runtime prune policy edge cases', () => {
  it('可删条目没有 tier 时只回 path；空 relPath 不构成引用', () => {
    const now = Date.parse('2026-10-23T00:00:00Z')
    const old = { path: 'runtime/tmp/no-tier', mtimeMs: now - 10 * 86_400_000 }
    expect(selectPrunable([old], { now, days: 7 })).toEqual({
      drop: [{ path: 'runtime/tmp/no-tier' }],
      keep: [],
    })
    expect(markdownReferencesPath('see runtime/tmp/anything', '')).toBe(false)
  })
})
