// @vitest-environment happy-dom
/**
 * 培养面板**动作面**的 keyless 交互判据（S2/S3/S5）：点了按钮到底发出哪条命令、回执行内怎么显示、
 * 拒绝理由与撤回确认的两步怎么走、创作表单校验怎么拦、动作面缺席怎么退回只读。
 *
 * 为什么单独立一条（不进 `cultivation-board.spec.ts` 的静态渲染档）：静态渲染证明不了"点下去发什么"，
 * 而按钮最容易出的错正是**接错记录 / 发错子命令**。本档用 happy-dom + createRoot 真派发事件，
 * 断言到动作面的入参；**不主张**真浏览器渲染（那层归 `client-load-smoke` 与 browser-visual 探针）。
 * 红证（先红后绿）：本 spec 在按钮与动作面 prop 存在前实跑红（见毕业 Note 验证节）。
 */
// 负例留证 2026-11-27：use-cultivation-board / CultivationBoardSections 直接将翻译文本写入 reasonProblem / verificationProblem state ⇒ 热切
// language='en' 后仍滞留中文报错（BUG-397）；改存结构化状态码并在渲染期解析后绿。BUG-397
// 负例留证 2026-11-27：CultivationAdopted records=null 空白、
// 撤回取消未随 pendingIds 禁用或 CultivationFeedback 把 null 与 !reachable 合并 ⇒ 首帧加载态空白/误报不可达且取消可破坏进行中的撤回（BUG-400）；拆态与加锁后绿。BUG-400
// 负例留证 2026-11-27：CultivationMine 对 status==='adopted' && revokedAt!==undefined 仍渲染绿色 mineAdoptedByTarget ⇒ 撤回后同屏上方仍显示已采纳（BUG-404）；
// 改判 warning revoked 标签后绿。BUG-404
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import primitivesCss from '../../../packages/company-pack/src/client/contract/primitives.module.css'
import cultivationCss from '../../../packages/company-pack/src/client/cultivation/cultivation.module.css'
import { CultivationCompose } from '../../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx'
import {
  CULTIVATION_CHANGED_EVENT,
  adoptLine,
  cultivationCopyFor,
  makeCultivationActions,
  type CommandsRemoteFace,
  correctLine,
  rejectLine,
  revokeLine,
  suggestLine,
  verifyLine,
  type ActionOutcome,
  type CultivationActions,
} from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import type { CultivationRecord, CultivationRecordBase } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'

const CULTIVATION_COPY = cultivationCopyFor('zh')

// React 18 的 act 语义开关（不设它 act 会告警、更新时机也不受控）。
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type RecordOverrides = Partial<CultivationRecordBase> & (
  | { readonly status?: 'open' }
  | { readonly status: 'adopted'; readonly methodSlug?: string; readonly verification?: 'pending' | 'pass' | 'fail'; readonly decidedAt?: string; readonly revokedAt?: string; readonly publicTitle?: boolean }
  | { readonly status: 'rejected'; readonly reason?: string; readonly decidedAt?: string }
)

/** 一条培养记录（默认 open；按 status 构造判别联合，不混跨状态字段）。 */
function record(over: RecordOverrides = {}): CultivationRecord {
  const base: CultivationRecordBase = {
    id: over.id ?? 'r-1',
    kind: over.kind ?? 'correction',
    targetRole: over.targetRole ?? 'ceo',
    proposerRole: over.proposerRole ?? 'ceo',
    proposerKind: over.proposerKind ?? 'agent',
    source: over.source ?? '（会话内提交）',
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

/** 记录调用的桩动作面。 */
function stubActions(answer: ActionOutcome = { ok: true, text: '已采纳 r-1：方法 method-r-1 部署到 CEO 方法层。' }): {
  readonly actions: CultivationActions
  readonly lines: string[]
} {
  const lines: string[] = []
  return {
    lines,
    actions: {
      run: async (line) => {
        lines.push(line)
        return answer
      },
    },
  }
}

const mounted: Array<{ root: Root; container: HTMLElement }> = []

async function startComposition(container: HTMLElement): Promise<void> {
  // 2026-10-30 工作优先切片：单表单，没有纠正/建议二选一了。
  await click(button(container, CULTIVATION_COPY.composeOpen)!)
}

/** 表单里的多行输入：第 1 个 = 工作事实，第 2 个 = 补充做法与证据。 */
function textareas(container: HTMLElement): HTMLTextAreaElement[] {
  return [...container.querySelectorAll('textarea')]
}

/** 挂一棵面板（props 覆盖式）。 */
function mount(
  props: Record<string, unknown>,
): { readonly container: HTMLElement; readonly rerender: (next: Record<string, unknown>) => void } {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const base = {
    viewerRole: 'ceo',
    viewerLabel: 'CEO',
    journalRows: [],
    records: [],
    feedback: null,
    feedbackReachable: true,
  }
  act(() => { root.render(createElement(CultivationBoard, { ...base, ...props })) })
  mounted.push({ root, container })
  return {
    container,
    rerender: (next) => { act(() => { root.render(createElement(CultivationBoard, { ...base, ...props, ...next })) }) },
  }
}

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => { root.unmount() })
    container.remove()
  }
})

/** 按可见文字找按钮（找不到给 null，断言自己报错）。 */
function button(container: HTMLElement, label: string): HTMLButtonElement | null {
  const found = [...container.querySelectorAll('button')].find(node => (node.textContent ?? '').trim() === label)
  return (found) ?? null
}

/** 真派发一次点击（含 React 状态更新与微任务落地）。 */
async function click(target: HTMLElement): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

/** 往受控输入里打字（绕过 React 的 value 追踪，照 React 18 测试惯例）。 */
async function type(input: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('治理动作：点一下就发出对那条记录的命令（S2）', () => {
  it('待办行给「采纳」「拒绝」两个把手，采纳发出 adopt <id> 并把 host 回执显示在行内', async () => {
    const { actions, lines } = stubActions()
    const refreshes: number[] = []
    const { container } = mount({ records: [record()], actions, onRefresh: () => { refreshes.push(1) } })

    const adopt = button(container, CULTIVATION_COPY.adopt)
    expect(adopt, '待办行应有采纳按钮').not.toBeNull()
    expect(button(container, CULTIVATION_COPY.reject), '待办行应有拒绝按钮').not.toBeNull()

    await click(adopt!)
    expect(lines).toEqual(['/cultivation adopt r-1'])
    expect(container.textContent).toContain('已采纳 r-1')
    expect(refreshes, '成功后要重读记录').toHaveLength(1)
  })

  it('拒绝：先出理由输入，确认后发出 reject <id> :: <理由>', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已拒绝 r-1（理由已留档）。' })
    const { container } = mount({ records: [record()], actions })

    await click(button(container, CULTIVATION_COPY.reject)!)
    const input = container.querySelector('input')
    expect(input, '点拒绝应先出现理由输入').not.toBeNull()
    await type(input as HTMLInputElement, '口径不符：KB 已有单一来源')
    await click(button(container, CULTIVATION_COPY.rejectConfirm)!)
    expect(lines).toEqual(['/cultivation reject r-1 :: 口径不符：KB 已有单一来源'])
    expect(container.textContent).toContain('已拒绝 r-1')
  })

  it('拒绝理由空着不发命令，行内给校验提示', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({ records: [record()], actions })
    await click(button(container, CULTIVATION_COPY.reject)!)
    await click(button(container, CULTIVATION_COPY.rejectConfirm)!)
    expect(lines).toEqual([])
    expect(container.textContent).toContain(CULTIVATION_COPY.problemReason)
  })

  it('失败：host 原话（如仅建议权）显示在行内，不吞成"没反应"', async () => {
    const { actions } = stubActions({ ok: false, text: '仅建议权：r-1 的培养对象是 CFO，请在 CFO 的会话里采纳。' })
    const { container } = mount({ records: [record()], actions })
    await click(button(container, CULTIVATION_COPY.adopt)!)
    expect(container.textContent).toContain('仅建议权')
  })

  it('pass/fail 先要求具体后续工作依据；确认后才发送，并可另行撤回', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已回填验证：r-9 → pass。' })
    const { container } = mount({
      records: [record({ id: 'r-9', status: 'adopted', methodSlug: 'method-r-9' })],
      actions,
    })

    await click(button(container, CULTIVATION_COPY.verifyPass)!)
    expect(lines).toEqual([])
    expect(container.textContent).toContain(CULTIVATION_COPY.verificationEvidenceLabel)
    await type(container.querySelector('textarea') as HTMLTextAreaElement, '新预算复盘列出了关键假设。')
    await click(button(container, CULTIVATION_COPY.verifyPassConfirm)!)
    expect(lines).toEqual(['/cultivation verify r-9 pass :: 新预算复盘列出了关键假设。'])

    await click(button(container, CULTIVATION_COPY.verifyFail)!)
    expect(lines).toHaveLength(1)
    await type(container.querySelector('textarea') as HTMLTextAreaElement, '新的复盘仍漏掉敏感性假设。')
    await click(button(container, CULTIVATION_COPY.verifyFailConfirm)!)
    expect(lines[1]).toBe('/cultivation verify r-9 fail :: 新的复盘仍漏掉敏感性假设。')

    const revoke = button(container, CULTIVATION_COPY.revoke)
    expect(revoke, '已采纳行应有独立撤回入口').not.toBeNull()
    await click(revoke!)
    expect(lines, '验证失败不是撤回，首次点击不执行撤回').toHaveLength(2)
    expect(document.body.textContent).toContain('不能再被采纳')
    // Cancel and Escape both close the native Modal cleanly without firing revoke
    await click(button(document.body, CULTIVATION_COPY.cancel)!)
    expect(lines).toHaveLength(2)
    await click(revoke!)
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(lines).toHaveLength(2)
    await click(revoke!)
    await click(button(document.body, CULTIVATION_COPY.revokeConfirm)!)
    expect(lines[2]).toBe('/cultivation revoke method-r-9')
  })

  it('角色不符的行不给把手（按钮只是 UX；真闸在 host）', () => {
    const { actions } = stubActions()
    const { container } = mount({ viewerRole: 'cfo', viewerLabel: 'CFO', records: [record()], actions })
    expect(button(container, CULTIVATION_COPY.adopt)).toBeNull()
  })

  it('会话 preset 不在名册（如 PTC/Standard）⇒ 当未选角色：不猜身份、不给把手、不开创作入口', () => {
    const { actions } = stubActions()
    const { container } = mount({ viewerRole: 'ptc', viewerLabel: 'ptc', records: [record()], actions })
    expect(container.textContent).toContain('请选择负责的角色')
    expect(container.textContent, '不该把非名册 preset 当成角色显示').not.toContain('我的分身：ptc')
    expect(button(container, CULTIVATION_COPY.adopt)).toBeNull()
    expect(button(container, '给你的角色留一条方法')).toBeNull()
  })

  it('没注入动作面（命令面缺席）⇒ 退回只读：给命令原文，不给死按钮', () => {
    const { container } = mount({ records: [record()] })
    expect(button(container, CULTIVATION_COPY.adopt)).toBeNull()
    expect(container.textContent).toContain('/cultivation adopt r-1')
  })
})

describe('创作面：不看说明也能提交一条（S5，判据 ①/G1；2026-10-30 工作优先单表单）', () => {
  it('单表单先问这次什么工作；提交发出带 --work= 的 correct 线；成功后回到单一主入口', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已提交培养记录 20261017-120000-abcd（纠正，待你采纳）。' })
    const { container } = mount({ actions, viewerRole: 'ceo', viewerLabel: 'CEO' })

    expect(button(container, CULTIVATION_COPY.composeOpen), '主任务应是单一开始动作').not.toBeNull()
    expect(button(container, '给你的角色留一条方法'), '不应再有纠正/建议二选一').toBeNull()
    await startComposition(container)

    const inputs = container.querySelectorAll('input')
    const areas = textareas(container)
    expect(areas.length, '工作事实 + 补充做法两个多行输入').toBe(2)
    await type(areas[0]!, '收口盘点时漏了未决项，收口质量不稳。')
    await type(inputs[0] as HTMLInputElement, '收口前逐项列出未决项')
    await type(areas[1]!, '做法：先列未决清单。\n证据：deliverables/x/final.md')
    await click(button(container, CULTIVATION_COPY.submit)!)

    expect(lines).toEqual([
      '/cultivation correct --work=%E6%94%B6%E5%8F%A3%E7%9B%98%E7%82%B9%E6%97%B6%E6%BC%8F%E4%BA%86%E6%9C%AA%E5%86%B3%E9%A1%B9%EF%BC%8C%E6%94%B6%E5%8F%A3%E8%B4%A8%E9%87%8F%E4%B8%8D%E7%A8%B3%E3%80%82 收口前逐项列出未决项 :: 做法：先列未决清单。\n证据：deliverables/x/final.md',
    ])
    expect(container.textContent).toContain('已提交培养记录')
    expect(button(container, CULTIVATION_COPY.composeOpen), '提交成功后回到单一主入口').not.toBeNull()
  })

  it('只写工作 + 期望、不写正文也能提交（work 充当依据）', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已提交培养记录 20261030-000000-work1（纠正，待你采纳）。' })
    const { container } = mount({ actions })
    await startComposition(container)
    await type(textareas(container)[0]!, '发布前没有回滚说明。')
    await type(container.querySelector('input') as HTMLInputElement, '发布时附回滚步骤')
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(lines).toHaveLength(1)
    expect(decodeURIComponent(/--work=([^ ]+)/.exec(lines[0]!)?.[1] ?? '')).toBe('发布前没有回滚说明。')
    expect(lines[0]).not.toContain('做法与证据')
  })

  it('英文提交回执也能提取新记录 id 并触发高亮', async () => {
    const { actions } = stubActions({ ok: true, text: 'Submitted cultivation record 20261123-000001-en01 (correction).' })
    const { container } = mount({ actions })
    await startComposition(container)
    await type(textareas(container)[0]!, 'Budget review work')
    await type(container.querySelector('input') as HTMLInputElement, 'List assumptions')
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(container.textContent).toContain('Submitted cultivation record 20261123-000001-en01')
  })

  it('提交前预览显示目标角色/工作/下次希望，随输入更新', async () => {
    const { actions } = stubActions()
    const { container } = mount({ actions, viewerRole: 'ceo', viewerLabel: 'CEO' })
    await startComposition(container)
    expect(container.querySelector('[aria-label="提交前预览"]'), '没写东西时不显示预览').toBeNull()
    await type(textareas(container)[0]!, 'Q4 预算评审没列关键假设。')
    await type(container.querySelector('input') as HTMLInputElement, '结论前列出关键假设')
    const preview = container.querySelector('[aria-label="提交前预览"]')
    expect(preview, '写了东西就该有预览').not.toBeNull()
    expect(preview!.textContent).toContain('CEO')
    expect(preview!.textContent).toContain('Q4 预算评审没列关键假设。')
    expect(preview!.textContent).toContain('结论前列出关键假设')
    await click(button(container, 'CFO')!)
    expect(container.querySelector('[aria-label="提交前预览"]')!.textContent).toContain('CFO（建议）')
  })

  it('期望句含 `::` 时不发命令，行内说明为什么', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({ actions })
    await startComposition(container)
    await type(container.querySelector('input') as HTMLInputElement, '含 :: 的期望')
    await type(textareas(container)[1]!, '正文')
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(lines).toEqual([])
    expect(container.textContent).toContain(CULTIVATION_COPY.problemExpectationSeparator)
  })

  it('目标角色默认当前角色；点别的角色即变建议，由对方语境决定', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({ actions, viewerRole: 'ceo', viewerLabel: 'CEO' })
    await startComposition(container)
    expect(container.textContent).toContain('记录自己的纠正；提交后在「需要我处理」里由你（CEO 角色语境）决定。')
    expect(button(container, 'CEO'), '自己也在目标角色里（默认选中）').not.toBeNull()
    await type(container.querySelector('input') as HTMLInputElement, '测算先列假设口径')
    await type(textareas(container)[1]!, '做法：单列固定成本与边际成本。')
    await click(button(container, 'CFO')!)
    expect(container.textContent).toContain('这是给 CFO 的建议，由对方角色语境下的人决定；你这边只留回执。')
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(lines).toEqual(['/cultivation suggest cfo 测算先列假设口径 :: 做法：单列固定成本与边际成本。'])
  })

  it('验证历史逐条可读；>3 条可展开/收起；原始 ISO 只在 title 里', async () => {
    const history = Array.from({ length: 4 }, (_, index) => ({
      outcome: index % 2 === 0 ? 'pass' as const : 'fail' as const,
      evidence: `观察证据 ${String(index + 1)}`,
      at: new Date(Date.now() - (index + 1) * 60_000).toISOString(),
    }))
    const { actions } = stubActions()
    const { container } = mount({
      records: [record({ id: 'r-history', status: 'adopted', methodSlug: 'method-r-history', verification: 'pass', verificationHistory: history })],
      actions,
    })
    const countObs = (): number => container.querySelectorAll(`[aria-label="${CULTIVATION_COPY.adoptedHistoryAria}"] [title]`).length
    expect(countObs()).toBe(3)
    expect(container.textContent).toContain('后续相似工作观察：4 条')
    expect(container.textContent).toContain('观察证据 4')
    expect(container.textContent, '原始 ISO 不该出现在可见文本').not.toContain(history[0]!.at)
    expect(container.querySelector(`[title="${history[3]!.at}"]`), '原始时间保留在 title 供核对').not.toBeNull()

    await click(button(container, '查看全部 4 条观察')!)
    expect(countObs()).toBe(4)
    await click(button(container, '只看最近 3 条')!)
    expect(countObs()).toBe(3)
  })
})

// 负例留证 2026-10-18（事故卡见 _backlog/bugs/「失败后按钮卡处理中」，调查中）：修前 `run()` 的 `setPendingId(null)` 在 await 之后、无 finally，
//   抛错路径下按钮永久 disabled +「处理中…」⇒ 本用例红（找不到可点的「采纳」/文案里没有"可重试"）；
//   改成 try/catch/finally + 显式「面板内部出错…可重试」后绿。还原配方 = 删掉 run() 的 try/finally 包装。
describe('跨实例刷新广播（S13 观察落地：侧栏 + 公司页同开 ⇒ 秒级同步，不等 30s 轮询）', () => {
  it('动作成功即广播 CULTIVATION_CHANGED_EVENT；失败不广播', async () => {
    const seen: string[] = []
    const listener = (): void => { seen.push('hit') }
    window.addEventListener(CULTIVATION_CHANGED_EVENT, listener)
    try {
      const okFace = { execute: async () => ({ ok: true as const, value: { result: { kind: 'success' as const, text: '已采纳 r-1' } } }) } as CommandsRemoteFace
      await makeCultivationActions(okFace, 'session-1' as never).run('/cultivation adopt r-1')
      expect(seen, '成功要广播（兄弟实例靠它重读）').toHaveLength(1)
      const badFace = { execute: async () => ({ ok: true as const, value: { result: { kind: 'error' as const, text: '仅建议权' } } }) } as CommandsRemoteFace
      await makeCultivationActions(badFace, 'session-1' as never).run('/cultivation adopt r-1')
      expect(seen, '失败没有状态变化可同步，不该广播').toHaveLength(1)
    } finally {
      window.removeEventListener(CULTIVATION_CHANGED_EVENT, listener)
    }
  })
})

describe('失败后按钮卡「处理中…」：动作面抛错时按钮必须回到可用（不许永久停在「处理中…」）', () => {
  it('抛错 ⇒ pending 收回、按钮可再点、行内说清原因', async () => {
    let calls = 0
    const actions: CultivationActions = {
      run: async () => { calls++; throw new Error('boom') },
    }
    const { container } = mount({ records: [record()], actions })
    await click(button(container, CULTIVATION_COPY.adopt)!)
    const text = container.textContent ?? ''
    expect(text, '抛错要说明（面板内部出错…可重试）').toContain('可重试')
    expect(text, '不该把内部错误当成成功').not.toContain('已采纳 r-1')
    const again = button(container, CULTIVATION_COPY.adopt)
    expect(again, '按钮必须回到可用（不是永久「处理中…」）').not.toBeNull()
    expect(again!.disabled, '按钮不该还禁用着').toBe(false)
    await click(again!)
    expect(calls, '再点一次要真的再发').toBe(2)
  })
})

describe('走查抓到的四处 UX 缺陷（2026-10-18，图为证）', () => {
  it('正文在下面就地展开时，不再重复首句（同一句话出现两次 = 噪音）', () => {
    const { container } = mount({ records: [record({ body: '做法：先列未决清单，按 owner 分行。' })] })
    const text = container.textContent ?? ''
    expect(text.split('做法：先列未决清单，按 owner 分行。').length - 1, '首句只应出现一次').toBe(1)
  })

  it('撤回：后果说明独占一行且在「确认撤回」**之前**（先读后点）', async () => {
    const { actions } = stubActions()
    const { container } = mount({ records: [record({ id: 'r-9', status: 'adopted', methodSlug: 'method-r-9' })], actions })
    await click(button(container, CULTIVATION_COPY.revoke)!)
    const modal = document.body.querySelector('[role="dialog"]')
    const warning = modal === null ? null : [...modal.querySelectorAll('p, div')].find(el => el.children.length === 0 && (el.textContent ?? '').includes('不能再被采纳')) ?? null
    const confirm = button(document.body, CULTIVATION_COPY.revokeConfirm)
    expect(warning, '后果说明要在场').not.toBeNull()
    expect(confirm).not.toBeNull()
    // DOM 顺序：警告在前（compareDocumentPosition 的 FOLLOWING 位）
    expect(warning!.compareDocumentPosition(confirm!) & Node.DOCUMENT_POSITION_FOLLOWING, '确认按钮必须在警告之后').toBeTruthy()
    expect(warning!.textContent).toContain('不能再被采纳')
  })

  it('创作面：标签常驻（不是只在 placeholder 里），工作/正文栏带提示', async () => {
    const { actions } = stubActions()
    const { container } = mount({ actions })
    await startComposition(container)
    await type(container.querySelector('input') as HTMLInputElement, '写了字标签也在')
    const text = container.textContent ?? ''
    expect(text, '工作事实标签常驻').toContain(CULTIVATION_COPY.workLabel)
    expect(text, '期望行为标签常驻').toContain(CULTIVATION_COPY.expectationLabel)
    expect(text, '正文标签常驻').toContain(CULTIVATION_COPY.bodyLabel)
    expect(text, '正文栏带做法/出处提示').toContain(CULTIVATION_COPY.bodyHint)
  })
})

describe('首启两态（探索轴 ③：读不到 ≠ 0 条）', () => {
  it('记录不可达（带原因）⇒ 点名目录 + 原因 + 不算 0 条，不假装空', () => {
    const { container } = mount({
      records: null,
      recordsProblem: { path: '.dsh-company/cultivation/records', reason: '列目录被拒' },
      journalRows: null,
    })
    const text = container.textContent ?? ''
    expect(text, '点名读的是哪个目录').toContain('.dsh-company/cultivation/records')
    expect(text, '点名原因').toContain('列目录被拒')
    expect(text).toContain('不算 0 条')
  })

  it('空盘（可达但 0 条）⇒ 说"这个工作区还没有培养记录"并点名工作区', () => {
    const { container } = mount({ records: [], workspaceLabel: 'company-workspace' })
    expect(container.textContent).toContain('还没有培养记录')
    expect(container.textContent, '空盘要点名看的是哪个盘').toContain('company-workspace')
    expect(container.textContent, '空盘不该说"读不到"').not.toContain('不算 0 条')
  })
})

describe('命令折叠区与按钮一一对应（探索轴 ④：文案与控件不许再漂）', () => {
  it('折叠区列出的子命令 = 面板按钮/表单实际能发的子命令（六条全覆盖）', () => {
    const { container } = mount({ records: [record({ status: 'adopted', methodSlug: 'm-1' })], actions: stubActions().actions })
    const fold = container.querySelector('details')
    expect(fold, '熟手命令行应折叠在场').not.toBeNull()
    const text = fold!.textContent ?? ''
    for (const sub of ['correct', 'suggest', 'adopt', 'reject', 'verify', 'revoke']) {
      expect(text, `折叠区缺子命令 ${sub}`).toContain(`/cultivation ${sub}`)
    }
    // 反向：面板发得出来的子命令，折叠区都得有对应的"熟手写法"（防只在按钮里有、折叠区漏写）
    const adoptDraft = adoptLine('r-1')
    const verifyDraft = verifyLine('r-1', 'pass')
    const revokeDraft = revokeLine('m-1')
    const emittable = [
      adoptDraft.ok ? adoptDraft.line : '', rejectLine('r-1', '理由').ok ? '/cultivation reject' : '',
      verifyDraft.ok ? verifyDraft.line : '',
      revokeDraft.ok ? revokeDraft.line : '',
      correctLine('期望', '正文').ok ? '/cultivation correct' : '',
      suggestLine('cfo', '期望', '正文', 'ceo').ok ? '/cultivation suggest' : '',
    ].filter(line => line !== '')
    for (const line of emittable) {
      const sub = /^\/cultivation ([a-z]+)/.exec(line)?.[1]
      expect(text, `折叠区缺 ${String(sub)} 的熟手写法（按钮能发、文档没写 = 漂）`).toContain(`/cultivation ${String(sub)}`)
    }
  })
})

describe('大规模折叠（2026-10-19：300 条一屏滚 = 能用但不好用）', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => record({ id: `20261018-1411${String(i).padStart(2, '0')}-x`, expectation: `第 ${String(i + 1)} 条` }))
  const rowsIn = (container: HTMLElement) => container.querySelectorAll('[aria-label="待我处理的培养记录"] [role=listitem]').length

  it('待办 12 条 ⇒ 默认只给最近 10 条 + 「显示全部（共 12 条）」', () => {
    const { container } = mount({ records: many(12) })
    expect(rowsIn(container)).toBe(10)
    expect(container.textContent).toContain(CULTIVATION_COPY.listShowAll(12))
  })

  it('点「显示全部」⇒ 12 条都在 + 换成「只看最近的」；再点收回 10 条', async () => {
    const { container } = mount({ records: many(12) })
    await click(button(container, CULTIVATION_COPY.listShowAll(12))!)
    expect(rowsIn(container)).toBe(12)
    await click(button(container, CULTIVATION_COPY.listShowLess)!)
    expect(rowsIn(container)).toBe(10)
  })

  it('不超过阈值（10 条）⇒ 待办块不给折叠控件', () => {
    const { container } = mount({ records: many(10) })
    expect(rowsIn(container)).toBe(10)
    // 断言要**限定在待办块**：我提交的另有一套 5 条上限（BUG-306），10 条记录在那里本来就有控件。
    const inboxBlock = container.querySelector('[aria-label="待我处理的培养记录"]')?.parentElement
    expect(inboxBlock?.textContent ?? '').not.toContain('显示全部')
  })
})

describe('已采纳长正文与验证取消的交互', () => {
  it('长正文可展开/收起，验证表单可取消', async () => {
    const { actions } = stubActions()
    const { container } = mount({
      actions,
      records: [record({
        id: 'r-long-body',
        status: 'adopted',
        methodSlug: 'm-long-body',
        body: 'x'.repeat(400),
      })],
    })
    const expand = button(container, CULTIVATION_COPY.adoptedExpandEvidence)
    expect(expand).not.toBeUndefined()
    await click(expand!)
    expect(button(container, CULTIVATION_COPY.adoptedCollapseEvidence)).not.toBeUndefined()

    const verifyTrigger = [...container.querySelectorAll('button')]
      .find(item => item.textContent?.trim() === CULTIVATION_COPY.verifyPass)
    expect(verifyTrigger).not.toBeUndefined()
    await click(verifyTrigger!)
    expect(container.querySelector('textarea')).not.toBeNull()
    const cancel = button(container, CULTIVATION_COPY.cancel)
    expect(cancel).not.toBeUndefined()
    await click(cancel!)
    expect(container.querySelector('textarea')).toBeNull()
  })
})

describe('时间感（场景轮 S9：此前行内没有任何时间信息）', () => {
  it('真实时间戳 id 的记录显示提出时间（人话标签）', () => {
    const { container } = mount({ records: [record({ id: '20261018-141107-ux9a' })] })
    expect(container.textContent, '应显示真实而非猜测的提案日期').toContain('提出时间')
  })

  it('非时间戳 id（测试/手写）不猜日期，提出者仍正常显示', () => {
    const { container } = mount({ records: [record({ id: 'r-1' })] })
    expect(container.textContent).not.toContain('提出时间：')
    expect(container.textContent).toContain('提出者：CEO（Agent）')
  })
})

describe('重复提交（探索方向③：连点两次不许双发）', () => {
  it('同一行连点两次「采纳」⇒ 只发一条命令（pending 期间第二次要被挡住）', async () => {
    let calls = 0
    const actions: CultivationActions = {
      run: async () => { calls++; await new Promise(resolve => setTimeout(resolve, 50)); return { ok: true, text: '已采纳 r-1' } },
    }
    const { container } = mount({ records: [record()], actions })
    const btn = button(container, CULTIVATION_COPY.adopt)!
    // 同一个 tick 里点两次（模拟手快 / 双击）：同步 act 块内两次 click 之间**不发生重渲染**
    // （React 的批处理在 act 退出时才 flush），「pending 挡住第二次」的语义原样保留——包 act 只是
    // 不再让这次真实状态更新打「not wrapped in act」告警（2026-10-21 清理 ×12 stderr 噪声）。
    act(() => {
      btn.click()
      btn.click()
    })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)) })
    expect(calls, '连点两次必须只发一条命令').toBe(1)
  })
})

describe('拒绝表单的键盘可用（场景轮 S24：Escape 被困）', () => {
  it('Escape 取消拒绝表单（不落盘、不发命令）', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({ records: [record()], actions })
    await click(button(container, CULTIVATION_COPY.reject)!)
    const input = container.querySelector('input') as HTMLInputElement
    await type(input, '键盘取消')
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    expect(container.querySelector('input'), 'Escape 后表单应收起').toBeNull()
    expect(lines, 'Escape 不该发命令').toHaveLength(0)
  })

  it('Enter 确认拒绝（理由进命令行）', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({ records: [record()], actions })
    await click(button(container, CULTIVATION_COPY.reject)!)
    const input = container.querySelector('input') as HTMLInputElement
    await type(input, '键盘确认')
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
    expect(lines.join('')).toContain('键盘确认')
  })
})

describe('长正文折叠（2026-10-18 场景轮：60 行正文撑满面板）', () => {
  const longBody = Array.from({ length: 60 }, (_, i) => `第 ${String(i + 1)} 行`).join('\n')

  it('长正文默认只展前 4 行 + 给「展开全文（共 60 行）」', () => {
    const { container } = mount({ records: [record({ body: longBody })] })
    const text = container.textContent ?? ''
    expect(text).toContain('第 1 行')
    expect(text).toContain('展开全文（共 60 行）')
    expect(text, '默认不该把 60 行全渲染出来').not.toContain('第 60 行')
  })

  it('点「展开全文」后能看到最后一行；再点「收起」回到摘要', async () => {
    const { container } = mount({ records: [record({ body: longBody })] })
    await click(button(container, CULTIVATION_COPY.bodyExpand(60))!)
    expect(container.textContent).toContain('第 60 行')
    await click(button(container, CULTIVATION_COPY.bodyCollapse)!)
    expect(container.textContent).not.toContain('第 60 行')
  })

  it('短正文（≤4 行）不显示折叠开关', () => {
    const { container } = mount({ records: [record({ body: '第 1 行\n第 2 行' })] })
    expect(container.textContent).toContain('第 2 行')
    expect(container.textContent).not.toContain('展开全文')
  })
})

describe('无困惑重排与判断材料（S3/S4）', () => {
  it('journal 块明确写着不用我操作（素材 ≠ 待办）', () => {
    const { container } = mount({ journalRows: [] })
    expect(container.textContent).toContain('不用你操作')
  })

  it('提案正文就地可见（判断要有材料，不能逼人盲采纳）', () => {
    const { container } = mount({
      records: [record({ body: '做法：先列未决清单，按 owner 分行。\n证据：deliverables/x/final.md 第 3 节。' })],
    })
    expect(container.textContent).toContain('按 owner 分行')
  })

  it('熟手命令行收进折叠区，不再当主指引', () => {
    const { container } = mount({})
    const details = container.querySelector('details')
    expect(details, '命令语法应住折叠块').not.toBeNull()
    expect(details?.textContent).toContain('/cultivation adopt')
  })
})

describe('渲染入口自检', () => {
  it('空场也能渲染（records 不可达 ≠ 0 条的口径不变）', () => {
    const { container } = mount({
      records: null,
      recordsProblem: { path: '.dsh-company/cultivation/records', reason: 'unreachable' },
      journalRows: null,
    })
    const tree: ReactElement = createElement('div')
    expect(tree).toBeDefined()
    expect(container.textContent).toContain('不算 0 条')
  })

  it('BUG-397：拒绝空理由与已采纳空验证证据报错在热切 language=en 后即时重译且零中文残留', async () => {
    const { actions } = stubActions()
    const records = [
      record({ id: 'r-open', status: 'open', expectation: 'List open checks', source: 'session-1', title: 'List open checks' }),
      record({ id: 'r-adopted', status: 'adopted', expectation: 'Verify outputs', source: 'session-1', title: 'Verify outputs', methodSlug: 'method-r-adopted', decidedAt: '2026-11-27T00:00:00.000Z' }),
    ]
    const { container, rerender } = mount({
      language: 'zh',
      actions,
      records,
    })
    await click(button(container, CULTIVATION_COPY.reject)!)
    await click(button(container, CULTIVATION_COPY.rejectConfirm)!)
    expect(container.textContent).toContain('拒绝要留一句理由')

    const verifyTrigger = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === CULTIVATION_COPY.verifyPass)!
    await click(verifyTrigger)
    await click(button(container, CULTIVATION_COPY.verifyPassConfirm)!)
    expect(container.textContent).toContain('请写明一项采纳后的相似工作')

    rerender({
      language: 'en',
      viewerLabel: 'CEO',
      roleLabel: (r: string) => r.toUpperCase(),
      actions,
      records,
    })
    const enText = container.textContent ?? ''
    expect(enText).toContain('A rejection needs a one-line reason')
    expect(enText).toContain('Name one similar piece of work after adoption')
    assertEnglishUiClean(enText, 'BUG-397 live locale switch')
  })

  // 负例留证 2026-11-28：撤回 Modal 带 .wk-cultivation-confirm（width:100%）且失败不渲染弹窗 alert ⇒ BUG-413 红；去类并内显 alert 即绿。BUG-413
  it('BUG-400 / BUG-413：records=null 与 reachable=true/feedback=null 显示读取态、撤回等待时禁用取消并互斥验证表单、卸载不误回调', async () => {
    // 1. records=null & feedback=null & reachable=true -> loading copy, NOT unreachable
    const { container: loadingBox } = mount({
      records: null,
      feedback: null,
      feedbackReachable: true,
    })
    expect(loadingBox.textContent).toContain(CULTIVATION_COPY.adoptedLoading)
    expect(loadingBox.textContent).toContain(CULTIVATION_COPY.feedbackLoading)
    expect(loadingBox.textContent).not.toContain(CULTIVATION_COPY.feedbackUnreachable)

    // 2. pending revoke locks both Confirm & Cancel and shows modal alert on failure (BUG-413)
    let resolveRevoke: ((res: ActionOutcome) => void) | undefined
    const pendingActions: CultivationActions = {
      run: () => new Promise((resolve) => { resolveRevoke = resolve }),
    }
    const { container: actionBox } = mount({
      records: [record({ id: 'r-rev', status: 'adopted', methodSlug: 'method-r-rev' })],
      actions: pendingActions,
    })
    const verifyTrigger = [...actionBox.querySelectorAll('button')].find(b => b.textContent?.trim() === CULTIVATION_COPY.verifyPass)!
    await click(verifyTrigger)
    expect(actionBox.querySelector(`textarea[placeholder="${CULTIVATION_COPY.verificationEvidencePlaceholder}"]`)).not.toBeNull()

    await click(button(actionBox, CULTIVATION_COPY.revoke)!)
    expect(actionBox.querySelector(`textarea[placeholder="${CULTIVATION_COPY.verificationEvidencePlaceholder}"]`)).toBeNull()
    const modal = document.body.querySelector('[role="dialog"]') as HTMLElement | null
    expect(modal).not.toBeNull()
    expect(modal!.classList.contains('wk-cultivation-confirm')).toBe(false)
    expect(modal!.getAttribute('aria-label')).toBe(CULTIVATION_COPY.revokeModalTitle)

    await click(button(modal!, CULTIVATION_COPY.revokeConfirm)!)
    const runningBtn = button(modal!, CULTIVATION_COPY.running)
    expect(runningBtn).toBeDefined()
    expect(runningBtn!.disabled).toBe(true)
    expect(button(modal!, CULTIVATION_COPY.cancel)!.disabled).toBe(true)

    resolveRevoke?.({ ok: false, text: 'revoke denied by host' })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    const modalAlert = modal!.querySelector('[role="alert"]')
    expect(modalAlert?.textContent).toContain('revoke denied by host')
    await click(button(modal!, CULTIVATION_COPY.cancel)!)
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    // 3. CultivationCompose unmount mid-submit does not fire onSubmitted/onRefresh
    let resolveSubmit: ((res: ActionOutcome) => void) | undefined
    const onSubmitted = vi.fn()
    const onRefresh = vi.fn()
    const composeHost = document.createElement('div')
    document.body.append(composeHost)
    const composeRoot = createRoot(composeHost)
    act(() => {
      composeRoot.render(createElement(CultivationCompose, {
        viewerRole: 'ceo',
        actions: { run: () => new Promise<ActionOutcome>((resolve) => { resolveSubmit = resolve }) },
        onSubmitted,
        onRefresh,
      }))
    })
    await click(button(composeHost, CULTIVATION_COPY.composeOpen)!)
    const expInput = composeHost.querySelector('input') as HTMLInputElement
    await type(expInput, '期望做法')
    const textareas = [...composeHost.querySelectorAll('textarea')]
    await type(textareas[1]!, '具体做法与出处')
    await click(button(composeHost, CULTIVATION_COPY.submit)!)
    act(() => { composeRoot.unmount() })
    composeHost.remove()

    resolveSubmit?.({ ok: true, text: 'ok id=rec-123' })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(onSubmitted).not.toHaveBeenCalled()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('BUG-404：CultivationMine 对已撤回记录显示撤回标签而非绿色已采纳标签', () => {
    const { container } = mount({
      language: 'zh',
      viewerRole: 'cfo',
      records: [
        record({
          id: 'r-mine-rev',
          kind: 'suggestion',
          proposerRole: 'cfo',
          targetRole: 'ceo',
          status: 'adopted',
          methodSlug: 'method-rec-gui-open',
          revokedAt: '2026-11-27T01:00:00.000Z',
        }),
      ],
    })
    const mineBlock = container.querySelector('[aria-label="我提交的与我已处理"]')!
    expect(mineBlock.textContent).toContain('曾采纳并已撤回 → method-rec-gui-open')
    expect(mineBlock.textContent).not.toContain('目标角色语境下的人已采纳 → method-rec-gui-open')
  })

  it('P2.1：defaultCollapseJournal 默认折叠可达 journal 且点击展开；不可达行自动展开不隐瞒；收件箱与已采纳路径出处均走 PathLabel', async () => {
    const { container } = mount({
      defaultCollapseJournal: true,
      journalRows: [
        { role: 'ceo', label: 'CEO', count: 0, reach: 'ok', entries: [] },
        { role: 'cfo', label: 'CFO', count: 6, reach: 'ok', entries: [{ title: '毛利底线复盘' }] },
      ],
      records: [
        record({
          id: '2026-11-28-inbox-path',
          status: 'open',
          source: '.dsh-company/deliverables/2026-11-28-demo/open-draft.md',
        }),
        record({
          id: '2026-11-28-inbox-ctx',
          status: 'open',
          bodyTruncated: true,
          contexts: [{ kind: 'session', ref: 's-open-ctx', role: 'cfo', subtitle: 'CFO · 第 1 轮', turn: 1, title: '上下文片段', excerpt: '第一行\n第二行\n第三行', truncated: true }],
        }),
        record({
          id: 'r-path',
          status: 'adopted',
          methodSlug: 'path-method',
          source: '.dsh-company/deliverables/2026-11-28-demo/final.md',
        }),
        record({
          id: 'r-basis',
          status: 'adopted',
          methodSlug: 'basis-method',
          contexts: [{ kind: 'deliverable', ref: '.dsh-company/deliverables/2026-11-28-demo/final.md', title: 'Basis Ref', subtitle: 'doc', excerpt: 'ok' }],
          body: 'X'.repeat(400),
        }),
      ],
    })
    // Collapsed by default: list hidden, summary toggle visible
    expect(container.querySelector('[aria-label="工作笔记素材列表"]')).toBeNull()
    const toggle = container.querySelector('[data-journal-toggle]') as HTMLButtonElement | null
    expect(toggle).not.toBeNull()
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    await click(toggle!)
    const ctxExpand = [...container.querySelectorAll('button')].find(b => b.textContent === CULTIVATION_COPY.contextExpand)
    if (ctxExpand !== undefined) await click(ctxExpand)
    expect(container.querySelector('[aria-label="工作笔记素材列表"]')).not.toBeNull()
    expect(container.textContent).not.toContain('毛利底线复盘')
    const showAllBtn = container.querySelector('[data-journal-show-all-roles]') as HTMLButtonElement | null
    expect(showAllBtn).not.toBeNull()
    await click(showAllBtn!)
    expect(container.textContent).toContain('毛利底线复盘')

    // 负例留证 2026-11-28：CultivationJournal / CultivationFeedback 漏挂 wk-cultivation-list 且 CultivationMine 长标签无 wk-tag-wrap ⇒
    // 窄屏挤压叠行（BUG-414）；补齐即绿。BUG-414
    // PathLabel used for file-path provenance in BOTH CultivationInbox and CultivationAdopted
    const pathTitles = [...container.querySelectorAll('[data-path-label]')].map(el => el.getAttribute('title'))
    expect(pathTitles).toContain('.dsh-company/deliverables/2026-11-28-demo/open-draft.md')
    expect(pathTitles).toContain('.dsh-company/deliverables/2026-11-28-demo/final.md')
    expect(container.querySelectorAll(`[aria-label="工作笔记素材"] .${cultivationCss['wk-cultivation-list']}`)).toHaveLength(1)
    expect(container.querySelectorAll(`[aria-label="待我处理的培养记录"] .${primitivesCss['wk-tag-wrap']}`).length).toBeGreaterThanOrEqual(1)

    // Fail-loud: unreachable row auto-expands even when defaultCollapseJournal=true
    const { container: failBox } = mount({
      defaultCollapseJournal: true,
      journalRows: [
        { role: 'cfo', label: 'CFO', count: 0, reach: 'unreachable', entries: [] },
      ],
    })
    expect(failBox.textContent).toContain('目录不可达')
  })

  // 负例留证 2026-12-07：BUG-629 —— CultivationInbox 拒绝原因框 Enter 未守卫 isComposing/keyCode=229 ⇒ 输入法选词按回车直接误提交红；加守卫后绿。BUG-629
  it('BUG-629：CultivationInbox 拒绝原因输入框在 IME 组合期间（isComposing/229）按 Enter 不误提交，确认后按 Enter 正常提交', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已拒绝 r-1。' })
    const { container } = mount({ records: [record({ id: 'r-ime', status: 'open' })], actions })
    const rejectBtn = button(container, CULTIVATION_COPY.reject)
    expect(rejectBtn).not.toBeNull()
    await click(rejectBtn!)
    const reasonInput = container.querySelector(`input.${cultivationCss['wk-cultivation-reason']}`) as HTMLInputElement | null
    expect(reasonInput).not.toBeNull()
    await type(reasonInput!, '口径需与红线对齐')

    await act(async () => {
      const ev1 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      Object.defineProperty(ev1, 'isComposing', { value: true })
      reasonInput!.dispatchEvent(ev1)
      const ev2 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      Object.defineProperty(ev2, 'keyCode', { value: 229 })
      reasonInput!.dispatchEvent(ev2)
      await Promise.resolve()
    })
    expect(lines).toHaveLength(0)

    await act(async () => {
      reasonInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('/cultivation reject r-ime :: 口径需与红线对齐')
  })

  it('2B-1：已采纳方法提供公开标题勾选开关，默认不公开，点击发送 /cultivation share on|off', async () => {
    const { actions, lines } = stubActions({ ok: true, text: '已更新公开状态。' })
    const { container, rerender } = mount({
      records: [record({ id: 'r-pub', status: 'adopted', methodSlug: 'rule-pub', publicTitle: false })],
      actions,
    })
    const btn = container.querySelector('[data-cultivation-share="r-pub"]') as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    expect(btn?.getAttribute('aria-pressed')).toBe('false')
    expect(btn?.textContent).toBe(CULTIVATION_COPY.shareTitleOff)
    await click(btn!)
    expect(lines).toEqual(['/cultivation share r-pub on'])

    rerender({
      records: [record({ id: 'r-pub', status: 'adopted', methodSlug: 'rule-pub', publicTitle: true })],
      actions,
    })
    const btnOn = container.querySelector('[data-cultivation-share="r-pub"]') as HTMLButtonElement | null
    expect(btnOn?.getAttribute('aria-pressed')).toBe('true')
    expect(btnOn?.textContent).toBe(CULTIVATION_COPY.shareTitleOn)
    await click(btnOn!)
    expect(lines).toEqual(['/cultivation share r-pub on', '/cultivation share r-pub off'])
  })

  // 负例留证 2026-12-23：BUG-1012 —— 作用域 A 的 RPC 在切换至作用域 B 并再发起同 id 操作后晚到，
  // 若 finally 无条件 delete(key)，会把新作用域 B 的 inFlight 与 pendingIds 清掉放开双击。
  it('BUG-1012：旧作用域晚到 finally 不解除新作用域对同 id 的 pending/inFlight 锁', async () => {
    const resolvers: Array<(v: ActionOutcome) => void> = []
    const lines: string[] = []
    const actions: CultivationActions = {
      run: (line) => {
        lines.push(line)
        return new Promise<ActionOutcome>((resolve) => { resolvers.push(resolve) })
      },
    }
    const { container, rerender } = mount({
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      currentSessionId: 'scope-A',
      records: [record({ id: 'r-same' })],
      actions,
    })
    // 作用域 A 发起 adopt r-same（挂起）
    await click(button(container, CULTIVATION_COPY.adopt)!)
    expect(lines).toEqual(['/cultivation adopt r-same'])

    // 切换到作用域 B 并对同 id 发起 adopt r-same（挂起）
    rerender({
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      currentSessionId: 'scope-B',
      records: [record({ id: 'r-same' })],
      actions,
    })
    await click(button(container, CULTIVATION_COPY.adopt)!)
    expect(lines).toEqual(['/cultivation adopt r-same', '/cultivation adopt r-same'])

    // 作用域 A 的 RPC 晚到完成 —— 不得解除作用域 B 的双击锁
    await act(async () => {
      resolvers[0]!({ ok: true, text: 'stale-A' })
      await Promise.resolve()
      await Promise.resolve()
    })
    const btnInB = button(container, CULTIVATION_COPY.running) ?? button(container, CULTIVATION_COPY.adopt)
    expect(btnInB?.disabled).toBe(true)
    if (btnInB !== null) await click(btnInB)
    expect(lines, '作用域 B 仍在飞行中，重复点击不得再发命令').toHaveLength(2)

    // 作用域 B 自己完成后才解锁
    await act(async () => {
      resolvers[1]!({ ok: true, text: 'ok-B' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container.textContent).toContain('ok-B')
  })

  // 负例留证 2026-12-23：BUG-1070 —— useCultivationBoard 用可复用字符串 scopeKey，A→B→A 竞态下旧 RPC #1 误解 RPC #2 锁并覆写结果。
  it('BUG-1070：A→B→A 切换后旧 A RPC #1 晚到不得解除新 A RPC #2 锁或覆写 outcomes', async () => {
    const resolvers: Array<(v: ActionOutcome) => void> = []
    const lines: string[] = []
    const actions: CultivationActions = {
      run: (line) => {
        lines.push(line)
        return new Promise<ActionOutcome>((resolve) => { resolvers.push(resolve) })
      },
    }
    const { container, rerender } = mount({
      viewerRole: 'ceo',
      viewerLabel: 'CEO',
      currentSessionId: 'scope-A',
      records: [record({ id: 'r-aba' })],
      actions,
    })
    await click(button(container, CULTIVATION_COPY.adopt)!)
    rerender({ viewerRole: 'ceo', viewerLabel: 'CEO', currentSessionId: 'scope-B', records: [record({ id: 'r-aba' })], actions })
    rerender({ viewerRole: 'ceo', viewerLabel: 'CEO', currentSessionId: 'scope-A', records: [record({ id: 'r-aba' })], actions })
    await click(button(container, CULTIVATION_COPY.adopt)!)
    expect(lines).toHaveLength(2)

    await act(async () => {
      resolvers[0]!({ ok: true, text: 'stale-A1' })
      await Promise.resolve()
      await Promise.resolve()
    })
    const btnInA2 = button(container, CULTIVATION_COPY.running) ?? button(container, CULTIVATION_COPY.adopt)
    expect(btnInA2?.disabled).toBe(true)
    expect(container.textContent).not.toContain('stale-A1')

    await act(async () => {
      resolvers[1]!({ ok: true, text: 'fresh-A2' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container.textContent).toContain('fresh-A2')
  })
})

// 负例留证 2026-12-27：highlightId 只递给 Inbox；跨角色 suggestion 落在 Mine 里永远看不到「刚记下」，BUG-1229 用例红；Mine 也收 highlightId 后绿。BUG-1229
describe('B3-c · 跨角色 suggestion 提交后的「刚记下」高亮（BUG-1229）', () => {
  it('BUG-1229：提交给 CFO 后，Mine 里该行出现「刚记下」高亮', async () => {
    const lines: string[] = []
    const actions: CultivationActions = {
      run: async (line) => {
        lines.push(line)
        return {
          ok: true,
          text: '已提交培养记录 20261227-000001-abcd（建议 → CFO · 首席财务官，待其本人在 CFO · 首席财务官 会话里处理）。培养页可查收件箱。',
        }
      },
    }
    const { container, rerender } = mount({ actions })
    await startComposition(container)
    await type(textareas(container)[0]!, 'Q4 预算评审没列关键假设')
    const input = container.querySelector('input') as HTMLInputElement
    await type(input, '结论前列关键假设')
    await click(button(container, 'CFO')!)
    await click(button(container, CULTIVATION_COPY.submit)!)
    expect(lines[0]).toMatch(/^\/cultivation suggest cfo --work=/)

    const rec: CultivationRecord = {
      id: '20261227-000001-abcd', kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo', proposerKind: 'human',
      source: '（会话内提交）', expectation: '结论前列关键假设', title: '', body: '', status: 'open',
    }
    rerender({ records: [rec] })
    expect(container.textContent).toContain('给 CFO 的建议')
    expect(container.textContent).toContain(CULTIVATION_COPY.justSaved)
  })

  it('UX-16：已撤回方法收进折叠区、正文按 Markdown 渲染不露裸星号，且上下文重复「第 1 轮」自动去重', () => {
    const { container } = mount({
      records: [
        record({
          id: 'r-active-md',
          status: 'adopted',
          methodSlug: 'active-method',
          expectation: '先列假设再给结论',
          body: '请务必**先核底稿**再报价。',
        }),
        record({
          id: 'r-revoked',
          status: 'adopted',
          methodSlug: 'old-method',
          expectation: '已淘汰旧规则',
          revokedAt: '2026-12-20T00:00:00Z',
        }),
        record({
          id: 'r-dup-ctx',
          status: 'open',
          contexts: [{
            kind: 'session',
            ref: 's-dup',
            role: 'cfo',
            subtitle: 'CFO · 第 1 轮',
            turn: 1,
            title: '重复轮次片段',
            excerpt: '**重点**',
          }],
        }),
      ],
    })
    expect(container.textContent).toContain('先列假设再给结论')
    expect(container.querySelector('strong')?.textContent).toBeTruthy()
    expect(container.textContent).not.toContain('**先核底稿**')
    const revokedGroup = container.querySelector<HTMLDetailsElement>('[data-cultivation-revoked-group]')
    expect(revokedGroup).not.toBeNull()
    expect(revokedGroup!.open).toBe(false)
    expect(revokedGroup!.textContent).toContain('已淘汰旧规则')
    // Inbox context subtitle should not repeat 第 1 轮 twice
    const inboxText = container.querySelector('[aria-label="工作笔记素材列表"]')?.textContent ?? ''
    expect(inboxText).not.toContain('第 1 轮 · 第 1 轮')
    expect(inboxText).not.toContain('**重点**')
  })

  it('Wave 3 UI-27: revoke modal targets active record by id when duplicate methodSlug exists', async () => {
    const { actions, lines } = stubActions()
    const { container } = mount({
      actions,
      records: [
        record({
          id: 'r-old-revoked',
          status: 'adopted',
          methodSlug: 'dup-rule',
          expectation: 'Old revoked rule',
          revokedAt: '2026-12-01T00:00:00.000Z',
        }),
        record({
          id: 'r-active',
          status: 'adopted',
          methodSlug: 'dup-rule',
          expectation: 'Active re-adopted rule',
        }),
      ],
    })
    const revokeBtn = button(container, CULTIVATION_COPY.revoke)
    expect(revokeBtn).not.toBeUndefined()
    await click(revokeBtn!)
    const confirmBtn = button(document.body, CULTIVATION_COPY.revokeConfirm)
    expect(confirmBtn).not.toBeUndefined()
    await click(confirmBtn!)
    expect(lines).toEqual(['/cultivation revoke dup-rule'])
  })

  it('Wave 4 live-proof: CultivationMine renders paired markdown bold in title and body without raw asterisks', () => {
    const { container } = mount({
      records: [
        record({
          id: 'r-mine-bold',
          status: 'rejected',
          targetRole: 'ceo',
          proposerRole: 'ceo',
          proposerKind: 'human',
          title: '**做法（先方法论，后证据）**',
          body: '**补充依据**说明',
          reason: '暂缓',
        }),
      ],
    })
    const mine = container.querySelector('[aria-label="提案与处理回执"]')
    expect(mine).not.toBeNull()
    expect(mine?.textContent).not.toContain('**')
    const strongTexts = [...(mine?.querySelectorAll('strong') ?? [])].map(el => el.textContent)
    expect(strongTexts).toContain('做法（先方法论，后证据）')
    expect(strongTexts).toContain('补充依据')
  })
})
