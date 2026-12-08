#!/usr/bin/env node
// 状态：常驻
// 何时跑：加/减测试资产、改 lane 或失败类后跑 `--write`；不一致由 tests/repo/budget/test-census.spec.ts 在 pnpm test 里报红。
//
// 为什么：盘子在文档里手抄必漂。census 是生成物——数据来自 tools/lib/core/asset-lanes.ts 的登记
// 与盘上目录计数；谁改资产不重生成，spec 就红。它不评价资产，只让「有什么、在哪条 lane、
// 抓哪类失败、多少未分类」可见（研究 A 件）。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSETS, FAILURE_CLASSES, PROBES, failureClassOf } from '../lib/core/asset-lanes.ts'
import { consumerCount } from '../lib/repo/asset-consumers.ts'
import { buildCensus, countProjectSurface, renderCensus } from '../lib/repo/test-census.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const target = join(root, 'tests/CENSUS.generated.md')
const { gateCount, specCount, gateTestCount } = countProjectSurface(root)
const consumers = consumerCount(root, [...ASSETS, ...PROBES])
const text = renderCensus(buildCensus({ smokes: ASSETS, probes: PROBES, gateCount, specCount, gateTestCount, failureClassOf, consumers }))

if (process.argv.includes('--write')) {
  writeFileSync(target, text)
  console.log(`test-census: 已写 ${String(text.split('\n').length - 1)} 行 → tests/CENSUS.generated.md（失败类词表 ${String(FAILURE_CLASSES.length)} 项）`)
} else {
  const current = readFileSync(target, 'utf8')
  if (current === text) {
    console.log('test-census: 与盘上一致')
  } else {
    console.error('test-census: tests/CENSUS.generated.md 已漂——运行 pnpm exec tsx tools/repo/test-census.ts --write')
    process.exitCode = 1
  }
}
