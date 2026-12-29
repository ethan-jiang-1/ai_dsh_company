import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backlogGcPressureWarnings, backlogLivenessProblems } from '../../checks/lib/backlog-liveness.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

// Exercise the owning gate's read-only function without running the repository-wide gate runner.
// 2026-10-10：改为直接 import（原先是切 checks/run-gates.ts 前身源码 + vm 求值，改一处注释就假红）。
const check = backlogLivenessProblems

const scratch = join(ROOT, 'node_modules/.cache/company-backlog-liveness')
const pools = ['issues', 'bugs', 'research', 'methods', '_archive/settled_issues',
  '_archive/suspended_issues', '_archive/fixed_bugs', '_archive/suspended_bugs',
  '_archive/research', '_archive/legacy']
// 2026-11-10：夹具根 = <repo>/ 而不是 <repo>/_backlog——归档卡 `去向=note` 的落点以 <repo>/notes 为基准，
// 只有把 notes/ 摆在 _backlog/ 旁边，落点解析才能被正向验证（负例见文件末的解析用例）。
let repoRoot: string
let root: string
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}
// Note 侧夹具：相对仓库根（= root 的父目录）落文件，路径形状与真实仓一致（notes/implemented/...）。
const putNote = (path: string, text: string) => {
  mkdirSync(dirname(join(repoRoot, path)), { recursive: true })
  writeFileSync(join(repoRoot, path), text)
}
// 研究题与全部活跃/归档子池均自 2026-12-13 起由各自的 `${pool}/README.md` 独占索引。
const index = (pool: string, path: string) => {
  if (pool.endsWith('research')) { put(`${pool}/README.md`, `# Index\n\n[topic](<${path}>)\n`); return }
  const owner = `${pool}/README.md`
  const prev = readFileSync(join(root, owner), 'utf8')
  put(owner, `${prev}\n[material](<${path}>)\n`)
}
// 题名页正例：三行名头 + 材料表；归档题名页另带 `> 归档：` 行。
// 2026-11-02（五道门）：活跃题名页带 frontmatter（status 调研中|已定性 + opened）；归档题名页冻结、不回填。
const banner = ({ archive, lines = [], status = '调研中', opened = '2026-10-09', head = !archive, conclusion, consumer = '—' }: {
  archive?: string
  lines?: string[]
  status?: string
  opened?: string
  head?: boolean
  conclusion?: string
  consumer?: string
} = {}) => [
  ...(head ? ['---', `status: ${status}`, `opened: ${opened}`, '---', ''] : []),
  '# Topic', '',
  '> 问题：这轮研究回答什么',
  `> 消费者：${consumer}`,
  '> 产出的卡：—',
  ...(conclusion ? [`> 结论：${conclusion}`] : []),
  ...(archive ? [`> 归档：${archive}`] : []),
  '', '## 材料', '', ...lines, '',
].join('\n')
// 2026-10-12（借鉴卡落地）：夹具带上 > 状态行（立卡/状态/类型/毕业/可关闭）——镜像互查与
// 「毕业：」封闭头是活状态门禁的一部分，正例夹具必须长成现行模板的样子。
const issue = (extra = '', status = '推敲中', graduation = '未定') =>
  `---\nstatus: ${status}\nopened: 2026-10-09\n---\n\n# Issue\n\n> 立卡：2026-10-09 ｜ 状态：${status} ｜ 类型：Task ｜ 毕业：${graduation} ｜ 可关闭：否\n\n${extra}\n`
beforeEach(() => {
  mkdirSync(scratch, { recursive: true })
  repoRoot = mkdtempSync(join(scratch, 'fixture-'))
  root = join(repoRoot, '_backlog')
  mkdirSync(root, { recursive: true })
  for (const pool of ['', '_archive', ...pools]) put(`${pool ? `${pool}/` : ''}README.md`, '# Index\n')
})
afterEach(() => {
  if (!resolve(repoRoot).startsWith(`${resolve(scratch)}/fixture-`)) throw new Error('unexpected fixture path')
  rmSync(repoRoot, { recursive: true, force: true })
})

describe('backlog institution, migrated headers and recursive membership', () => {
  it('accepts valid active cards, research, methods and untouched historical archive', () => {
    put('issues/261009-demo.md', issue())
    index('issues', '261009-demo.md')
    put('bugs/BUG-007-demo.md', '---\nstatus: 调查中\nseverity: P1\nopened: 2026-10-09\n---\n\n# Bug\n\n> 严重级别：P1（重要）｜发现：2026-10-09｜状态：调查中\n')
    index('bugs', 'BUG-007-demo.md')
    put('research/tech-exploration/2026-10-09-demo.md', '---\ntopic: 技术\nintent: Test the actual route.\n---\n# Research\n')
    put('research/tech-exploration/README.md', banner({ lines: ['- [demo](2026-10-09-demo.md)'] }))
    index('research', 'tech-exploration/README.md')
    put('methods/demo.md', '---\nname: demo\ndescription: A method.\nwhenToUse: Deliberation.\n---\n# Method\n')
    index('methods', 'demo.md')
    for (const pool of pools.filter(pool => pool.startsWith('_archive/') && !pool.endsWith('research'))) {
      put(`${pool}/BUG-001-old.md`, '# Original historical discussion\n')
      index(pool, 'BUG-001-old.md')
    }
    expect(check(root)).toEqual([])
  })

  it('放行 AGENTS.md 门牌（无 frontmatter、不进索引、不参与状态纪律），普通卡照旧被查', () => {
    // 正例：两个真门牌位置（活跃缺陷区 + 已修区）都不报缺 frontmatter。
    put('bugs/AGENTS.md', '# bugs/ 门牌\n\n没有 frontmatter，也不是卡。\n')
    put('_archive/fixed_bugs/AGENTS.md', '# fixed_bugs/ 门牌\n')
    const withSignposts = check(root)
    expect(withSignposts.join('\n')).not.toContain('bugs/AGENTS.md')
    expect(withSignposts.join('\n')).not.toContain('fixed_bugs/AGENTS.md')

    // 负例：同样的内容换个名字就是缺头的卡——门牌豁免不许扩散成「名字随便写都能过」。
    put('bugs/BUG-900-demo.md', '# bugs/ 门牌\n\n没有 frontmatter，也不是卡。\n')
    expect(check(root).join('\n')).toContain('BUG-900-demo.md:1 缺 frontmatter')
  })

  it('reports a missing README, directory or wrongly shaped path without throwing', () => {
    const target = resolve(root, 'issues/README.md')
    expect(target).toBe(join(root, 'issues/README.md'))
    rmSync(target)
    expect(check(root)).toContain('_backlog/issues/README.md 必需索引缺失或不是文件')
    const pool = resolve(root, '_archive/suspended_bugs')
    expect(pool).toBe(join(root, '_archive/suspended_bugs'))
    rmSync(pool, { recursive: true })
    put('_archive/suspended_bugs', 'wrong shape\n')
    expect(check(root)).toContain('_backlog/_archive/suspended_bugs 制度目录缺失或不是目录')
  })

  it.each([
    ['# no head\n', '缺 frontmatter'],
    ['---\nopened: 2026-10-09\nstatus: 推敲中\n---\n', '首字段须为 status'],
    ['---\nstatus: 已结\nopened: 2026-10-09\n---\n', '不属于此桶'],
    ['---\nstatus: 推敲中\n---\n', '缺 opened'],
    ['---\nstatus: [\n---\n', 'YAML 不可解析'],
    ['---\n- status\n---\n', '须为字段映射'],
  ])('rejects invalid active issue heads: %s', (text, message) => {
    put('issues/demo.md', text)
    index('issues', 'demo.md')
    expect(check(root).some(problem => problem.includes(message))).toBe(true)
  })

  it('requires bug severity and the borrowed method field shape', () => {
    put('bugs/BUG-007-demo.md', '---\nstatus: 调查中\nopened: 2026-10-09\n---\n\n# Bug\n\n> 严重级别：P1（重要）｜发现：2026-10-09｜状态：调查中\n')
    index('bugs', 'BUG-007-demo.md')
    put('methods/demo.md', '---\nname: wrong\ndescription: ""\n---\n')
    index('methods', 'demo.md')
    const problems = check(root).join('\n')
    for (const message of ['severity', 'name 须匹配文件名', 'description', 'whenToUse']) expect(problems).toContain(message)
  })

  // 2026-10-30（研究题模型）：材料由题名页按解析后路径逐份点名；散文提及不算，跨桶链接也不算。
  it('does not satisfy nested materials by basename prose or another bucket link', () => {
    for (const path of ['research/tech-exploration/2026-10-08-same.md', '_archive/research/tech-exploration/2026-10-08-same.md']) put(path, '# Old research\n')
    put('research/tech-exploration/README.md', banner({ lines: ['- 2026-10-08-same.md（散文点名，不算链接）'] }))
    put('_archive/research/tech-exploration/README.md', banner({ archive: '2026-10-09', lines: ['- 2026-10-08-same.md'] }))
    put('research/README.md', '# Index\n\n[topic](<tech-exploration/README.md>)\n')
    put('_archive/research/README.md', '# Index\n\n')
    put('_archive/README.md', '# Index\n\n[same](research/tech-exploration/2026-10-08-same.md)\n')
    const problems = check(root)
    expect(problems.filter(problem => problem.includes('未被'))).toHaveLength(1)
    expect(problems.filter(problem => problem.includes('未在题名页'))).toHaveLength(2)
    // 修好两级链接（题名页点名材料 + 归档 shelf 索引点名题名页）后才绿。
    put('research/tech-exploration/README.md', banner({ lines: ['- [same](2026-10-08-same.md)'] }))
    put('_archive/research/tech-exploration/README.md', banner({ archive: '2026-10-09', lines: ['- [same](2026-10-08-same.md)'] }))
    put('_archive/research/README.md', '# Index\n\n[topic](<tech-exploration/README.md>)\n')
    expect(check(root)).toEqual([])
  })

  // 2026-10-30（研究题模型）：题名页是形状锚——三行名头必须在；归档题名页另须归档日。
  it('requires a research banner with its three header lines and the archive date', () => {
    put('research/no-banner/2026-10-09-a.md', '---\ntopic: 技术\nintent: A.\n---\n')
    put('research/missing-line/2026-10-09-b.md', '---\ntopic: 技术\nintent: B.\n---\n')
    put('research/missing-line/README.md', '# Topic\n\n> 问题：q\n> 消费者：—\n\n## 材料\n\n- [b](2026-10-09-b.md)\n')
    put('_archive/research/no-archive-date/2026-10-09-c.md', '---\ntopic: 技术\nintent: C.\n---\n')
    put('_archive/research/no-archive-date/README.md', banner({ lines: ['- [c](2026-10-09-c.md)'] }))
    put('_archive/research/README.md', '# Index\n\n[no-archive-date](<no-archive-date/README.md>)\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/research/no-banner/README.md 缺题名页')
    expect(problems).toContain('_backlog/research/missing-line/README.md:1 缺「> 产出的卡：」行')
    expect(problems).toContain('_backlog/_archive/research/no-archive-date/README.md:1 缺「> 归档：YYYY-MM-DD」行')
  })

  // 2026-12-25（backlog 收束）：消费者链接全在归档区 = 活跃消费者已走，研究题不能单独挂。
  it('flags an active research topic whose consumer links are all archived', () => {
    put('research/left-over/2026-10-09-x.md', '---\ntopic: 技术\nintent: X.\n---\n')
    put('issues/2026-10-09-live.md', issue())
    index('issues', '2026-10-09-live.md')
    put('research/left-over/README.md', banner({
      consumer: '[旧的已结卡](../../_archive/settled_issues/2026-10-09-done.md)',
      lines: ['- [x](2026-10-09-x.md)'],
    }))
    index('research', 'left-over/README.md')
    const archived = check(root).join('\n')
    expect(archived).toContain('活跃 research 的「> 消费者：」链接全部落在归档区')

    put('research/left-over/README.md', banner({
      consumer: '[归档 Note](../../../notes/archived/process/2026-12-25-x.md)',
      lines: ['- [x](2026-10-09-x.md)'],
    }))
    expect(check(root).join('\n')).toContain('活跃 research 的「> 消费者：」链接全部落在归档区')

    put('research/left-over/README.md', banner({
      consumer: '[活卡](../../issues/2026-10-09-live.md)',
      lines: ['- [x](2026-10-09-x.md)'],
    }))
    expect(check(root).join('\n')).not.toContain('活跃 research 的「> 消费者：」链接全部落在归档区')

    put('research/left-over/README.md', banner({
      consumer: '[旧的已结卡](../../_archive/settled_issues/2026-10-09-done.md) · [活卡](../../issues/2026-10-09-live.md)',
      lines: ['- [x](2026-10-09-x.md)'],
    }))
    expect(check(root).join('\n')).not.toContain('活跃 research 的「> 消费者：」链接全部落在归档区')

    put('research/left-over/README.md', banner({
      consumer: '[旧的已结卡](../../_archive/settled_issues/2026-10-09-done.md)\n> 另见 [活卡](../../issues/2026-10-09-live.md)',
      lines: ['- [x](2026-10-09-x.md)'],
    }))
    expect(check(root).join('\n')).not.toContain('活跃 research 的「> 消费者：」链接全部落在归档区')

    put('research/left-over/README.md', banner({ lines: ['- [x](2026-10-09-x.md)'] }))
    expect(check(root).join('\n')).not.toContain('活跃 research 的「> 消费者：」链接全部落在归档区')
  })

  // 2026-10-30：shelf 根只放索引；散件会让"研究题"这个概念失效。
  it('keeps the research shelf root free of flat material and links the banner', () => {
    put('research/2026-10-09-loose.md', '---\ntopic: 技术\nintent: Loose.\n---\n')
    put('research/topic/2026-10-09-inside.md', '---\ntopic: 技术\nintent: Inside.\n---\n')
    put('research/topic/README.md', banner({ lines: ['- [inside](2026-10-09-inside.md)'] }))
    index('research', 'topic/2026-10-09-inside.md')
    const problems = check(root).join('\n')
    expect(problems).toContain('平铺在 shelf 根')
    expect(problems).toContain('_backlog/research/topic/README.md 未被 research/README.md 索引链接点名')
  })

  // 2026-10-30（复核补强）：题目录按目录枚举——只有资产、没有任何 .md 的目录同样要求题名页。
  it('requires a banner for every topic directory, including asset-only ones', () => {
    put('research/asset-only/pic.png', 'png')
    put('_archive/research/asset-only-2/pic.png', 'png')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/research/asset-only/README.md 缺题名页')
    expect(problems).toContain('_backlog/_archive/research/asset-only-2/README.md 缺题名页')
  })

  // 2026-10-30（复核补强）：符号链接 .md 与 markdown-links 的源文件 walker 同口径纳入校验。
  it('follows symlinked material files instead of silently skipping them', () => {
    put('outside/2026-10-09-target.md', '# no head\n')
    mkdirSync(join(root, 'research/linked'), { recursive: true })
    symlinkSync(join(root, 'outside/2026-10-09-target.md'), join(root, 'research/linked/2026-10-09-link.md'))
    put('research/linked/README.md', banner({ lines: ['- [link](2026-10-09-link.md)'] }))
    index('research', 'linked/README.md')
    expect(check(root).join('\n')).toContain('_backlog/research/linked/2026-10-09-link.md:1 缺 frontmatter')
  })

  it('requires the owner index and enforces research metadata from the effective date', () => {
    put('research/upstream/2026-10-09-demo.md', '# Missing new head\n')
    put('research/upstream/README.md', banner({ lines: ['- [demo](2026-10-09-demo.md)'] }))
    index('research', 'upstream/README.md')
    expect(check(root).join('\n')).toContain('缺 frontmatter')
    put('research/upstream/2026-10-09-demo.md', '---\ntopic: 技术\nintent: |\n  Line one\n  Line two\n---\n')
    expect(check(root).join('\n')).toContain('topic 应与子目录匹配')
    expect(check(root).join('\n')).toContain('单行非空 intent')
    put('research/upstream/2026-10-09-demo.md', '---\ntopic: 上游\nintent: Investigate ownership.\n---\n')
    expect(check(root)).toEqual([])
  })

  it.each(['可关闭：是', '**可关闭：** 是', '关闭条件 = 已满足', '关闭条件判断 = 已通过', '毕业门判断 = 已过'])('rejects an active closure verdict: %s', (verdict) => {
    put('issues/demo.md', issue(verdict))
    index('issues', 'demo.md')
    expect(check(root).join('\n')).toContain('声明可关闭/关闭条件已满足却仍在活跃区')
  })

  it.each(['可关闭：否', '可关闭：是非未定', '可关闭：是否取决于用户', '关闭条件 = 待确认', '状态：S1 已交付，S2 进行中'])('keeps partial or pending active work: %s', (verdict) => {
    put('issues/demo.md', issue(verdict))
    index('issues', 'demo.md')
    expect(check(root)).toEqual([])
  })

  it('ignores closure wording quoted in historical body after the header', () => {
    put('issues/demo.md', issue('可关闭：否') + '\n'.repeat(12) + '## 历史讨论\n旧记录写可关闭：是\n')
    index('issues', 'demo.md')
    expect(check(root)).toEqual([])
  })

  // 2026-10-12（借鉴卡落地）：状态行↔frontmatter 镜像互查 + 「毕业：」封闭头——负例控制。
  it('enforces the line↔frontmatter mirror and the graduation closed head on active issues', () => {
    put('issues/mirror.md', '---\nstatus: 推敲中\nopened: 2026-10-09\n---\n\n# Issue\n\n> 立卡：2026-10-09 ｜ 状态：等人拍板 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否\n')
    put('issues/noline.md', '---\nstatus: 推敲中\nopened: 2026-10-09\n---\n\n# Issue\n\n正文没有状态行。\n')
    put('issues/nograd.md', '---\nstatus: 推敲中\nopened: 2026-10-09\n---\n\n# Issue\n\n> 立卡：2026-10-09 ｜ 状态：推敲中 ｜ 类型：Task ｜ 可关闭：否\n')
    put('issues/badgrad.md', '---\nstatus: 推敲中\nopened: 2026-10-09\n---\n\n# Issue\n\n> 立卡：2026-10-09 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：马上做 ｜ 可关闭：否\n')
    put('issues/README.md', '# Index\n\n' + ['mirror.md', 'noline.md', 'nograd.md', 'badgrad.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('状态行「等人拍板」与 frontmatter「推敲中」不一致（镜像互查）')
    expect(problems).toContain('缺状态行')
    expect(problems).toContain('状态行缺「毕业：」字段')
    expect(problems).toContain('「毕业：马上做」头不在封闭集')
  })

  // 2026-10-12：缺陷轨「活跃」→「调查中」改名 + 三新值。
  // 2026-11-02（五道门）：修复就绪/修复已落地从「如实不查」升级为门票检查——夹具补 ## 已修判定。
  // 注：index() 对活跃池是覆写不是追加——多卡时一次写全索引。
  it('renames the bug active value and accepts the new bug enums with mirrored lines and tickets', () => {
    put('bugs/BUG-013-old.md', '---\nstatus: 活跃\nseverity: P2\nopened: 2026-10-09\n---\n\n# Bug\n\n> 严重级别：P2（次要）｜发现：2026-10-09｜状态：活跃\n')
    index('bugs', 'BUG-013-old.md')
    expect(check(root).join('\n')).toContain('status "活跃" 不属于此桶')
    for (const [id, value] of [['014', '调查中'], ['015', '修复就绪'], ['016', '修复已落地'], ['017', '等人拍板']]) {
      put(`bugs/BUG-${id}-demo.md`, `---\nstatus: ${value}\nseverity: P2\nopened: 2026-10-09\n---\n\n# Bug\n\n> 严重级别：P2（次要）｜发现：2026-10-09｜状态：${value}\n\n## 复现\n\n\`pnpm test tests/host/demo.spec.ts\`\n\n## 根因与证据\n\n- 证据\n\n## 失败类与同类排查\n\n- 扫过\n\n## 已修判定\n\n- [ ] 判据\n`)
    }
    put('bugs/README.md', '# Index\n\n' + ['BUG-013-old.md', 'BUG-014-demo.md', 'BUG-015-demo.md', 'BUG-016-demo.md', 'BUG-017-demo.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')
    expect(check(root).filter(problem => problem.includes('BUG-0'))).toEqual(['_backlog/bugs/BUG-013-old.md:2 status "活跃" 不属于此桶'])
  })

  // 2026-11-22（用户决定：BUG-* 卡统一住已修区）：撤回/非缺陷卡可以住 fixed_bugs，但 status 只能是 `已结`
  //   ——`已修` 要凭空交 `## 修复证据`（fix-evidence），所以这道门要把「已结」和「撤回结论」绑在一起，
  //   否则 `已结` 就是逃 fix-evidence 的暗门。三向：撤回结论齐 → 绿；缺结论 → 红；活跃值 → 仍不属于此桶。
  it('accepts retracted cards (已结) in fixed_bugs only when the head states the retraction', () => {
    const retracted = (status: string, verdict: string) =>
      `---\nstatus: ${status}\nseverity: P2\nopened: 2026-11-20\n---\n\n# Bug\n\n> 严重级别：P2（次要）｜发现：2026-11-20｜状态：${status}（${verdict}）\n`
    put('_archive/fixed_bugs/BUG-900-retracted.md', retracted('已结', '撤回：原主张被反证'))
    index('_archive/fixed_bugs', 'BUG-900-retracted.md')
    expect(check(root)).toEqual([])
    put('_archive/fixed_bugs/BUG-900-retracted.md', retracted('已结', '原主张待查'))
    expect(check(root).join('\n')).toContain('已结卡住 fixed_bugs 必须在卡头写明「撤回」或「非缺陷」')
    put('_archive/fixed_bugs/BUG-900-retracted.md', retracted('调查中', '撤回：原主张被反证'))
    expect(check(root).join('\n')).toContain('status "调查中" 不属于此桶')
  })

  // 2026-10-25（交接契约）：归档「毕业：做」卡必须留下 durable 去向；老卡祖父豁免。
  // 2026-11-02（五道门）：去向升级为封闭集值 + 审查记录在场；生效日 2026-11-03，落地当天的卡不追改。
  // 反证：no-destination → 红；prose → 红；with-typed → 绿；老卡 → 不红。
  it('requires a typed destination and a review record on freshly archived do-cards and grandfathers older cards', () => {
    const archived = (date: string, extra = '') =>
      `---\nstatus: 已结\nopened: ${date}\n---\n\n# Issue\n\n> 立卡：${date} ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是\n${extra}\n`
    put('_archive/settled_issues/2026-11-03-no-destination.md', archived('2026-11-03'))
    put('_archive/settled_issues/2026-11-03-prose.md', archived('2026-11-03', '\n> **结论/去向**：用户已拍板「就这么办」'))
    putNote('notes/README.md', '# notes\n')
    putNote('notes/implemented/2026-11-03-demo.md', '# Agent Note: demo\n\nStatus: implemented\n\n> Owns: `notes/README.md`\n> Pin: 无 — 测试夹具\n> Supersedes: 无\n\n## 问题\n\nx\n')
    put('_archive/settled_issues/2026-11-03-with-destination.md', archived('2026-11-03', '\n> **结论/去向**：note — [Note](../../../notes/implemented/2026-11-03-demo.md)\n> 审查：agent — 语义审过'))
    put('_archive/settled_issues/2026-11-03-no-review.md', archived('2026-11-03', '\n> **结论/去向**：note — [Note](../../../notes/implemented/2026-11-03-demo.md)'))
    put('_archive/settled_issues/2026-11-02-old.md', archived('2026-11-02'))
    for (const name of ['2026-11-03-no-destination.md', '2026-11-03-prose.md', '2026-11-03-with-destination.md', '2026-11-03-no-review.md', '2026-11-02-old.md']) index('_archive/settled_issues', name)
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/_archive/settled_issues/2026-11-03-no-destination.md:1 归档「毕业：做」卡缺去向值')
    expect(problems).toContain('_backlog/_archive/settled_issues/2026-11-03-prose.md:1 归档「毕业：做」卡缺去向值')
    expect(problems).toContain('_backlog/_archive/settled_issues/2026-11-03-no-review.md:1 归档「毕业：做」卡缺审查记录')
    expect(problems).not.toContain('2026-11-03-with-destination')
    expect(problems).not.toContain('2026-11-02-old')
  })

  // 2026-11-10（材料性与留痕决定点）：`去向=note` 的落点必须解析到 notes/ 下真实文件。
  // 为什么：两张 2026-11-08 卡把「Note」链回卡自己，而 md-links 不红（目标确实存在）——self-link 顺不上理由。
  // 反证方向：self-link → 红；inline code（未落地写法的残留）→ 红；点名的文件不存在 → 红；
  //   真实 notes/ 链接 → 绿；2026-11-03 之前开的旧卡 → 祖父豁免。
  it('resolves an archived note destination to a real file under notes/ instead of the card itself', () => {
    const archived = (date: string, dest: string) =>
      `---\nstatus: 已结\nopened: ${date}\n---\n\n# Issue\n\n> 立卡：${date} ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是\n\n> **结论/去向**：${dest}\n> 审查：agent — 语义审过\n`
    putNote('notes/README.md', '# notes\n')
    putNote('notes/implemented/2026-11-10-real-note.md', '# Agent Note: demo\n\nStatus: implemented\n\n> Owns: `notes/README.md`\n> Pin: 无 — 测试夹具\n> Supersedes: 无\n\n## 问题\n\nx\n')
    put('_archive/settled_issues/2026-11-10-self-link.md', archived('2026-11-10', 'note — [Note](./2026-11-10-self-link.md)'))
    put('_archive/settled_issues/2026-11-10-inline-code.md', archived('2026-11-10', 'note — `notes/implemented/2026-11-10-real-note.md`'))
    put('_archive/settled_issues/2026-11-10-absent.md', archived('2026-11-10', 'note — [Note](../../../notes/implemented/2026-11-10-absent.md)'))
    put('_archive/settled_issues/2026-11-10-real-link.md', archived('2026-11-10', 'note — [Note](../../../notes/implemented/2026-11-10-real-note.md)'))
    put('_archive/settled_issues/2026-11-02-old-self-link.md', archived('2026-11-02', 'note — [Note](./2026-11-02-old-self-link.md)'))
    for (const name of ['2026-11-10-self-link.md', '2026-11-10-inline-code.md', '2026-11-10-absent.md',
      '2026-11-10-real-link.md', '2026-11-02-old-self-link.md']) index('_archive/settled_issues', name)
    const problems = check(root).join('\n')
    for (const name of ['2026-11-10-self-link.md', '2026-11-10-inline-code.md', '2026-11-10-absent.md'])
      expect(problems).toContain(`_backlog/_archive/settled_issues/${name}:10 归档「去向=note」的落点未解析到 notes/ 下的真实文件`)
    expect(problems).not.toContain('2026-11-10-real-link')
    expect(problems).not.toContain('2026-11-02-old-self-link')
  })

  // 2026-11-30（issue→note 边界）：归档卡把 note 当落款时，目标 Note 必须有 Owns/Pin。
  // 反证：无三边 → 红；有三边 → 绿；卡 opened < 2026-11-03 → 卡级祖父豁免。
  // 2026-11-30 收口：三边不再按 Note 日期豁免（旧日期 Note 同样红）；`notes/archived/` 冻结件豁免。
  it('requires the target Note to carry Owns/Pin; pre-gate cards and frozen archived targets are exempt', () => {
    const archived = (date: string, dest: string) =>
      `---\nstatus: 已结\nopened: ${date}\n---\n\n# Issue\n\n> 立卡：${date} ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是\n\n> **结论/去向**：${dest}\n> 审查：agent — 语义审过\n`
    putNote('notes/implemented/2026-12-01-no-edges.md', '# Agent Note: no edges\n\nStatus: implemented\n\n## 问题\n\nx\n')
    putNote('notes/README.md', '# notes\n')
    putNote('notes/implemented/2026-12-01-with-edges.md', '# Agent Note: with edges\n\nStatus: implemented\n\n> Owns: `notes/README.md`\n> Pin: 无 — 测试\n> Supersedes: 无\n\n## 问题\n\nx\n')
    putNote('notes/implemented/2026-11-20-old-note.md', '# Agent Note: old\n\nStatus: implemented\n\n## 问题\n\nx\n')
    put('_archive/settled_issues/2026-12-01-no-edges.md', archived('2026-12-01', 'note — [Note](../../../notes/implemented/2026-12-01-no-edges.md)'))
    put('_archive/settled_issues/2026-12-01-with-edges.md', archived('2026-12-01', 'note — [Note](../../../notes/implemented/2026-12-01-with-edges.md)'))
    putNote('notes/archived/process/2026-11-20-frozen.md', '# Agent Note: frozen\n\nStatus: implemented\n\n## 问题\n\nx\n')
    put('_archive/settled_issues/2026-11-20-old.md', archived('2026-11-20', 'note — [Note](../../../notes/implemented/2026-11-20-old-note.md)'))
    put('_archive/settled_issues/2026-11-20-frozen.md', archived('2026-11-20', 'note — [Note](../../../notes/archived/process/2026-11-20-frozen.md)'))
    put('_archive/settled_issues/2026-11-02-pre-gate.md', archived('2026-11-02', 'note — [Note](../../../notes/implemented/2026-11-20-old-note.md)'))
    for (const name of ['2026-12-01-no-edges.md', '2026-12-01-with-edges.md', '2026-11-20-old.md', '2026-11-20-frozen.md', '2026-11-02-pre-gate.md']) index('_archive/settled_issues', name)
    const problems = check(root).join('\n')
    expect(problems).toContain('2026-12-01-no-edges.md:10 归档「去向=note」的目标 Note 未满足三边')
    expect(problems).not.toContain('2026-12-01-with-edges.md:10')
    // Note 日期不再豁免：卡在门内、目标 Note 无三边 → 红。
    expect(problems).toContain('2026-11-20-old.md:10 归档「去向=note」的目标 Note 未满足三边')
    // 冻结层豁免；卡本身早于去向封闭集生效日 → 不判。
    expect(problems).not.toContain('2026-11-20-frozen.md:10')
    expect(problems).not.toContain('2026-11-02-pre-gate.md:10')
  })

  // 2026-11-02（五道门）：待落地 = 已过定性门（结论=做 + 门票 + 去向）；其余结论不占落地门。
  it('gates the issue ready status on the ticket, the graduation head and the destination', () => {
    const ready = (id: string, graduation: string, dest: string, body = '\n- [ ] 可执行判据\n') =>
      `---\nstatus: 待落地\nopened: 2026-11-02\n---\n\n# Issue ${id}\n\n> 立卡：2026-11-02 ｜ 状态：待落地 ｜ 类型：Feature ｜ 毕业：${graduation} ｜ 可关闭：否\n>\n> **结论/去向**：${dest}\n\n## 验收标准\n${body}`
    put('issues/ready.md', ready('ok', '做', 'note — `notes/implemented/2026-11-02-demo.md`'))
    put('issues/no-ticket.md', ready('ticket', '做', 'note — x', '\n'))
    put('issues/not-do.md', ready('head', '以后做', 'note — x'))
    put('issues/bad-dest.md', ready('dest', '做', 'pending — 用户（2026-11-02）'))
    put('issues/README.md', '# Index\n\n' + ['ready.md', 'no-ticket.md', 'not-do.md', 'bad-dest.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/issues/no-ticket.md:12 「待落地」卡缺非空 ## 验收标准')
    expect(problems).toContain('_backlog/issues/not-do.md:1 「待落地」只用于「毕业：做」')
    expect(problems).toContain('_backlog/issues/bad-dest.md:1 去向「pending」不能停在「待落地」')
    expect(problems).not.toContain('issues/ready.md')
  })

  // 2026-11-16：待落地的「去向必填」与「落地证据」分支（门禁新增逻辑必须有正负例，避免覆盖率棘轮
  //   靠豁免续命）。生效日 opened ≥ 2026-11-14 才要求 ## 落地证据。
  it('requires a destination and executable landing evidence on ready cards opened on/after 2026-11-14', () => {
    const ready = (id: string, destLine: string, evidence = '', acceptance = '- [ ] `pnpm test tests/host/demo.spec.ts`') =>
      `---\nstatus: 待落地\nopened: 2026-11-14\n---\n\n# Issue ${id}\n\n> 立卡：2026-11-14 ｜ 状态：待落地 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：否\n${destLine}\n\n## 验收标准\n\n${acceptance}\n${evidence}`
    put('issues/no-dest.md', ready('nodest', ''))
    put('issues/no-evidence.md', ready('noev', '> **结论/去向**：note — `notes/implemented/x.md`'))
    put('issues/prose-evidence.md', ready('prose', '> **结论/去向**：note — `notes/implemented/x.md`', '\n## 落地证据\n\n改了实现，跑过测试。\n'))
    put('issues/prose-acceptance.md', ready('prose-acceptance', '> **结论/去向**：note — `notes/implemented/x.md`', '\n## 落地证据\n\n`pnpm test tests/host/demo.spec.ts`\n', '- [ ] 测试通过'))
    put('issues/README.md', '# Index\n\n' + ['no-dest.md', 'no-evidence.md', 'prose-evidence.md', 'prose-acceptance.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/issues/no-dest.md:1 「待落地」卡缺去向值')
    expect(problems).toContain('「待落地」+ 去向 note 缺非空 ## 落地证据')
    expect(problems).toContain('## 落地证据 没有可执行标记')
    expect(problems).toContain('「待落地」卡的 ## 验收标准 没有可执行标记')
  })

  // 2026-11-02（五道门）：缺陷轨两张门票——修复就绪/修复已落地缺判据 = 门没造好。
  // 2026-11-15（bug-fix 方法显性化）：门票还要求 复现 / 根因与证据 / 失败类与同类排查 在场——
  //   为什么：修复就绪 = 自授权例外，卡是唯一的事前证据面；只写判据会让「没复现 / 猜根因 / 没扫同类」
  //   拿到自授权。门只查形状，证据为真仍靠 fix-evidence 与独立盲审。
  it('requires the pre-ready evidence sections and the judgment on a bug at the fix gates', () => {
    const bug = (id: string, status: string, body = '') =>
      `---\nstatus: ${status}\nseverity: P1\nopened: 2026-11-02\n---\n\n# Bug ${id}\n\n> 严重级别：P1（重要）｜发现：2026-11-02｜状态：${status}\n\n${body}`
    const bug15 = (id: string, status: string, body = '') =>
      `---\nstatus: ${status}\nseverity: P1\nopened: 2026-11-15\n---\n\n# Bug ${id}\n\n> 严重级别：P1（重要）｜发现：2026-11-15｜状态：${status}\n\n${body}`
    const ready = [
      '## 运行面', '', 'host', '',
      '## 复现', '', '`pnpm test tests/host/demo.spec.ts`', '',
      '## 根因与证据', '', '- 会话日志帧 + 对照实验', '',
      '## 失败类与同类排查', '', '- 扫过 host 同组调用点', '',
      '## 修复方案与范围', '', '- 根因修法；不改 client', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const minimal = [
      '## 复现', '', '`pnpm test tests/host/demo.spec.ts`', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const prose = [
      '## 复现', '', '偶发，见过一次。', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const fenced = [
      '## 复现', '', '```sh', 'pnpm test tests/host/demo.spec.ts', '```', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const empty = [
      '## 复现', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const outputOnly = [
      '## 复现', '', '```text', 'FAIL backlog-liveness: 旧输出', '```', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const stack = [
      '## 复现', '', '```text', 'node:internal/modules/cjs/loader:1215', '```', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const inlineCd = [
      '## 复现', '', '`cd company-workspace && pnpm dsh --profile company`', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const fencedBin = [
      '## 复现', '', '```sh', './node_modules/.bin/tsdown', '```', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    const bare = [
      '## 复现', '', 'pnpm test tests/host/demo.spec.ts', '',
      '## 根因与证据', '', '- 证据', '',
      '## 失败类与同类排查', '', '- 扫过', '',
      '## 已修判定', '', '- [ ] 判据', '',
    ].join('\n')
    put('bugs/BUG-040-ready.md', bug('040', '修复就绪'))
    put('bugs/BUG-041-landed.md', bug('041', '修复已落地', ready))
    put('bugs/BUG-042-investigating.md', bug('042', '调查中'))
    put('bugs/BUG-043-ready.md', bug('043', '修复就绪', ready))
    put('bugs/BUG-044-landed-bad.md', bug('044', '修复已落地', '## 已修判定\n\n- [ ] 判据\n'))
    put('bugs/BUG-045-min.md', bug('045', '修复就绪', minimal))
    put('bugs/BUG-050-prose.md', bug15('050', '修复就绪', prose))
    put('bugs/BUG-051-fenced.md', bug15('051', '修复就绪', fenced))
    put('bugs/BUG-052-empty.md', bug15('052', '修复就绪', empty))
    put('bugs/BUG-053-output.md', bug15('053', '修复就绪', outputOnly))
    put('bugs/BUG-054-stack.md', bug15('054', '修复就绪', stack))
    put('bugs/BUG-055-inline-cd.md', bug15('055', '修复就绪', inlineCd))
    put('bugs/BUG-056-fenced-bin.md', bug15('056', '修复就绪', fencedBin))
    put('bugs/BUG-057-bare.md', bug15('057', '修复就绪', bare))
    put('bugs/README.md', '# Index\n\n' + ['BUG-040-ready.md', 'BUG-041-landed.md', 'BUG-042-investigating.md', 'BUG-043-ready.md', 'BUG-044-landed-bad.md', 'BUG-045-min.md', 'BUG-050-prose.md', 'BUG-051-fenced.md', 'BUG-052-empty.md', 'BUG-053-output.md', 'BUG-054-stack.md', 'BUG-055-inline-cd.md', 'BUG-056-fenced-bin.md', 'BUG-057-bare.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/bugs/BUG-040-ready.md:1 「修复就绪」卡缺非空 ## 已修判定')
    for (const heading of ['复现', '根因与证据', '失败类与同类排查'])
      expect(problems).toContain(`_backlog/bugs/BUG-040-ready.md:1 「修复就绪」卡缺非空 ## ${heading}`)
    expect(problems).toContain('_backlog/bugs/BUG-044-landed-bad.md:1 「修复已落地」卡缺非空 ## 复现')
    for (const id of ['BUG-050-prose', 'BUG-053-output', 'BUG-054-stack', 'BUG-057-bare'])
      expect(problems).toContain(`_backlog/bugs/${id}.md:11 「修复就绪」卡 ## 复现 没有可执行的命令/脚本`)
    expect(problems).toContain('_backlog/bugs/BUG-052-empty.md:11 「修复就绪」卡缺非空 ## 复现')
    expect(problems).not.toContain('BUG-041-landed')
    expect(problems).not.toContain('BUG-043-ready')
    expect(problems).not.toContain('BUG-045-min')
    expect(problems).not.toContain('BUG-051-fenced')
    expect(problems).not.toContain('BUG-055-inline-cd')
    expect(problems).not.toContain('BUG-056-fenced-bin')
    expect(problems).not.toContain('BUG-042-investigating')
  })

  // 2026-11-02（五道门）：题名页是工作项（调研中 → 已定性），材料是证据（不设 status）。
  it('requires a status on active topic pages, a conclusion once qualified, and no status on material', () => {
    put('research/no-head/2026-11-02-a.md', '---\ntopic: 技术\nintent: A.\n---\n')
    put('research/no-head/README.md', banner({ head: false, lines: ['- [a](2026-11-02-a.md)'] }))
    put('research/qualified/2026-11-02-b.md', '---\ntopic: 技术\nintent: B.\n---\n')
    put('research/qualified/README.md', banner({ status: '已定性', lines: ['- [b](2026-11-02-b.md)'] }))
    put('research/with-status/2026-11-02-c.md', '---\nstatus: 调研中\ntopic: 技术\nintent: C.\n---\n')
    put('research/with-status/README.md', banner({ lines: ['- [c](2026-11-02-c.md)'] }))
    put('research/README.md', '# Index\n\n' + ['no-head/README.md', 'qualified/README.md', 'with-status/README.md'].map(path => `[topic](<${path}>)`).join('\n') + '\n')
    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/research/no-head/README.md:1 缺 frontmatter（status: 调研中|已定性 + opened: YYYY-MM-DD）')
    expect(problems).toContain('_backlog/research/qualified/README.md:1 「已定性」缺「> 结论：」行')
    expect(problems).toContain('_backlog/research/with-status/2026-11-02-c.md:1 研究材料不设 status')
    put('research/qualified/README.md', banner({ status: '已定性', conclusion: '结论一句话', lines: ['- [b](2026-11-02-b.md)'] }))
    expect(check(root).join('\n')).not.toContain('qualified/README.md')
  })

  // 2026-11-14（W2.1 盲审清零）：卡头首 12 行、题名页字段与 UTF-8 BOM/CRLF 全量走 repo-markdown 原语，围栏/注释假字段不生效。
  it('ignores fenced or HTML-commented fake header/banner lines and accepts UTF-8 BOM + CRLF', () => {
    // 1) 首 12 行围栏里的假状态行与假去向不能冒充真状态行/真去向
    put('issues/fenced-fake-status.md', [
      '---',
      'status: 待落地',
      'opened: 2026-11-14',
      '---',
      '```md',
      '> 立卡：2026-11-14 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否',
      '> **结论/去向**：note — `notes/implemented/x.md`',
      '```',
      '',
      '## 验收标准',
      '- `pnpm test` 通过',
      '',
      '## 落地证据',
      '- `pnpm verify` 通过',
      '',
    ].join('\n'))
    // 2) 真状态行在场时，首 12 行围栏示例里的「可关闭：是」不得误判已关闭
    put('issues/fenced-closure-example.md', [
      '---',
      'status: 推敲中',
      'opened: 2026-11-14',
      '---',
      '# Issue',
      '> 立卡：2026-11-14 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否',
      '```md',
      '可关闭：是',
      '```',
      '',
    ].join('\n'))
    // 3) UTF-8 BOM + CRLF 的活跃卡与活跃题名页必须正常解析，不得误报缺 frontmatter
    put('issues/bom-crlf-ok.md', '\uFEFF' + issue().replaceAll('\n', '\r\n'))
    put('issues/README.md', '# Index\n\n' + ['fenced-fake-status.md', 'fenced-closure-example.md', 'bom-crlf-ok.md'].map(name => `[material](<${name}>)`).join('\n') + '\n')

    put('research/commented-banner/2026-11-14-a.md', '---\ntopic: 技术\nintent: A.\n---\n')
    put('research/commented-banner/README.md', [
      '\uFEFF---',
      'status: 已定性',
      'opened: 2026-11-14',
      '---',
      '',
      '# Topic',
      '> 问题：真问题',
      '> 消费者：真消费者',
      '```md',
      '> 产出的卡：假卡',
      '```',
      '<!--',
      '> 结论：注释里的假结论',
      '-->',
      '',
      '## 材料',
      '- [a](2026-11-14-a.md)',
    ].join('\r\n'))
    put('research/README.md', '# Index\n\n[topic](<commented-banner/README.md>)\n')

    const problems = check(root).join('\n')
    expect(problems).toContain('_backlog/issues/fenced-fake-status.md:1 缺状态行')
    expect(problems).toContain('_backlog/issues/fenced-fake-status.md:1 「待落地」卡缺去向值')
    expect(problems).not.toContain('fenced-closure-example.md')
    expect(problems).not.toContain('bom-crlf-ok.md')
    expect(problems).toContain('_backlog/research/commented-banner/README.md:1 缺「> 产出的卡：」行')
    expect(problems).toContain('_backlog/research/commented-banner/README.md:1 「已定性」缺「> 结论：」行')
    expect(problems).not.toContain('commented-banner/README.md:1 缺 frontmatter')
  })

  // 2026-12-04（ADR 负知识闭环）：opened ≥ 2026-12-04 的任意归档问题卡（覆盖 不做/消化/以后做/做）
  // 声明 `去向=rejected` 时，必须解析到 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件；旧卡豁免。
  it('enforces real notes/rejected/<class>/ target for settled issues with 去向=rejected from 2026-12-04', () => {
    putNote('notes/rejected/architecture/2026-12-04-no-redis.md', '# Agent Note: no redis\n\nStatus: rejected — nope\n')
    putNote('notes/rejected/bogus/2026-12-04-bad-class.md', '# Agent Note: bad class\n\nStatus: rejected — nope\n')
    putNote('notes/rejected/architecture/2026-02-30-bad-date.md', '# Agent Note: bad date\n\nStatus: rejected — nope\n')
    putNote('notes/implemented/architecture/2026-12-04-impl.md', '# Agent Note: impl\n\nStatus: implemented\n')

    const settled = (opened: string, grad: string, dest: string) => [
      '---',
      'status: 已结',
      `opened: ${opened}`,
      '---',
      '',
      '# 归档卡',
      `> 立卡：${opened} ｜ 状态：已结 ｜ 毕业：${grad} ｜ 可关闭：是 ｜ 审查：agent — ok`,
      `> **结论/去向**：rejected — ${dest}`,
    ].join('\n')

    // 六类坏落点（均 opened = 2026-12-04，覆盖 不做/消化/以后做 + 非法 class + 非法日历日期）
    put('_archive/settled_issues/2026-12-04-no-link.md', settled('2026-12-04', '不做', '`notes/rejected/architecture/2026-12-04-no-redis.md`'))
    put('_archive/settled_issues/2026-12-04-self.md', settled('2026-12-04', '消化', '[自链](2026-12-04-self.md)'))
    put('_archive/settled_issues/2026-12-04-wrong-dir.md', settled('2026-12-04', '以后做', '[错目录](../../../notes/implemented/architecture/2026-12-04-impl.md)'))
    put('_archive/settled_issues/2026-12-04-missing.md', settled('2026-12-04', '不做', '[不存在](../../../notes/rejected/architecture/2026-12-04-ghost.md)'))
    put('_archive/settled_issues/2026-12-04-bad-class.md', settled('2026-12-04', '不做', '[非法类](../../../notes/rejected/bogus/2026-12-04-bad-class.md)'))
    put('_archive/settled_issues/2026-12-04-bad-date.md', settled('2026-12-04', '不做', '[非法日期](../../../notes/rejected/architecture/2026-02-30-bad-date.md)'))
    // 合法落点（不做 / 消化 / 做 均绿）+ 双行去向镜像（状态行写镜像、下行为正式块含链接）也绿
    put('_archive/settled_issues/2026-12-04-ok-nogo.md', settled('2026-12-04', '不做', '[否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)'))
    put('_archive/settled_issues/2026-12-04-ok-absorbed.md', settled('2026-12-04', '消化', '[否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)'))
    put('_archive/settled_issues/2026-12-04-ok-do.md', settled('2026-12-04', '做', '[否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)'))
    put('_archive/settled_issues/2026-12-04-bad-do.md', settled('2026-12-04', '做', '无链接纯文字'))
    put('_archive/settled_issues/2026-12-04-two-lines-ok.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 双行去向卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 去向：rejected ｜ 可关闭：是 ｜ 审查：agent — ok',
      '> **结论/去向**：rejected — [否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)',
    ].join('\n'))
    // 非「做」卡拼错去向词（reject/大写/中文不在封闭集）、双行去向冲突、非做卡去向=note 无链均红；折行引用块绿
    put('_archive/settled_issues/2026-12-04-typo-dest.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 拼写错误去向卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是',
      '> **结论/去向**：reject — [否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-upper-dest.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 大写去向卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是',
      '> **结论/去向**：REJECTED — 无链接',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-cjk-dest.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 中文去向卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是',
      '> **结论/去向**：待定中文 — 无链接',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-conflict-dest.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 双行去向冲突卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 去向：none ｜ 可关闭：是',
      '> **结论/去向**：rejected — 无链接',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-nondo-note-nolink.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 消化卡声称去向 note 但无链',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：消化 ｜ 可关闭：是',
      '> **结论/去向**：note — 无链接',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-wrapped-ok.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 折行引用块合法卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：不做 ｜ 可关闭：是',
      '> **结论/去向**：rejected —',
      '> [否决 Note](../../../notes/rejected/architecture/2026-12-04-no-redis.md)',
      '',
      '**问题与期望结果：** 正文首段在 12 行内提及 `去向=none` 不得被误判为双去向冲突。',
    ].join('\n'))
    // 同一引用行前后各带普通行内代码 span：既不得吃掉无链 rejected 造成假绿，也不得误杀合法 note 卡造成假红
    putNote('notes/implemented/architecture/2026-12-04-impl-owned.md', [
      '# Agent Note: impl owned',
      '',
      'Status: implemented',
      '',
      '> Owns: `notes/README.md`',
      '> Pin: 无 — 架构取舍（测试夹具无独立门禁）',
      '> Supersedes: 无',
      '',
      '## 问题',
      '',
      'x',
    ].join('\n'))
    putNote('notes/README.md', '# notes\n')
    put('_archive/settled_issues/2026-12-04-backtick-bypass.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 反引号夹击去向绕过卡',
      '> 状态：`已结` ｜ 毕业：不做 ｜ **结论/去向**：rejected — `notes/rejected/architecture/2026-12-04-ghost.md`',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-04-backtick-note-ok.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 反引号前后合法 note 卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — ok',
      '> 类型：`Task` ｜ **结论/去向**：note — [实现 Note](../../../notes/implemented/architecture/2026-12-04-impl-owned.md)（见 `notes/README.md`）',
    ].join('\n'))
    // 毕业：做 新卡用非引用块行写 `**结论/去向**：rejected — 无链接` 不得绕过检验
    put('_archive/settled_issues/2026-12-04-nonquote-do-rejected.md', [
      '---',
      'status: 已结',
      'opened: 2026-12-04',
      '---',
      '',
      '# 非引用块去向绕过卡',
      '> 立卡：2026-12-04 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — ok',
      '',
      '**结论/去向**：rejected — 无链接',
    ].join('\n'))
    // 生效日前历史归档卡（2026-12-03）豁免
    put('_archive/settled_issues/2026-12-03-grandfathered.md', settled('2026-12-03', '不做', '历史纯散文无链接'))

    for (const file of [
      '2026-12-04-no-link.md',
      '2026-12-04-self.md',
      '2026-12-04-wrong-dir.md',
      '2026-12-04-missing.md',
      '2026-12-04-bad-class.md',
      '2026-12-04-bad-date.md',
      '2026-12-04-bad-do.md',
      '2026-12-04-typo-dest.md',
      '2026-12-04-upper-dest.md',
      '2026-12-04-cjk-dest.md',
      '2026-12-04-conflict-dest.md',
      '2026-12-04-nondo-note-nolink.md',
      '2026-12-04-backtick-bypass.md',
      '2026-12-04-nonquote-do-rejected.md',
      '2026-12-04-ok-nogo.md',
      '2026-12-04-ok-absorbed.md',
      '2026-12-04-ok-do.md',
      '2026-12-04-two-lines-ok.md',
      '2026-12-04-wrapped-ok.md',
      '2026-12-04-backtick-note-ok.md',
      '2026-12-03-grandfathered.md',
    ]) {
      index('_archive/settled_issues', file)
    }

    const problems = check(root).join('\n')
    expect(problems).toContain('2026-12-04-no-link.md')
    expect(problems).toContain('2026-12-04-self.md')
    expect(problems).toContain('2026-12-04-wrong-dir.md')
    expect(problems).toContain('2026-12-04-missing.md')
    expect(problems).toContain('2026-12-04-bad-class.md')
    expect(problems).toContain('2026-12-04-bad-date.md')
    expect(problems).toContain('2026-12-04-bad-do.md')
    expect(problems).toContain('2026-12-04-typo-dest.md')
    expect(problems).toContain('2026-12-04-upper-dest.md')
    expect(problems).toContain('2026-12-04-cjk-dest.md')
    expect(problems).toContain('2026-12-04-conflict-dest.md')
    expect(problems).toContain('多个去向值不一致')
    expect(problems).toContain('2026-12-04-nondo-note-nolink.md')
    expect(problems).toContain('2026-12-04-backtick-bypass.md')
    expect(problems).toContain('2026-12-04-nonquote-do-rejected.md')
    expect(problems).toContain('不在封闭集')
    expect(problems).toContain('未解析到 notes/rejected/<class>/YYYY-MM-DD-<slug>.md 真实文件')
    expect(problems).not.toContain('2026-12-04-ok-nogo.md')
    expect(problems).not.toContain('2026-12-04-ok-absorbed.md')
    expect(problems).not.toContain('2026-12-04-ok-do.md')
    expect(problems).not.toContain('2026-12-04-two-lines-ok.md')
    expect(problems).not.toContain('2026-12-04-wrapped-ok.md')
    expect(problems).not.toContain('2026-12-04-backtick-note-ok.md')
    expect(problems).not.toContain('2026-12-03-grandfathered.md')
  })

  it('skipArchivePools=true 跳过 _archive 池扫描但仍检查目录存在与活跃区问题（Issue 2）', () => {
    put('_archive/settled_issues/2026-12-13-broken-archived.md', '---\nstatus: 未知归档态\n---\n')
    put('_archive/settled_issues/README.md', '# settled_issues\n')
    put('_archive/README.md', '# archive\n')
    put('issues/2026-12-13-bad-active.md', '---\nstatus: 未知活跃态\nopened: 2026-12-13\n---\n')
    put('issues/README.md', '# issues\n- [bad](2026-12-13-bad-active.md)\n')

    const withArchive = check(root).join('\n')
    expect(withArchive).toContain('2026-12-13-broken-archived.md')
    expect(withArchive).toContain('2026-12-13-bad-active.md')

    const activeOnly = backlogLivenessProblems(root, { skipArchivePools: true }).join('\n')
    expect(activeOnly).not.toContain('2026-12-13-broken-archived.md')
    expect(activeOnly).toContain('2026-12-13-bad-active.md')
  })

  it('archiveNoteRefs 收集归档去向=note 解析出的仓库相对 Note 路径（Issue 2）', () => {
    putNote('docs/owned.md', '# owned\n')
    putNote(
      'notes/implemented/process/2026-11-14-ok.md',
      '# Agent Note: ok\n\nStatus: implemented\n\n> Owns: `docs/owned.md`\n> Pin: 无 — 夹具\n> Supersedes: 无\n\n## 问题\nx\n## 决定\nx\n## 备选方案\nx\n## 后果\nx\n',
    )
    put(
      '_archive/settled_issues/2026-11-14-ok.md',
      [
        '---', 'status: 已结', 'opened: 2026-11-14', '---', '',
        '# ok',
        '> 立卡：2026-11-14 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — ok',
        '> **结论/去向**：note — [ok](../../../notes/implemented/process/2026-11-14-ok.md)',
      ].join('\n'),
    )
    index('_archive/settled_issues', '2026-11-14-ok.md')
    const refs = new Set<string>()
    expect(backlogLivenessProblems(root, { archiveNoteRefs: refs })).toEqual([])
    expect([...refs]).toEqual(['notes/implemented/process/2026-11-14-ok.md'])
  })

  it('backlogGcPressureWarnings 仅在 L0 热池超出软水位时发出非阻塞告警', () => {
    for (let i = 1; i <= 3; i += 1) {
      put(`_archive/fixed_bugs/BUG-${String(i).padStart(3, '0')}-x.md`, '# bug\n')
      put(`_archive/settled_issues/2026-12-0${String(i)}-x.md`, '# issue\n')
    }
    expect(backlogGcPressureWarnings(root, 3)).toEqual([])
    put('_archive/fixed_bugs/BUG-004-x.md', '# bug\n')
    put('_archive/settled_issues/2026-12-04-x.md', '# issue\n')
    const warns = backlogGcPressureWarnings(root, 3)
    expect(warns).toHaveLength(2)
    expect(warns[0]).toContain('fixed_bugs/ L0 卡片已达 4 张（超过软水位 3）')
    expect(warns[1]).toContain('settled_issues/ L0 卡片已达 4 张（超过软水位 3）')
  })

  it('BLIND_REVIEW_STRICT_DATE（2026-12-24）起 P0、多卡修复批与去向=note/rfc 问题卡禁跳过/自审', () => {
    const fixedCard = (opts: { opened: string; severity: string; review: string; sha: string }): string => [
      '---', 'status: 已修', `severity: ${opts.severity}`, `opened: ${opts.opened}`, '---', '',
      '# Bug',
      `> 严重级别：${opts.severity}｜发现：${opts.opened}｜状态：已修${opts.review}`,
      '',
      '## 修复证据',
      `- 提交：commit ${opts.sha}`,
    ].join('\n')

    // 负例：P0 缺审查 / 跳过 / 自审 / self-verified 全红
    put('_archive/fixed_bugs/BUG-2001-p0-missing.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '', sha: 'aaa1111' }))
    put('_archive/fixed_bugs/BUG-2002-p0-skip.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：跳过 — 急', sha: 'aaa2222' }))
    put('_archive/fixed_bugs/BUG-2003-p0-self.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：自审 + 回归测试', sha: 'aaa3333' }))
    put('_archive/fixed_bugs/BUG-2004-p0-en.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：self-verified', sha: 'aaa4444' }))
    // 正例：P0 独立盲审绿；2026-12-23 历史 P0 自审豁免；单卡 P1 跳过允许
    put('_archive/fixed_bugs/BUG-2005-p0-ok.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：agent（独立盲审 / interrogate）— blocker=0', sha: 'aaa5555' }))
    put('_archive/fixed_bugs/BUG-2006-p0-old.md', fixedCard({ opened: '2026-12-23', severity: 'P0', review: '｜审查：自审', sha: 'aaa6666' }))
    put('_archive/fixed_bugs/BUG-2007-p1-single.md', fixedCard({ opened: '2026-12-24', severity: 'P1', review: '｜审查：跳过 — 单步机械修', sha: 'aaa7777' }))
    // 负例：同 commit 共享的多卡修复批（2 张 P1）禁自审（含反引号与省略 commit 关键词）
    put('_archive/fixed_bugs/BUG-2008-batch-a.md', fixedCard({ opened: '2026-12-24', severity: 'P1', review: '｜审查：自审', sha: 'bbb1111' }))
    put('_archive/fixed_bugs/BUG-2009-batch-b.md', fixedCard({ opened: '2026-12-24', severity: 'P1', review: '｜审查：agent（独立盲审）— blocker=0', sha: 'bbb111199' }))
    put('_archive/fixed_bugs/BUG-2010-p0-backtick.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：`跳过`', sha: 'ccc1111' }))
    put('_archive/fixed_bugs/BUG-2011-p0-space.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：agent — self verified', sha: 'ccc2222' }))
    put('_archive/fixed_bugs/BUG-2012-p0-zicha.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：agent — 作者自查', sha: 'ccc3333' }))
    put('_archive/fixed_bugs/BUG-2013-p0-none.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：无审查', sha: 'ccc4444' }))
    put('_archive/fixed_bugs/BUG-2014-p0-todo.md', fixedCard({ opened: '2026-12-24', severity: 'P0', review: '｜审查：TODO', sha: 'ccc5555' }))
    put('_archive/fixed_bugs/BUG-2015-batch-raw-a.md', [
      '---', 'status: 已修', 'severity: P1', 'opened: 2026-12-24', '---', '', '# bug',
      '> 严重级别：P1｜发现：2026-12-24｜状态：已修｜审查：agent — 作者自查', '',
      '## 修复证据', '- 提交：`ddd1111`',
    ].join('\n'))
    put('_archive/fixed_bugs/BUG-2016-batch-raw-b.md', [
      '---', 'status: 已修', 'severity: P1', 'opened: 2026-12-24', '---', '', '# bug',
      '> 严重级别：P1｜发现：2026-12-24｜状态：已修｜审查：agent（独立盲审）— blocker=0', '',
      '## 修复证据', '- 提交：ddd111199',
    ].join('\n'))
    for (const f of [
      'BUG-2001-p0-missing.md', 'BUG-2002-p0-skip.md', 'BUG-2003-p0-self.md', 'BUG-2004-p0-en.md',
      'BUG-2005-p0-ok.md', 'BUG-2006-p0-old.md', 'BUG-2007-p1-single.md',
      'BUG-2008-batch-a.md', 'BUG-2009-batch-b.md',
      'BUG-2010-p0-backtick.md', 'BUG-2011-p0-space.md', 'BUG-2012-p0-zicha.md',
      'BUG-2013-p0-none.md', 'BUG-2014-p0-todo.md', 'BUG-2015-batch-raw-a.md', 'BUG-2016-batch-raw-b.md',
    ]) index('_archive/fixed_bugs', f)

    // 问题卡：去向=note 禁跳过/自审（含状态行落于第 13 行后）
    putNote('docs/owned.md', '# owned\n')
    putNote(
      'notes/implemented/process/2026-12-24-ok.md',
      '# Agent Note: ok\n\nStatus: implemented\n\n> Owns: `docs/owned.md`\n> Pin: 无 — 夹具\n> Supersedes: 无\n\n## 问题\nx\n## 决定\nx\n## 备选方案\nx\n## 后果\nx\n',
    )
    const issueCard = (review: string): string => [
      '---', 'status: 已结', 'opened: 2026-12-24', '---', '',
      '# issue',
      `> 立卡：2026-12-24 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：${review}`,
      '> **结论/去向**：note — [ok](../../../notes/implemented/process/2026-12-24-ok.md)',
    ].join('\n')
    put('_archive/settled_issues/2026-12-24-skip.md', issueCard('跳过 — 偷懒'))
    put('_archive/settled_issues/2026-12-24-self-space.md', issueCard('agent — self verified'))
    put('_archive/settled_issues/2026-12-24-line13.md', [
      '---', 'status: 已结', 'opened: 2026-12-24', '---', '', '# issue',
      '> 注 1', '> 注 2', '> 注 3', '> 注 4', '> 注 5', '> 注 6', '> 注 7',
      '> 立卡：2026-12-24 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 跳过审查',
      '> **结论/去向**：note — [ok](../../../notes/implemented/process/2026-12-24-ok.md)',
    ].join('\n'))
    put('_archive/settled_issues/2026-12-24-ok.md', issueCard('agent（独立盲审）— blocker=0'))
    index('_archive/settled_issues', '2026-12-24-skip.md')
    index('_archive/settled_issues', '2026-12-24-self-space.md')
    index('_archive/settled_issues', '2026-12-24-line13.md')
    index('_archive/settled_issues', '2026-12-24-ok.md')

    const out = check(root).join('\n')
    expect(out).toContain('BUG-2001-p0-missing.md')
    expect(out).toContain('BUG-2002-p0-skip.md')
    expect(out).toContain('BUG-2003-p0-self.md')
    expect(out).toContain('BUG-2004-p0-en.md')
    expect(out).toContain('BUG-2008-batch-a.md')
    expect(out).toContain('BUG-2010-p0-backtick.md')
    expect(out).toContain('BUG-2011-p0-space.md')
    expect(out).toContain('BUG-2012-p0-zicha.md')
    expect(out).toContain('BUG-2013-p0-none.md')
    expect(out).toContain('BUG-2014-p0-todo.md')
    expect(out).toContain('BUG-2015-batch-raw-a.md')
    expect(out).toContain('2026-12-24-skip.md')
    expect(out).toContain('2026-12-24-self-space.md')
    expect(out).toContain('2026-12-24-line13.md')
    expect(out).not.toContain('BUG-2005-p0-ok.md')
    expect(out).not.toContain('BUG-2006-p0-old.md')
    expect(out).not.toContain('BUG-2007-p1-single.md')
    expect(out).not.toContain('BUG-2009-batch-b.md')
    expect(out).not.toContain('BUG-2016-batch-raw-b.md')
    expect(out).not.toContain('2026-12-24-ok.md')
  })

  it('覆盖 backlogGcPressureWarnings（settled_issues 超水位）', async () => {
    const { backlogGcPressureWarnings } = await import('../../checks/lib/backlog-liveness.ts')
    const { tmpdir } = await import('node:os')
    const root = mkdtempSync(join(tmpdir(), 'bl-edges-'))
    try {
      mkdirSync(join(root, '_archive/settled_issues'), { recursive: true })
      writeFileSync(join(root, '_archive/settled_issues/2026-12-24-a.md'), 'x')
      writeFileSync(join(root, '_archive/settled_issues/2026-12-24-b.md'), 'x')
      const warns = backlogGcPressureWarnings(root, 1)
      expect(warns.some(w => w.includes('settled_issues'))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// 2026-12-25 覆盖率补齐：两个 L0 热池目录都不存在时 backlogGcPressureWarnings 返回 []。
describe('backlogGcPressureWarnings：空根', () => {
  it('没有 _archive 热池目录时不抛错并返回空告警', () => {
    const empty = mkdtempSync(join(scratch, 'empty-'))
    try {
      expect(backlogGcPressureWarnings(empty, 1)).toEqual([])
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })

  it('R4-W1：opened >= 2026-12-29 的待落地问题卡强校 ## What 契约 五字段', () => {
    const root = mkdtempSync(join(scratch, 'what-gate-'))
    try {
      const put = (rel: string, content: string): void => {
        const full = join(root, rel)
        mkdirSync(join(full, '..'), { recursive: true })
        writeFileSync(full, content)
      }
      for (const dir of ['', '_archive', 'issues', 'bugs', 'research', 'methods', '_archive/settled_issues', '_archive/suspended_issues', '_archive/fixed_bugs', '_archive/suspended_bugs', '_archive/research', '_archive/legacy']) {
        put(`${dir ? `${dir}/` : ''}README.md`, '# idx\n')
      }
      put('issues/README.md', '# issues\n- [bad](2026-12-29-bad.md)\n- [ok](2026-12-29-ok.md)\n')
      put('issues/2026-12-29-bad.md', [
        '---', 'status: 待落地', 'opened: 2026-12-29', '---', '',
        '# bad',
        '> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 毕业：做 ｜ 可关闭：否',
        '> **结论/去向**：implementation — pending',
        '',
        '## What 契约',
        '- **Current -> Desired**：a -> b',
        '',
        '## 验收标准',
        '- `pnpm verify`',
        '',
        '## 落地证据',
        '- `pnpm verify`',
      ].join('\n'))
      put('issues/2026-12-29-ok.md', [
        '---', 'status: 待落地', 'opened: 2026-12-29', '---', '',
        '# ok',
        '> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 毕业：做 ｜ 可关闭：否',
        '> **结论/去向**：implementation — pending',
        '',
        '## What 契约',
        '- **Current -> Desired**：a -> b',
        '- **失败路径 User Stories**：x',
        '- **Schema / 硬不变量**：y',
        '- **预约定公开 Seam**：z',
        '- **Out of Scope**：w',
        '',
        '## 验收标准',
        '- `pnpm verify`',
        '',
        '## 落地证据',
        '- `pnpm verify`',
      ].join('\n'))
      const problems = backlogLivenessProblems(root, { skipArchivePools: true }).join('\n')
      expect(problems).toContain('2026-12-29-bad.md')
      expect(problems).toContain('What 契约')
      expect(problems).toContain('失败路径 User Stories')
      expect(problems).not.toContain('2026-12-29-ok.md')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
