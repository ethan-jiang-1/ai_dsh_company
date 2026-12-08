// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { scriptInspection } from './script-triggers.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2h. 脚本默认端口门禁（2026-09-29 立，fresh-agent 入场摩擦整治）─────────────
// 负例留证 2026-09-29：把 preset-smoke 的 `arg('port', '0')` 改回 `'3099'` → script-port 红；还原 → 绿。
// 为什么：端口是**环境状态不是仓库事实**（multi-human.md §端口不是仓库事实），但 5 个脚本曾把
// `arg('port', '30xx')` 当默认——整治当天实测 3099 正被别的实例占用，跑冒烟要先撞上再手改端口。
// 解法：**自起 web 实例的脚本一律 `--port 0`**（系统分配；真实端口从启动横幅读）。
export function run({ ok, fail }: GateContext): void {
  const offenders = scriptInspection.fixedPorts
  if (offenders.length === 0) {
    ok('script-port（脚本默认端口一律 --port 0：端口是环境状态，真实端口从启动横幅读）')
  } else {
    fail('script-port', `这些脚本把固定端口当默认（一律改 '0'）：${offenders.join(', ')}`)
  }
}
