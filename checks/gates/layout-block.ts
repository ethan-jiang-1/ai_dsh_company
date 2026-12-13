// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；改 AGENTS.md 布局面或仓根目录后跑 pnpm test:checks。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, splitGfmTableCells } from '../../tools/lib/core/repo-markdown.ts'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import { FIXTURE_PATH, RETIRED_PATHS, RUNTIME_PREFIXES } from './bare-path.ts'
import { gitIgnoredRelPaths, matchesPathPrefix, normalizeRelPath } from './lib/repo-closed.ts'
import { indexGitlinks, worktreeFiles, type GateContext } from './lib/worktree-files.ts'

// ── 2d-quater. 入口布局块门禁（layout-block，2026-10-10 立；2026-11-29 退役 CLAUDE 软链要求；
//    2026-12-09 双向化：根部目录准入）───────────────────────────────────────────
// 为什么（正向）：AGENTS.md 的布局面是 fresh agent 第一眼指针块，必须机械校验每条路径真实存在。
// 为什么（反向，2026-12-09 用户令「以后根部要进 git 的目录必须和人商量」）：布局表就是**根部目录的
//   唯一准入清单**。此前只查「表 → 盘」，不查「盘 → 表」：不了解目录结构的 agent 在根部随手建
//   `scratch/`、`out/`，`pnpm verify` 照样全绿到 push，等发现时已进 git 历史并被多处引用（最难清）。
//   反向校验把「新建根部目录」变成一次显式决定：先在布局表登记（= 与维护者商定的可见 diff），否则红。
// 规则（一表两向）：
//   ① 正向：`## 布局` 节内 fenced 布局块首列路径 / 表格链接必须真实存在（≥1 条命中，零命中判红防空转）；
//   ② 反向：工作树（tracked + untracked 非 ignored = 会进 git 的面）里每个顶层目录都必须在布局表登记；
//      未登记即红，点名目录 / 件数 / 样例文件，并给出正路（先与维护者商定 → 加行）。
//      不进 git 的根部目录（`runtime/`、`node_modules/` 等 ignored）不参与——它们本来就不属于 tracked 契约。
//   ③ 反向只认目录（含根级 gitlink/子模块：`indexGitlinks` 把 `ls-files` 里的 160000 条目也当目录）；
//      根目录下的 manifest/config 文件不在射程（见 Note「未覆盖轴」），避免把一次 `tsconfig.*.json` 实验判成架构漂移。
// 实现约束：目录声明面从解析结果派生（不另立常量清单），所以布局表加一行 = 准入一处，不存在第二本账；
//   工作树枚举走 `worktreeFiles`（tracked + untracked 非 ignored），因此「先 verify 再 git add」也能提前红。
// 负例留证 2026-10-10：布局块临时插 `vendor/README.md` 行 → `FAIL layout-block: AGENTS.md:N → \`vendor/README.md\` 不存在`；还原即绿。
// 负例留证 2026-11-29：`tests/checks/gates-negative.test.ts` 写入死路径布局表与无 `## 布局` 节（×0 防空转）→ 红；合法布局表 → 绿。
// 负例留证 2026-12-13（repo-closed 升级）：布局表登记非 runtime 的 gitignored 目录（即使盘上存在）→ `被 git 忽略` 红；`runtime` 裸词豁免双态一致。
// 负例留证 2026-12-09：临时工作树建 `weird/` + 文件 → 红并点名 `weird/（1 项，例 weird/a.md）`；
//   把 `weird/` 写进布局表 → 绿；根级 gitlink（子模块）未登记 → 同样红、登记 → 绿（gates-negative）；
//   `tests/checks/gate-mutation.test.ts` 把准入过滤阉成恒真 → 坏夹具整套漏过。

export function run({ root, ok, fail }: GateContext): void {
  const layoutRel = 'AGENTS.md'
  const layoutPath = join(root, layoutRel)
  if (!existsSync(layoutPath)) {
    fail('layout-block', `${layoutRel} 不在盘上——根入口不许消失`)
    return
  }
  const rawText = readFileSync(layoutPath, 'utf8')
  const layoutSec = headingSections(rawText, { depth: 2 }).find(
    sec => sec.title.includes('布局') || sec.rawTitle.includes('布局'),
  )
  const problems: string[] = []
  /** 布局面登记的顶层目录（反向准入的唯一判据；解析到即登记，与存在性豁免分开）。 */
  const declaredTop = new Set<string>()
  const forwardTargets: Array<{ readonly lineNo: number; readonly raw: string }> = []
  let layoutChecked = 0
  if (layoutSec !== undefined) {
    // 同时支持「## 布局」内的 fenced 目录树与 Markdown 表格，避免被其他节（如命令表）的围栏误截断。
    const rawSecLines = layoutSec.rawBody.split('\n')
    let inFence = false
    for (let idx = 0; idx < rawSecLines.length; idx += 1) {
      const line = rawSecLines[idx] ?? ''
      const lineNo = layoutSec.startLine + 1 + idx
      if (/^\s*```/.test(line)) { inFence = !inFence; continue }
      let raw = ''
      if (inFence) {
        const m = /^(\S+)/.exec(line)
        if (m === null || line.includes('->')) continue
        raw = m[1] ?? ''
      } else if (line.trim().startsWith('|')) {
        const firstCell = splitGfmTableCells(line)[0] ?? ''
        const linkMatch = /\]\((?:\.\/)?([^)#\s]+)\)/.exec(firstCell)
        const codeMatch = /`([^`\s]+)`/.exec(firstCell)
        raw = (linkMatch?.[1] ?? codeMatch?.[1] ?? '').replace(/^\.\//, '')
      }
      if (!raw || FIXTURE_PATH.test(raw)) continue
      const slash = raw.indexOf('/')
      if (slash > 0) declaredTop.add(raw.slice(0, slash))
      if (RUNTIME_PREFIXES.some(p => matchesPathPrefix(raw, p))) continue
      if (RETIRED_PATHS.has(raw)) continue
      layoutChecked++
      forwardTargets.push({ lineNo, raw })
    }
  }
  const ignoredLayout = gitIgnoredRelPaths(root, forwardTargets.map(target => target.raw))
  for (const { lineNo, raw } of forwardTargets) {
    if (ignoredLayout.has(normalizeRelPath(raw))) {
      problems.push(`${layoutRel}:${String(lineNo)} → \`${raw}\` 被 git 忽略（本机有、干净 clone 无——不应进 tracked 布局表）`)
    } else if (!existsSync(join(root, raw))) {
      problems.push(`${layoutRel}:${String(lineNo)} → \`${raw}\` 不存在（布局面指了盘上没有的路径）`)
    }
  }
  if (layoutChecked === 0) {
    problems.push(`${layoutRel} 未解析到任何布局路径（禁止门禁 ×0 空转假绿）`)
  }

  // ── 反向（2026-12-09）：工作树顶层目录必须已在布局表登记 ──────────────────────────
  // 空集不是通过：枚举失败/空结果都 fail-closed，绝不让「没看见目录」伪装成「没有未登记目录」。
  // 布局表都没解析出来时不再跑反向：那是另一条已报的红，反向会把全仓目录都刷成未登记噪声。
  if (layoutChecked > 0) {
    let files: string[] | undefined
    const gitlinks: string[] = []
    try {
      files = worktreeFiles(root)
      gitlinks.push(...indexGitlinks(root))
    } catch (error: unknown) {
      // 枚举失败也要保住已收集的正向问题：分开报，不因一条腿瘸了就把另一条腿的结论吞掉。
      problems.push(`工作树枚举失败（该根不是 git 工作树或 git 不可用）：${errorMessage(error)}`)
    }
    if (files !== undefined) {
      const undeclared = new Map<string, { count: number; sample: string }>()
      const consider = (top: string, sample: string): void => {
        if (declaredTop.has(top)) return
        const hit = undeclared.get(top)
        if (hit === undefined) undeclared.set(top, { count: 1, sample })
        else hit.count += 1
      }
      for (const rel of files) {
        const slash = rel.indexOf('/')
        if (slash > 0) consider(rel.slice(0, slash), rel)
      }
      // 根级 gitlink 在 `ls-files -co` 里可能没有 `/`（只按含 `/` 判目录会漏掉新子模块）。
      for (const rel of gitlinks) {
        const slash = rel.indexOf('/')
        consider(slash > 0 ? rel.slice(0, slash) : rel, `${rel}（子模块 gitlink）`)
      }
      if (files.length === 0 && gitlinks.length === 0) {
        problems.push('工作树枚举结果为空——根部准入校验无法成立（空集不是通过）')
      } else if (undeclared.size > 0) {
        const detail = [...undeclared.entries()]
          .slice(0, 10)
          .map(([dir, hit]) => `${dir}/（${String(hit.count)} 项，例 ${hit.sample}）`)
          .join('；')
        problems.push(
          `根部有 ${String(undeclared.size)} 个未登记目录：${detail}。`
          + '根部目录属于架构面（进不进 git / owner / 生命周期一起定）：先与维护者商定，'
          + '再在 AGENTS.md 布局表登记；不要用 .gitignore 绕过',
        )
      }
    }
  }

  if (problems.length === 0) {
    ok(`layout-block ×${String(layoutChecked)}（布局路径存在性 + 根部目录 ${String(declaredTop.size)} 项准入）`)
  } else {
    fail('layout-block', problems.join('；'))
  }
}
