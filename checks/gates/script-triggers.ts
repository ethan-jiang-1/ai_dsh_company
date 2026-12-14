// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectScripts } from '../../tools/lib/core/repository-layout.ts'
import type { GateContext } from './lib/worktree-files.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// ── 2f. 脚本触发条件、状态头注与默认端口门禁（合并 script-triggers + script-status + script-port）──
// 负例留证 2026-09-27：探针头注「何时跑」改形 → script-triggers 红。
// 负例留证 2026-10-04：剥掉任一脚本「状态」行 → script-status 红，还原即绿。
// 负例留证 2026-09-29：把 preset-smoke 的 `arg('port', '0')` 改回 `'3099'` → script-port 红；还原 → 绿。
// 为什么：脚本触发条件、生命周期状态（常驻 / 已耗）与环境无关 `--port 0` 的唯一事实家都是脚本自身，
// 紧挨实现、一次扫描统一判三个字段，避免拆成三道空转读盘。
export const scriptInspection = inspectScripts(root)

export function run({ ok, fail }: GateContext): void {
  const triggerFiles = scriptInspection.triggers
  const missingTrigger = scriptInspection.missingTriggers
  if (missingTrigger.length === 0) {
    ok(`script-triggers ×${String(triggerFiles.length)}（每个门禁/探针脚本头注自述「何时跑」）`)
  } else {
    fail(
      'script-triggers',
      `这些脚本头注缺「// 何时跑：」（触发条件的家 = 脚本自己，别写回文档）：${missingTrigger.join(', ')}`,
    )
  }

  const allScripts = scriptInspection.entries
  const statusMissing = scriptInspection.missingStatus
  const statusBad = scriptInspection.invalidStatus
  if (statusMissing.length === 0 && statusBad.length === 0) {
    ok(`script-status ×${String(allScripts.length)}（头注自述「状态：常驻|已耗（日期+原因）」）`)
  } else {
    const missingText = statusMissing.join(', ') || '无'
    const badText = statusBad.join('；') || '无'
    fail(
      'script-status',
      `脚本状态头注缺失或形非法：缺 = ${missingText}；非法 = ${badText}（格式：「// 状态：常驻」或「// 状态：已耗（YYYY-MM-DD …）」）`,
    )
  }

  const offenders = scriptInspection.fixedPorts
  if (offenders.length === 0) {
    ok('script-port（脚本默认端口一律 --port 0：端口是环境状态，真实端口从启动横幅读）')
  } else {
    fail('script-port', `这些脚本把固定端口当默认（一律改 '0'）：${offenders.join(', ')}`)
  }
}
