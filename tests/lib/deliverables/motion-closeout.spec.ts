import { describe, expect, it } from 'vitest'
import {
  TERMINAL_MOTION_RESULTS,
  extractMetaField,
  isIsoCalendarDate,
  isTerminalMotionResult,
  updateMotionMetaText,
  upsertMotionLedgerRow,
  validateCloseMotionArgs,
} from '../../../packages/company-pack/src/lib/deliverables/motion-closeout.ts'

const isSlug = (s: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(s)

describe('motion-closeout pure helpers', () => {
  it('derives terminal result vocabulary cleanly from META_RESULTS without in-progress', () => {
    expect(TERMINAL_MOTION_RESULTS).not.toContain('in-progress')
    expect(TERMINAL_MOTION_RESULTS).toContain('accepted')
    expect(TERMINAL_MOTION_RESULTS).toContain('completed')
    expect(isTerminalMotionResult('accepted')).toBe(true)
    expect(isTerminalMotionResult('in-progress')).toBe(false)
    expect(isTerminalMotionResult('unknown')).toBe(false)
  })

  it('validates ISO calendar dates strictly including leap years and month lengths', () => {
    expect(isIsoCalendarDate('2024-02-29')).toBe(true)
    expect(isIsoCalendarDate('2026-12-29')).toBe(true)
    expect(isIsoCalendarDate('2026-02-29')).toBe(false)
    expect(isIsoCalendarDate('2026-04-31')).toBe(false)
    expect(isIsoCalendarDate('2026-13-01')).toBe(false)
    expect(isIsoCalendarDate('2026-00-10')).toBe(false)
    expect(isIsoCalendarDate('2026-01-32')).toBe(false)
    expect(isIsoCalendarDate('2026-1-1')).toBe(false)
  })

  it('validates close_motion arguments and rejects placeholders, multiline fields, and invalid dates', () => {
    expect(validateCloseMotionArgs(null, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_ARGS' })
    expect(validateCloseMotionArgs({ slug: 123 }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_SLUG' })
    expect(validateCloseMotionArgs({ slug: 'BAD' }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_SLUG' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 123 }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_RESULT' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'in-progress' }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_RESULT' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'accepted', participants: 123 }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_PARTICIPANTS' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'accepted', participants: 'CEO+<role>' }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_PARTICIPANTS' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'accepted', participants: 'CEO\nCMO' }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_PARTICIPANTS' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'accepted', participants: 'CEO+CMO', summary: 123 }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_SUMMARY' })
    expect(validateCloseMotionArgs({ slug: 'ok-1', result: 'accepted', participants: 'CEO+CMO', summary: 'to-fill' }, '2026-12-29', isSlug))
      .toMatchObject({ ok: false, errorCode: 'INVALID_SUMMARY' })
    expect(validateCloseMotionArgs({
      slug: 'ok-1',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Ship Q1 add-on',
      closed: 20261229,
    }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_CLOSED_DATE' })
    expect(validateCloseMotionArgs({
      slug: 'ok-1',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Ship Q1 add-on',
      closed: '2026-02-30',
    }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_CLOSED_DATE' })
    expect(validateCloseMotionArgs({
      slug: 'ok-1',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Ship Q1 add-on',
      wallClock: 42,
    }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_WALL_CLOCK' })
    expect(validateCloseMotionArgs({
      slug: 'ok-1',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Ship Q1 add-on',
      wallClock: '<minutes>',
    }, '2026-12-29', isSlug)).toMatchObject({ ok: false, errorCode: 'INVALID_WALL_CLOCK' })

    const ok = validateCloseMotionArgs({
      slug: 'ok-1',
      result: 'accepted',
      participants: ' CEO+CMO ',
      summary: 'Ship\nQ1 add-on',
      wallClock: '12m',
      archive: true,
    }, '2026-12-29', isSlug)
    expect(ok).toEqual({
      ok: true,
      slug: 'ok-1',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Ship Q1 add-on',
      closed: '2026-12-29',
      wallClock: '12m',
      archive: true,
    })

    const noWallClock = validateCloseMotionArgs({
      slug: 'ok-2',
      result: 'completed',
      participants: 'CEO',
      summary: 'Done without wall clock',
    }, '2026-12-29', isSlug)
    expect(noWallClock).toMatchObject({ ok: true, wallClock: undefined, archive: false })
  })

  it('extracts and updates meta.md fields while preserving other headers and trailing notes verbatim', () => {
    const original = [
      'slug: demo-1',
      'kickoff: 2026-12-20',
      'type: decision',
      'numbering: identity',
      'productType: business-software',
      'result: in-progress',
      'result: duplicate-ignored',
      'participants:',
      'closed:',
      'summary:',
      '',
      'Free-form note kept intact.',
      '',
    ].join('\n')
    expect(extractMetaField(original, 'type')).toBe('decision')
    expect(extractMetaField(original, 'participants')).toBeUndefined()
    expect(extractMetaField(original, 'missing')).toBeUndefined()

    const updated = updateMotionMetaText(original, {
      result: 'accepted',
      participants: 'CEO+CMO',
      closed: '2026-12-29',
      summary: 'Approved pilot',
    })
    expect(updated).toContain('slug: demo-1\n')
    expect(updated).toContain('numbering: identity\n')
    expect(updated).toContain('result: accepted\n')
    expect(updated).not.toContain('duplicate-ignored')
    expect(updated).toContain('participants: CEO+CMO\n')
    expect(updated).toContain('closed: 2026-12-29\n')
    expect(updated).toContain('summary: Approved pilot\n')
    expect(updated).toContain('wallClock: untracked\n')
    expect(updated).toContain('Free-form note kept intact.\n')

    const withExplicitClock = updateMotionMetaText('slug: minimal\nwallClock: 6m\n', {
      result: 'completed',
      participants: 'CEO',
      closed: '2026-12-29',
      summary: 'Done',
      wallClock: '8m',
    })
    expect(withExplicitClock).toContain('wallClock: 8m\n')

    const insertsExplicitClock = updateMotionMetaText('slug: minimal\n', {
      result: 'completed',
      participants: 'CEO',
      closed: '2026-12-29',
      summary: 'Done',
      wallClock: '9m',
    })
    expect(insertsExplicitClock).toContain('wallClock: 9m\n')

    const keepsExistingClock = updateMotionMetaText('slug: minimal\nwallClock: 6m\n\n\n', {
      result: 'completed',
      participants: 'CEO',
      closed: '2026-12-29',
      summary: 'Done',
    })
    expect(keepsExistingClock).toContain('wallClock: 6m\n')
    expect(keepsExistingClock.endsWith('\n\n')).toBe(false)

    const allPresent = updateMotionMetaText('result: in-progress\nparticipants: a\nclosed: 2026-01-01\nsummary: s\nwallClock: 5m\n', {
      result: 'accepted',
      participants: 'CEO',
      closed: '2026-12-29',
      summary: 'All updated',
    })
    expect(allPresent).toContain('result: accepted\n')
    expect(allPresent).toContain('wallClock: 5m\n')

    const noHeaders = updateMotionMetaText('just prose\n', {
      result: 'deferred',
      participants: 'CEO',
      closed: '2026-12-29',
      summary: 'Wait for Q2',
    })
    expect(noHeaders.startsWith('result: deferred\n')).toBe(true)
    expect(noHeaders).toContain('just prose\n')
  })

  it('upserts canonical ledger rows, replaces matching slug, escapes pipes, and handles missing header', () => {
    const row = {
      slug: 'demo-1',
      date: '2026-12-20',
      type: 'decision',
      participants: 'CEO+CMO',
      wallClock: '12m',
      deliverable: '.dsh-company/deliverables/2026-12-20-demo-1/final.md',
      summary: 'Go | phase 1\napproved',
    }
    const created = upsertMotionLedgerRow(undefined, row)
    expect(created).toContain('| slug | date | type | participants | wallClock | deliverable | summary |')
    expect(created).toContain('Go \\| phase 1 approved')

    const replaced = upsertMotionLedgerRow(created, { ...row, summary: 'Updated verdict' })
    expect(replaced.match(/\| demo-1 \|/gu)).toHaveLength(1)
    expect(replaced).toContain('Updated verdict')

    const appended = upsertMotionLedgerRow(replaced, { ...row, slug: 'demo-2', summary: 'Second' })
    expect(appended).toContain('| demo-1 |')
    expect(appended).toContain('| demo-2 |')

    const legacyHeader = '# Ledger\n\n| non-header | row |\n| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n| malformed-no-closing-pipe\n| demo-0 | 2026-01-01 | qa | CEO | — | — | Old |\n\n'
    const fromLegacy = upsertMotionLedgerRow(legacyHeader, row)
    expect(fromLegacy).toContain('|---|---|---|---|---|---|---|')
    expect(fromLegacy).toContain('| demo-1 |')
    expect(fromLegacy.endsWith('\n\n')).toBe(false)

    const replacedWithTrailing = upsertMotionLedgerRow(`${created}\n\n`, { ...row, summary: 'Again' })
    expect(replacedWithTrailing.endsWith('\n\n')).toBe(false)

    const noHeader = upsertMotionLedgerRow('# Notes only\n\n', row)
    expect(noHeader).toContain('| slug | date | type | participants | wallClock | deliverable | summary |')
    expect(noHeader).toContain('| demo-1 |')
    expect(noHeader.endsWith('\n\n')).toBe(false)
  })
})
