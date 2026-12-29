/**
 * 培养领域视图（2026-10-13 培养卡 V1/V2/V8/V9/V10 的 keyless 静态渲染）。
 *
 * 为什么单独立一条：公司主面第四子页从「用量」换成「培养」后，培养面板成为人人日常入口——
 * 它的空态、边界与操作指引是产品合同的一部分，不能只靠走查。判据面 = `CultivationBoard`
 * 纯渲染（数据喂 fixture）；真浏览器渲染 = client-load-smoke + 视觉夹具。
 * 反证（红→绿）：实现前 `CultivationBoard` 不存在，本 spec import 即红。
 */
import { createElement } from 'react'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import type { CultivationRecord, CultivationRecordBase, CultivationRow } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import type { CultivationContext } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { cultivationCopyFor } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'

/** 最小行/记录 fixture（形状见 lib/cultivation.ts）。 */
const journalRow = (over: Partial<CultivationRow> = {}): CultivationRow => ({
  role: 'ceo', label: 'CEO', count: 2, reach: 'ok', entries: [],
  ...over,
})
type RecordOverrides = Partial<CultivationRecordBase> & (
  | { readonly status?: 'open' }
  | { readonly status: 'adopted'; readonly methodSlug?: string; readonly verification?: 'pending' | 'pass' | 'fail'; readonly decidedAt?: string; readonly revokedAt?: string; readonly publicTitle?: boolean }
  | { readonly status: 'rejected'; readonly reason?: string; readonly decidedAt?: string }
)
const record = (over: RecordOverrides = {}): CultivationRecord => {
  const base: CultivationRecordBase = {
    id: over.id ?? '20261013-120000-closing',
    kind: over.kind ?? 'correction',
    targetRole: over.targetRole ?? 'ceo',
    proposerRole: over.proposerRole ?? 'ceo',
    proposerKind: over.proposerKind ?? 'human',
    source: over.source ?? 'deliverables/x/final.md',
    expectation: over.expectation ?? '收口前逐项列出未决项',
    title: over.title ?? '做法：收口盘点先列未决清单。',
    body: over.body ?? '',
    ...(over.schema === undefined ? {} : { schema: over.schema }),
    ...(over.work === undefined ? {} : { work: over.work }),
    ...(over.verificationHistory === undefined ? {} : { verificationHistory: over.verificationHistory }),
    ...(over.verificationHistoryProblem === undefined ? {} : { verificationHistoryProblem: over.verificationHistoryProblem }),
    ...(over.bodyTruncated === undefined ? {} : { bodyTruncated: over.bodyTruncated }),
    ...(over.contexts === undefined ? {} : { contexts: over.contexts }),
    ...(over.contextProblem === undefined ? {} : { contextProblem: over.contextProblem }),
  }
  if (over.status === 'adopted') {
    return {
      ...base,
      status: 'adopted',
      ...(over.methodSlug === undefined ? {} : { methodSlug: over.methodSlug }),
      ...(over.verification === undefined ? {} : { verification: over.verification }),
      ...(over.decidedAt === undefined ? {} : { decidedAt: over.decidedAt }),
      ...(over.revokedAt === undefined ? {} : { revokedAt: over.revokedAt }),
      ...(over.publicTitle === undefined ? {} : { publicTitle: over.publicTitle }),
    }
  }
  if (over.status === 'rejected') {
    return {
      ...base,
      status: 'rejected',
      ...(over.reason === undefined ? {} : { reason: over.reason }),
      ...(over.decidedAt === undefined ? {} : { decidedAt: over.decidedAt }),
    }
  }
  return { ...base, status: 'open' }
}

const render = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(CultivationBoard, {
  viewerRole: 'ceo',
  viewerLabel: 'CEO',
  journalRows: [journalRow()],
  records: [],
  feedback: null,
  feedbackReachable: true,
  ...over,
}))

// 负例留证 2026-12-09：BUG-334（原守卫随死件 `CultivationTab` 删除后**重新落到存活组件**上）——
// 把 adopted 行的损坏历史告警改回中文串（或删掉 rendering）⇒ 本用例在 en 档红（CJK 泄漏 / 告警消失）。
// 负例留证 2026-12-09：BUG-315（原 `splitLayout` 分隔条下限守卫的**退役登记**）——全页壳
// `CultivationView`/`CultivationTab` 已随 HQ 收归删除（BUG-640），本用例钉住"退役件不得回归"。
describe('退役与重落守卫（BUG-334 / BUG-315）', () => {
  it('BUG-334：en 档损坏的 verificationHistory 给出英文告警且零中文', () => {
    const markup = render({
      language: 'en',
      records: [record({ status: 'adopted', methodSlug: 'm-1', verification: 'pass', verificationHistoryProblem: 'corrupt' })],
      workspaceLabel: 'company-workspace',
    })
    // 整页含用户数据（记录标题/期望是中文样本），所以只钉"损坏告警"这一条 UI 文案的语言。
    expect(markup).toContain('Verification history is malformed')
    expect(markup).not.toContain('验证历史格式损坏')
    expect(markup).toContain('Adopted methods')
  })

  // 负例留证 2026-12-09：BUG-640。把三件退役件（组件/CSS/Tab 壳）任一放回源码树 ⇒ 本用例红；
  // 同时 `coverage/no-unknown-casts/static-audit` 三份基线会因幽灵键与盘面不一致而红。
  it('BUG-640：退役的培养全页壳三件不得回归，且 tab-icons 不再导出其专用别名', () => {
    for (const rel of [
      'packages/company-pack/src/client/cultivation/CultivationView.tsx',
      'packages/company-pack/src/client/cultivation/CultivationView.module.css',
      'packages/company-pack/src/client/tabs/CultivationTab.tsx',
    ]) {
      expect(existsSync(join(ROOT, rel)), `${rel} 已退役（BUG-640），不得回归`).toBe(false)
    }
    const tabIcons = readFileSync(join(ROOT, 'packages/company-pack/src/client/contract/tab-icons.tsx'), 'utf8')
    for (const name of ['CultivationTabTitle', 'CultivationGuideEntry', 'CultivationGuideIcon']) {
      expect(tabIcons.includes(`export const ${name}`), `${name} 只服务已删除的死件，不得回归`).toBe(false)
    }
  })

  it('BUG-315：已退役的全页壳不得回归（CultivationView / CultivationTab 文件不存在）', () => {
    for (const rel of [
      'packages/company-pack/src/client/cultivation/CultivationView.tsx',
      'packages/company-pack/src/client/tabs/CultivationTab.tsx',
    ]) {
      expect(existsSync(join(ROOT, rel)), `${rel} 已退役，不得回归`).toBe(false)
    }
  })
})

describe('CultivationFeedback states', () => {
  const copy = cultivationCopyFor('zh')

  it('renders unreachable/loading/empty and both feedback ratings with optional notes', () => {
    expect(render({ feedbackReachable: false })).toContain(copy.feedbackUnreachable)
    expect(render({ feedback: null, feedbackReachable: true })).toContain(copy.feedbackLoading)
    expect(render({ feedback: [], feedbackReachable: true })).toContain(copy.feedbackEmpty)
    const markup = render({
      feedbackReachable: true,
      feedback: [
        { messageId: 'm-positive', rating: 'positive', note: 'clear', updatedAt: 1 },
        { messageId: 'm-negative', rating: 'negative', updatedAt: 2 },
      ],
    })
    expect(markup).toContain(copy.feedbackPositive)
    expect(markup).toContain(copy.feedbackNegative)
    expect(markup).toContain('clear')
  })
})

describe('CultivationBoard：本人收件与操作指引（V1/V7）', () => {
  it('待处理记录展示来源与期望，并给出人侧采纳命令（产品命令，非开发命令）', () => {
    const markup = render({ records: [record()] })
    expect(markup).toContain('需要我处理')
    expect(markup).toContain('收口前逐项列出未决项')
    expect(markup).toContain('deliverables/x/final.md')
    expect(markup).toContain('/cultivation adopt 20261013-120000-closing')
  })

  it('跨角色建议标注提出者；被拒记录给回执（V7 回执双向可见）', () => {
    const markup = render({
      records: [
        record({ id: 'r-sug', kind: 'suggestion', targetRole: 'ceo', proposerRole: 'cfo', status: 'rejected', reason: '口径走 KB 单一来源' }),
      ],
    })
    expect(markup).toContain('CFO')
    expect(markup).toContain('口径走 KB 单一来源')
  })

  it('viewer 缺席 → 提示选择负责的角色，不猜身份', () => {
    const markup = render({ viewerRole: null, viewerLabel: null })
    expect(markup).toContain('请选择负责的角色')
  })
})

describe('CultivationBoard：数据诚实与能力呈现（V2/V8/V9）', () => {
  it('只读摘要的记录展开时明确“不完整”，不冒充全文', () => {
    const markup = render({ records: [record({ body: '正文', bodyTruncated: true })] })
    expect(markup).toContain('正文只加载了摘要')
    expect(markup).toContain('cultivation/records/20261013-120000-closing.md')
  })

  it('坏记录不静默消失；只读摘要的旧记录也有明面计数', () => {
    const markup = render({ brokenRecords: ['bad.md', 'worse.md'], unexpandedRecords: 30 })
    expect(markup).toContain('2 条记录读不动')
    expect(markup).toContain('bad.md')
    expect(markup).toContain('worse.md')
    expect(markup).toContain('30 条旧记录只读了摘要')
  })

  it('journal 不可达行显示「目录不可达」，不当 0 待审呈现', () => {
    const markup = render({ journalRows: [journalRow({ role: 'cfo', label: 'CFO', reach: 'unreachable', count: 0 })] })
    expect(markup).toContain('目录不可达')
    expect(markup).not.toContain('0 待审')
    expect(markup).not.toContain('0 条素材')
  })

  it('主路径说清今后要做得更好，方法行呈现提案来源、提出者、目标与决定状态', () => {
    const markup = render({ viewerRole: 'cfo', viewerLabel: 'CFO', records: [record({
      id: '20261029-100000-evid',
      source: 'deliverables/q4-review.md',
      body: '报告结论用了预测数字，但没有列关键假设。',
      proposerKind: 'agent',
      proposerRole: 'vp-eng',
      targetRole: 'cfo',
      status: 'adopted',
      methodSlug: 'assumption-check',
      decidedAt: '2026-10-29T10:00:00.000Z',
    })] })
    expect(markup).toContain('让角色今后的工作更好')
    expect(markup).toContain('原始工作依据')
    expect(markup).toContain('VP-Eng（Agent）')
    expect(markup).toContain('目标角色：CFO')
    expect(markup).toContain('已确认采纳')
  })

  it('roleLabel 可把培养子块的角色名换成表达层文案', () => {
    const markup = render({
      viewerRole: 'cfo',
      viewerLabel: 'CFO · 首席财务官',
      roleLabel: (role: string) => role === 'vp-eng' ? 'VP-Eng · 工程副总裁' : role === 'cfo' ? 'CFO · 首席财务官' : role,
      records: [record({
        id: '20261029-100000-evid',
        source: 'deliverables/q4-review.md',
        body: '报告结论用了预测数字，但没有列关键假设。',
        proposerKind: 'agent',
        proposerRole: 'vp-eng',
        targetRole: 'cfo',
        status: 'adopted',
        methodSlug: 'assumption-check',
        decidedAt: '2026-10-29T10:00:00.000Z',
      })],
    })
    expect(markup).toContain('VP-Eng · 工程副总裁（Agent）')
    expect(markup).toContain('目标角色：CFO · 首席财务官')
  })

  it('拒绝回执展示目标角色的人侧决定及决定时间', () => {
    const markup = render({ viewerRole: 'cfo', viewerLabel: 'CFO', records: [record({
      kind: 'suggestion', proposerRole: 'ceo', targetRole: 'cfo', status: 'rejected',
      reason: '缺少后续案例', decidedAt: '2026-10-29T11:20:00.000Z',
    })] })
    expect(markup).toContain('已拒绝')
    // 时间口径（BUG-300）：正文是人话相对时间，完整 ISO 只在 title 里（审计要看精确值）。
    expect(markup).toContain('已拒绝 · ')
    expect(markup).toContain('title="2026-10-29T11:20:00.000Z"')
    expect(markup).not.toContain('已拒绝 · 2026-10-29T11:20:00.000Z')
  })

  it('自纠正的 open 状态说「待我决定」，不再说「待对方处理」', () => {
    const markup = render({ records: [record({ targetRole: 'ceo', proposerRole: 'ceo', status: 'open' })] })
    expect(markup).toContain('待我决定')
    expect(markup).toContain('自己的纠正在上面「需要我处理」里待你决定')
    expect(markup, '自纠正不该显示等对方处理').not.toContain('待对方处理')
  })

  it('跨角色建议的 open 状态仍说「待对方处理」', () => {
    const markup = render({ records: [record({ kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', status: 'open' })] })
    expect(markup).toContain('待对方处理')
    expect(markup).not.toContain('待我决定')
  })

  it('拒绝回执按记录类型说纠正/建议，不把纠正叫成建议', () => {
    const markup = render({ records: [record({ kind: 'correction', proposerRole: 'cfo', targetRole: 'ceo', status: 'rejected', reason: '口径不符' })] })
    expect(markup).toContain('已拒绝 CFO 的纠正')
    expect(markup).not.toContain('已拒绝 CFO 的建议')
  })

  it('「怎么养」指向单表单入口，不再把已删除的纠正/建议按钮说成直接可见', () => {
    const markup = render()
    expect(markup).toContain('点上面「开始记录一项工作」')
    expect(markup).toContain('把目标角色改成对方')
    expect(markup).not.toContain('→「给你的角色留一条方法」')
    expect(markup).not.toContain('→「给别的角色提建议」')
  })

  it('旧 pass/fail 状态不伪造证据，并提示历史依据未记录', () => {
    const markup = render({ records: [record({ status: 'adopted', verification: 'fail', verificationHistory: [], methodSlug: 'review-evidence' })] })
    expect(markup).toContain('验证未通过')
    expect(markup).toContain('历史验证结果已保存，但后续工作依据未记录；方法仍已采纳。')
  })

  it('已采纳·未验证 与 已验证分开呈现（V8 能力而非记账）', () => {
    const withUnverified = render({
      records: [record({ status: 'adopted', methodSlug: 'closing-checklist' })],
    })
    expect(withUnverified).toContain('已采纳')
    expect(withUnverified).toContain('未验证')
    const verified = render({
      records: [record({ status: 'adopted', methodSlug: 'closing-checklist', verification: 'pass' })],
    })
    expect(verified).toContain('已验证')
  })

  // 负例留证 2026-12-07：BUG-579 恢复旧 boardHowTeammate「团队临时成员继承 CEO 组合」后本条断言红；切为 DSH 0.2.2 命名委派口径后绿。
  it('诚实边界：DSH 0.2.2 命名委派子会话自带各自独立角色配置与方法层的说明在场（V9；BUG-579 改口径）', () => {
    const markup = render()
    expect(markup).toContain('命名委派')
    expect(markup).toContain('各自独立角色配置与已采纳的方法层')
    expect(markup).not.toContain('团队临时成员继承 CEO 组合')
  })

  it('不出现开发命令与内部门禁编号（V10；/cultivation 命令是产品操作，不在黑名单）', () => {
    const markup = render({
      records: [record({ status: 'adopted', methodSlug: 'closing-checklist' })],
      journalRows: [journalRow(), journalRow({ role: 'vp-eng', label: 'VP-Eng', reach: 'unreachable' })],
    })
    expect(markup).not.toContain('pnpm')
    expect(markup).not.toContain('preset-smoke')
    expect(markup).not.toContain('D25')
    expect(markup).not.toContain('D17')
  })
})


describe('背景卡：有 contexts 的记录（D1=A / D2=A）', () => {
  const background: CultivationContext = {
    kind: 'session',
    ref: 'session-1',
    role: 'ceo',
    title: '收口检查',
    subtitle: 'CEO · 第 3 轮',
    turn: 3,
    excerpt: '用户：收口前把未决项列一下\n分身：已收口',
    truncated: false,
  }

  it('显示背景标题/摘要；正文空给「未写做法；依据背景」；不再显示单独出处', () => {
    const markup = render({ records: [record({ source: '会话「收口检查」', body: '', contexts: [background] })] })
    expect(markup).toContain('收口检查')
    expect(markup).toContain('用户：收口前把未决项列一下')
    expect(markup).toContain('（未写做法；依据背景）')
    expect(markup).not.toContain('出处：会话「收口检查」')
  })

  it('无 contexts 的旧记录仍显示「出处：…」（路径出处走 PathLabel）', () => {
    const markup = render({ records: [record({ source: 'deliverables/x/final.md' })] })
    expect(markup).toContain('data-path-label="true"')
    expect(markup.replace(/<[^>]+>/g, '')).toContain('出处：deliverables/x/final.md')
  })

  it('无 openContext 时不渲染「打开会话」（不出死按钮）', () => {
    const markup = render({ records: [record({ body: '', contexts: [background] })] })
    expect(markup).not.toContain('打开会话')
  })
})

// 作用域与可诊断失败（BUG-291，F2 合同的第一处）：面板说的是真话，但「说的是哪个盘」必须可见——
// 上一轮两次误判都来自「0 条」与「读不到」都不点名 workspace（对照实验：company-workspace 有 2 条，
// rehearsal-workspace 同路径下 0 条，两个盘在 UI 上长得一模一样）。
// 负例留证 2026-11-21：改回改文案前的实现（不传 workspaceLabel / 无 recordsProblem 分支）
// 时 `vitest run tests/client/cultivation/cultivation-board.spec.ts` 4/24 失败（标题不点名、空态不点名、null 说不了原因、不可达与空不可分）；接回后 24/24 绿。BUG-291
describe('CultivationBoard：作用域与可诊断失败（BUG-291）', () => {
  it('标题点名会话所属 workspace（默认 zh）', () => {
    const markup = render({ records: [], workspaceLabel: 'company-workspace' })
    expect(markup).toContain('company-workspace')
  })

  it('空清单点名 workspace，且不冒充「读不到」', () => {
    const markup = render({ records: [], workspaceLabel: 'rehearsal-workspace' })
    expect(markup).toContain('rehearsal-workspace')
    expect(markup).toContain('还没有培养记录')
    expect(markup).not.toContain('读不到')
  })

  it('不可达点名目录与原因，与「0 条」可区分', () => {
    const markup = render({
      records: null,
      workspaceLabel: 'company-workspace',
      recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'not found' },
    })
    expect(markup).toContain('.dsh-company/cultivation/records')
    expect(markup).toContain('not found')
    expect(markup).not.toContain('还没有培养记录')
  })

  // 负例留证 2026-12-05：BUG-553 —— CultivationAdopted 只判 records === null ⇒ 读取已失败仍永久显示「正在读取」；本用例红；接 recordsProblem 分支后绿。
  it('BUG-553：读取失败时「已采纳的方法」说不可读，不伪装成仍在加载', () => {
    const markup = render({
      records: null,
      recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'dir-denied' },
    })
    expect(markup).toContain('已采纳的方法')
    expect(markup).not.toContain('正在读取已采纳的方法')
    expect(markup).toContain('不是 0 条')
  })

  it('首读未完成说「读取中」，不预判成读不到', () => {
    const markup = render({ records: null })
    expect(markup).toContain('读取中')
    expect(markup).not.toContain('读不到')
  })
})

// en 面同判（coverage ratchet 只升不降 + 产品要求 zh/en 同批）：作用域与失败原因在 en 下也要说出来。
describe('CultivationBoard：作用域与失败原因的 en 面（BUG-291）', () => {
  it('en 下标题点名 workspace、空态点名 workspace、不可达点名目录与原因', () => {
    const empty = render({ language: 'en', records: [], workspaceLabel: 'company-workspace' })
    expect(empty).toContain('company-workspace')
    expect(empty).toContain('No cultivation records')
    const broken = render({ language: 'en', records: null, recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'boom' }, workspaceLabel: 'company-workspace' })
    expect(broken).toContain('.dsh-company/cultivation/records')
    expect(broken).toContain('boom')
    // 无 workspaceLabel 时的 en 兜底（不点名，也不留空括号）
    const noLabel = render({ language: 'en', records: [] })
    expect(noLabel).toContain('No cultivation records in this workspace.')
    expect(noLabel).toContain('company workspace')
    // 第四格的 en 文案与单复数（1 条 / 多条各跑一次，分支都要有判据）
    expect(render({ language: 'en', records: [record({ status: 'adopted', methodSlug: 'm-1' })] })).toContain('1 record total')
    expect(render({
      language: 'en',
      records: [record({ id: 'r-a', status: 'adopted', methodSlug: 'm-1' }), record({ id: 'r-b', status: 'rejected', reason: '口径不同' })],
    })).toContain('2 records total')
  })
})

// 四态矩阵（BUG-294）：空态必须在「加载 / 不可达 / 目录空 / 有记录无待办」四格里各自说对话。
// 这条钉的是第四格——盘上有一条已采纳记录、没有任何待办时，不能说「这个工作区还没有培养记录」。
// 负例留证 2026-11-22：把「有记录但零待办」的文案改回 inboxEmpty（工作区还没有记录）
// 后 `vitest run tests/client/cultivation/cultivation-board.spec.ts` 1 failed（第四格断言）；改回后 27/27 绿。BUG-294
describe('CultivationBoard：四态矩阵的第四格（BUG-294）', () => {
  it('有记录但零待办 ⇒ 说「没有需要你处理的记录」，不否认工作区里有记录', () => {
    const markup = render({
      records: [record({ status: 'adopted', methodSlug: 'm-1' })],
      workspaceLabel: 'company-workspace',
    })
    expect(markup).toContain('没有需要你处理的记录')
    expect(markup).not.toContain('还没有培养记录')
  })

  it('记录目录真的空 ⇒ 仍是 BUG-291 的工作区点名空态（两态不混）', () => {
    const markup = render({ records: [], workspaceLabel: 'company-workspace' })
    expect(markup).toContain('还没有培养记录')
    expect(markup).not.toContain('没有需要你处理的记录')
  })
})

// 英文界面不许混中文：时间是「刚刚/7 小时前」、读失败原因是「列目录被拒（…）」，
// 模板是英文、参数是中文——这是两个只写中文的共享 helper 造成的。判据 = en 渲染里不出现 CJK。
// 负例留证 2026-11-22：把时间渲染改回 timeLabel（中文）后 `vitest run tests/client/cultivation/cultivation-board.spec.ts` 2 failed（en 里命中 CJK）；
// 还原后 29/29 绿。BUG-302
describe('CultivationBoard · en 渲染无 CJK（BUG-302）', () => {
  const cjk = /[\u4e00-\u9fff]/

  it('采纳/拒绝时间与提出时间都是英文（不出现「刚刚 / 分钟前 / 昨天」）', () => {
    const markup = render({
      language: 'en',
      viewerRole: 'cfo',
      viewerLabel: 'CFO',
      records: [
        // 5 分钟前 ⇒ 相对时间分支（英文应为 "5 minutes ago"，中文会是「5 分钟前」）。
        // 夹具数据一律 ASCII：这条判据只钉**文案**不带中文，不把用户数据算进来。
        record({ kind: 'suggestion', proposerRole: 'ceo', targetRole: 'cfo', status: 'rejected', reason: 'x', expectation: 'ascii expectation', title: 'ascii title', decidedAt: new Date(Date.now() - 5 * 60_000).toISOString() }),
        record({ id: 'r-2', status: 'adopted', methodSlug: 'm-1', expectation: 'ascii expectation', title: 'ascii title', decidedAt: new Date(Date.now() - 5 * 60_000).toISOString() }),
      ],
    })
    const times = markup.match(/\d+ minutes ago|\d+ hours ago|just now|yesterday \d\d:\d\d/g) ?? []
    expect(times.length).toBeGreaterThan(0)
    expect(markup).not.toMatch(cjk)
  })

  it('读不到的原因也走字典（不是硬编码中文）', () => {
    const markup = render({ language: 'en', records: null, recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'dir-denied' } })
    expect(markup).toContain('the directory listing was denied')
    expect(markup).not.toMatch(cjk)
  })
})

// 声明必须有人用（BUG-306）：`LIST_CAPS.mine = 5` 早就写着，渲染面从不调用——
// 20 条记录会把「我提交的」整段铺开，把下面的「已采纳/journal」顶没。
// 负例留证 2026-11-22：不接 capList（恢复全量渲染）后 `vitest run tests/client/cultivation/cultivation-board.spec.ts` 1 failed（6 条全铺开、无控件）；
// 接上后 31/31 绿。BUG-306
describe('CultivationBoard · 我提交的折叠上限（BUG-306）', () => {
  it('6 条 ⇒ 只显示 5 条 + 「显示全部（共 6 条）」控件', () => {
    const records = Array.from({ length: 6 }, (_, i) => record({ id: `2026112${String(i)}-000000-r${String(i)}`, status: 'open', expectation: `e-${String(i)}` }))
    const markup = render({ records })
    expect(markup).toContain('显示全部（共 6 条）')
    // 只数「我提交的」那块（inbox 里同样的 6 条不该被算进来）。
    expect(markup.match(/aria-label="我提交的 /g)?.length ?? 0).toBeLessThanOrEqual(5)
  })

  it('5 条以内 ⇒ 不给控件（不制造噪声）', () => {
    const records = Array.from({ length: 5 }, (_, i) => record({ id: `2026112${String(i)}-000000-r${String(i)}`, status: 'open' }))
    expect(render({ records })).not.toContain('显示全部')
  })
})

// 声明约束必须被执行（BUG-307 / BUG-309）：
// ① 控件只在**真的隐藏了行**时出现（两个子列表各折 5 条，不能按和判断）；
// ② 自己提、自己拒的记录只出现一次（mine 带回执，不进 processedForViewer）。
// 负例留证 2026-11-22：控件 total 改回「两个子列表之和」后 `vitest run tests/client/cultivation/cultivation-board.spec.ts` 1 failed（4+4 全显示还挂控件）；
// 还原后 34/34 绿。BUG-307
describe('CultivationBoard · 我提交的：控件与去重（BUG-307）', () => {
  // 别人提、我拒 ⇒ 进 processedForViewer；自己提 ⇒ 进 mine（309 的去重只针对「自己提自己拒」）。
  const rejected = (id: string) => record({ id, status: 'rejected', reason: 'r', proposerRole: 'cfo', targetRole: 'ceo', expectation: `e-${id}` })
  const open = (id: string) => record({ id, status: 'open', expectation: `e-${id}` })
  // 两块子列表的 aria 前缀不同：mine = 「我提交的」，processed = 「已拒绝」。
  const count = (markup: string) => (markup.match(/aria-label="(我提交的 |已拒绝 )/g)?.length ?? 0)

  it('4 + 4 ⇒ 一行都没隐藏，不给控件', () => {
    const markup = render({ records: [...[0, 1, 2, 3].map(i => rejected(`r-${String(i)}`)), ...[0, 1, 2, 3].map(i => open(`m-${String(i)}`))] })
    expect(count(markup)).toBe(8)
    expect(markup).not.toContain('显示全部')
  })

  it('6 + 1 ⇒ 只隐藏 1 条，控件出现且文案是总数 7', () => {
    const markup = render({ records: [...[0, 1, 2, 3, 4, 5].map(i => rejected(`r-${String(i)}`)), open('m-1')] })
    expect(count(markup)).toBe(6)
    expect(markup).toContain('显示全部（共 7 条）')
  })

  it('自己提、自己拒 ⇒ 只出现一次', () => {
    const markup = render({ records: [record({ id: 'self-1', status: 'rejected', reason: 'r', expectation: 'e-self' })] })
    // 同一行只出现一次（mine 带回执；processedForViewer 不再收自己提的）。
    expect(markup.match(/aria-label="我提交的 self-1"/g)?.length ?? 0).toBe(1)
    expect(markup).not.toContain('已拒绝 CEO · 首席执行官的纠正')
  })
})

// 负例留证 2026-11-28：CultivationInbox 拿全盘 records.length 当当前角色计数并写死「已处理的在下面」，
// 且 readOnlyRole 仍渲染「我的分身 / 当前培养 / 需要我处理」⇒ `pnpm test tests/client/cultivation/cultivation-board.spec.ts` BUG-408 用例红；
// 改按角色实际可见已处理数计数并切只读第三人称双语词表后绿。BUG-408
describe('CultivationBoard · 跨角色只读巡检计数真相与人称一致（BUG-408）', () => {

  const crossRoleRecords = [
    record({ id: 'r-ceo-open', targetRole: 'ceo', proposerRole: 'ceo', status: 'open', expectation: 'CEO pending item', title: 'CEO open title' }),
    record({ id: 'r-cfo-adopted', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', status: 'adopted', methodSlug: 'ltv-floor', expectation: 'CFO margin rule', title: 'CFO adopted title' }),
  ]

  it('只读巡检 0 记录角色（VP-Eng）不误报「共 2 条、已处理的在下面」且不出现第一人称「我的分身」', () => {
    const markup = render({
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng · 工程副总裁',
      workspaceLabel: 'company-workspace',
      readOnlyRole: true,
      journalRows: [],
      records: crossRoleRecords,
    })
    expect(markup).toContain('角色方法层：VP-Eng · 工程副总裁')
    expect(markup).toContain('只读查看：VP-Eng · 工程副总裁')
    expect(markup).toContain('待该角色处理')
    expect(markup).toContain('该角色暂无待处理或已处理记录（工作区其他角色共有 2 条）')
    expect(markup).toContain('该角色还没有已采纳的方法')
    expect(markup).not.toContain('我的分身')
    expect(markup).not.toContain('培养与方法')
    expect(markup).not.toContain('已处理的在下面')
    expect(markup).not.toContain('<strong>需要我处理</strong>')
  })

  it('只读巡检仅有 1 条已采纳记录的角色（CFO）仅计该角色下方可见的 1 条，不混入 CEO 记录', () => {
    const markup = render({
      viewerRole: 'cfo',
      viewerLabel: 'CFO · 首席财务官',
      workspaceLabel: 'company-workspace',
      readOnlyRole: true,
      journalRows: [],
      records: crossRoleRecords,
    })
    expect(markup).toContain('该角色暂无待处理记录（另有 1 条已处理记录见下方）')
    expect(markup).toContain('ltv-floor')
    expect(markup).not.toContain('共 2 条')
  })

  it('常规非只读态工作区仅有其他角色记录时，不虚假提示「已处理的在下面」', () => {
    const markup = render({
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng · 工程副总裁',
      workspaceLabel: 'company-workspace',
      journalRows: [],
      records: crossRoleRecords,
    })
    expect(markup).toContain('当前角色暂无培养记录（工作区其他角色共有 2 条）')
    expect(markup).not.toContain('已处理的在下面')
  })

  it('只读态存在由该角色提交的记录时，Mine 标题切换为只读第三人称且 en 渲染零 CJK', () => {
    const zhWithMine = render({
      viewerRole: 'cfo',
      viewerLabel: 'CFO',
      readOnlyRole: true,
      journalRows: [],
      records: [
        record({ id: 'r-cfo-mine', kind: 'suggestion', proposerRole: 'cfo', targetRole: 'ceo', status: 'open', expectation: 'Give CEO heads-up', title: 'CFO mine title' }),
      ],
    })
    expect(zhWithMine).toContain('该角色提交与已处理')
    expect(zhWithMine).not.toContain('我提交的 · 我已处理')

    const zhReadOnlySelfOpen = render({
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      readOnlyRole: true,
      journalRows: [],
      records: [crossRoleRecords[0]!],
    })
    expect(zhReadOnlySelfOpen).toContain('待该角色处理')
    expect(zhReadOnlySelfOpen).toContain('该角色的纠正')
    expect(zhReadOnlySelfOpen).toContain('待该角色决定')
    expect(zhReadOnlySelfOpen).toContain('aria-label="该角色提交的 r-ceo-open"')
    expect(zhReadOnlySelfOpen).not.toContain('我的纠正')
    expect(zhReadOnlySelfOpen).not.toContain('待我决定')
    expect(zhReadOnlySelfOpen).not.toContain('我提交的 r-ceo-open')

    const enZero = render({
      language: 'en',
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng',
      workspaceLabel: 'company-workspace',
      readOnlyRole: true,
      journalRows: [],
      records: crossRoleRecords,
    })
    expect(enZero).toContain('Role method layer: VP-Eng')
    expect(enZero).toContain('Pending for this role')
    expect(enZero).toContain('2 records belong to other roles')
    expect(enZero).toContain('This role has no adopted method yet')
    expect(enZero).not.toMatch(/[\u4e00-\u9fff]/)

    const enOne = render({
      language: 'en',
      viewerRole: 'cfo',
      viewerLabel: 'CFO',
      readOnlyRole: true,
      journalRows: [],
      records: [crossRoleRecords[1]!],
    })
    expect(enOne).toContain('1 handled record shown below')
    expect(enOne).not.toMatch(/[\u4e00-\u9fff]/)

    const enTwoHandled = render({
      language: 'en',
      viewerRole: 'cfo',
      viewerLabel: 'CFO',
      readOnlyRole: true,
      journalRows: [],
      records: [
        crossRoleRecords[1]!,
        record({ id: 'r-cfo-rej', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', status: 'rejected', reason: 'dup', expectation: 'No dup', title: 'Rejected title' }),
      ],
    })
    expect(enTwoHandled).toContain('2 handled records shown below')
    expect(enTwoHandled).toContain('Submitted · Processed (role)')
    expect(enTwoHandled).not.toMatch(/[\u4e00-\u9fff]/)

    const enReadOnlyOpen = render({
      language: 'en',
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      readOnlyRole: true,
      journalRows: [],
      records: [crossRoleRecords[0]!],
    })
    expect(enReadOnlyOpen).toContain('Cultivation records awaiting this role')
    expect(enReadOnlyOpen).toContain('Correction for this role')
    expect(enReadOnlyOpen).toContain('Waiting for this role')
    expect(enReadOnlyOpen).toContain('aria-label="Submitted by this role: r-ceo-open"')
    expect(enReadOnlyOpen).not.toContain('My correction')
    expect(enReadOnlyOpen).not.toContain('Waiting for me')
    expect(enReadOnlyOpen).not.toContain('Submitted by me:')
    expect(enReadOnlyOpen).not.toMatch(/[\u4e00-\u9fff]/)

    const enReadOnlyOneOther = render({
      language: 'en',
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng',
      readOnlyRole: true,
      journalRows: [],
      records: [crossRoleRecords[0]!],
    })
    expect(enReadOnlyOneOther).toContain('1 record belongs to other roles')
    expect(enReadOnlyOneOther).not.toMatch(/[\u4e00-\u9fff]/)

    const enSingleOther = render({
      language: 'en',
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng',
      journalRows: [],
      records: [crossRoleRecords[0]!],
    })
    expect(enSingleOther).toContain('1 record belongs to other roles')
    expect(enSingleOther).not.toMatch(/[\u4e00-\u9fff]/)

    const enTwoOther = render({
      language: 'en',
      viewerRole: 'vp-eng',
      viewerLabel: 'VP-Eng',
      journalRows: [],
      records: crossRoleRecords,
    })
    expect(enTwoOther).toContain('2 records belong to other roles')
    expect(enTwoOther).not.toMatch(/[\u4e00-\u9fff]/)
  })

  // 负例留证 2026-12-07：BUG-591 —— CultivationInbox / CultivationBoardSections 把带尾随括号说明的 source 整串交给 PathLabel ⇒ 窄列把文件名裁成「…（审阅）
  // 」丢失真实文件名；本用例红；拆分路径与尾随注释后绿。
  it('BUG-591：含尾随括号说明的文件来源拆离注释后再交给 PathLabel，避免文件名被注释挤没', () => {
    const annotated = '.dsh-company/deliverables/2026-12-06-mrd/drafts/cmo.md (审阅稿)'
    const openMarkup = render({
      records: [record({ id: 'r-src-open', status: 'open', source: annotated })],
    })
    expect(openMarkup).toContain('title=".dsh-company/deliverables/2026-12-06-mrd/drafts/cmo.md"')
    expect(openMarkup).toContain('wk-cultivation-source-note')
    expect(openMarkup).toContain('(审阅稿)')

    const adoptedMarkup = render({
      records: [record({ id: 'r-src-adopted', status: 'adopted', methodSlug: 'm-1', source: annotated })],
    })
    expect(adoptedMarkup).toContain('title=".dsh-company/deliverables/2026-12-06-mrd/drafts/cmo.md"')
    expect(adoptedMarkup).toContain('wk-cultivation-source-note')

    const noteOnlyMarkup = render({
      records: [record({ id: 'r-note-only', status: 'open', source: '(审阅稿)' })],
    })
    expect(noteOnlyMarkup).toContain('(审阅稿)')
  })
})

// 负例留证 2026-12-09：BUG-662（覆盖棘轮回归）。`localizeJournalTitle` 在渲染点的空标题分支：
// zh 原样「（空）」、en 换成 `(empty)`；两条都要走渲染，而不只是单测 helper。
describe('BUG-662：空占位标题在面板渲染点按语言本地化', () => {
  it('zh 渲染「（空）」，en 渲染 `(empty)`', () => {
    const withEmptyTitle = record({ status: 'open', title: '（空）', body: '' })
    const zhMarkup = render({ records: [withEmptyTitle] })
    expect(zhMarkup).toContain('（空）')
    const enMarkup = render({ language: 'en', records: [withEmptyTitle], workspaceLabel: 'company-workspace' })
    expect(enMarkup).toContain('(empty)')
    expect(enMarkup).not.toContain('（空）')
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。`mine` 与 `adopted` 两区的"坏态/回执"分支此前没有渲染用例：
// 拒绝理由缺省（（未留））、decidedAt、contextProblem、损坏验证历史、无正文但有背景标题。
describe('BUG-666：修复/采纳区的降级与回执分支', () => {
  it('BUG-666：mine 区渲染拒绝理由缺省与 contextProblem', () => {
    const markup = render({
      records: [record({
        id: 'r-rej-a', status: 'rejected', proposerRole: 'ceo', targetRole: 'cfo',
        decidedAt: '2026-12-01T00:00:00.000Z', contextProblem: 'corrupt',
      })],
    })
    expect(markup).toContain('（未留）')
    expect(markup).toContain('我提交的')
  })

  it('BUG-666：adopted 区渲染损坏验证历史与无正文有背景的记录', () => {
    const markup = render({
      records: [
        record({ id: 'r-ad-1', status: 'adopted', methodSlug: 'm-1', verification: 'pass', verificationHistoryProblem: 'corrupt' }),
        record({ id: 'r-ad-2', status: 'adopted', methodSlug: 'm-2', body: '', contexts: [{ kind: 'deliverable', ref: '.dsh-company/deliverables/a/final.md', title: '成品甲', excerpt: '摘录' }] }),
      ],
    })
    expect(markup).toContain('m-1')
    expect(markup).toContain('m-2')
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。收件箱的两条"元信息"提示（坏记录条数 / 正文未展开条数）
// 与 mine/adopted 的缺省回执分支此前没有渲染用例。
describe('BUG-666：收件箱元信息与缺省回执分支', () => {
  it('BUG-666：brokenRecords 与 unexpandedRecords 各自渲染一条提示', () => {
    const markup = render({
      records: [record({ id: 'r-open-1', status: 'open', body: '', contexts: [{ kind: 'session', ref: 'session-1', title: '会话甲', excerpt: '摘录', truncated: false }] })],
      brokenRecords: ['bad-a.md', 'bad-b.md'],
      unexpandedRecords: 2,
    })
    expect(markup).toContain('bad-a.md')
    expect(markup).toContain('2')
  })

  it('BUG-666：已采纳但被撤回、以及验证历史条目时间为非法值时都能渲染', () => {
    const markup = render({
      records: [
        record({ id: 'r-rev-1', status: 'adopted', methodSlug: 'm-rev', revokedAt: '2026-12-01T00:00:00.000Z', verification: 'pass' }),
        record({
          id: 'r-ver-1', status: 'adopted', methodSlug: 'm-ver', verification: 'pass',
          verificationHistory: [{ at: 'not-a-date', outcome: 'pass', evidence: '人工复核' }],
        }),
      ],
    })
    expect(markup).toContain('m-rev')
    expect(markup).toContain('m-ver')
    expect(markup).toContain('not-a-date')
  })
})

// 负例留证 2026-12-09：BUG-666（覆盖回归）。退役的 `CultivationView`/`CultivationTab` 两份 spec 曾顺带覆盖
// 收件箱的多种记录形态；这里按形态逐个补回：work/contextProblem/背景块/只读/空态/读取失败。
describe('BUG-666：收件箱覆盖各记录形态', () => {
  it('BUG-666：带 work、contextProblem、背景的待决记录都渲染', () => {
    const markup = render({
      records: [
        record({
          id: 'r-open-2', status: 'open', body: '做法正文', work: '这次工作：预算复核',
          contextProblem: 'corrupt',
          contexts: [{ kind: 'deliverable', ref: '.dsh-company/deliverables/b/final.md', title: '成品乙', excerpt: '摘录', truncated: false }],
        }),
      ],
    })
    expect(markup).toContain('r-open-2')
  })

  it('BUG-666：只读角色与空态都渲染', () => {
    const readOnly = render({ readOnlyRole: true, records: [record({ id: 'r-open-3', status: 'open', body: '' })] })
    expect(readOnly.length).toBeGreaterThan(0)
    const empty = render({ records: [] })
    expect(empty.length).toBeGreaterThan(0)
  })

  it('BUG-666：读取失败（records null + recordsProblem）渲染不可读提示', () => {
    const markup = render({
      records: null,
      recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'dir-denied' },
    })
    expect(markup).toContain('.dsh-company/cultivation/records')
  })
})

// 负例留证 2026-12-27：mine 分支 rejected 只渲染 reason，expectation/title/body 全丢，BUG-1228 用例红；补原文后绿。BUG-1228
// 负例留证 2026-12-27：handledCount 把 open mine 当「已处理」，空态说「已处理的在下面」同屏却是「待对方处理」，BUG-1231 用例红；单列 waiting 后绿。BUG-1231
describe('B3-c · 我提交的 / 收件箱空态的真实口径', () => {

  it('BUG-1228：mine 的 rejected 记录同时展示 expectation/title/body 与 reason', () => {
    const markup = render({
      records: [record({
        id: 'r-b3-rej', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', status: 'rejected',
        expectation: 'UNIQUE_EXPECTATION_MARKER', title: 'UNIQUE_TITLE_MARKER', body: 'UNIQUE_BODY_MARKER', reason: 'UNIQUE_REASON_MARKER',
      })],
    })
    expect(markup).toContain('UNIQUE_EXPECTATION_MARKER')
    expect(markup).toContain('UNIQUE_TITLE_MARKER')
    expect(markup).toContain('UNIQUE_BODY_MARKER')
    expect(markup).toContain('UNIQUE_REASON_MARKER')
  })

  it('BUG-1231：唯一 open mine 时不得说「已处理」；有 processed 时 waiting/handled 各自计数', () => {
    const openMine = record({ id: 'r-b3-open', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', status: 'open' })
    const waitingOnly = render({ records: [openMine] })
    expect(waitingOnly).toContain('没有需要你处理的记录（另有 1 条你提交的记录等待对方处理，见下方）。')
    expect(waitingOnly).toContain('待对方处理')
    expect(waitingOnly).not.toContain('已处理的在下面')

    const processed = record({ id: 'r-b3-processed', kind: 'suggestion', targetRole: 'ceo', proposerRole: 'cfo', status: 'rejected', reason: 'r' })
    const both = render({ records: [openMine, processed] })
    expect(both).toContain('没有需要你处理的记录（另有 1 条等待对方处理、1 条已处理，见下方）。')
    expect(both).not.toContain('已处理的在下面')
  })
})
