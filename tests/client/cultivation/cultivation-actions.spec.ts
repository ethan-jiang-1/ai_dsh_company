/**
 * 培养人侧动作面的 keyless 判据（S1）：命令线构造 + host 结果折算 + 文案表。
 *
 * 为什么单独立一条：面板按钮与创作表单**只经由这一个模块发命令**——线构造错了，真机上就是
 * 「点了没反应 / 命令没解析」；host 的错误文本丢掉了，人就得回会话里翻原因（UX 卡第一号风险）。
 * 真机制（命令执行、方法层落盘）由 `tests/host/cultivation/` 与 `checks/lanes/ui-scene.entry.ts --steps` 承接。
 * 红证（先红后绿）：本 spec 在模块存在前 import 即红（见毕业 Note 的验证节）。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { cultivationCopyFor, cultivationTimeLabel } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { describe, expect, it } from 'vitest'
import {
  adoptLine,
  correctLine,
  dutyCorrectLine,
  enactLine,
  makeCultivationActions,
  parseEnactedSlug,
  rejectLine,
  resolveDraftProblem,
  revokeLine,
  shareLine,
  suggestLine,
  verifyLine,
  type CommandsRemoteFace,
} from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { WORK_TEXT_LIMIT } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import { cultivationActionsFor } from '../../../packages/company-pack/src/client/contract/company-data-plane.ts'

const CULTIVATION_COPY = cultivationCopyFor('zh')

const SESSION = 'session-1' as SessionId

/** 一个记录 host 网络边界的桩面（默认可控返回）。 */
function stubFace(
  answer: Awaited<ReturnType<CommandsRemoteFace['execute']>> | (() => Promise<never>),
): { readonly face: CommandsRemoteFace; readonly calls: Array<{ sessionId: SessionId; line: string; attachments: readonly unknown[] }> } {
  const calls: Array<{ sessionId: SessionId; line: string; attachments: readonly unknown[] }> = []
  return {
    calls,
    face: {
      execute: async (sessionId, line, submittedAttachments) => {
        calls.push({ sessionId, line, attachments: submittedAttachments })
        if (typeof answer === 'function') return answer()
        return answer
      },
    },
  }
}

const actionsOf = (face: CommandsRemoteFace | undefined) => makeCultivationActions(face, SESSION)

describe('命令线构造：host 发下来的 id/slug 直接用，自由文本才校验', () => {
  it('采纳 / 验证 / 撤回：线与 host 子命令逐字一致', () => {
    expect(adoptLine('20261017-120000-abcd')).toEqual({ ok: true, line: '/cultivation adopt 20261017-120000-abcd' })
    expect(verifyLine('20261017-120000-abcd', 'pass')).toEqual({ ok: true, line: '/cultivation verify 20261017-120000-abcd pass' })
    expect(verifyLine('20261017-120000-abcd', 'fail')).toEqual({ ok: true, line: '/cultivation verify 20261017-120000-abcd fail' })
    expect(revokeLine('method-20261017-120000-abcd')).toEqual({ ok: true, line: '/cultivation revoke method-20261017-120000-abcd' })
    expect(shareLine('20261017-120000-abcd', true)).toEqual({ ok: true, line: '/cultivation share 20261017-120000-abcd on' })
    expect(shareLine('20261017-120000-abcd', false)).toEqual({ ok: true, line: '/cultivation share 20261017-120000-abcd off' })
    expect(dutyCorrectLine(' duty-1 ', '核对口径\n补充说明')).toEqual({ ok: true, line: '/cultivation duty-correct duty-1 :: 核对口径 补充说明' })
  })

  it('拒绝：理由压成一行（host 只取首行），空理由被拒', () => {
    const line = rejectLine('r-1', '口径不符\n（KB 已有：vp-sales/CHARTER）')
    expect(line).toEqual({ ok: true, line: '/cultivation reject r-1 :: 口径不符 （KB 已有：vp-sales/CHARTER）' })
    expect(rejectLine('r-1', '   \n  ')).toEqual({
      ok: false,
      problem: { field: 'reason', message: CULTIVATION_COPY.problemReason, code: 'reason' },
    })
  })

  it('纠正：期望句不得含 `::`（host 按第一个 `::` 切分），正文多行与 `::` 原样保真', () => {
    const draft = correctLine('收口前逐项列出未决项', '做法：先列未决清单。\n证据：deliverables/x/final.md（口径 A :: 口径 B）')
    expect(draft).toEqual({
      ok: true,
      line: '/cultivation correct 收口前逐项列出未决项 :: 做法：先列未决清单。\n证据：deliverables/x/final.md（口径 A :: 口径 B）',
    })
    expect(correctLine('含 :: 的期望句', '正文')).toEqual({
      ok: false,
      problem: { field: 'expectation', message: CULTIVATION_COPY.problemExpectationSeparator, code: 'expectationSeparator' },
    })
    expect(correctLine('   ', '正文')).toEqual({
      ok: false,
      problem: { field: 'expectation', message: CULTIVATION_COPY.problemExpectationEmpty, code: 'expectationEmpty' },
    })
    expect(correctLine('期望句', '  \n ')).toEqual({
      ok: false,
      problem: { field: 'body', message: CULTIVATION_COPY.problemBodyEmpty, code: 'bodyEmpty' },
    })
  })

  it('建议：目标角色须在名册，且不得指向自己的角色（给自己的用「留一条方法」）', () => {
    const draft = suggestLine('cfo', '测算结论先列假设口径', '做法：单列固定成本与边际成本。', 'ceo')
    expect(draft).toEqual({
      ok: true,
      line: '/cultivation suggest cfo 测算结论先列假设口径 :: 做法：单列固定成本与边际成本。',
    })
    expect(suggestLine('cto', '期望句', '正文', 'ceo')).toEqual({
      ok: false,
      problem: { field: 'role', message: CULTIVATION_COPY.problemRoleUnknown, code: 'roleUnknown' },
    })
    expect(suggestLine('ceo', '期望句', '正文', 'ceo')).toEqual({
      ok: false,
      problem: { field: 'role', message: CULTIVATION_COPY.problemRoleSelf, code: 'roleSelf' },
    })
  })
})

describe('结果折算：host 原话必须到人眼前，命令面缺席要明说', () => {
  it('成功：把 host 回执原样交给面板', async () => {
    const { face, calls } = stubFace({
      ok: true,
      value: { result: { kind: 'success', text: '已采纳 r-1：方法 method-r-1 部署到 CFO 方法层。' } },
    })
    await expect(actionsOf(face).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: true,
      text: '已采纳 r-1：方法 method-r-1 部署到 CFO 方法层。',
    })
    expect(calls).toEqual([{ sessionId: SESSION, line: '/cultivation adopt r-1', attachments: [] }])
  })

  it('失败：host 的 error 文本（如仅建议权）原样上行，不吞成"没反应"', async () => {
    const { face } = stubFace({
      ok: true,
      value: { result: { kind: 'error', text: '仅建议权：r-1 的培养对象是 CFO，请在 CFO 的会话里采纳。' } },
    })
    await expect(actionsOf(face).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: false,
      text: '仅建议权：r-1 的培养对象是 CFO，请在 CFO 的会话里采纳。',
    })
  })

  it('命令名不在命令面（value === undefined）：给出改走命令行的明说', async () => {
    const { face } = stubFace({ ok: true, value: undefined })
    await expect(actionsOf(face).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: false,
      text: CULTIVATION_COPY.unmatched,
    })
  })

  it('远程错误分支与抛错：都折成可读文案（含错误码/原因）', async () => {
    const failed = stubFace({ ok: false, error: { code: 'gateway/internal', message: 'socket closed' } })
    await expect(actionsOf(failed.face).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: false,
      text: CULTIVATION_COPY.remoteFailed('gateway/internal', 'socket closed'),
    })
    const thrown = stubFace(async () => { throw new Error('connection reset') })
    await expect(actionsOf(thrown.face).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: false,
      text: CULTIVATION_COPY.unreachable('Error: connection reset'),
    })
  })

  // 负例留证 2026-10-18（事故卡见 _backlog/bugs/「失败后按钮卡处理中」，调查中）：修前动作面没有超时，桩 `execute: () => new Promise(() => {})`（不回话）
  //   会让本用例**挂住直到 vitest 超时**（实测 30s 红）；补 `Promise.race` 截止边后绿。
  //   注意：只 `controller.abort()` 不够——桩无视 signal 照样挂住（这也是真机那条路径的写照）。
  it('期望句含命令分隔符 `::` ⇒ 拦下并说清（host 按第一个 `::` 切，客户端是唯一防线）', () => {
    const draft = correctLine('先查 :: 再改', '正文')
    expect(draft.ok).toBe(false)
    expect(draft.ok ? '' : draft.problem.message).toBe(CULTIVATION_COPY.problemExpectationSeparator)
    // suggest 走同一守卫（它内部复用 correctLine）
    expect(suggestLine('cfo', '先查 :: 再改', '正文', 'ceo').ok).toBe(false)
    // 正文里含 `::` 是合法的（第一刀已在期望句之后）
    expect(correctLine('先查再改', '做法：a :: b').ok).toBe(true)
  })

  it('命令面**不回话**：超时即取消并告人（不许无限「处理中…」——失败后按钮卡「处理中…」 的真根因）', async () => {
    const never = {
      execute: () => new Promise(() => {}),
    } as unknown as CommandsRemoteFace
    const outcome = await makeCultivationActions(never, SESSION, { timeoutMs: 30 }).run('/cultivation adopt r-1')
    expect(outcome.ok).toBe(false)
    expect(outcome.text).toBe(CULTIVATION_COPY.timedOut(0))
  })

  it('动作面缺席（某组合没挂命令远程面）：不装作成功，明说改用命令行', async () => {
    await expect(actionsOf(undefined).run('/cultivation adopt r-1')).resolves.toEqual({
      ok: false,
      text: CULTIVATION_COPY.unavailable,
    })
  })

  it('成功但 host 没给文本：给一句兜底回执，不显示空白', async () => {
    const { face } = stubFace({ ok: true, value: { result: { kind: 'success' } } })
    const outcome = await actionsOf(face).run('/cultivation adopt r-1')
    expect(outcome.ok).toBe(true)
    expect(outcome.text).toBe(CULTIVATION_COPY.done)
  })

  it('文案表是唯一家：动作与撤回确认的用词从表里取（改文案不动逻辑）', () => {
    expect(CULTIVATION_COPY.adopt).toBe('采纳')
    expect(CULTIVATION_COPY.verifyPass).toBe('这条有效')
    expect(CULTIVATION_COPY.revokeConfirm).toBe('确认撤回')
  })
})


describe('可选背景的命令线（D1=A：只带 ref token）', () => {
  it('带 context：flag 在固定位置、正文可空；不带 context 逐字不变', () => {
    expect(correctLine('收口前逐项列出未决项', '做法：先列清单。')).toEqual({
      ok: true, line: '/cultivation correct 收口前逐项列出未决项 :: 做法：先列清单。',
    })
    expect(correctLine('收口前逐项列出未决项', '', 'tok-1')).toEqual({
      ok: true, line: '/cultivation correct --context=tok-1 收口前逐项列出未决项 :: ',
    })
    expect(suggestLine('cfo', '结论先列假设', '', 'ceo', 'tok-2')).toEqual({
      ok: true, line: '/cultivation suggest cfo --context=tok-2 结论先列假设 :: ',
    })
  })

  it('无 context 且正文空 → 提示可带背景或写工作；有 context / work 则允许空正文', () => {
    expect(correctLine('期望句', '  \n ')).toEqual({
      ok: false, problem: { field: 'body', message: CULTIVATION_COPY.problemBodyEmpty, code: 'bodyEmpty' },
    })
    expect(CULTIVATION_COPY.problemBodyEmpty).toContain('或写清这次工作')
    expect(correctLine('期望句', '', 'tok').ok).toBe(true)
    expect(correctLine('期望句', '', undefined, '这次工作').ok).toBe(true)
    // work 显式给了但空 = 校验问题（不是没填）。
    expect(correctLine('期望句', '', undefined, '  ')).toEqual({
      ok: false, problem: { field: 'body', message: CULTIVATION_COPY.problemWorkEmpty, code: 'workEmpty' },
    })
    // work 超过 WORK_TEXT_LIMIT = 校验拦截。
    expect(correctLine('期望句', '', undefined, '字'.repeat(WORK_TEXT_LIMIT + 1))).toEqual({
      ok: false, problem: { field: 'body', message: CULTIVATION_COPY.problemWorkTooLong, code: 'workTooLong' },
    })
  })

  it('期望句以 --context（无 =）开头仍按旧语法构造，不误判为 flag', () => {
    expect(correctLine('--context is confusing', '正文')).toEqual({
      ok: true, line: '/cultivation correct --context is confusing :: 正文',
    })
  })
})

// 时间渲染的唯一出口（BUG-302）：五档片段 → 当前语言。
describe('cultivationTimeLabel：五档都走当前语言', () => {
  it('zh / en 各五档（en 不出现中文）', () => {
    const parts = [
      { kind: 'just-now' as const },
      { kind: 'minutes' as const, n: 5 },
      { kind: 'hours' as const, n: 3 },
      { kind: 'yesterday' as const, hhmm: '09:30' },
      { kind: 'date' as const, text: '10-29 11:20' },
    ]
    const zhTexts = parts.map(part => cultivationTimeLabel(part, 'zh'))
    expect(zhTexts).toEqual(['刚刚', '5 分钟前', '3 小时前', '昨天 09:30', '10-29 11:20'])
    const enTexts = parts.map(part => cultivationTimeLabel(part, 'en'))
    expect(enTexts).toEqual(['just now', '5 minutes ago', '3 hours ago', 'yesterday 09:30', '10-29 11:20'])
    expect(enTexts.join('')).not.toMatch(/[\u4e00-\u9fff]/)
  })
})

describe('V6.5 Slice 4 · enactLine / revokeLine(--role) / parseEnactedSlug', () => {
  it('构造单句直立规矩命令、可选正文/背景、带角色撤回命令并解析回执 slug', () => {
    expect(enactLine('cfo', '先列降本方案')).toEqual({
      ok: true,
      line: '/cultivation enact cfo 先列降本方案',
    })
    expect(enactLine('vp-eng', '技术方案先给里程碑', '细化每周交付物', 'tok-1')).toEqual({
      ok: true,
      line: '/cultivation enact vp-eng --context=tok-1 技术方案先给里程碑 :: 细化每周交付物',
    })
    expect(enactLine('unknown-role', '无效角色').ok).toBe(false)
    expect(enactLine('cfo', '包含 :: 分隔符').ok).toBe(false)
    expect(revokeLine('method-123')).toEqual({ ok: true, line: '/cultivation revoke method-123' })
    expect(revokeLine('method-123', 'cfo')).toEqual({ ok: true, line: '/cultivation revoke --role=cfo method-123' })
    expect(verifyLine('r-1', 'pass', '本轮已核对', 'cfo')).toEqual({ ok: true, line: '/cultivation verify --role=cfo r-1 pass :: 本轮已核对' })
    expect(parseEnactedSlug('已为 CFO 立下规矩 r-1（方法 method-r-1 已生效；随时可撤回：/cultivation revoke --role=cfo method-r-1）。')).toBe('method-r-1')
    expect(parseEnactedSlug('Enacted rule r-2 (undo anytime with /cultivation revoke method-r-2).')).toBe('method-r-2')
    expect(parseEnactedSlug('no command here')).toBeNull()
  })

  // 负例留证 2026-12-07：BUG-629 —— 中文回执含全角右括号`）`、句号`、`、multiline 与 `--role=vp-sales` 时过宽 `\S+` 正则吞进标点导致一键撤回 slug 失真红；限定合法 slug 字符集后绿。BUG-629
  it('BUG-629：parseEnactedSlug 对中英文全角括号、句号、连字符与多行回执做对抗往返解析', () => {
    const slugs = ['cfo-floor-1', 'vp-sales-90d-rule', 'a0', 'check-margin-2026']
    for (const slug of slugs) {
      expect(parseEnactedSlug(`已生效（撤销：/cultivation revoke --role=vp-sales ${slug}）。`)).toBe(slug)
      expect(parseEnactedSlug(`已立规矩：/cultivation revoke ${slug}），请知悉`)).toBe(slug)
      expect(parseEnactedSlug(`Done!\nUndo: /cultivation revoke --role=coo ${slug};`)).toBe(slug)
      expect(parseEnactedSlug(`Enacted (/cultivation revoke ${slug}).`)).toBe(slug)
    }
    expect(parseEnactedSlug('/cultivation revoke ')).toBeNull()
    expect(parseEnactedSlug('/cultivation revoke --role=ceo -invalid-leading-dash')).toBeNull()
    expect(parseEnactedSlug('/cultivation revoke （全角开头')).toBeNull()
  })
})

// 负例留证 2026-12-14：BUG-691 —— 直接把触发源 sessionId（子代理）交给 makeCultivationActions ⇒
// 命令发往子会话、被 session/subagent-ownership 拒；经 leadOf 归并到 Lead 根会话后绿。
describe('划选培养的命令会话归并（BUG-691）', () => {
  it('子代理会话触发时命令发往 Lead 根会话，角色仍由调用方决定', async () => {
    const { face, calls } = stubFace({ ok: true, value: { result: { kind: 'success', text: 'ok' } } })
    const actions = cultivationActionsFor(face, () => 'lead-ceo' as SessionId, 'child-cfo' as SessionId)
    await actions.run('/cultivation enact cfo --work=example Keep it short')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.sessionId).toBe('lead-ceo')
    expect(calls[0]?.line).toContain('/cultivation enact cfo')
  })

  it('resolveDraftProblem 缺 code 时直返原 message，validateContextToken / rejectLine / validateBodyLimit 拦非法输入', async () => {
    const { enactLine, rejectLine, resolveDraftProblem } = await import('../../../packages/company-pack/src/client/contract/cultivation-actions.ts')
    expect(resolveDraftProblem({ field: 'expectation', message: 'raw custom' }, 'en')).toBe('raw custom')
    expect(rejectLine('bad id with space', 'reason', 'en').ok).toBe(false)
    expect(enactLine('cfo', 'ok', '', 'bad token', undefined, 'en').ok).toBe(false)
    expect(enactLine('cfo', 'ok', 'x'.repeat(16_001), undefined, undefined, 'en').ok).toBe(false)
  })
})

// 负例留证 2026-12-22：BUG-956 —— clipCoachingScene 劈裂代理对抛 URIError。
// 负例留证 2026-12-22：BUG-960 —— 客户端漏校 16000 字 body 上限。
// 负例留证 2026-12-22：BUG-961 —— rejectLine 保留裸 \r；contextToken 可注入额外 flag。
describe('培养命令构建往返守卫（BUG-956 / BUG-960 / BUG-961）', () => {
  it('BUG-956：孤立代理对不抛 URIError', () => {
    const split = `${'a'.repeat(1999)}👍${'b'.repeat(10)}`.slice(0, 2000)
    expect(() => enactLine('vp-eng', 'do x', '', undefined, split, 'zh')).not.toThrow()
    expect(enactLine('vp-eng', 'do x', '', undefined, split, 'zh').ok).toBe(true)
  })

  it('BUG-960：body 超过 16000 字被客户端拒绝', () => {
    const huge = 'x'.repeat(16_001)
    expect(correctLine('do x', huge).ok).toBe(false)
    expect(enactLine('vp-eng', 'do x', huge).ok).toBe(false)
    expect(suggestLine('cfo', 'do x', huge, 'ceo').ok).toBe(false)
  })

  it('BUG-961：rejectLine 压平裸 CR；contextToken 拒绝含空白/走私参数', () => {
    expect(rejectLine('r1', 'line1\rline2')).toEqual({ ok: true, line: '/cultivation reject r1 :: line1 line2' })
    expect(correctLine('real', 'body', 'tok --work=injected').ok).toBe(false)
    expect(enactLine('vp-eng', 'real', '', 'tok --work=injected').ok).toBe(false)
  })
})

// 负例留证 2026-12-23：BUG-1102 —— validateContextToken 未禁 :: 且 verifyLine/revokeLine/dutyCorrectLine/rejectLine 漏校参数。
describe('BUG-1102：cultivation-actions 阻止 :: 与参数走私', () => {
  it('BUG-1102：contextToken 含 :: 与各构建器含空白/控制字符/--extra 被明确拒绝', async () => {
    const { adoptLine, dutyCorrectLine, revokeLine, shareLine, verifyLine } = await import('../../../packages/company-pack/src/client/contract/cultivation-actions.ts')
    expect(correctLine('expected rule', 'real body', 'tok::smuggled').ok).toBe(false)
    expect(enactLine('vp-eng', 'expected rule', '', 'tok::smuggled').ok).toBe(false)
    expect(adoptLine('r1::extra').ok).toBe(false)
    expect(adoptLine('--orphan').ok).toBe(false)
    expect(shareLine('r1 --extra', true).ok).toBe(false)
    expect(verifyLine('r1', 'pass', 'ok', 'ceo --extra').ok).toBe(false)
    expect(verifyLine('r1\n--bad', 'pass').ok).toBe(false)
    expect(revokeLine('slug --extra').ok).toBe(false)
    expect(dutyCorrectLine('duty-1 --extra', 'fix').ok).toBe(false)
    expect(rejectLine('r1 --extra', 'bad reason').ok).toBe(false)
    expect(adoptLine('r1', 'zh', 'bad/role').ok).toBe(false)
    expect(rejectLine('r1', 'why', 'zh', 'bad/role').ok).toBe(false)
    expect(shareLine('r1', true, 'zh', 'bad/role').ok).toBe(false)
  })
})

// 负例留证 2026-12-25：adoptLine/shareLine/verifyLine/revokeLine/dutyCorrectLine 对脏 id 抛异常而 rejectLine 返回 DraftResult → 接口不一致。
//   BUG-1165 修复前红，修复后绿。
describe('R8-F9 BUG-1165 six constructors share DraftResult failure semantics', () => {
  it('BUG-1165：六个构造器对脏 id 一致返回 DraftResult 失败（不抛）', () => {
    const drafts = [
      adoptLine('a b'), shareLine('a b', true), verifyLine('a b', 'pass'), revokeLine('a b'),
      dutyCorrectLine('a b', 'fix'), rejectLine('a b', '理由'),
    ]
    for (const draft of drafts) expect(draft.ok).toBe(false)
  })
})

// 负例留证 2026-12-27：16000 字 body 复用 workTooLong code → resolveDraftProblem 显示 2000 字工作事实文案，BUG-1226 用例红；独立 bodyTooLong 后绿。BUG-1226
// 负例留证 2026-12-27：非法 contextToken 复用 bodyEmpty → 显示「正文不能为空」，BUG-1233 用例红；独立 contextTokenInvalid 后绿。BUG-1233
describe('B3-a · 校验文案不再错用 workTooLong / bodyEmpty', () => {
  it('BUG-1226：16001 字补充说明显示 16000 字上限文案（不是 2000 字工作事实）', () => {
    const draft = correctLine('期望行为', 'a'.repeat(16_001), undefined, undefined, 'zh')
    expect(draft.ok).toBe(false)
    if (draft.ok) return
    expect(draft.problem.code).toBe('bodyTooLong')
    expect(resolveDraftProblem(draft.problem, 'zh')).toContain('16000')
    expect(resolveDraftProblem(draft.problem, 'zh')).not.toContain('2000')
  })

  it('BUG-1226：同族 rejectLine 非法 id 也返回专属文案（不是「拒绝要留一句理由」）', () => {
    for (const lang of ['zh', 'en'] as const) {
      const draft = rejectLine('bad id', 'why', lang)
      expect(draft.ok).toBe(false)
      if (draft.ok) return
      expect(draft.problem.code).toBe('unsafeIdentifier')
      const shown = resolveDraftProblem(draft.problem, lang)
      expect(shown).toBe(cultivationCopyFor(lang).problemUnsafeIdentifier)
      expect(shown).not.toBe(cultivationCopyFor(lang).problemReason)
    }
  })

  it('BUG-1233：非法 contextToken 显示背景引用不合法文案（不是正文为空）', () => {
    const draft = correctLine('期望行为', '正文', 'bad token', undefined, 'zh')
    expect(draft.ok).toBe(false)
    if (draft.ok) return
    expect(draft.problem.code).toBe('contextTokenInvalid')
    expect(resolveDraftProblem(draft.problem, 'zh')).toBe(CULTIVATION_COPY.problemContextTokenInvalid)
    expect(resolveDraftProblem(draft.problem, 'zh')).not.toContain('正文不能为空')
  })

  it('covers poisoned toString renderThrown, empty/invalid verify/revoke roles, and malformed draft codes', async () => {
    const { renderThrown } = await import('../../../packages/company-pack/src/client/contract/cultivation-actions.ts')
    const poisoned = { toString() { throw new TypeError('cannot convert') } }
    expect(renderThrown(poisoned, 'en')).toBe(cultivationCopyFor('en').unreadableThrown)
    const { face } = stubFace({ ok: true, value: { result: { kind: 'success', text: 'ok' } } })
    expect(await makeCultivationActions(face, SESSION, { timeoutMs: 200 }).run('/cultivation check')).toEqual({ ok: true, text: 'ok' })
    const weird = stubFace(async () => { throw poisoned })
    expect((await actionsOf(weird.face).run('/cultivation adopt r-1')).ok).toBe(false)
    expect(verifyLine('r-1', 'pass', 'ev', '   ', 'en').ok).toBe(true)
    expect(revokeLine('valid-slug', '   ', 'en').ok).toBe(true)
    expect(revokeLine('valid-slug', 'bad role', 'en').ok).toBe(false)
    expect(renderThrown({ toString() { throw new Error('non-type-error') } }, 'en')).toBe(cultivationCopyFor('en').unreadableThrown)
    expect(suggestLine('cfo', 'rule', 'x'.repeat(16_001), 'ceo', undefined, undefined, 'en').ok).toBe(false)
    expect(resolveDraftProblem({ field: 'reason', message: 'fallback', code: 'reason' }, 'en')).toBe(cultivationCopyFor('en').problemReason)
  })
})
