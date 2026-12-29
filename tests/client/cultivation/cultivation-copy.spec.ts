// 负例留证 2026-12-21：既有守卫 BUG-405（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 负例留证 2026-11-24：把字典拆回去/删掉 sweep ⇒ 本 spec 的条目可执行与覆盖率用例红。BUG-340
// 负例留证 2026-11-27：cultivation-copy journalNote 恢复裸 Markdown `**` 星号 ⇒ BUG-391 用例红；清除后绿。BUG-391
/** 培养文案表：按视图语言切换；zh 是缺省，en 不混中文。 */
import { describe, expect, it } from 'vitest'
import {
  cultivationClauseSeparator,
  cultivationCopyFor,
  cultivationTimeLabel,
  formatCultivationReadReason,
  renderThrown,
} from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { decidedTime } from '../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx'
import { timeParts } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { localizeJournalTitle } from '../../../packages/company-pack/src/client/contract/cultivation-language.ts'
import { JOURNAL_EMPTY_TITLE } from '../../../packages/company-pack/src/lib/cultivation/cultivation-inbox.ts'
import {
  cultivationListSeparator as listSepFromCopy,
  cultivationTimeLabel as timeLabelFromCopy,
  CULTIVATION_COPY_ZH_FOR_TEST,
} from '../../../packages/company-pack/src/client/contract/cultivation-language.ts'

// 负例留证 2026-12-09：BUG-639。真树把 `record.title` 直接渲染（不过 localizeJournalTitle）时，
// 英文实例的培养面板在"条目首段为空"的行上显示中文「（空）」；过一层本地化后同行为 `(empty)`。
describe('BUG-639：空占位标题按语言本地化', () => {
  it('zh 保持「（空）」，en 走 (empty) 且不混中文', () => {
    const zh = cultivationCopyFor('zh')
    const en = cultivationCopyFor('en')
    expect(localizeJournalTitle(JOURNAL_EMPTY_TITLE, zh)).toBe('（空）')
    expect(localizeJournalTitle(JOURNAL_EMPTY_TITLE, en)).toBe('(empty)')
    assertEnglishUiClean(localizeJournalTitle(JOURNAL_EMPTY_TITLE, en), 'en empty title')
    // 非空标题原样透传（不做无谓改写）
    expect(localizeJournalTitle('收口前逐项列出未决项', en)).toBe('收口前逐项列出未决项')
  })
})

describe('cultivationCopyFor 纯函数多语言表', () => {
  it('zh 缺省：采纳 / 处理中 / 从句分隔符', () => {
    const zhCopy = cultivationCopyFor('zh')
    expect(zhCopy.adopt).toBe('采纳')
    expect(zhCopy.running).toBe('处理中…')
    expect(cultivationClauseSeparator('zh')).toBe('；')
  })

  // 负例留证 2026-12-07：BUG-579 —— 培养帮助/横幅文案若残留已退役 0.2.1「临时成员继承 CEO 组合 / 继承 CEO 的方法层」限制则红；改写为 0.2.2 命名委派自带角色方法层后绿。
  it('BUG-579：培养帮助与子会话横幅文案不得残留已退役 0.2.1 继承 CEO 限制', () => {
    const zhCopy = cultivationCopyFor('zh')
    const enCopy = cultivationCopyFor('en')
    expect(zhCopy.boardHowTeammate).not.toContain('临时成员继承 CEO')
    expect(enCopy.boardHowTeammate).not.toContain('inherits the CEO composition')
    expect(zhCopy.teammateBanner).not.toContain('继承 CEO')
    expect(enCopy.teammateBanner).not.toContain('inherit the CEO')
    assertEnglishUiClean(enCopy.boardHowTeammate, 'boardHowTeammate en')
    assertEnglishUiClean(enCopy.teammateBanner, 'teammateBanner en')
  })

  it('en：Adopt / Working / 函数仍带参数', () => {
    const enCopy = cultivationCopyFor('en')
    const zhCopy = cultivationCopyFor('zh')
    expect(enCopy.adopt).toBe('Adopt')
    expect(enCopy.running).toBe('Working…')
    expect(enCopy.selfNote('CEO')).toContain('CEO')
    expect(enCopy.selfNote('CEO')).toContain('your own role')
    expect(enCopy.inboxTitle).toBe('Needs me')
    expect(enCopy.inboxSuggestion('CFO')).toContain('CFO')
    expect(enCopy.journalTitle).toContain('Journal')
    expect(enCopy.feedbackPositive).toContain('👍')
    expect(enCopy.mineTitle).toContain('Mine')
    expect(enCopy.mineSuggestionFor('CFO')).toContain('CFO')
    expect(enCopy.mineRevokedByTarget(undefined)).not.toContain('→')
    expect(enCopy.mineRevokedByTarget('s1')).toContain('→ s1')
    expect(enCopy.adoptedLoading).toContain('Reading')
    expect(enCopy.feedbackLoading).toContain('Reading')
    expect(zhCopy.mineRevokedByTarget(undefined)).not.toContain('→')
    expect(zhCopy.mineRevokedByTarget('s1')).toContain('→ s1')
    expect(enCopy.adoptedTitle).toBe('Adopted methods')
    expect(enCopy.adoptedShowAll(3)).toContain('3')
    expect(enCopy.boardHow).toBe('How to cultivate')
    expect(enCopy.boardCmdCheck).toContain('/cultivation check')
    expect(enCopy.chatTitle).toBe('Cultivation conversation')
    expect(enCopy.chatSend).toBe('Send')
    expect(enCopy.composeAria).toContain('proposal')
    expect(enCopy.composeTurn(2)).toContain('2')
    expect(cultivationClauseSeparator('en')).toBe('; ')
    expect(enCopy.contextCatalogMissing).toContain('deliverables catalog')
    expect(enCopy.contextCatalogBadShape).toContain('invalid format')
    expect(enCopy.contextCatalogReadFailed('boom')).toContain('boom')
    expect(enCopy.contextCatalogSkipped(2)).toContain('2')
    expect(enCopy.contextCatalogSkipped(1)).toContain('entry was skipped')
    expect(enCopy.contextTruncated(1, 40)).toContain('1 turn')
    expect(enCopy.contextTruncated(2, 40)).toContain('2 turns')
    expect(enCopy.inboxBroken(1, 'id-1')).toContain('1 record unreadable')
    expect(enCopy.inboxUnexpanded(1)).toContain('1 older record ')
    expect(enCopy.timedOut(1)).toContain('1 second ')
    expect(enCopy.timeMinutesAgo(1)).toBe('1 minute ago')
    expect(enCopy.timeHoursAgo(1)).toBe('1 hour ago')
    expect(enCopy.listShowAll(1)).toContain('1 item')
    expect(enCopy.contextSessionsCapped(3, 8)).toContain('3')
    expect(enCopy.contextDeliverablesCapped(5, 8)).toContain('5')
    assertEnglishUiClean(enCopy.contextSessionsCapped(3, 8), 'contextSessionsCapped en')
    assertEnglishUiClean(enCopy.contextDeliverablesCapped(5, 8), 'contextDeliverablesCapped en')
    expect(enCopy.contextOpenSessionMissing).toContain('no longer be opened')
    expect(enCopy.contextOpenFileMissing).toContain('missing')
    expect(enCopy.contextOpenFileFailed('EIO')).toContain('EIO')
    expect(formatCultivationReadReason('dir-denied', 'en')).toBe(enCopy.inboxUnreadDirDenied)
    expect(formatCultivationReadReason('read-denied: kb/a.md', 'en')).toContain('kb/a.md')
    expect(formatCultivationReadReason('raw-err', 'en')).toBe('raw-err')
    const poisoned = { toString() { throw new Error('bad') } }
    expect(renderThrown(poisoned, 'en')).toBe(enCopy.unreadableThrown)
  })

  it('zh/en 培养文案纯文本字段不残留裸 Markdown ** 星号（BUG-391）', () => {
    expect(cultivationCopyFor('zh').journalNote).not.toContain('**')
    expect(cultivationCopyFor('en').journalNote).not.toContain('**')
  })
})

// 负例留证 2026-11-23：让 decidedTime 直连 cultivationTimeLabel(timeParts(...)) ⇒ 本用例红（NaN-NaN-NaN）。BUG-335
describe('非法 decidedAt 的时间渲染（BUG-335）', () => {
  it('非法 ISO 回退原串；timeParts 的 invalid 片段给语言化「未知时间」', () => {
    expect(decidedTime('invalid-date-xyz', Date.now())).toBe('invalid-date-xyz')
    expect(cultivationTimeLabel(timeParts(Number.NaN, Date.now()), 'zh')).not.toContain('NaN')
    expect(cultivationTimeLabel(timeParts(Number.NaN, Date.now()), 'en')).toBe('unknown time')
  })
})

// 覆盖 cultivation-copy 独立文件的六档时间与两种分隔符（BUG-340 拆文件后的下限）。
describe('cultivation-copy 独立字典面（BUG-340）', () => {
  it('六档时间片段 + 两种分隔符随语言', () => {
    const zhCopy = cultivationCopyFor('zh')
    expect(listSepFromCopy('zh')).toBe('、')
    expect(timeLabelFromCopy({ kind: 'just-now' }, 'zh')).toBe(zhCopy.timeJustNow)
    expect(timeLabelFromCopy({ kind: 'minutes', n: 5 }, 'zh')).toContain('5')
    expect(timeLabelFromCopy({ kind: 'hours', n: 2 }, 'zh')).toContain('2')
    expect(timeLabelFromCopy({ kind: 'yesterday', hhmm: '08:00' }, 'zh')).toContain('08:00')
    expect(timeLabelFromCopy({ kind: 'date', text: '11-23 08:00' }, 'zh')).toContain('11-23')
    expect(timeLabelFromCopy({ kind: 'invalid' }, 'zh')).toBe(zhCopy.timeInvalid)
    expect(listSepFromCopy('en')).toBe(', ')
    expect(timeLabelFromCopy({ kind: 'minutes', n: 5 }, 'en')).toContain('5')
    assertEnglishUiClean(timeLabelFromCopy({ kind: 'yesterday', hhmm: '08:00' }, 'en'), 'time yesterday en')
  })
})

// 枚举边界（单数 / 空 reason）也是字典分支：占位 sweep 只走通用档，这里补 1 与 ''。
describe('cultivation-copy 单数与空 reason 分支（coverage）', () => {
  it('bodyExpand / adoptedShowAll 的单数档与 chatToolFailed 的空 reason', () => {
    const zhCopy = cultivationCopyFor('zh')
    const enCopy = cultivationCopyFor('en')
    expect(zhCopy.chatToolFailed('')).toBe('工具失败')
    expect(enCopy.chatToolFailed('')).toBe('Tool failed')
    expect(enCopy.bodyExpand(1)).toBe('Show full text (1 line)')
    expect(enCopy.adoptedShowAll(1)).toBe('Show all 1 observation')
  })
})

// 字典条目全部可执行：函数项用占位参数调一次，保证没有死文案/抛错分支（也是文件覆盖率下限的来源）。
describe('cultivation-copy 条目可执行（BUG-340 / BUG-405）', () => {
  it('每个函数项都能被调用并返回非空字符串（zh 与 en 均扫）', () => {
    for (const lang of ['zh', 'en'] as const) {
      const copy = cultivationCopyFor(lang)
      for (const [key, zhValue] of Object.entries(CULTIVATION_COPY_ZH_FOR_TEST)) {
        if (typeof zhValue !== 'function') continue
        const value = copy[key as keyof typeof copy] as (...args: unknown[]) => unknown
        let result: unknown
        try {
          result = value(...Array.from({ length: Math.max(0, zhValue.length) }, () => '占位'))
        } catch (error) {
          throw new Error(`copy.${key} (${lang}) 调用抛错：${String(error)}`)
        }
        expect(typeof result, `copy.${key} (${lang})`).toBe('string')
        expect((result as string).length, `copy.${key} (${lang})`).toBeGreaterThan(0)
      }
      expect(copy.mineAdoptedByTarget(undefined)).not.toContain('→')
      expect(copy.mineRevokedByTarget(undefined)).not.toContain('→')
    }
  })

  it('createComposeIntentStore 按实例隔离发布/消费与错 id 忽略', async () => {
    const { createComposeIntentStore } = await import('../../../packages/company-pack/src/client/contract/compose-intent-store.ts')
    const storeA = createComposeIntentStore()
    const storeB = createComposeIntentStore()
    const events: number[] = []
    const unsub = storeA.subscribe(() => { events.push(storeA.get()?.id ?? 0) })
    const intent = storeA.publish({ messageId: 'm1', filePath: 'a.md', target: 'hq' })
    expect(storeA.get()).toEqual(intent)
    expect(storeB.get()).toBeNull()
    storeA.consume(intent.id + 999)
    expect(storeA.get()).toEqual(intent)
    storeA.consume(intent.id)
    expect(storeA.get()).toBeNull()
    expect(events).toEqual([intent.id, 0])
    const full = storeA.publish({
      messageId: 'm2',
      filePath: 'b.md',
      target: 'hq',
      expectation: 'exp',
      body: 'body',
      work: 'work',
      sceneText: 'scene',
    })
    expect(storeA.get()).toEqual(full)
    storeA.clear()
    expect(storeA.get()).toBeNull()
    storeA.clear()
    unsub()
  })
})
