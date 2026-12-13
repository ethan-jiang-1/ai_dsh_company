// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { noteEdgeProblems } from '../../tools/lib/core/agent-note-edges.ts'
import { backlogGcPressureWarnings, backlogLivenessProblems } from '../lib/backlog-liveness.ts'
import {
  hashSourceFiles,
  readArchiveCache,
  readCleanArchiveSnapshot,
  writeArchiveCache,
} from './lib/archive-cache.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── _backlog 活状态 + 索引交叉核对门禁（backlog-liveness；D33 原门唯一家）───────
// 为什么：D30 未完结卡缺户口、D33 搬卡未同步索引，两类真漂移要求位置、头与索引一起检查。
// 2026-10-09 整体借入 ai_dsh_assitant/scripts/checks/verify-checks.mjs 的
// backlogLivenessProblems + backlogGraduationProblems；method 字段形状来自源 methods/README。
// 本仓适配：制度目录与 README 必需；递归材料按 owner README 解析后的真实目标核对，不能用
// basename 跨桶碰巧满足。活跃区各桶根 README 持有索引，归档统一由 _archive/README 持有。
// 归档旧讨论保留原文、不追补头；新研究与新归档自生效日起从严。
// 既有负例留证 2026-09-27/28：旧状态头缺失 → 红；D33 搬卡漏索引 → 红。
// 迁移反例留证 2026-10-09（真实仓文件，pnpm verify 红→逐项还原绿）：issues 卡删 opened →
//   backlog-liveness 报「缺 opened」；归档总索引改掉一条 settled issue 目标 → 报该卡未被 _archive/README.md 索引；
//   issues/README.md 暂移 → 报必需索引缺失；新 research 文件缺 frontmatter → 报缺 frontmatter。四项各自还原后 ALL PASS。
// 2026-10-10：函数体已原样挪进 checks/lib/backlog-liveness.ts（本卡「两处重复收成模块」）。
// 2026-10-25：归档「毕业：做」卡的 durable 去向（opened ≥ 2026-10-25；老卡豁免）——理由与反证见 lib 的检查块。
// 2026-11-02（五道门）：状态 ↔ 出口物耦合——`待落地` 门票/去向/毕业头、`修复就绪`/`修复已落地` 的 `## 已修判定`、
//   归档去向封闭集 + `审查：` 记录（生效日 2026-11-03）、题名页 `调研中|已定性`、材料禁 status。
//   负例留证 2026-11-02（真树植入四张 `zz-probe` 卡，实跑原话；逐条删除即绿）：
//     「待落地」卡缺非空 ## 验收标准 / 缺去向值；「修复就绪」卡缺非空 ## 已修判定；
//     题名页缺 frontmatter；归档「毕业：做」卡缺去向值 / 缺审查记录。
//   豁免方向同轮验过：opened = 2026-11-02 的已归档卡（散文去向、无审查）不红。
// 2026-11-10（材料性与留痕决定点）：归档「去向=note」卡的落点必须解析到 notes/ 下真实文件（opened ≥ 2026-11-03，
//   与去向封闭集同生效日；旧卡祖父豁免）。为什么：self-link 实证复发——两张 2026-11-08 卡把「Note」链回卡自己，
//   归档索引另有 6 行同样；md-links 不红（目标确实存在，就是卡自己），门禁此前只查词。
//   制度唯一家 = _backlog/README.md「缺陷的通道」。
//   负例留证 2026-11-10（真树植入 zz-probe 卡 + 索引行，实跑原话）：
//     `_backlog/_archive/settled_issues/zz-probe-note-selflink.md:10 归档「去向=note」的落点未解析到
//     notes/ 下的真实文件——写 Markdown 链接到 Note（链到卡自己/inline code/散文都顺不上理由）`；
//     删卡与索引行 → `verify: ALL PASS`。spec 正负例 = tests/tools/backlog-liveness.spec.ts。
// 2026-11-30（issue→note 边界）：归档 `去向=note`、卡 `opened ≥ 2026-11-03` 时，目标 Note 必须有 `Owns`/`Pin`。
//   2026-11-30 收口：三边不按 Note 日期豁免；`notes/archived/` 冻结件豁免。
//   为什么：note 不是材料性的默认落款；三问准入（反事实/单一 owner/重开）的机械面 = 目标 Note 的三边。
//   负例留证 2026-11-30（真树植入 `_archive/settled_issues/2026-12-01-zz-edge-red.md`，实跑原话）：
//     `_archive/settled_issues/2026-12-01-zz-edge-red.md:10 归档「去向=note」的目标 Note 缺三边（Owns/Pin）……`；
//     删卡 → `verify: ALL PASS`。spec = tests/tools/backlog-liveness.spec.ts。
// 留在本文件的是调用与上面这段「为什么」——判据正文只有一份实现，spec 改为直接 import 该模块
// （原先 spec 靠切本文件源码 + vm 求值，改这里的注释就会假红，已实测证伪后拆除）。
// 2026-11-15（缺陷修复方法显性化）：`修复就绪`/`修复已落地` 除 `## 已修判定` 外，还要求
//   `## 复现` / `## 根因与证据` / `## 失败类与同类排查` 非空——修复就绪是自授权例外，卡是唯一的事前
//   证据面；没复现 / 猜根因 / 没扫同类照样拿自授权是复发风险。规则唯一家 =
//   _backlog/README.md「缺陷的通道」；步骤唯一家 = _backlog/methods/bug-fix.md；模板 = _backlog/bugs/README.md。
//   负例留证 2026-11-15（真树植入 BUG-999 zz-probe，实跑原话）：
//     `FAIL backlog-liveness: _backlog/bugs/BUG-999-zz-probe.md:1 「修复就绪」卡缺非空 ## 复现——
//     翻门票前先把红色复现写在卡上；… ## 根因与证据——…；… ## 失败类与同类排查——…`；
//     删卡 + 索引行 → `verify: ALL PASS`。
//   负例留证 2026-11-15（复现没有围栏/行内命令，opened ≥ 2026-11-15；真树植入 BUG-997 zz-prose）：
//     `FAIL backlog-liveness: _backlog/bugs/BUG-997-zz-prose.md:11 「修复就绪」卡 ## 复现
//     没有可执行的命令/脚本——命令放进围栏或行内 code；纯散文 / 只贴输出不算`；
//     删卡 + 索引行 → `verify: ALL PASS`。围栏命令、行内命令、`cd … && …`、`./node_modules/.bin/tsdown`
//     在 spec 正例里绿；只贴输出（`node:` 堆栈）、裸行在 spec 负例里红。spec 正负例 = tests/tools/backlog-liveness.spec.ts。
//   已知边界：`git version …` / `npm ERR! …` 这类命令词+空格的 output 行仍可能过——门只查形状，语义靠人/盲审。
// 2026-12-04（ADR 负知识闭环）：opened ≥ 2026-12-04 的任意归档问题卡（不做/消化/以后做/做）声明 `去向=rejected` 时，
//   该行必须含解析到 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件的 Markdown 链接
//   （无链/inline code/自链/错目录均红；旧卡豁免）。
//   负例留证 2026-12-04：tests/tools/backlog-liveness.spec.ts 四态负例 + 生效日前豁免正例
//   + tests/checks/gate-mutation.test.ts 变异查杀全绿。
// 2026-12-13（三层物理代谢）：各归档热池（settled_issues / fixed_bugs / research / suspended_* / legacy）
//   均由各自 `${pool}/README.md` 独占索引；同时恒核 L1 `_backlog/_archive/ledger.json` 与 `escape-stats.json`
//   闭式结构与 L0-L1 非重、`Next BUG ID` 单调水位、`_backlog/triggers.md` 活链；超出软水位时非阻塞 WARN `backlog-gc-due`。
//   负例留证 2026-12-13：tests/checks/backlog-metabolism.test.ts + tests/checks/gates-negative.test.ts + gate-mutation。
export const BACKLOG_CACHE_VERSION = 4
const BACKLOG_WATCH_DIRS = ['_backlog/_archive', 'notes'] as const
const BACKLOG_CODE_FILES = [
  fileURLToPath(import.meta.url),
  fileURLToPath(new URL('./lib/archive-cache.ts', import.meta.url)),
  fileURLToPath(new URL('../lib/backlog-liveness.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/repo/backlog-ledger.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/agent-note-edges.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/agent-note-tree.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/markdown-links.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/repo-markdown.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/repository-layout.ts', import.meta.url)),
  fileURLToPath(new URL('../../tools/lib/core/window-contract.ts', import.meta.url)),
] as const

function parseArchiveNoteRefs(raw: Record<string, unknown> | undefined): readonly string[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw.archiveNoteRefs) || !raw.archiveNoteRefs.every((v): v is string => typeof v === 'string')) {
    return undefined
  }
  return raw.archiveNoteRefs
}

function archiveNoteRefsValid(root: string, noteRefs: readonly string[]): boolean {
  for (const noteRel of noteRefs) {
    const abs = join(root, noteRel)
    if (!existsSync(abs) || !statSync(abs).isFile()) return false
    const missing = noteEdgeProblems({
      root,
      file: noteRel,
      text: readFileSync(abs, 'utf8'),
      date: '',
      lifecycle: 'implemented',
    }).filter(problem => problem.includes('Owns') || problem.includes('Pin'))
    if (missing.length > 0) return false
  }
  return true
}

export function run({ root, ok, fail, warn, noCache = false }: GateContext): void {
  const codeHash = noCache ? undefined : hashSourceFiles(BACKLOG_CODE_FILES)
  const snapshot = noCache || codeHash === undefined
    ? undefined
    : readCleanArchiveSnapshot(root, BACKLOG_WATCH_DIRS)
  const cachedRefs = snapshot !== undefined && codeHash !== undefined
    ? parseArchiveNoteRefs(readArchiveCache(root, 'backlog-liveness', BACKLOG_CACHE_VERSION, snapshot, codeHash))
    : undefined
  const cacheHit = cachedRefs !== undefined && archiveNoteRefsValid(root, cachedRefs)
  const archiveNoteRefs = cacheHit ? undefined : new Set<string>()
  const backlogRoot = join(root, '_backlog')
  const problems = backlogLivenessProblems(backlogRoot, {
    skipArchivePools: cacheHit,
    archiveNoteRefs,
  })
  if (problems.length === 0) {
    if (!cacheHit && !noCache && snapshot !== undefined && codeHash !== undefined && archiveNoteRefs !== undefined) {
      writeArchiveCache(root, 'backlog-liveness', BACKLOG_CACHE_VERSION, {
        version: BACKLOG_CACHE_VERSION,
        rootReal: snapshot.rootReal,
        codeHash,
        trees: snapshot.trees,
        archiveNoteRefs: [...archiveNoteRefs].sort(),
      })
    }
    for (const msg of backlogGcPressureWarnings(backlogRoot)) {
      warn?.('backlog-gc-due', msg)
    }
    ok(
      'backlog-liveness（制度目录/分池 README、卡头、关闭判断、method 形状、递归索引、'
      + '研究题两级索引、归档去向 note/rejected、五道门、ledger/水位/触发器）',
    )
  } else {
    fail('backlog-liveness', problems.join('；'))
  }
}
