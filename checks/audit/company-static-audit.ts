#!/usr/bin/env node
// 状态：常驻
// 何时跑：改 packages/company-pack/src/** 后（已接进 `pnpm lint` 与 pre-push）。
// 成本：keyless（TypeScript Compiler API 扫双 tsconfig，不调模型/不起浏览器；~1s）。
// 用法：tsx checks/audit/company-static-audit.ts [--strict] [--json] [--prune] [--prune-baselines] [--strict-surplus]
// 判据（实现 = checks/lib/company-static-audit.ts）：
//   R1 must-use-boundary（WorkspaceTextRead / DeliverablesCatalog / PendingApprovals / MotionLedger / workspaceFiles.read）
//   R2 no-literal-cjk-or-punct（src/client/** 除字典外零字面中文与 .join('、'|'；')；src/lib/** 按文件棘轮）
//   R3 no-type-escape（禁 src/ 全量 as never；as unknown as / Record<string, unknown> 按文件棘轮）
//   R4 hygiene-smells（静默 catch / 裸 catch intentional-fallback / jsx defaultValue / fail-open 棘轮）
// 不证明：运行时行为 / E2E 交互；真 DOM 与模型链路归 ui-scene / preset 档。
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { formatStaticAuditReport, runStaticAudit } from '../lib/company-static-audit.ts'

const ALLOWED_FLAGS = new Set(['--strict', '--json', '--prune', '--prune-baselines', '--strict-surplus'])
const args = process.argv.slice(2)
const unknownFlags = args.filter(arg => !ALLOWED_FLAGS.has(arg))
if (unknownFlags.length > 0) {
  // BUG-1114：拒绝未知或拼错 CLI flag（如 --strcit / --strict=true），防静默关闭严格门禁并 exit 0。
  console.error(
    `company-static-audit: unknown flag(s): ${unknownFlags.join(', ')}\n`
    + `usage: tsx checks/audit/company-static-audit.ts [${[...ALLOWED_FLAGS].join('] [')}]`,
  )
  process.exit(2)
}
const strict = args.includes('--strict')
const asJson = args.includes('--json')
const prune = args.includes('--prune')
const pruneBaselines = args.includes('--prune-baselines')
const failOnBaselineSurplus = args.includes('--strict-surplus')

const report = runStaticAudit(ROOT, {
  pruneUnknownCasts: prune,
  pruneBaselines,
  failOnBaselineSurplus,
})

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(formatStaticAuditReport(report))
}

if ((strict || failOnBaselineSurplus) && report.violations.length > 0) {
  process.exit(1)
}
