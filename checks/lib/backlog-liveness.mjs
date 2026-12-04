// 背压活状态检查（2026-10-10 从 checks/run-gates.mjs 原样挪入；卡「两处重复收成模块」）。
// 状态：常驻
// 何时跑：改 `_backlog/` 制度目录、卡头、索引，或改本文件后 → `node checks/run-gates.mjs`
//   （门禁行 `backlog-liveness（…）`）+ `npx vitest run tests/tools/backlog-liveness.spec.ts`。
//
// 为什么从门禁文件里挪出来：这道检查只有两个调用方——门禁**运行**它、spec **断言**它；原先 spec 靠
//   切 `checks/run-gates.mjs` 的源码字符串 + `vm` 求值来拿到函数，改一处注释就会让 spec 假红（实测
//   边界字符串 `// Runner stays in the owning gate;` 一改就抛 "function boundary missing"）。
//   挪进 lib 后 spec 直接 import，判据仍在同一个函数里（没有第二份实现）。
//
// 函数体逐字是门禁里的原文（含原有的「为什么」注释）——本卡只搬位置，不改判据、不改问题句。
// 2026-10-12（借鉴卡 _backlog/_archive/settled_issues/2026-10-12-backlog-process-made-explicit.md 落地）：修订判据——
//   ① 缺陷轨「活跃」改名「调查中」并扩到四活跃值（修复就绪/修复已落地/等人拍板）；② 新增状态行↔
//   frontmatter 镜像互查；③ 问题卡状态行「毕业：」封闭头。制度唯一家 = _backlog/README.md
//   「双轨状态生命周期」「缺陷的通道」；负例留证见新增块注释。
// 2026-11-10（卡 _backlog/issues/2026-11-10-materiality-and-trace-decision.md 落地）：归档卡 `去向=note` 的落点
//   必须解析到 notes/ 下真实文件（见下方 settled_issues 分支的检查块；负例留证 = checks/gates/backlog-liveness.mjs 头注）。
// 2026-11-30（issue→note 边界）：归档 `去向=note`、卡 `opened ≥ 2026-11-03`（去向封闭集生效日）时，目标 Note
//   必须有 `Owns`/`Pin`。为什么：note 不是材料性的默认落款；三问准入的机械面 = 目标 Note 的三边。
//   三边自 2026-11-30 收口后不按 Note 日期豁免；`notes/archived/` 冻结件判不了也改不了 → 豁免（在 noteEdgeProblems 内判）。
// 2026-12-04（ADR 负知识闭环）：归档 `去向=rejected`、卡 `opened ≥ 2026-12-04`（不限于 `毕业：做`，覆盖 不做/消化/以后做/做）时，
//   落点必须解析到 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件（无链/inline code/自链/错目录均红；旧卡按 opened 豁免）。
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { markdownLinkTargets } from '../../tools/lib/core/markdown-links.mjs'
import { parseFrontmatter, sectionBody as readSectionBody, structuralLines } from '../../tools/lib/core/repo-markdown.mjs'
import { noteEdgeProblems } from '../../tools/lib/core/agent-note-edges.mjs'
import { AGENT_NOTE_CLASSES, NOTE_FILE, isCalendarDate } from '../../tools/lib/core/agent-note-tree.mjs'

export function backlogLivenessProblems(backlogRoot) {
  const problems = []
  const effectiveDate = '2026-10-09'
  // 归档卡的 `去向` 落点以 notes/ 为基准（本仓布局 = <repo>/_backlog + <repo>/notes）。
  const notesRoot = resolve(backlogRoot, '..', 'notes')
  const repoRoot = resolve(backlogRoot, '..')
  const pools = ['issues', 'bugs', 'research', 'methods', '_archive/settled_issues',
    '_archive/suspended_issues', '_archive/fixed_bugs', '_archive/suspended_bugs',
    '_archive/research', '_archive/legacy']
  const isDir = path => existsSync(path) && lstatSync(path).isDirectory()
  const isFile = path => existsSync(path) && lstatSync(path).isFile()
  for (const dir of ['', '_archive', ...pools]) {
    const full = join(backlogRoot, dir)
    const where = `_backlog${dir ? `/${dir}` : ''}`
    if (!isDir(full)) problems.push(`${where} 制度目录缺失或不是目录`)
    if (!isFile(join(full, 'README.md'))) problems.push(`${where}/README.md 必需索引缺失或不是文件`)
  }
  const markdownFiles = (dir, prefix = '') => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return markdownFiles(full, join(prefix, entry.name))
    // 符号链接文件与 markdown-links 的源文件 walker 同口径纳入（目录 symlink 两边都不跟随）。
    const file = entry.isFile() || entry.isSymbolicLink() && existsSync(full) && statSync(full).isFile()
    // `AGENTS.md` = 平台按目录注入的门牌，不是卡：没有 frontmatter、不进索引、不参与状态纪律。
    // 2026-11-14（fix-evidence）：`_backlog/bugs/` 与 `_archive/fixed_bugs/` 各加一份门牌，
    // 让迁卡动作发生时规则就在上下文里；没有这条跳过会把门牌当卡报到「缺 frontmatter」。
    if (file && entry.name === 'AGENTS.md') return []
    return file && entry.name.endsWith('.md') ? [join(prefix, entry.name)] : []
  })
  const statuses = {
    // 2026-11-02（五道门落地）：问题轨加 `待落地`——结论已定、门票与去向已写、尚未交付。
    //   它是「已过定性门」，不是任务追踪器：执行可见性归会话 plan/todo（D001 输掉的方案：issue 设 `落地中`）。
    issues: ['推敲中', '待落地', '等人拍板'],
    // 2026-10-12（借鉴卡落地）：缺陷轨四活跃值——「活跃」改名「调查中」（与目录「活跃清单」撞词），
    //   修复就绪 = 门票且授权的翻转点，修复已落地 = 修复落树、验收未满，等人拍板 = 通道/用户选择。
    bugs: ['调查中', '修复就绪', '修复已落地', '等人拍板'],
    '_archive/settled_issues': ['已结'], '_archive/suspended_issues': ['叫停'],
    // 2026-11-22（用户决定：BUG-* 卡统一住已修区）：`已结` 也允许住 `_archive/fixed_bugs/`——
    //   「撤回/非缺陷」卡（反证、测试选址、spec 误用）按缺陷编号命名、按缺陷轨归档，但**不声称 `已修`**
    //   （`fix-evidence` 只认 `已修`，翻 `已修` 就得凭空补 `## 修复证据`，实测红）。
    //   规则正文 = `_backlog/_archive/fixed_bugs/AGENTS.md`（迁卡门牌）+ `notes/implemented/process/2026-11-22-retracted-bugs-in-fixed-bugs.md`（理由与备选）；本处只证形状。
    '_archive/fixed_bugs': ['已修', '已结'], '_archive/suspended_bugs': ['待修'],
  }
  const topicByDir = { positioning: '定位', upstream: '上游', 'tech-exploration': '技术' }
  const isFresh = (name, undated = true) => {
    // Both the existing YYYY-MM-DD filenames and the borrowed YYMMDD card names are accepted.
    const long = /^(\d{4}-\d{2}-\d{2})-/.exec(basename(name))
    const short = /^(\d{2})(\d{2})(\d{2})-/.exec(basename(name))
    const date = long?.[1] ?? (short ? `20${short[1]}-${short[2]}-${short[3]}` : undefined)
    // Undated new material cannot use the historical exemption.
    return date === undefined ? undated : date >= effectiveDate
  }
  const frontmatter = (text, where) => {
    const parsed = parseFrontmatter(text)
    if (!parsed.present) { problems.push(`${where}:1 缺 frontmatter`); return }
    if (parsed.error !== undefined || parsed.data === null) {
      problems.push(`${where}:1 ${parsed.error ?? 'frontmatter 须为字段映射'}`)
      return
    }
    return parsed.data
  }
  // ── 五道门（2026-11-02 立）：状态 ↔ 出口物的机械耦合 ─────────────────────────────
  // 规则正本 = _backlog/README.md「五道门」；本块只证形状，不证结论对不对。
  // 去向 = 封闭集值（形如 `> **结论/去向**：note — notes/implemented/…`），不是散文：
  //   散文里的「用户已拍板…」不可枚举；窄到 6 个词，机器才知道这张卡该去哪儿。
  const DESTINATIONS = ['rfc', 'note', 'implementation', 'pending', 'none', 'rejected']
  const GRADUATED = ['rfc', 'note', 'implementation']
  const headStructuralLines = text => structuralLines(text)
    .filter(item => item.lineNumber <= 12 && item.structural)
    .map(item => item.text)
  const headText = text => headStructuralLines(text).join('\n').replaceAll('**', '')
  const findStatusLine = text => headStructuralLines(text)
    .find(line => line.trimStart().startsWith('>') && line.includes('状态：'))
  const destination = head => /去向\s*[:：=＝]\s*`?([a-z][a-z-]*)/.exec(head)?.[1] ?? ''
  /** 卡头引用块行（前 12 结构行中以 `>` 开头的元数据行，排除第 12 行起的正文段落如 `**问题与期望结果：**`）。 */
  const headQuoteLines = text => headStructuralLines(text)
    .filter(line => line.trimStart().startsWith('>'))
    .map(line => line.replaceAll('**', ''))
  /** 仅移除含「去向」的成对反引号行内代码 span（严格自左向右配对，防止前后两个独立 span 的边界反引号跨段吃掉真实 `去向：` 字段）。 */
  const stripInlineDestCode = line =>
    line.replace(/(`+)([^\n]*?)\1/g, (match, _ticks, body) => (body.includes('去向') ? '' : match))
  /** 提取卡头引用块中全部字段级 `去向：` 原始 token（用于 2026-12-04 起严查封闭集与多行一致）。 */
  const destinationTokens = (text) => {
    const out = []
    for (const line of headQuoteLines(text)) {
      const stripped = stripInlineDestCode(line)
      for (const m of stripped.matchAll(/(?:^>|\s|[｜|]|结论\/)去向\s*[:：=＝]\s*`?([^\s—–|｜，。；`（(]+)/g)) {
        out.push(m[1])
      }
    }
    return out
  }
  /** 提取卡头引用块中全部 `去向` 行及其紧邻 `>` 折行续行，防多行 blockquote 链接被丢弃且不误抓正文段落。 */
  const extractDestinationBlock = (text) => {
    const lines = headStructuralLines(text).map(line => line.replaceAll('**', ''))
    const out = []
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trimStart()
      if (!trimmed.startsWith('>')) continue
      const stripped = stripInlineDestCode(lines[i])
      if (!/(?:^>|\s|[｜|]|结论\/)去向\s*[:：=＝]/.test(stripped)) continue
      out.push(lines[i])
      for (let j = i + 1; j < lines.length; j += 1) {
        const next = lines[j].trimStart()
        if (!next.startsWith('>')) break
        const content = next.slice(1).trim()
        if (content === '' || /^(?:立卡|状态|毕业|审查|结论\/去向|去向)\s*[:：=＝]/.test(content)) break
        out.push(lines[j])
      }
    }
    return out.join('\n')
  }
  /** 校验归档卡 `去向=note` 的落点存在且目标 Note 满足 `Owns`/`Pin` 三边。 */
  const checkNoteDestination = (full, text, where) => {
    const destBlock = extractDestinationBlock(text)
    const noteTargets = [...markdownLinkTargets(full, destBlock)].filter((target) => {
      const inside = relative(notesRoot, target)
      return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside) && isFile(target)
    })
    if (noteTargets.length === 0)
      problems.push(`${where}:${lineOf(text, '去向')} 归档「去向=note」的落点未解析到 notes/ 下的真实文件——写 Markdown 链接到 Note（链到卡自己/inline code/散文都顺不上理由）`)
    if (noteTargets.length > 0) {
      const target = noteTargets[0]
      const missing = noteEdgeProblems({
        root: repoRoot,
        file: relative(repoRoot, target),
        text: readFileSync(target, 'utf8'),
        date: '',
        lifecycle: 'implemented',
      }).filter(problem => problem.includes('Owns') || problem.includes('Pin'))
      if (missing.length > 0) {
        problems.push(`${where}:${lineOf(text, '去向')} 归档「去向=note」的目标 Note 未满足三边：${missing.join('；')}`)
      }
    }
  }
  const lineOf = (text, needle) => {
    const lines = structuralLines(text)
    const hit = lines.find(item => item.structural && item.text.includes(needle))
      ?? lines.find(item => item.text.includes(needle))
    return hit ? hit.lineNumber : 1
  }
  // 「非空 ## 节」= 门票的形状锚：统一消费 `repo-markdown` 的 GFM AST 结构节读取（围栏示例内的标题与字段不算）。
  const EXECUTABLE = /`(?:pnpm|node|git|rg|source|npx)\s+[^`\n]+`|Given\/When\/Then|\bassert\b/
  // 复现节的形状锚：命令住围栏或行内 code；命令词后带 `:` 的是输出（node:/sh:/curl:/git:），不算。
  //   裸命令行不算——模板要求放进围栏/行内 code；纯散文 / 常见输出前缀同样不算（opened ≥ 2026-11-15）。
  //   已知边界：`git version …` / `npm ERR! …` 这类命令词+空格的 output 行仍可能过——门只查形状，语义靠人/盲审。
  const REPRO_WORD = String.raw`(?:pnpm|npm|node|npx|tsc|tsdown|vitest|sh|source|git|rg|curl|dsh|bash|python3?)`
  const REPRO_BIN = String.raw`(?:[^\s]*\/)?node_modules\/\.bin\/[^\s]+`
  const REPRO_CMD = String.raw`(?:${REPRO_WORD}(?![:\w.-])|${REPRO_BIN}(?![:\w.-]))(?:[ \t]+\S)?`
  const REPRO_ARTIFACT = new RegExp(
    String.raw`(?:^|\n)[ \t]*\x60{3}[^\n]*\n(?:[^\n]*\n)*?[ \t]*(?:\$ |PS> )?(?:(?:cd[ \t]+[^\n&]+[ \t]*&&[ \t]*)*)${REPRO_CMD}` +
    '|\\x60[^\\x60\\n]*?' + REPRO_CMD + '[^\\x60\\n]*\\x60|Given\\/When\\/Then|\\bassert\\b',
  )
  const sectionBody = (text, heading, options) => (readSectionBody(text, heading, options) ?? '').trim()
  // Source graduation checks inspect only the first 12 lines: historical discussion is not a verdict.
  const closureSignals = [
    /可关闭\s*[：:=＝]\s*是\s*(?=[｜|\n（(]|$)/,
    /关闭条件(?:判断)?\s*[：:=＝]\s*(?:已满足|已通过|已过)\s*(?=[｜|\n（(]|$)/,
    /毕业门(?:判断)?\s*[=＝]\s*(?:已过|已通过|已毕业)/,
    /状态：\s*(?:已全部实施|已消化|已毕业|已完成|已实施)/,
    /状态：\s*[^｜|\n]*已交付\s*(?=｜|$)/,
  ]
  for (const pool of pools) {
    const fullDir = join(backlogRoot, pool)
    if (!isDir(fullDir)) continue
    const files = markdownFiles(fullDir)
    // ── 研究题模型（2026-10-30）：索引 → 题名页 → 材料两级所有权 ─────────────────────
    // 规则正本 = _backlog/research/README.md「一个研究题长什么样」与 _archive/research/README.md「归档规则」。
    // 为什么：研究按"研究题目录 + 题名页 README.md"组织；shelf 索引一题一行（链题名页），材料由题名页
    //   逐份点名。旧判据是"每份 .md 直接进 shelf 索引"，加题名页后会把索引变成逐文件清单（与
    //   "一处事实一个家"冲突，_archive/README.md 曾因此把研究列两遍）。
    // 判据（只证形状，不证证据质量）：题名页在场；`> 问题` / `> 消费者` / `> 产出的卡` 三行在场；归档
    //   题名页另有 `> 归档：YYYY-MM-DD`；题名页被 shelf 索引按解析后路径链接；材料被自己题名页按解析后
    //   路径链接（散文点名不算，与其它桶反 prose 口径一致）；shelf 根不落平铺材料。
    // 题目录 = shelf 根的目录（空目录/纯资产目录同样要求题名页）；目录 symlink 不跟随即不视为题。
    // 负例留证 2026-10-30（真树植入，`pnpm verify` 原话；逐条还原即绿）：
    //   ① 删 `_archive/research/collaboration/README.md` → `… 缺题名页——研究题必须有题名页（问题 / 消费者 / 产出的卡 / 材料）`；
    //   ② 删 agent-cultivation 题名页的「> 产出的卡：」行 → `…:1 缺「> 产出的卡：」行——题名页要回答研究什么、服务谁、产出了什么`；
    //   ③ notes-consistency 材料链接改成散文 → `… 未在题名页 notes-consistency/README.md 中被点名——材料清单必须与盘上一致`；
    //   ④ 归档索引删掉 repo-hygiene 行 → `… 未被 _archive/research/README.md 索引链接点名——索引按题名页一行登记，不按文件`；
    //   ⑤ 删 run-bundle 题名页的「> 归档：」行 → `…:1 缺「> 归档：YYYY-MM-DD」行——归档题名页要记下归档日`；
    //   ⑥ 材料移回 shelf 根 → `… 平铺在 shelf 根——研究材料必须住进题名目录（_backlog/_archive/research/<slug>/）`。
    //   ⑦ 建只有 png 的 `_archive/research/zz-probe/`（无题名页）→ `_backlog/_archive/research/zz-probe/README.md 缺题名页——…`；
    //   ⑧ `zz-probe/2026-10-30-zz-symlink.md` 符号链接到无头文件（题名页已点名）→ `…:1 缺 frontmatter`（旧 walker 会静默跳过）。
    //   spec 夹具 = tests/tools/backlog-liveness.spec.ts 的研究题五例（题名页/三行/归档日、散件与索引、两级反散文、
    //   目录枚举、symlink 文件）。
    const researchPool = pool.endsWith('research')
    const indexPath = researchPool ? `${pool}/README.md`
      : pool.startsWith('_archive/') ? '_archive/README.md' : `${pool}/README.md`
    const indexFile = join(backlogRoot, indexPath)
    const indexed = isFile(indexFile) ? markdownLinkTargets(indexFile) : new Set()
    if (researchPool && isFile(indexFile)) {
      // 题名页三行 = 名头的形状；缺一行就是没交代清楚（问题 / 服务谁 / 长出了什么）。
      const topics = new Set(readdirSync(fullDir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
        .map(entry => entry.name))
      for (const topic of topics) {
        const bannerFull = join(fullDir, topic, 'README.md')
        const bannerWhere = `_backlog/${pool}/${topic}/README.md`
        if (!isFile(bannerFull)) {
          problems.push(`${bannerWhere} 缺题名页——研究题必须有题名页（问题 / 消费者 / 产出的卡 / 材料）`)
          continue
        }
        const banner = readFileSync(bannerFull, 'utf8')
        const bannerStructural = structuralLines(banner)
          .filter(item => item.structural)
          .map(item => item.text)
        for (const field of ['问题', '消费者', '产出的卡']) {
          const fieldRe = new RegExp(`^>\\s*${field}[：:]`)
          if (!bannerStructural.some(line => fieldRe.test(line)))
            problems.push(`${bannerWhere}:1 缺「> ${field}：」行——题名页要回答研究什么、服务谁、产出了什么`)
        }
        if (pool.startsWith('_archive/') && !bannerStructural.some(line => /^>\s*归档[：:]\s*\d{4}-\d{2}-\d{2}/.test(line)))
          problems.push(`${bannerWhere}:1 缺「> 归档：YYYY-MM-DD」行——归档题名页要记下归档日`)
        // 2026-11-02（五道门落地）：题名页是工作项，有自己的位置（调研中 → 已定性）；
        //   归档题名页是冻结层，不回填。材料无 status（上面研究分支另查反向）。
        if (!pool.startsWith('_archive/')) {
          const bannerFm = parseFrontmatter(banner)
          if (!bannerFm.present) {
            problems.push(`${bannerWhere}:1 缺 frontmatter（status: 调研中|已定性 + opened: YYYY-MM-DD）——题名页是工作项，材料才是证据`)
          } else {
            const head = frontmatter(banner, bannerWhere)
            if (head) {
              const keys = Object.keys(head)
              if (keys[0] !== 'status') problems.push(`${bannerWhere}:2 frontmatter 首字段须为 status`)
              else if (!['调研中', '已定性'].includes(String(head.status))) problems.push(`${bannerWhere}:2 status ${JSON.stringify(head.status)} 不属于题名页（调研中|已定性）`)
              if (!/^\d{4}-\d{2}-\d{2}$/.test(String(head.opened ?? ''))) problems.push(`${bannerWhere}:1 缺 opened: YYYY-MM-DD`)
              if (head.status === '已定性' && !bannerStructural.some(line => /^>\s*结论[：:]\s*\S/.test(line)))
                problems.push(`${bannerWhere}:1 「已定性」缺「> 结论：」行——定性门要求能一句话说出结论`)
            }
          }
        }
        if (!indexed.has(resolve(bannerFull)))
          problems.push(`${bannerWhere} 未被 ${indexPath} 索引链接点名——索引按题名页一行登记，不按文件`)
        const materialLinks = markdownLinkTargets(bannerFull, banner)
        for (const name of files) {
          if (name.split('/')[0] !== topic || basename(name) === 'README.md') continue
          if (!materialLinks.has(resolve(fullDir, name)))
            problems.push(`_backlog/${pool}/${name} 未在题名页 ${topic}/README.md 中被点名——材料清单必须与盘上一致`)
        }
      }
      // shelf 根只放索引；材料一律住题名目录（散件会让"题"这个概念失效）。
      for (const name of files) {
        if (name.includes('/') || basename(name) === 'README.md') continue
        problems.push(`_backlog/${pool}/${name} 平铺在 shelf 根——研究材料必须住进题名目录（_backlog/${pool}/<slug>/）`)
      }
    }
    for (const name of files.filter(name => basename(name) !== 'README.md')) {
      const full = join(fullDir, name)
      const where = `_backlog/${pool}/${name}`
      if (!researchPool && !indexed.has(resolve(full))) problems.push(`${where} 未被 ${indexPath} 索引链接点名`)
      const text = readFileSync(full, 'utf8')
      if (pool === 'issues' || pool === 'bugs') {
        const head = headText(text)
        if (closureSignals.some(signal => signal.test(head))) {
          problems.push(`${where}:1 声明可关闭/关闭条件已满足却仍在活跃区；移至 _archive/${pool === 'issues' ? 'settled_issues' : 'fixed_bugs'}/ 并同步索引`)
        }
      }
      if (pool === '_archive/legacy') continue
      const hasHead = parseFrontmatter(text).present
      // Active issue/bug headers are migrated now; old archived prose and research keep their text.
      if (pool !== 'issues' && pool !== 'bugs' && pool !== 'methods' && !hasHead && !isFresh(name, !pool.startsWith('_archive/'))) continue
      const data = frontmatter(text, where)
      if (!data) continue
      const keys = Object.keys(data)
      if (statuses[pool]) {
        if (keys[0] !== 'status') problems.push(`${where}:2 frontmatter 首字段须为 status`)
        else if (!statuses[pool].includes(String(data.status))) problems.push(`${where}:2 status ${JSON.stringify(data.status)} 不属于此桶`)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.opened ?? ''))) problems.push(`${where}:1 缺 opened: YYYY-MM-DD`)
        if (pool.endsWith('bugs') && !['P0', 'P1', 'P2'].includes(data.severity)) problems.push(`${where}:1 缺 severity: P0/P1/P2`)
      }
      // 2026-11-22：`已结` 住 fixed_bugs 是「没有系统面改动」的自述，必须与撤回结论同时在场。
      //   为什么：不加这道锚，`已结` 就成了逃 `fix-evidence` 的暗门（把修不动的卡翻成已结即可跳过证据）。
      //   负例留证 2026-11-22（真卡植入，实跑原话）：
      //     ① 三张撤回卡（BUG-140/150/288）搬进 fixed_bugs 且保持 `已结` → 不报「不属于此桶」，本门绿；
      //     ② BUG-150 卡头删掉「撤回」→ `…:1 已结卡住 fixed_bugs 必须在卡头写明「撤回」或「非缺陷」——否则是用 已结 逃 fix-evidence` 红；
      //     ③ 同一张卡改 `status: 调查中` → `…:2 status "调查中" 不属于此桶` 红；
      //     ④ 同一张卡改 `status: 已修` 而不加 `## 修复证据` → `fix-evidence: … 缺「## 修复证据」（已修卡必须给改动面/红/绿/提交）` 红。
      if (pool === '_archive/fixed_bugs' && data.status === '已结' && !/撤回|非缺陷/.test(headText(text)))
        problems.push(`${where}:1 已结卡住 fixed_bugs 必须在卡头写明「撤回」或「非缺陷」——否则是用 已结 逃 fix-evidence`)
      // 2026-11-02（五道门落地）：门票与去向的守卫——状态声称到了门口，出口物就必须在场。
      //   负例留证见本文件头「五道门」块的 ①–③；规则正本 = _backlog/README.md「五道门」表。
      if (pool === 'issues' && data.status === '待落地') {
        const graduation = (/毕业：\s*([^｜|\n]+)/.exec(headText(text))?.[1] ?? '').trim()
        if (graduation && !graduation.startsWith('做'))
          problems.push(`${where}:1 「待落地」只用于「毕业：做」——${graduation} 类结论直接归档，不占落地门`)
        const acceptance = sectionBody(text, '验收标准')
        if (!acceptance)
          problems.push(`${where}:${lineOf(text, '## 验收标准')} 「待落地」卡缺非空 ## 验收标准——门票由格式承载，写不出就不许进落地`)
        else if (String(data.opened ?? '') >= '2026-11-14' && !EXECUTABLE.test(acceptance))
          problems.push(`${where}:${lineOf(text, '## 验收标准')} 「待落地」卡的 ## 验收标准 没有可执行标记（命令/脚本/Given/assert）——写「测试通过」不算`)
        const dest = destination(headText(text))
        if (!dest) problems.push(`${where}:1 「待落地」卡缺去向值（> **结论/去向**：rfc|note|implementation — <落点>）`)
        else if (!GRADUATED.includes(dest))
          problems.push(`${where}:1 去向「${dest}」不能停在「待落地」——只有 rfc|note|implementation 进落地，其余毕业即归档`)
        if ((dest === 'note' || dest === 'implementation') && String(data.opened ?? '') >= '2026-11-14') {
          const evidence = sectionBody(text, '落地证据')
          if (!evidence) problems.push(`${where}:${lineOf(text, '## 落地证据')} 「待落地」+ 去向 ${dest} 缺非空 ## 落地证据——改了哪些系统面 + 实跑命令`)
          else if (!EXECUTABLE.test(evidence)) problems.push(`${where}:${lineOf(text, '## 落地证据')} ## 落地证据 没有可执行标记（命令/脚本）`)
        }
      }
      if (pool === 'bugs' && (data.status === '修复就绪' || data.status === '修复已落地')) {
        if (!sectionBody(text, '已修判定'))
          problems.push(`${where}:${lineOf(text, '## 已修判定')} 「${data.status}」卡缺非空 ## 已修判定——该翻转即门票，先写判据再翻`)
        // 2026-11-15（缺陷修复方法显性化）：翻修复就绪前，复现/根因证据/同类排查也必须在场。
        //   为什么：修复就绪 = 自授权例外，卡是唯一的事前证据面；只写「已修判定」会让「没复现 /
        //   猜根因 / 没扫同类」照样拿到自授权。门只查形状，不证明证据为真（真证据仍靠 fix-evidence
        //   与独立盲审）。规则唯一家 = _backlog/README.md「缺陷的通道」；步骤 = _backlog/methods/bug-fix.md；模板 = _backlog/bugs/README.md。
        //   复现/根因/同类排查的证据常住房围栏（命令/日志/JSON）；这三节按 raw body 判非空，围栏内容
        //   也算，否则合法卡会被假红。已修判定仍按结构行（判据应是可读的一句，不是示例块）。
        const repro = sectionBody(text, '复现', { structuralOnly: false })
        for (const [heading, label] of [['复现', '红色复现'], ['根因与证据', '根因证据'], ['失败类与同类排查', '同类排查']]) {
          if (!sectionBody(text, heading, { structuralOnly: false }))
            problems.push(`${where}:${lineOf(text, `## ${heading}`)} 「${data.status}」卡缺非空 ## ${heading}——翻门票前先把${label}写在卡上`)
        }
        if (repro && String(data.opened ?? '') >= '2026-11-15' && !REPRO_ARTIFACT.test(repro))
          problems.push(`${where}:${lineOf(text, '## 复现')} 「${data.status}」卡 ## 复现 没有可执行的命令/脚本——命令放进围栏或行内 code；纯散文 / 只贴输出不算`)
      }
      // 2026-11-02（五道门落地）：归档「毕业：做」卡的去向升级为封闭集值 + 审查记录在场。
      //   生效日 = 2026-11-03：规则落地当天及以前的卡按原契约（去向在场即可），不追改已归档正文。
      if (pool === '_archive/settled_issues' && String(data.opened) >= '2026-11-03') {
        const statusLine = findStatusLine(text) ?? ''
        const head = headText(text)
        const isDoCard = /毕业：\s*做/.test(statusLine.replaceAll('**', ''))
        const isModern = String(data.opened) >= '2026-12-04'
        const tokens = isModern ? destinationTokens(text) : []
        const uniqueTokens = [...new Set(tokens)]
        const invalidTokens = uniqueTokens.filter(t => !DESTINATIONS.includes(t))
        if (isDoCard) {
          const dest = isModern ? (uniqueTokens[0] ?? '') : destination(head)
          if (!dest && invalidTokens.length === 0) {
            problems.push(`${where}:1 归档「毕业：做」卡缺去向值（> **结论/去向**：rfc|note|implementation|pending|none|rejected — <落点>）`)
          } else if (dest && !DESTINATIONS.includes(dest)) {
            problems.push(`${where}:1 去向「${dest}」不在封闭集（rfc|note|implementation|pending|none|rejected）`)
          }
          if (!/审查\s*[:：]\s*(agent|用户|跳过)/.test(head))
            problems.push(`${where}:1 归档「毕业：做」卡缺审查记录（状态行写 审查：agent|用户|跳过 — …；跳过要写理由）`)
          // 2026-11-10（材料性与留痕决定点）+ 2026-11-30（三边检查）：`去向=note` 须解析到 notes/ 真实文件且带 Owns/Pin。
          if (dest === 'note' || uniqueTokens.includes('note')) checkNoteDestination(full, text, where)
        }
        // 2026-12-04（ADR 负知识闭环）：opened ≥ 2026-12-04 的任意归档问题卡（不做/消化/以后做/做），
        // 全部非空去向 token 须落封闭集且多行去向值不得互异；声明 `note`/`rejected` 时均校验真实目标文件。
        if (isModern) {
          const reportedDoDest = isDoCard ? (uniqueTokens[0] ?? '') : ''
          for (const bad of invalidTokens) {
            if (isDoCard && bad === reportedDoDest) continue
            problems.push(`${where}:${lineOf(text, '去向')} 去向「${bad}」不在封闭集（${DESTINATIONS.join('|')}）`)
          }
          if (uniqueTokens.length > 1) {
            problems.push(`${where}:${lineOf(text, '去向')} 卡头多个去向值不一致（${uniqueTokens.join(' / ')}）`)
          }
          if (!isDoCard && uniqueTokens.includes('note')) {
            checkNoteDestination(full, text, where)
          }
          if (uniqueTokens.includes('rejected')) {
            const rejectedRoot = join(notesRoot, 'rejected')
            const destBlock = extractDestinationBlock(text)
            const rejectedTargets = [...markdownLinkTargets(full, destBlock)].filter((target) => {
              const inside = relative(rejectedRoot, target).replaceAll('\\', '/')
              if (inside === '' || inside.startsWith('..') || isAbsolute(inside) || !isFile(target)) return false
              const parts = inside.split('/')
              const cls = parts[0] ?? ''
              const fileName = parts[1] ?? ''
              return parts.length === 2
                && AGENT_NOTE_CLASSES.includes(cls)
                && NOTE_FILE.test(fileName)
                && isCalendarDate(fileName.slice(0, 10))
            })
            if (rejectedTargets.length === 0) {
              problems.push(`${where}:${lineOf(text, '去向')} 归档「去向=rejected」的落点未解析到 notes/rejected/<class>/YYYY-MM-DD-<slug>.md 真实文件——写 Markdown 链接到否决 Note（无链/inline code/自链/错目录/非法日期均不算）`)
            }
          }
        }
      }
      // 2026-10-12 立（借鉴卡落地）：状态行↔frontmatter 镜像互查 + 问题卡「毕业：」封闭头。
      // 为什么：frontmatter `status` 是当前阶段的唯一家，状态行是它的镜像 + 历史（章程「双轨状态
      //   生命周期」的分工）——两处不一致 = 读者与门禁各信一份。只查活跃区（issues/bugs）：归档区
      //   离场时按关闭法在状态行补结论与去向，历史卡不回填。🔒 后缀放行（仅用户可判触发的标记）。
      // 「毕业：」封闭头 未定|做|以后做|不做|消化 = 章程关闭条件四结论的倾向词——逼门早命名；它是
      //   倾向不是状态，frontmatter 仍是状态的唯一家。
      // 负例留证 2026-10-12（真树植入，实跑原话，还原即绿；全录见毕业 Note 验证节）：
      //   ① 问题卡 frontmatter 推敲中 + 状态行「状态：等人拍板」→ `状态行「等人拍板」与 frontmatter「推敲中」不一致（镜像互查）` 红；
      //   ② 状态行「毕业：马上做」→ `「毕业：马上做」头不在封闭集（未定|做|以后做|不做|消化）` 红；
      //   ③ 活跃卡无 > 状态行 → `缺状态行（> … ｜ 状态：<frontmatter 值> ｜ …）` 红；
      //   ④ 缺陷卡 frontmatter 旧值 活跃 → `status "活跃" 不属于此桶` 红；
      //   ⑤ 修复就绪卡缺 ## 已修判定 → 当时不报警（承压候选）；2026-11-02 起成为门票检查，
      //      2026-11-15 起还要求 复现/根因与证据/失败类与同类排查（见上方检查块）。
      if (pool === 'issues' || pool === 'bugs') {
        const statusLine = findStatusLine(text)
        if (!statusLine) problems.push(`${where}:1 缺状态行（> … ｜ 状态：<frontmatter 值> ｜ …）`)
        else {
          const token = (/状态：\s*([^｜|\n]+)/.exec(statusLine)?.[1] ?? '').replace(/🔒/g, '').trim()
          if (token !== String(data.status)) problems.push(`${where}:1 状态行「${token}」与 frontmatter「${data.status}」不一致（镜像互查）`)
          if (pool === 'issues') {
            const graduation = /毕业：\s*([^｜|\n]+)/.exec(statusLine)?.[1]?.trim() ?? ''
            if (!graduation) problems.push(`${where}:1 状态行缺「毕业：」字段（封闭头：未定|做|以后做|不做|消化）`)
            else if (!['以后做', '不做', '消化', '未定', '做'].some(head => graduation.startsWith(head)))
              problems.push(`${where}:1 「毕业：${graduation}」头不在封闭集（未定|做|以后做|不做|消化）`)
          }
        }
      } else if (pool.endsWith('research')) {
        if (keys[0] !== 'topic' || typeof data.topic !== 'string' || !data.topic.trim()) problems.push(`${where}:2 frontmatter 首字段须为非空 topic`)
        const topic = topicByDir[name.split('/')[0]]
        if (topic !== undefined && data.topic !== topic) problems.push(`${where}:2 topic 应与子目录匹配（${topic}）`)
        if (typeof data.intent !== 'string' || !data.intent.trim() || /[\r\n]/.test(data.intent)) problems.push(`${where}:1 缺单行非空 intent`)
        // 2026-11-02（五道门落地）：材料是证据不是工作项——状态只住题名页，第二状态源必漂。
        if (!pool.startsWith('_archive/') && 'status' in data) problems.push(`${where}:1 研究材料不设 status——材料是证据，状态只住题名页`)
      } else if (pool === 'methods') {
        if (data.name !== basename(name, '.md')) problems.push(`${where}:2 name 须匹配文件名 ${basename(name, '.md')}`)
        for (const key of ['description', 'whenToUse']) {
          if (typeof data[key] !== 'string' || !data[key].trim()) problems.push(`${where}:1 缺非空 ${key}`)
        }
      }
    }
  }
  return problems
}
