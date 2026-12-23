/** V6.5 Slice 3：缺外部材料（`pending-sources`）识别纯函数单测。 */
import { describe, expect, it } from 'vitest'
import {
  collectPendingSources,
  parsePendingSourcesFromMarkdown,
} from '../../../packages/company-pack/src/lib/presence/pending-sources.ts'

describe('pending-sources · 真实 ASSIGN 行与看板缺料项识别', () => {
  it('从 drafts/ceo.md 仅提取 status: pending-sources 的派活行并保留 assumption', () => {
    const md = [
      '# 会议拆解',
      '- ASSIGN｜T1｜vp-sales｜竞品最新年度报价单｜deps: none｜status: pending-sources｜assumption: 暂按公开目录价测算',
      '- ASSIGN｜T2｜vp-eng｜技术架构评估｜deps: none｜status: done',
      'ASSIGN|T3|cfo|客户信用评级核实|deps: T1|status: pending-sources',
      '1. `ASSIGN | T4 | coo | 交付排期核对 | deps: none | status：pending-sources | assumption：按标准周期估算`',
    ].join('\n')
    expect(parsePendingSourcesFromMarkdown(md)).toEqual([
      { id: 'T1', role: 'vp-sales', title: '竞品最新年度报价单', assumption: '暂按公开目录价测算' },
      { id: 'T3', role: 'cfo', title: '客户信用评级核实' },
      { id: 'T4', role: 'coo', title: '交付排期核对', assumption: '按标准周期估算' },
    ])
  })

  it('聚合看板任务与动议 result，跳过已完成任务、拒绝散文提及 pending-sources 误报', () => {
    expect(collectPendingSources({ result: 'completed', summary: '一切正常', markdown: '# 终稿\nT1 已从 pending-sources 转为 done，无阻塞。' })).toEqual([])
    const collected = collectPendingSources({
      tasks: [
        { id: 'task-1', subject: '补齐招标文件原文', owner: 'coo', status: 'pending-sources' },
        { id: 'task-2', subject: '正常推进中任务', owner: 'vp-eng', status: 'in_progress' },
        { id: 'task-3', subject: '历史 pending-sources 已补齐', owner: 'cfo', status: 'completed' },
      ],
    })
    expect(collected).toEqual([
      { id: 'task-1', role: 'coo', title: '补齐招标文件原文' },
    ])
    expect(collectPendingSources({ result: 'pending-sources', summary: '缺客户合同附件' })).toEqual([
      { id: 'pending-sources', title: '缺客户合同附件' },
    ])
  })
})

// 负例留证 2026-12-23：BUG-1038 —— pending-sources 与 charter-docs 手写 fence 剥离与 scanDocumentDetailed 分裂；原型键污染。
describe('BUG-1038：统一 scanDocumentDetailed 与原型键防护', () => {
  it('BUG-1038：tilde/四反引号代码块内的 pending-sources 示例被忽略；toString 键不污染 charter 字段', async () => {
    const md = '~~~\nresult: pending-sources\n~~~\n````md\nASSIGN|T9|cfo|fake|status: pending-sources\n````\n'
    expect(collectPendingSources({ markdown: md })).toEqual([])
    expect(parsePendingSourcesFromMarkdown(md)).toEqual([])
    const { parseLegacyCharterFields } = await import('../../../packages/company-pack/src/lib/company/charter-docs.ts')
    expect(parseLegacyCharterFields('toString: "unclosed\ncompany: Acme', { strictScalar: true })?.get('company')).toBe('Acme')
  })
})

// 负例留证 2026-12-23：BUG-1067 —— pending-sources 仅保留 structural: true，静默丢弃 frontmatter 中的 status: pending-sources。
describe('BUG-1067：pending-sources 保留 frontmatter 区间', () => {
  it('BUG-1067：frontmatter 里的 status/result: pending-sources 仍被检出，围栏内仍忽略', () => {
    const md = '---\nslug: demo\nstatus: pending-sources\n---\nbody text'
    expect(collectPendingSources({ markdown: md })).toHaveLength(1)
    expect(collectPendingSources({ markdown: '---\nslug: demo\nresult: pending-sources\n---\nbody text' })).toHaveLength(1)
    expect(collectPendingSources({ markdown: '---\nslug: demo\n---\n```\nstatus: pending-sources\n```' })).toEqual([])
  })
})
