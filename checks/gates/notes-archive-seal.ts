// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；移动/删除/封存归档 Note 后。
import { readFileSync, existsSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { collectArchiveArtifacts } from '../../tools/lib/core/note-archive-store.ts'
import {
  ARCHIVE_MANIFEST_REL,
  parseArchiveManifest,
  validateArchiveArtifacts,
  validateArchiveExtension,
} from '../../tools/lib/core/note-archive.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 归档封存门禁（notes-archive-seal，2026-11-30 立，对齐 vendor verify-archived-agent-notes.ts）──
// 为什么：`archived/` 此前是「散文冻结」——门禁只查链接存在，于是 60 天内被改 44 次（追移动的链接）。
//   冻结层越硬，活跃区越敢删；封存做成事实（sha256 + append-only）后，归档才真的可信。
// 判据：
//   ① `archived/manifest.json` 在场且可解析；版本/条目形状合法；
//   ② 每个归档件都有一致封条；清单里没有对不上的条目；
//   ③ append-only：相对 HEAD 的清单，旧条目不许删、不许改写（只许追加）；
//   ④ 归档元数据：第 3 行 `Status: implemented`，第 4 行 `Archived: YYYY-MM-DD`（真实日历日期）。
// 生效：2026-11-30 首次封存（存量 199 篇一次性入清单）；此后归档必须 `pnpm notes:seal --write`。
// ⚠ 不查的反面：不查归档件的出链（允许腐烂——`docs` 门禁也跳过 archived）。
// 负例留证：tests/checks/notes-archive-seal.test.ts（临时树：改一字节 / 删条目 / 缺 Archived 行 → 红）。

export interface ArchiveBaselineShape {
  readonly version?: number
  readonly files: Record<string, string>
}

export function readBaselineManifest(root: string): { version: number; files: Record<string, string> } | null {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' })
  if (top.error !== undefined || top.status !== 0) return null
  try {
    if (realpathSync(top.stdout.trim()) !== realpathSync(root)) return null
  } catch {
    return null
  }
  const listed = spawnSync('git', ['ls-tree', '--name-only', 'HEAD', '--', ARCHIVE_MANIFEST_REL], { cwd: root, encoding: 'utf8' })
  if (listed.error !== undefined) throw listed.error
  if (listed.status !== 0) throw new Error(`git ls-tree 读不出 HEAD（${listed.stderr.trim().slice(0, 120)}）`)
  // 清单在 HEAD 里不存在 = 首次封存（只有这一种「空基线」合法）。
  if (listed.stdout.trim() === '') return { version: 1, files: {} }
  const show = spawnSync('git', ['show', `HEAD:${ARCHIVE_MANIFEST_REL}`], { cwd: root, encoding: 'utf8' })
  if (show.error !== undefined) throw show.error
  if (show.status !== 0) throw new Error('HEAD 里有清单但读不出内容——append-only 无法确认，拒绝放行')
  return parseArchiveManifest(show.stdout)
}

export function archiveSealProblems(
  root: string,
  options: { readonly baseline?: ArchiveBaselineShape | null | undefined } = {},
): { problems: string[]; checked: number; baseline: 'git' | 'first-seal' | 'none' } {
  const problems: string[] = []
  const artifacts = collectArchiveArtifacts(root)
  const manifestPath = join(root, ARCHIVE_MANIFEST_REL)
  let manifest: { version: number; files: Record<string, string> } = { version: 1, files: {} }
  if (!existsSync(manifestPath)) {
    problems.push('notes/archived/manifest.json 不在盘上——归档必须封存（pnpm notes:seal --write）')
  } else {
    try {
      manifest = parseArchiveManifest(readFileSync(manifestPath, 'utf8'))
    } catch (error: unknown) {
      problems.push(`notes/archived/manifest.json — ${error instanceof Error ? error.message : String(error)}`)
      manifest = { version: 1, files: {} }
    }
  }

  for (const [rel, text] of artifacts) {
    if (!rel.endsWith('.md')) continue
    const lines = text.split('\n')
    if (lines[2] !== 'Status: implemented') {
      problems.push(`archived/${rel} — 第 3 行必须是 \`Status: implemented\`（归档不改写实现状态）`)
    }
    const archivedLine = lines[3] ?? ''
    const match = /^Archived: (\d{4}-\d{2}-\d{2})$/.exec(archivedLine)
    if (match === null) {
      problems.push(`archived/${rel} — 第 4 行必须是 \`Archived: YYYY-MM-DD\``)
    } else {
      const dateStr = match[1] ?? ''
      const date = new Date(`${dateStr}T00:00:00Z`)
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr) {
        problems.push(`archived/${rel} — Archived 日期不是真实日历日期（${dateStr}）`)
      }
    }
  }

  problems.push(...validateArchiveArtifacts(artifacts, manifest.files))

  let baseline: ArchiveBaselineShape | null
  try {
    baseline = options.baseline !== undefined ? options.baseline : readBaselineManifest(root)
  } catch (error: unknown) {
    problems.push(`无法确认 append-only：${error instanceof Error ? error.message : String(error)}`)
    baseline = { version: 1, files: {} }
  }
  let baselineKind: 'git' | 'first-seal' | 'none' = 'none'
  if (baseline === null) {
    problems.push('无法确认 append-only：当前不是 git 工作树（封存清单必须能对 HEAD 做 append-only 校验）')
  } else {
    baselineKind = Object.keys(baseline.files).length === 0 ? 'first-seal' : 'git'
    problems.push(...validateArchiveExtension({ files: baseline.files }, manifest))
  }
  return { problems, checked: artifacts.size, baseline: baselineKind }
}

export function run({ root, ok, fail }: GateContext): void {
  const { problems, checked, baseline } = archiveSealProblems(root)
  if (problems.length > 0) {
    const head = problems.slice(0, 6).join('；')
    fail('notes-archive-seal', `${head}${problems.length > 6 ? ` …共 ${String(problems.length)} 处` : ''}`)
    return
  }
  if (checked === 0) {
    fail('notes-archive-seal', 'archived/ 下 0 篇——封存门禁跑空就是假绿')
    return
  }
  const baselineText = baseline === 'git' ? 'append-only vs HEAD' : baseline === 'first-seal' ? '首次封存' : '无 git 基线（只查完整性）'
  ok(`notes-archive-seal ×${String(checked)}（sha256 一致；${baselineText}）`)
}
