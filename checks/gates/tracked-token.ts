// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；新增/移动日志、探针输出、文档或快照说明后。
// 为什么：BUG-029（2026-10-20）观察窗 token 再次随 runtime/web-logs 入库；BUG-013（2026-10-12）
// 已经发生过一次同类。上次只修了 runtime/e2e/ 路径，没有类级守卫；本门禁扫 working-tree
// （tracked + untracked 非 ignored）的「带 token 的 URL」形状，值不打印。vendor/ 只读，不在射程；
// snapshots/ 仍在射程（历史证据若含 token 也应被看见，而不是被目录名豁免）。
import { readFileSync, statSync, type Stats } from 'node:fs'
import { join } from 'node:path'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import { findTokenUrls } from '../lib/tracked-token.ts'
import { worktreeFiles, type GateContext } from './lib/worktree-files.ts'

const MAX_BYTES = 2 * 1024 * 1024
const SKIP_PREFIXES = ['vendor/']

export function run({ root, ok, fail }: GateContext): void {
  let files: string[]
  try {
    files = worktreeFiles(root)
  } catch (error) {
    fail('tracked-token', `git ls-files 失败，无法判定 working-tree：${errorMessage(error)}`)
    return
  }

  const hits: string[] = []
  let scanned = 0
  let skipped = 0
  for (const rel of files) {
    if (SKIP_PREFIXES.some(prefix => rel.startsWith(prefix))) continue
    const abs = join(root, rel)
    let stat: Stats
    try { stat = statSync(abs) } catch { continue }
    if (!stat.isFile() || stat.size > MAX_BYTES) { skipped++; continue }
    let text: string
    try { text = readFileSync(abs, 'utf8') } catch { continue }
    scanned++
    const rows = findTokenUrls(text)
    if (rows.length > 0) {
      const detail = rows.map(row => `line ${String(row.line)} tokenLen=${String(row.tokenLength)}`).join(', ')
      hits.push(`${rel}（${detail}）`)
    }
  }

  if (hits.length > 0) {
    const suffix = hits.length > 5 ? `；共 ${String(hits.length)} 件` : ''
    fail('tracked-token', `working-tree 文件含 token URL（值不打印）：${hits.slice(0, 5).join('；')}${suffix}`)
  } else {
    ok(`tracked-token ×${String(scanned)}（working-tree tracked + untracked 非 ignored，零 token URL；跳过 ${String(skipped)} 个 >2MB 或非普通文件）`)
  }
}
