#!/usr/bin/env node
// 状态：常驻
// 何时跑：新增/归档成品、改 meta.md 后，或一轮收敛末尾；维护者跑（生成物，不手改）。
// 作用：扫描 `company-workspace/.dsh-company/deliverables/` 与 `deliverables-archive/` 的 final.md + meta.md，
//   生成 `company-workspace/.dsh-company/kb/deliverables-index.json`；公司页签「成品」只读这份索引。
// 口径：成品 = 有 final.md；present 状态**复用** checks/audit/deliverables-check.ts --json 的判据（不另写一套）；
//   审计不可得（未 source tools/dev/env.sh 等）时 presented=null，面板显示「未核」，不冒充已 present。
// 用法：pnpm exec tsx tools/repo/deliverables-index.ts
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  buildDeliverablesCatalog,
  CATALOG_ROOTS,
  deliverableSlug,
  ledgerSlugsFromText,
  type DeliverablesCatalogInputEntry,
} from '../lib/company/deliverables-catalog.ts'
import { parseMeta } from '../lib/company/deliverables.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { parseAuditVerdict } from '../lib/repo/audit-verdict.ts'

// 测试缝（2026-10-23）：converge 的端到端探针把工作区重定向到 runtime/ 下的临时目录。
// 默认值不变；只有显式设了 DELIVERABLES_WS_REL 才重定向（converge 会把它传给本生成器）。
const WORKSPACE = join(ROOT, process.env.DELIVERABLES_WS_REL ?? 'company-workspace')
const OUT = join(WORKSPACE, '.dsh-company', 'kb', 'deliverables-index.json')

/**
 * 跑审计档拿 present 背书集合（单一判据 = checks/audit/deliverables-check.ts）。
 * 审计输出人类报告 + 最后一行 `JSON:{...}`；这里只取 presented。不可得 ⇒ null（未核，不冒充）。
 */
function presentedSlugs(): Set<string> | null {
  const r = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'checks', 'audit', 'deliverables-check.ts'), '--json'],
    { cwd: ROOT, encoding: 'utf8' },
  )
  const payload = parseAuditVerdict(r.stdout) as { readonly assessed?: unknown; readonly presented?: unknown } | null
  if (payload === null || payload.assessed === false) {
    console.warn('⚠ 成品 present 未核：deliverables-check --json 无可用判词（先 source tools/dev/env.sh）；索引继续生成，presented=null')
    return null
  }
  const items = Array.isArray(payload.presented)
    ? (payload.presented as unknown[]).filter((item): item is string => typeof item === 'string')
    : []
  return new Set(items)
}

if (!existsSync(WORKSPACE)) {
  console.error(`company-workspace 不存在：${WORKSPACE}`)
  process.exit(2)
}

const presentedSet = presentedSlugs()
const entries: DeliverablesCatalogInputEntry[] = []
for (const root of CATALOG_ROOTS) {
  const dir = join(WORKSPACE, root)
  if (!existsSync(dir)) continue
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (!item.isDirectory()) continue
    const final = existsSync(join(dir, item.name, 'final.md'))
    const metaPath = join(dir, item.name, 'meta.md')
    const body = existsSync(metaPath) ? readFileSync(metaPath, 'utf8') : ''
    const parsed = parseMeta(body)
    const fields = parsed.fields
    const slug = deliverableSlug(fields, item.name, parsed.problems)
    entries.push({
      root,
      dir: item.name,
      fields,
      problems: parsed.problems,
      final,
      presented: presentedSet === null ? null : presentedSet.has(slug),
    })
  }
}

const ledgerPath = join(WORKSPACE, '.dsh-company', 'kb', 'motion-ledger.md')
const catalog = buildDeliverablesCatalog({
  entries,
  ledgerSlugs: existsSync(ledgerPath) ? ledgerSlugsFromText(readFileSync(ledgerPath, 'utf8')) : new Set(),
  generatedAt: new Date().toISOString(),
})

mkdirSync(join(WORKSPACE, '.dsh-company', 'kb'), { recursive: true })
writeFileSync(OUT, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8')
console.log(JSON.stringify({ path: relative(ROOT, OUT), ...catalog.counts }, null, 2))
