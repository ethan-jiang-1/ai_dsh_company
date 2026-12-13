/**
 * 资产盘子（census）的纯逻辑：建模 + 渲染。
 *
 * 为什么：盘子在文档里手抄必漂（本仓六份清单同一种病）。census 是**生成物**：
 * 数据来自注册表（tools/lib/core/asset-lanes.ts）+ 盘上目录计数，渲染结果与提交的文件逐字比对，
 * 不一致即红。它不评价资产好坏，只让「有什么、在哪条 lane、抓哪类失败、多少未分类」一眼可见。
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

export interface ProjectSurfaceCount {
  gateCount: number
  specCount: number
  gateTestCount: number
}

/**
 * 盘上计数：门禁目录的 .ts 与 tests/ 下的 spec 文件（census 的「有什么」侧）。
 */
export function countProjectSurface(repoRoot: string): ProjectSurfaceCount {
  const gateCount = readdirSync(join(repoRoot, 'checks/gates'), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.ts')).length
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path)
    return /\.spec\.tsx?$/.test(entry.name) ? [path] : []
  })
  const gateTestDir = join(repoRoot, 'tests/checks')
  const gateTestCount = readdirSync(gateTestDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.ts')).length
  return { gateCount, specCount: walk(join(repoRoot, 'tests')).length, gateTestCount }
}

const LANE_ORDER = ['fast', 'surface', 'weekly'] as const

export interface CensusAssetInput {
  name: string
  kind?: string
  domain?: string
  lanes: readonly string[]
  manualReason?: string
  shape?: string
}

export interface CensusLaneCounts {
  fast: number
  surface: number
  weekly: number
}

function laneLabel(asset: CensusAssetInput): string {
  if (asset.lanes.length === 0) return `手动（${asset.manualReason ?? '未写理由'}）`
  return LANE_ORDER.filter(lane => asset.lanes.includes(lane)).join(' + ')
}

export interface CensusModel {
  smokes: readonly CensusAssetInput[]
  probes: readonly CensusAssetInput[]
  gateCount: number
  specCount: number
  gateTestCount: number
  laneCounts: CensusLaneCounts
  classes: Record<string, number>
  failureClassOf: (name: string) => string
  consumers: Record<string, number>
  noConsumer: number
}

export function buildCensus({
  smokes,
  probes,
  gateCount,
  specCount,
  gateTestCount = 0,
  failureClassOf,
  consumers = {},
}: {
  smokes: readonly CensusAssetInput[]
  probes: readonly CensusAssetInput[]
  gateCount: number
  specCount: number
  gateTestCount?: number
  failureClassOf: (name: string) => string
  consumers?: Record<string, number>
}): CensusModel {
  const countLane = (lane: (typeof LANE_ORDER)[number]): number => smokes.filter(asset => asset.lanes.includes(lane)).length
  const laneCounts: CensusLaneCounts = {
    fast: countLane('fast'),
    surface: countLane('surface'),
    weekly: countLane('weekly'),
  }
  const classes: Record<string, number> = {}
  for (const asset of [...smokes, ...probes]) {
    const name = failureClassOf(asset.name)
    classes[name] = (classes[name] ?? 0) + 1
  }
  const noConsumer = [...smokes, ...probes].filter(asset => (consumers[asset.name] ?? 0) === 0).length
  return { smokes, probes, gateCount, specCount, gateTestCount, laneCounts, classes, failureClassOf, consumers, noConsumer }
}

function consumerState(count: number): string {
  return count > 0 ? '有' : '0（无消费者）'
}

export function renderCensus(model: CensusModel): string {
  const lines: string[] = []
  lines.push('# 测试资产盘子（生成物，勿手改）')
  lines.push('')
  lines.push('> 生成 = `pnpm exec tsx tools/repo/test-census.ts --write`；一致性门 = `tests/repo/budget/test-census.spec.ts`（不一致即红）。')
  lines.push('> 数据源 = `tools/lib/core/asset-lanes.ts`（登记 + lane）+ 门禁目录计数；失败类词表 = `tests/failure-classes.md`。')
  lines.push('')
  lines.push('## 汇总')
  lines.push('')
  lines.push('| 指标 | 数量 |')
  lines.push('|---|---|')
  lines.push(`| 冒烟 | ${model.smokes.length} |`)
  lines.push(`| 探针 | ${model.probes.length} |`)
  lines.push(`| 结构门禁 | ${model.gateCount} |`)
  lines.push(`| fast lane | ${String(model.laneCounts.fast)} |`)
  lines.push(`| surface lane | ${String(model.laneCounts.surface)} |`)
  lines.push(`| weekly lane | ${String(model.laneCounts.weekly)} |`)
  lines.push(`| 未分类失败类 | ${model.classes['未分类'] ?? 0} |`)
  lines.push(`| 无消费者资产 | ${model.noConsumer} |`)
  lines.push('')
  lines.push('## 失败类分布')
  lines.push('')
  lines.push('| 失败类 | 资产数 |')
  lines.push('|---|---|')
  for (const [name, count] of Object.entries(model.classes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    lines.push(`| ${name} | ${count} |`)
  }
  lines.push('')
  lines.push('## 字段（v2）')
  lines.push('')
  lines.push(
    '`shape` = example | generator | model | meta（当前默认 example）；'
    + '`replaceBy` / `retireWhen` = 替代资产 / 退役条件（— = 未排期）；'
    + '`消费者` = 存在性（`有` = 有自动 lane 或代码/文档/夹具引用；`0（无消费者）` = 孤儿，防增删 spec 抖动计数）。',
  )
  lines.push('')
  lines.push('## 冒烟')
  lines.push('')
  lines.push('| 资产 | kind | lane | 失败类 | shape | 消费者 |')
  lines.push('|---|---|---|---|---|---|')
  for (const asset of model.smokes) {
    const line =
      `| ${asset.name} | ${String(asset.kind)} | ${laneLabel(asset)} | ${model.failureClassOf(asset.name)} `
      + `| ${asset.shape ?? 'example'} | ${consumerState(model.consumers[asset.name] ?? 0)} |`
    lines.push(line)
  }
  lines.push('')
  lines.push('## 探针（调试面，不进自动 lane）')
  lines.push('')
  lines.push('| 资产 | 域 | 失败类 | shape | 消费者 |')
  lines.push('|---|---|---|---|---|')
  for (const probe of model.probes) {
    lines.push(
      `| ${probe.name} | ${String(probe.domain)} | ${model.failureClassOf(probe.name)} | `
      + `${probe.shape ?? 'example'} | ${consumerState(model.consumers[probe.name] ?? 0)} |`,
    )
  }
  return `${lines.join('\n')}\n`
}
