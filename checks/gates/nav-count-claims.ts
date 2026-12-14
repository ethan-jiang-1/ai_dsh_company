// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections } from '../../tools/lib/core/repo-markdown.ts'
import { walkFilesByExt, type GateContext } from './lib/worktree-files.ts'

// ── 导航面与文档宣言门（合并 nav-count-claims + nav-enumeration + charter-entry + retired-claims）──
// 负例留证 2026-10-12：docs/orient.md 插「右栏五个平台页签」→ FAIL nav-count-claims；tests/README §分区写回枚举行或改名 → FAIL nav-enumeration；还原 → 绿。
// 负例留证 2026-11-25：docs/guides/zz-doc-count.md 写「公司有 6 个 preset」→ FAIL nav-count-claims。
// 负例留证 2026-11-10：删 AGENTS.md / docs/README.md / docs/AGENTS.md /
//   capability-addition-definition 任一 content-charter.md 链接 → FAIL charter-entry；还原 → 绿。
// 负例留证 2026-11-03：在 docs/orient.md 插「company profile 已退役」或「CompanyView.tsx 未注册」→ FAIL retired-claims；还原 → 绿。
const CHARTER = 'docs/contracts/content-charter.md'
const POINTERS = [
  { file: 'AGENTS.md', what: '开工最小路径' },
  { file: 'docs/README.md', what: '书架' },
  { file: 'docs/AGENTS.md', what: '层表' },
  { file: '.agents/skills/capability-addition-definition/SKILL.md', what: '归位 skill' },
]
const CHARTER_LINK = /\]\([^)\n]*content-charter\.md\)/

const CLAIMS = [
  {
    pattern: /company`?\s*profile\s*已退役/,
    claim: 'company profile 已退役',
    truth: '`company` 是产品入口（v3 原生入口）；GUI 安装落当前 profile，CLI 从 web 模板建 company profile',
    since: '2026-11-01 v3',
  },
  {
    pattern: /CompanyView\.tsx[^\n]{0,20}未注册/,
    claim: 'CompanyView.tsx 未注册、仅测试引用',
    truth: 'CompanyView.tsx 已于 2026-11-02 删除（主视图 = Chat + 培养）',
    since: '2026-11-02',
  },
] as const

export function runNavCountClaims({ root, ok, fail }: GateContext): void {
  const contentRoot = join(root, 'packages/company-pack/content')
  if (!existsSync(contentRoot)) {
    fail('nav-count-claims', 'packages/company-pack/content 不在盘上——随包分发的只读内容（手册/模板/默认章程）是页签计数声明的主要注入面，不许消失')
    return
  }
  const walkNavMd = (dir: string): string[] => (!existsSync(dir) || !lstatSync(dir).isDirectory()
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const p = join(dir, entry.name)
      if (entry.isDirectory()) return ['node_modules', '.git', 'lib'].includes(entry.name) ? [] : walkNavMd(p)
      return entry.name.endsWith('.md') ? [p.slice(root.length + 1)] : []
    }))
  const COUNT_PHRASE = /[两二三四五六七八九十0-9]+ *个? *(?:公司|平台)?页签/
  const PRESET_COUNT_PHRASE = /[两二三四五六七八九十0-9]+ *个? *(?:公司角色|公司 preset|support preset|preset 文件)/
  const DOC_COUNT_PHRASE = /[（(][0-9]+ *篇 *[）)]|(?<![A-Za-z0-9_])(?:notes|_backlog)\/[^\n]{0,8}?[0-9]+ *篇/
  const navCountFiles = [...new Set([
    ...walkNavMd(join(root, 'docs')),
    ...walkNavMd(join(root, 'packages/company-pack/content')),
    'AGENTS.md', 'README.md', 'packages/company-pack/README.md', 'tools/dev/overlays/company.overlay.yml',
  ])].filter(f => existsSync(join(root, f)))
  const navCountFailures: string[] = []
  for (const rel of navCountFiles) {
    const lines = readFileSync(join(root, rel), 'utf8').split('\n')
    lines.forEach((line, i) => {
      const m = COUNT_PHRASE.exec(line)
      if (m !== null) {
        const msg = `${rel}:${String(i + 1)} → 页签计数声明「${m[0]}」（计数随切片增长必过期；写法 = 全部公司页签 / 清单 = 注册面）`
        navCountFailures.push(msg)
        fail('nav-count-claims', msg)
      }
      const p = PRESET_COUNT_PHRASE.exec(line)
      if (p !== null) {
        const msg = `${rel}:${String(i + 1)} → preset 计数声明「${p[0]}」（清单 = presets/ 目录；数量随增员必过期）`
        navCountFailures.push(msg)
        fail('nav-count-claims', msg)
      }
      const d = DOC_COUNT_PHRASE.exec(line)
      if (d !== null) {
        const msg = `${rel}:${String(i + 1)} → 文档篇数计数声明「${d[0]}」（库存篇数随目录增长必过期；写法 = 清单=目录本身 / 体量用 find … | wc -l 现算）`
        navCountFailures.push(msg)
        fail('nav-count-claims', msg)
      }
    })
  }
  if (navCountFailures.length === 0) {
    ok(`nav-count-claims ×${String(navCountFiles.length)}（导航面零页签/文档篇数/preset 计数声明；数量随切片增长必过期）`)
  }
}

function runNavEnumeration({ root, ok, fail }: GateContext): void {
  const navRel = 'tests/README.md'
  if (!existsSync(join(root, navRel))) {
    fail('nav-enumeration', `${navRel} 不在盘上——导航文档不许消失（内容该搬去哪就搬，文件本身留着）`)
    return
  }
  const navText = readFileSync(join(root, navRel), 'utf8')
  const section = headingSections(navText, { depth: 2 }).find(item => item.rawTitle === '分区')
  if (section === undefined) {
    fail('nav-enumeration', `${navRel} 缺「## 分区」节——导航骨架被破坏（navigation-assets.spec 同观）`)
    return
  }
  const bad = section.structuralBody.split('\n')
    .map((line, i) => ({ line, no: section.startLine + 1 + i }))
    .filter(({ line }) => /(?:^|[\s|（(])[a-z0-9-]+(?: \/ [a-z0-9-]+){2,}/.test(line) || /[a-z0-9-]+\.spec\.ts/.test(line))
  const first = bad[0]
  if (first === undefined) {
    ok('nav-enumeration（§分区 无枚举清单/spec 名——清单的家 = 目录本身）')
  } else {
    fail('nav-enumeration', `${navRel}:${String(first.no)} → 枚举清单/spec 名（清单的家 = 目录本身）：${first.line.trim().slice(0, 80)}`)
  }
}

function runCharterEntry({ root, ok, fail }: GateContext): void {
  if (!existsSync(join(root, CHARTER))) {
    fail('charter-entry', `${CHARTER} 不在盘上——内容宪章是归位规则的唯一家（文件不许消失：内容该搬就搬，壳留着）`)
    return
  }
  const problems: string[] = []
  for (const { file, what } of POINTERS) {
    if (!existsSync(join(root, file))) {
      problems.push(`${file} 缺失（${what}：入口面不许消失）`)
      continue
    }
    if (!CHARTER_LINK.test(readFileSync(join(root, file), 'utf8'))) {
      problems.push(`${file} 未以 Markdown 链接指向 content-charter.md（${what}；纯文本提及不算入口）`)
    }
  }
  if (problems.length === 0) {
    ok('charter-entry（宪章在场 + 四处入口：文档链 3 + 归位 skill 1）')
  } else {
    fail('charter-entry', problems.join('；'))
  }
}

function runRetiredClaims({ root, ok, fail }: GateContext): void {
  const files = ['AGENTS.md', 'README.md', 'tests/README.md', 'checks/README.md', 'packages/company-pack/README.md',
    ...walkFilesByExt(join(root, 'docs'), ['.md'], 'docs'),
  ].filter(rel => existsSync(join(root, rel)))
  const problems: string[] = []
  for (const rel of files) {
    const lines = readFileSync(join(root, rel), 'utf8').split('\n')
    lines.forEach((line, index) => {
      for (const entry of CLAIMS) {
        if (!entry.pattern.test(line)) continue
        problems.push(
          `${rel}:${String(index + 1)} → 已证伪断言「${entry.claim}」（${entry.since} 起不成立；`
          + `现行事实 = ${entry.truth}）——删掉/改写成现行事实，别把旧结论留在活跃面`,
        )
      }
    })
  }
  if (problems.length === 0) {
    ok(`retired-claims ×${String(files.length)}（活跃面零已证伪断言；清单 ${String(CLAIMS.length)} 条）`)
  } else {
    fail('retired-claims', problems.join('；'))
  }
}

export function run(ctx: GateContext): void {
  runNavCountClaims(ctx)
  runNavEnumeration(ctx)
  runCharterEntry(ctx)
  runRetiredClaims(ctx)
}
