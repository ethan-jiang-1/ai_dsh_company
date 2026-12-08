// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── packageManager 同钉（2026-11-11 接手审计）────────────────────────────────
// 为什么：bootstrap 曾写 root `pnpm@11.7.0` 与 vendor 逐字一致，实际 vendor 随
// dsh-v0.2.1-rc.5 已是 11.28.5；clean clone 的 setup 会先 root 11.7.0、再 vendor 11.28.5。
// 两套 pnpm 本身可运行，但“同钉”是仓的合同；漂了会让 frozen-lockfile / 工具行为不可复现。
// 判据 = 两处 packageManager 都存在、都是 pnpm@x.y.z，且逐字相等。
// 负例留证 2026-11-11：root 11.7.0 / vendor 11.28.5 → 本门禁红；root 对齐 11.28.5 → 绿。
export function run({ root, ok, fail }: GateContext): void {
  const readPm = (rel: string): unknown => (JSON.parse(readFileSync(join(root, rel), 'utf8')) as { packageManager?: unknown }).packageManager
  let rootPm: unknown
  let vendorPm: unknown
  try {
    rootPm = readPm('package.json')
    vendorPm = readPm('vendor/dsh/package.json')
  } catch (error: unknown) {
    fail('package-manager-parity', `读不到 package.json / vendor/dsh/package.json（vendor 未初始化？）：${errorMessage(error)}`)
    return
  }
  const valid = (value: unknown): value is string => typeof value === 'string' && /^pnpm@\d+\.\d+\.\d+(?:[-+].+)?$/.test(value)
  const problems: string[] = []
  if (!valid(rootPm)) problems.push(`root packageManager 缺失或不是 pnpm@x.y.z：${unknownText(rootPm)}`)
  if (!valid(vendorPm)) problems.push(`vendor packageManager 缺失或不是 pnpm@x.y.z：${unknownText(vendorPm)}`)
  if (rootPm !== vendorPm) problems.push(`root ${unknownText(rootPm)} ≠ vendor ${unknownText(vendorPm)}（同钉；改 root 后重跑 pnpm install）`)
  if (problems.length === 0) {
    ok(`package-manager-parity (${unknownText(rootPm)})`)
  } else {
    fail('package-manager-parity', problems.join('；'))
  }
}
