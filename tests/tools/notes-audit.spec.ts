/**
 * `notes-audit` 的判据面：行投影（状态/生命周期/三边/收据）、取代回链、重复 owner、外链口径。
 *
 * 为什么：这份审计是 Note 治理的机器面——判宽了治理空转，判严了把好 Note 报红。
 * 树走查与三边解析各有 spec；这里钉**汇总口径**（输入 = `{file,text}[]`，不碰盘）。
 */
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  auditNotes,
  collectCurrentDocs,
  deadPaths,
  lifecycleOf,
  noteDate,
  noteLinks,
  noteStatus,
  noteTitle,
  pathExists,
  receiptReasons,
  repoPaths,
  supersessionBacklinks,
} from '../../tools/lib/session/notes-audit.ts'

const root = mkdtempSync(join(tmpdir(), 'notes-audit-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

/** 一篇最小合规 Note 正文（三边齐、指向真实交付面与真实 Pin）。 */
const note = (title: string, extra = ''): string => `# Agent Note: ${title}

Status: implemented

> Owns: \`packages/demo.ts\`
> Pin: \`tests/demo.spec.ts\`
> Supersedes: 无

## 问题

x

## 决定

y
${extra}`

function seed(): void {
  mkdirSync(join(root, 'packages'), { recursive: true })
  mkdirSync(join(root, 'tests'), { recursive: true })
  writeFileSync(join(root, 'packages/demo.ts'), 'export const demo = 1\n')
  writeFileSync(join(root, 'packages/demo2.ts'), 'export const demo2 = 2\n')
  writeFileSync(join(root, 'tests/demo.spec.ts'), 'x\n')
}
seed()

describe('auditNotes：行投影与汇总', () => {
  it('合规 Note：无取代缺链、状态不错位、计数与生命周期分桶正确', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-a.md', text: note('a') }],
      { root },
    )
    const row = report.rows[0]
    expect(row?.lifecycle).toBe('implemented')
    expect(row?.statusMismatch).toBe(false)
    expect(row?.missingBacklinks).toEqual([])
    expect(row?.owns).toBe('packages/demo.ts')
    expect(report.summary.implemented).toBe(1)
    expect(report.summary.missingBacklinks).toEqual([])
  })

  it('状态行错位：放在 implemented/ 但 Status 不是 implemented', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-b.md', text: note('b').replace('Status: implemented', 'Status: proposed') }],
      { root },
    )
    expect(report.rows[0]?.statusMismatch).toBe(true)
    expect(report.summary.statusMismatch).toContain('notes/implemented/feature/2026-12-01-b.md')
  })

  it('取代缺回链：新文 Supersedes 指向旧文，旧文没有回指', () => {
    const report = auditNotes([
      { file: 'notes/implemented/feature/2026-11-01-old.md', text: note('old') },
      { file: 'notes/implemented/feature/2026-12-01-new.md', text: `${note('new').replace('Supersedes: 无', 'Supersedes: notes/implemented/feature/2026-11-01-old.md')}
本决定取代 [旧文](./2026-11-01-old.md)。` },
    ], { root })
    expect(report.summary.missingBacklinks.length).toBe(1)
    expect(JSON.stringify(report.summary.missingBacklinks)).toContain('2026-11-01-old.md')
  })

  it('旧文回指后不再报缺链', () => {
    const report = auditNotes([
      { file: 'notes/implemented/feature/2026-11-01-old.md', text: note('old') + '\n被 [新文](./2026-12-01-new.md) 取代。\n' },
      { file: 'notes/implemented/feature/2026-12-01-new.md', text: `${note('new').replace('Supersedes: 无', 'Supersedes: notes/implemented/feature/2026-11-01-old.md')}
本决定取代 [旧文](./2026-11-01-old.md)。` },
    ], { root })
    expect(report.summary.missingBacklinks).toEqual([])
  })

  it('重复 owner：两篇实现态 Note 认领同一交付面', () => {
    const report = auditNotes([
      { file: 'notes/implemented/feature/2026-12-01-a.md', text: note('a') },
      { file: 'notes/implemented/process/2026-12-01-b.md', text: note('b') },
    ], { root })
    expect(report.summary.duplicateOwns).toHaveLength(1)
    expect(report.summary.duplicateOwns[0]?.owns).toBe('packages/demo.ts')
  })

  it('死路径：正文点名的文件已不在盘上', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-c.md', text: note('c') + '\n见 `packages/gone.ts`。\n' }],
      { root },
    )
    expect(report.summary.deadPaths.length).toBe(1)
    expect(JSON.stringify(report.summary.deadPaths)).toContain('packages/gone.ts')
  })

  it('`## 验证` 收据行被识别（存量工作表口径）', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-d.md', text: note('d') + '\n## 验证\n\n- `pnpm verify` ALL PASS\n' }],
      { root },
    )
    expect(report.summary.verifyReceipts.length).toBe(1)
  })

  it('归档层不算 orphans（冻结层不参与活跃治理）', () => {
    const report = auditNotes(
      [{ file: 'notes/archived/feature/2026-10-01-old.md', text: note('old') }],
      { root },
    )
    expect(report.rows[0]?.lifecycle).toBe('archived')
    expect(report.summary.orphans).toEqual([])
  })

  it('rejected Note 独立分桶与 rejectedOrphansDocs（只认活 docs/ 入链）', () => {
    const rejText = '# Agent Note: bad\n\nStatus: rejected — 重复造轮子\n\n## 问题\n\nx\n\n## 提案\n\ny\n\n## 备选方案\n\nz\n'
    const unlinked = auditNotes(
      [{ file: 'notes/rejected/architecture/2026-12-04-bad.md', text: rejText }],
      { root, externalDocs: [{ file: '_backlog/issues/card.md', text: '[bad](../../notes/rejected/architecture/2026-12-04-bad.md)' }] },
    )
    expect(unlinked.rows[0]?.lifecycle).toBe('rejected')
    expect(unlinked.rows[0]?.inboundDocs).toBe(0)
    expect(unlinked.summary.rejected).toBe(1)
    expect(unlinked.summary.rejectedOrphansDocs).toEqual(['notes/rejected/architecture/2026-12-04-bad.md'])

    const linked = auditNotes(
      [{ file: 'notes/rejected/architecture/2026-12-04-bad.md', text: rejText }],
      { root, externalDocs: [{ file: 'docs/contracts/demo.md', text: '[bad](../../notes/rejected/architecture/2026-12-04-bad.md)' }] },
    )
    expect(linked.rows[0]?.inboundDocs).toBe(1)
    expect(linked.summary.rejectedOrphansDocs).toEqual([])

    // 围栏代码块与行内反引号里的示例链接均不算活 docs/ 入链；带 title 与引用式定义算有效入链
    const fencedOnly = auditNotes(
      [{ file: 'notes/rejected/architecture/2026-12-04-bad.md', text: rejText }],
      { root, externalDocs: [{ file: 'docs/contracts/demo.md', text: '```md\n[bad](../../notes/rejected/architecture/2026-12-04-bad.md)\n```\n示例 `[bad](../../notes/rejected/architecture/2026-12-04-bad.md)` 勿点\n' }] },
    )
    expect(fencedOnly.rows[0]?.inboundDocs).toBe(0)
    expect(fencedOnly.summary.rejectedOrphansDocs).toEqual(['notes/rejected/architecture/2026-12-04-bad.md'])

    const withTitle = auditNotes(
      [{ file: 'notes/rejected/architecture/2026-12-04-bad.md', text: rejText }],
      { root, externalDocs: [{ file: 'docs/contracts/demo.md', text: '[bad](../../notes/rejected/architecture/2026-12-04-bad.md "否决")' }] },
    )
    expect(withTitle.rows[0]?.inboundDocs).toBe(1)
    expect(withTitle.summary.rejectedOrphansDocs).toEqual([])

    const refDef = auditNotes(
      [{ file: 'notes/rejected/architecture/2026-12-04-bad.md', text: rejText }],
      { root, externalDocs: [{ file: 'docs/contracts/demo.md', text: '见 [bad][r1]\n\n[r1]: ../../notes/rejected/architecture/2026-12-04-bad.md\n' }] },
    )
    expect(refDef.rows[0]?.inboundDocs).toBe(1)
    expect(refDef.summary.rejectedOrphansDocs).toEqual([])
  })

  it('proposed Note 引用 implemented Note 不替 implemented 续命（与 notes-supersession 同源口径）', () => {
    const report = auditNotes([
      { file: 'notes/implemented/feature/2026-12-01-lonely.md', text: note('lonely') },
      {
        file: 'notes/proposed/feature/2026-12-04-rfc.md',
        text: '# Agent Note: rfc\n\nStatus: proposed\n\n## 问题\n\n参考 [lonely](../../implemented/feature/2026-12-01-lonely.md)\n',
      },
    ], { root })
    expect(report.rows[0]?.inbound).toBe(0)
    expect(report.summary.orphansAnyDoc).toEqual(['notes/implemented/feature/2026-12-01-lonely.md'])
  })
})

describe('collectCurrentDocs / renderNotesAudit', () => {
  it('只收活文档（含 notes/README.md，排除 _archive 冻结区）', () => {
    const repo = join(root, 'repo')
    mkdirSync(join(repo, 'docs/contracts'), { recursive: true })
    mkdirSync(join(repo, 'notes'), { recursive: true })
    mkdirSync(join(repo, '_backlog/_archive'), { recursive: true })
    writeFileSync(join(repo, 'README.md'), '# r\n')
    writeFileSync(join(repo, 'notes/README.md'), '# notes\n')
    writeFileSync(join(repo, 'docs/contracts/a.md'), '# a\n')
    writeFileSync(join(repo, '_backlog/live.md'), '# live\n')
    writeFileSync(join(repo, '_backlog/_archive/frozen.md'), '# frozen\n')
    const files = collectCurrentDocs(repo).map(doc => doc.file)
    expect(files).toContain('README.md')
    expect(files).toContain('notes/README.md')
    expect(files).toContain('docs/contracts/a.md')
    expect(files).toContain('_backlog/live.md')
    expect(files).not.toContain('_backlog/_archive/frozen.md')
  })

  it('否定句豁免与 mdast 解析：行内反引号伪链接不误报，带 title / 尖括号 / query / 引用式取代链接均检出', () => {
    const oldNote = { file: 'notes/implemented/feature/2026-11-01-old.md', text: note('old') }
    // 否定句与行内反引号示例均不误报
    expect(supersessionBacklinks([
      oldNote,
      {
        file: 'notes/implemented/feature/2026-12-01-new.md',
        text: `${note('new')}\n本条**不被** [旧文](./2026-11-01-old.md) 取代。\n示例：\`取代 [old](./2026-11-01-old.md)\` 不应触发。\n`,
      },
    ])).toEqual([])

    // 带 title、尖括号、query、引用式定义全部检出缺失回链
    for (const body of [
      '本条取代 [旧文](./2026-11-01-old.md "old")。',
      '本条取代 [旧文](<./2026-11-01-old.md>)。',
      '本条取代 [旧文](./2026-11-01-old.md?v=1)。',
      '本条取代 [旧文][o]。\n\n[o]: ./2026-11-01-old.md',
    ]) {
      const hits = supersessionBacklinks([
        oldNote,
        { file: 'notes/implemented/feature/2026-12-01-new.md', text: `${note('new')}\n${body}\n` },
      ])
      expect(hits.length, body).toBe(1)
      expect(hits[0]?.target).toBe('notes/implemented/feature/2026-11-01-old.md')
    }
  })
})

describe('单函数判据（判宽/判严都会伤治理）', () => {
  it('noteDate / noteTitle / noteStatus：拿不到就是 null，不猜', () => {
    expect(noteDate('notes/implemented/feature/2026-12-01-x.md')).toBe('2026-12-01')
    expect(noteDate('notes/implemented/feature/no-date.md')).toBeNull()
    expect(noteTitle('# 标题\n\n正文\n')).toBe('标题')
    expect(noteTitle('正文没有标题\n')).toBeNull()
    expect(noteStatus('Status: implemented\n')).toContain('implemented')
    expect(noteStatus('# Agent Note: x\n\nStatus: implemented\n\n状态：正文里引用旧格式\n')).toBe('Status: implemented')
    expect(noteStatus('状态：已结\n')).toContain('已结')
    expect(noteStatus('没有状态行\n')).toBeNull()
  })

  it('lifecycleOf：目录优先，其次看状态词', () => {
    expect(lifecycleOf('notes/archived/feature/x.md', 'Status: implemented')).toBe('archived')
    expect(lifecycleOf('notes/implemented/feature/x.md', 'Status: proposed')).toBe('implemented')
    expect(lifecycleOf('notes/rejected/architecture/x.md', 'Status: rejected — reason')).toBe('rejected')
    expect(lifecycleOf('notes/proposed/feature/x.md', 'Status: proposed')).toBe('proposed')
    expect(lifecycleOf('notes/other/x.md', 'Status: implemented')).toBe('implemented')
    expect(lifecycleOf('notes/other/x.md', 'Status: proposed')).toBe('other')
  })

  it('noteLinks：只收仓库内相对链接（外链/锚点/绝对路径跳过），去重', () => {
    const links = noteLinks('notes/implemented/feature/2026-12-01-a.md', [
      '[a](./2026-11-01-old.md)',
      '[b](./2026-11-01-old.md#anchor)',
      '[c](https://example.com/x.md)',
      '[d](#local)',
      '[e](/abs/x.md)',
    ].join('\n'))
    expect(links).toEqual(['notes/implemented/feature/2026-11-01-old.md'])
  })

  it('repoPaths：反引号里的仓库路径，跳过外链/占位/示例/2099', () => {
    const paths = repoPaths([
      '`packages/demo.ts`',
      '`https://example.com/x.md`',
      '`mailto:someone@example.com/a.md`',
      '`packages/<id>/x.md`',
      '`packages/2099-x/y.md`',
      '`src/x.ts`',
      '`docs/contracts/a.md`',
    ].join('\n'))
    expect(paths).toEqual(['packages/demo.ts', 'docs/contracts/a.md'])
  })

  it('pathExists：docs/ 与 packages/ 回落到 vendor，其余不回退', () => {
    const repo = join(root, 'vendor-repo')
    mkdirSync(join(repo, 'vendor/dsh/packages/x'), { recursive: true })
    mkdirSync(join(repo, 'tools'), { recursive: true })
    writeFileSync(join(repo, 'vendor/dsh/packages/x/a.md'), 'x\n')
    writeFileSync(join(repo, 'tools/a.md'), 'x\n')
    expect(pathExists(repo, 'packages/x/a.md')).toBe(true)     // 回落到 vendor
    expect(pathExists(repo, 'tools/a.md')).toBe(true)          // 根上就有
    expect(pathExists(repo, 'tools/gone.md')).toBe(false)      // 不回退
    expect(deadPaths(repo, '`packages/x/a.md` 与 `tools/gone.md`')).toEqual(['tools/gone.md'])
  })

  it('receiptReasons：有 `## 决定` 就不是收据；缺决定且标题/状态像收据才命中', () => {
    expect(receiptReasons(note('a'))).toEqual([])               // 有 ## 决定
    const receiptLike = '# 2026-11-09 走查\n\nStatus: implemented\n\n正文\n'   // 标题命中「基线/走查/模拟」
    expect(receiptReasons(receiptLike).length).toBeGreaterThan(0)
  })
})

describe('取代回链的边角与入链口径', () => {
  it('自链、指向未收录的文件、指向非 implemented：都不算缺回链', () => {
    const notes = [
      { file: 'notes/implemented/feature/2026-11-01-old.md', text: note('old') },
      {
        file: 'notes/implemented/feature/2026-12-01-new.md',
        text: `${note('new')}
本条取代 [自己](./2026-12-01-new.md)、[不存在](./2026-09-09-gone.md)、[提案](./2026-10-01-proposal.md)。`,
      },
      { file: 'notes/proposed/feature/2026-10-01-proposal.md', text: note('proposal').replace('Status: implemented', 'Status: proposed') },
    ]
    expect(supersessionBacklinks(notes)).toEqual([])
  })

  it('同一目标重复链接只记一条（按 file:line:target 去重）', () => {
    const notes = [
      { file: 'notes/implemented/feature/2026-11-01-old.md', text: note('old') },
      {
        file: 'notes/implemented/feature/2026-12-01-new.md',
        text: `${note('new')}
取代 [旧文](./2026-11-01-old.md) 与 [旧文](./2026-11-01-old.md)。`,
      },
    ]
    expect(supersessionBacklinks(notes)).toHaveLength(1)
  })

  it('externalDocs 能给「被外部文档引用」的口径供数（orphansAnyDoc 与 orphans 不同源）', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-e.md', text: note('e') }],
      // 外链按文内相对路径解析（noteLinks(dirname(file), href)）：docs 下的文档要写 ../notes/...
      { root, externalDocs: [{ file: 'docs/README.md', text: '见 [这篇](../notes/implemented/feature/2026-12-01-e.md)。' }] },
    )
    const row = report.rows[0]
    expect(row?.inbound).toBe(0)
    expect(row?.inboundAny).toBe(1)
    expect(report.summary.orphans).toContain('notes/implemented/feature/2026-12-01-e.md')
    expect(report.summary.orphansAnyDoc).toEqual([])
  })

  it('自链不算入链（note 链接到自己）', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-f.md', text: `${note('f')}\n本文件见 [自己](./2026-12-01-f.md)。` }],
      { root },
    )
    expect(report.rows[0]?.inbound).toBe(0)
  })
})

describe('collectCurrentDocs 的目录细节', () => {
  it('跳过 node_modules 与非 .md 文件', () => {
    const repo = join(root, 'docs-repo')
    mkdirSync(join(repo, 'docs/node_modules/lib'), { recursive: true })
    mkdirSync(join(repo, 'docs/sub'), { recursive: true })
    writeFileSync(join(repo, 'docs/node_modules/lib/x.md'), '# buried\n')
    writeFileSync(join(repo, 'docs/sub/a.md'), '# a\n')
    writeFileSync(join(repo, 'docs/sub/notes.txt'), 'x\n')
    const files = collectCurrentDocs(repo).map(doc => doc.file)
    expect(files).toContain('docs/sub/a.md')
    expect(files).not.toContain('docs/node_modules/lib/x.md')
    expect(files.some(file => file.endsWith('.txt'))).toBe(false)
  })
})

describe('形状缺省的兜底（缺字段不炸、也不静默造值）', () => {
  it('noteStatus 接受 null/undefined；noteTitle 对空文本给 null', () => {
    expect(noteStatus(null)).toBeNull()
    expect(noteStatus(undefined)).toBeNull()
    expect(noteTitle('')).toBeNull()
    expect(statusKindViaLifecycle(null)).toBe('other')
  })

  it('缺三边的 Note：owns/pin/supersedes 行字段为 undefined（不是空串）', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-bare.md', text: '# Agent Note: bare\n\nStatus: implemented\n\n## 问题\n\nx\n' }],
      { root },
    )
    const row = report.rows[0]
    expect(row?.owns).toBeUndefined()
    expect(row?.pin).toBeUndefined()
    expect(row?.supersedes).toBeUndefined()
    expect(report.summary.unowned).toContain('notes/implemented/feature/2026-12-01-bare.md')
    expect(report.summary.unpinned).toContain('notes/implemented/feature/2026-12-01-bare.md')
    expect(report.summary.noSupersedes).toContain('notes/implemented/feature/2026-12-01-bare.md')
  })

  it('noteLinks ignores malformed percent-encoded, empty, absolute, anchor, external, and non-markdown targets without throwing', () => {
    const sample = '[bad](%E0%A4%A.md) []() [a](/abs.md) [h](#sec) [u](https://example.com/a.md) [t](plain.txt) [ok](2026-12-01-b.md)'
    expect(noteLinks('notes/implemented/feature/2026-12-01-a.md', sample)).toEqual([
      'notes/implemented/feature/2026-12-01-b.md',
    ])
  })

  it('externalDocs 指向不存在的 Note 时忽略（不报错也不计数）', () => {
    const report = auditNotes(
      [{ file: 'notes/implemented/feature/2026-12-01-g.md', text: note('g') }],
      { root, externalDocs: [{ file: 'docs/x.md', text: '见 [空气](../notes/implemented/feature/2026-09-09-gone.md)。' }] },
    )
    expect(report.rows[0]?.inboundAny).toBe(0)
  })

  it('旧式状态写法（`状态：已结`）也能判生命周期；三态 statusMismatch 与 notes-format 同源，且 receipts 不误报 rejected', () => {
    const report = auditNotes(
      [
        { file: 'notes/other/2026-12-01-legacy.md', text: '# Agent Note: legacy\n\n状态：已结\n\n## 问题\n\nx\n' },
        { file: 'notes/proposed/feature/2026-12-04-bad-prop.md', text: '# Agent Note: bad prop\n\nStatus:  proposed\n\n## 问题\n\nx\n' },
        { file: 'notes/implemented/feature/2026-12-04-bad-impl.md', text: '# Agent Note: bad impl\n\nStatus: implemented (2026-12-04)\n\n## 问题\n\nx\n\n## 决定\n\ny\n' },
        { file: 'notes/rejected/architecture/2026-12-04-blank-rej.md', text: '# Agent Note: 走查自动方案\n\nStatus: rejected —   \n\n## 问题\n\nx\n' },
      ],
      { root },
    )
    expect(report.rows[0]?.lifecycle).toBe('other')
    expect(report.summary.statusMismatch).toContain('notes/proposed/feature/2026-12-04-bad-prop.md')
    expect(report.summary.statusMismatch).toContain('notes/implemented/feature/2026-12-04-bad-impl.md')
    expect(report.summary.statusMismatch).toContain('notes/rejected/architecture/2026-12-04-blank-rej.md')
    expect(report.summary.receipts).toEqual([])
  })
})

/** 通过公开 API 观察 statusKind 的兜底（它本身不导出）。 */
function statusKindViaLifecycle(status: string | null): string {
  return lifecycleOf('notes/other/x.md', status)
}
