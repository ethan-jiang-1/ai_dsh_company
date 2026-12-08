// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expectedSha, expectedTag } from '../../tools/lib/core/pin.ts'
import { NOW_FILES } from './bare-path.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2e. pin 版本一致性门禁（2026-09-26 立，技术债清扫 B2/B3/B4 类）───────────────
// 负例留证 2026-09-27：簿记 SHA 漂一字 → pin-bookkeeping 红；README 现在时行过期 pin 字面量 → pin-currency 红。
// 为什么：升 pin 的消费面只改了一半——代码改对了，叙述机制的老文档留在上一代。
// 规则：**唯一事实家 = tools/lib/core/pin.ts 的 expectedTag/expectedSha**（vendor-pin 门禁已用它核对 submodule HEAD）。
//   ① AGENTS.md §vendor 簿记必须逐字声明该 tag 与 SHA；
//   ② 现在时文件里出现的 `dsh-v<x.y.z>` 字面量必须等于 expectedTag，除非该行自带历史/外部标记。
const EXTERNAL_PINS = new Set(['dsh-v0.1.7-rc.1']) // 外部研究树语料的 pin，不是本仓 pin
const PIN_HISTORY_MARKERS = /历史|旧|曾|原|当时|已退役|矩阵|compat|legacy/i
const PIN_SKIP_FILES = new Set<string>([])

export function run({ root, ok, fail }: GateContext): void {
  const agentsText = readFileSync(join(root, 'AGENTS.md'), 'utf8')
  const bookkeepingOk = agentsText.includes(`tag \`${expectedTag}\``) && agentsText.includes(`= \`${expectedSha}\``)
  if (bookkeepingOk) {
    ok(`pin-bookkeeping (AGENTS.md §vendor 簿记 = ${expectedTag} @ ${expectedSha.slice(0, 8)})`)
  } else {
    fail('pin-bookkeeping', `AGENTS.md §vendor 簿记没有逐字声明 tag \`${expectedTag}\` / SHA \`${expectedSha}\`（簿记是唯一人读事实家）`)
  }
  let pinCount = 0
  const pinFailures: string[] = []
  for (const rel of NOW_FILES) {
    if (PIN_SKIP_FILES.has(rel)) continue
    readFileSync(join(root, rel), 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/dsh-v\d+\.\d+\.\d+(?:-rc\.\d+)?/g)) {
        if (m[0] === expectedTag || EXTERNAL_PINS.has(m[0])) continue
        if (PIN_HISTORY_MARKERS.test(line)) continue
        const msg = `${rel}:${String(i + 1)} → \`${m[0]}\` ≠ 当前钉住 ${expectedTag}（现在时文件里的过期 pin：改指针到 AGENTS.md 簿记，或标历史）`
        pinFailures.push(msg)
        fail('pin-currency', msg)
      }
      pinCount += [...line.matchAll(/dsh-v\d+\.\d+\.\d+(?:-rc\.\d+)?/g)].length
    })
  }
  if (pinFailures.length === 0) ok(`pin-currency ×${String(pinCount)}（现在时文件的 dsh-v 字面量 = ${expectedTag}）`)
}
