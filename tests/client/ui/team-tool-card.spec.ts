/** 团队工具卡（S2 keyless：纯函数视图模型 + 与官方工具名的防漂移守卫）。 */
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { joinList, listSeparator } from '../../../packages/company-pack/src/client/contract/list-separator.ts'
import { cultivationListSeparator } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { TEAM_TOOL_KEYS, TeamToolCard, teamCardModel } from '../../../packages/company-pack/src/client/ui/TeamToolCard.tsx'
import { en, zh, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

type Block = Parameters<typeof teamCardModel>[1]

const running = (name: string, argsRaw: string): Block => ({
  callId: 'call-1', name, argsRaw, turn: 1, step: 1, time: 0, subCalls: [],
} as unknown as Block)

const settled = (name: string, argsRaw: string, text: string): Block => ({
  kind: 'tool-result',
  seq: 1,
  time: 0,
  callId: 'call-1',
  call: { name, argsRaw },
  callTime: 0,
  content: [{ type: 'text', text }],
  isError: false,
  subCalls: [],
} as unknown as Block)

const failed = (name: string, argsRaw: string, text: string): Block => ({
  ...settled(name, argsRaw, text),
  isError: true,
})

const makeDictT = (dict: Record<keyof typeof en, string>): CompanyT => (
  (key: keyof typeof en, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined
      ? template
      : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
  }
) as CompanyT
const tEn = makeDictT(en)
const tZh = makeDictT(zh)

describe('团队工具卡（S2 keyless：纯函数视图模型）', () => {
  it('spawn_teammate：抬头「派活 · <成员名>」，细节取 description', () => {
    const args = JSON.stringify({ name: 'vp-eng', description: '技术可行性', prompt: '完整任务正文' })
    const model = teamCardModel('spawn_teammate', running('spawn_teammate', args))
    expect(model.title).toBe('派活 · VP-Eng · 工程副总裁')
    expect(model.detail).toBe('技术可行性')
    expect(model.state).toBe('running')
    expect(model.output).toBeNull()
  })

  it('send_message：0.2.2 args.agent 优先、兼容历史 args.target，抬头「发消息 · → <目标>」，细节是消息正文', () => {
    const v022 = teamCardModel('send_message', running('send_message', JSON.stringify({ agent: 'coo', message: '请核承接' })))
    expect(v022.title).toBe('发消息 · → COO · 首席运营官')
    expect(v022.detail).toBe('请核承接')

    const legacy = teamCardModel('send_message', running('send_message', JSON.stringify({ target: 'coo', message: '历史回放' })))
    expect(legacy.title).toBe('发消息 · → COO · 首席运营官')
    expect(legacy.detail).toBe('历史回放')
  })

  it('team_task_create：抬头带任务标题，细节列依赖', () => {
    const args = JSON.stringify({ subject: '定价结论', description: '全文', blocked_by: ['task-1', 'task-2'] })
    const model = teamCardModel('team_task_create', running('team_task_create', args))
    expect(model.title).toBe('建任务 · 定价结论')
    expect(model.detail).toBe('依赖 task-1、task-2')
  })

  it('team_task_update：抬头带 task_id 与本地化 action，细节是改派目标', () => {
    const args = JSON.stringify({ task_id: 'task-3', expected_revision: 2, action: 'reassign', owner: 'coo' })
    const model = teamCardModel('team_task_update', running('team_task_update', args))
    expect(model.title).toBe('改任务 · task-3 改派')
    expect(model.detail).toBe('指派 COO · 首席运营官')
  })

  it('无参工具（list_agents / wait_agent）与流式空 task_id 均有干净可读抬头', () => {
    expect(teamCardModel('list_agents', running('list_agents', '{}')).title).toBe('看名册')
    expect(teamCardModel('wait_agent', running('wait_agent', '{}')).title).toBe('等成员收工')
    expect(teamCardModel('team_task_get', running('team_task_get', '{}')).title).toBe('读任务')
    expect(teamCardModel('team_task_update', running('team_task_update', '{}')).title).toBe('改任务')
  })

  it('截断的入参 JSON 不炸：抬头退回工具名、不抛', () => {
    const model = teamCardModel('send_message', running('send_message', '{"target":"co'))
    expect(model.title).toBe('发消息 · → 成员')
    expect(model.detail).toBeNull()
  })

  it('settled：状态 ok 且结果正文可读', () => {
    const model = teamCardModel('team_task_list', settled('team_task_list', '{}', 'task-1 待办 / task-2 进行中'))
    expect(model.state).toBe('ok')
    expect(model.output).toBe('task-1 待办 / task-2 进行中')
  })

  it('en：card title 走字典与本地化角色名，不显示中文抬头', () => {
    const html = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'spawn_teammate',
      block: running('spawn_teammate', JSON.stringify({ name: 'vp-sales', description: 'Market' })),
      t: tEn,
    } as Parameters<typeof TeamToolCard>[0]))
    expect(html).toContain('Spawn · VP-Sales')
    assertEnglishUiClean(html)
  })

  it('组件能静态渲染出抬头文案（不需要浏览器），并按 W1 区分聚焦卡与 24px 轮询轻行', () => {
    const focusHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'spawn_teammate',
      block: running('spawn_teammate', JSON.stringify({ name: 'vp-sales', description: '市场与定价' })),
      inspect: () => {},
    } as Parameters<typeof TeamToolCard>[0]))
    expect(focusHtml).toContain('派活 · VP-Sales · 销售副总裁')
    expect(focusHtml).toContain('市场与定价')
    expect(focusHtml).toContain('查看轨迹')
    expect(focusHtml).toContain('data-tool="spawn_teammate"')
    expect(focusHtml).toContain('data-team-tier="focus"')

    const quietHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'wait_agent',
      block: running('wait_agent', '{}'),
    } as Parameters<typeof TeamToolCard>[0]))
    expect(quietHtml).toContain('等成员收工')
    expect(quietHtml).toContain('data-tool="wait_agent"')
    expect(quietHtml).toContain('data-team-tier="quiet"')
  })

  it('W1：静默轻行与聚焦卡覆盖全工具模型、错误态、折叠预览与可展开提示', () => {
    expect(teamCardModel('interrupt_agent', running('interrupt_agent', JSON.stringify({ name: 'coo' }))).title).toContain('COO')
    expect(teamCardModel('interrupt_agent', running('interrupt_agent', '{}')).title).toBeTruthy()
    expect(teamCardModel('team_task_get', running('team_task_get', JSON.stringify({ task_id: 't1' }))).title).toContain('t1')
    expect(teamCardModel('team_task_update', running('team_task_update', JSON.stringify({ task_id: 't2' }))).title).toContain('t2')
    expect(teamCardModel('unknown_tool', running('unknown_tool', '{}')).title).toBe('unknown_tool')

    const errorBlock = { ...settled('wait_agent', '{}', 'timed out'), isError: true } as unknown as Block
    const quietErrHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'wait_agent',
      block: errorBlock,
      inspect: () => {},
    } as Parameters<typeof TeamToolCard>[0]))
    expect(quietErrHtml).toContain('data-state="error"')

    const longDesc = '这是一段超过六十个字符的详细委派任务描述，确保默认处于可展开状态并验证静默与聚焦卡完整状态渲染。额外补充文字以确保长度明确超过六十个字符。'
    const focusHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'spawn_teammate',
      block: settled('spawn_teammate', JSON.stringify({ name: 'vp-eng', description: longDesc }), 'spawned ok'),
      inspect: () => {},
    } as Parameters<typeof TeamToolCard>[0]))
    expect(focusHtml).toContain('data-state="ok"')
    expect(focusHtml).toContain('data-delegation-capsule="compact"')
    expect(focusHtml).toContain('展开')
    expect(focusHtml).toContain(`${longDesc.slice(0, 60)}…`)
  })
})

describe('TEAM_TOOL_KEYS 与 vendor 工具注册名同源（防漂移）', () => {
  it('每个活跃 key 都在 tool-agent-team 或 tool-subagent-control 的注册表里逐字出现（spawn_teammate 保留作旧日志只读兼容）', () => {
    const teamSource = readFileSync(
      join(ROOT, 'vendor', 'dsh', 'packages', 'team', 'tool-agent-team', 'src', 'index.ts'),
      'utf8',
    )
    const controlSource = [
      readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'subagent', 'tool-subagent-control', 'src', 'index.ts'), 'utf8'),
      readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'subagent', 'tool-subagent-control', 'src', 'list-agents.ts'), 'utf8'),
      readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'subagent', 'tool-subagent-control', 'src', 'wait-agent.ts'), 'utf8'),
    ].join('\n')
    const combined = `${teamSource}\n${controlSource}`
    for (const key of TEAM_TOOL_KEYS) {
      if (key === 'spawn_teammate') continue // 0.2.2 退役，保留渲染旧会话历史日志
      expect(combined.includes(`name: '${key}'`), `vendor 里没有工具 ${key}（keyed key 拼错不会报错、只是永不渲染）`).toBe(true)
    }
  })
})

// 负例留证 2026-11-23：去掉 team_task_create 的 detailToken ⇒ en 用例红（依赖行渲染中文「依赖 t1、t2」）。BUG-333
// 依赖清单的分隔符随语言（BUG-329）：令牌参数只带 id 数组，渲染处按语言拼「、」/", "。
// 负例留证 2026-11-26：把分隔符预拼进令牌参数后本用例 failure（中文顿号进 en 模板）。BUG-329
describe('团队工具卡 · 依赖分隔符（BUG-329）', () => {
  it('team_task_create 带 blocked_by ⇒ 模型给出 blockIds 与 taskDeps 令牌（不预拼分隔符）', () => {
    const model = teamCardModel('team_task_create', { argsRaw: JSON.stringify({ subject: '任务', blocked_by: ['t1', 't2'] }) } as never)
    expect(model.blockIds).toEqual(['t1', 't2'])
    // BUG-333：有依赖就必须给 detailToken，渲染处才会按语言取模板与分隔符。
    expect(model.detailToken).toEqual({ key: 'teamCard.taskDeps', ids: ['t1', 't2'] })
    // 令牌参数里只有原始 id（分隔符在渲染处按语言取），所以不会出现中文顿号。
    expect(JSON.stringify(model.detailToken?.params ?? {})).not.toContain('、')
  })

  it('BUG-333：en 组件渲染依赖行用 ", "，零汉字/顿号', () => {
    const html = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'team_task_create',
      block: running('team_task_create', JSON.stringify({ subject: 'Design API', blocked_by: ['t1', 't2'] })),
      t: tEn,
    } as Parameters<typeof TeamToolCard>[0]))
    expect(html).toContain('Depends on t1, t2')
    assertEnglishUiClean(html)
  })

  it('无 blocked_by ⇒ blockIds 为空（渲染处走空数组兜底）', () => {
    const model = teamCardModel('team_task_create', { argsRaw: JSON.stringify({ subject: '任务' }) } as never)
    expect(model.blockIds).toEqual([])
  })

  it('listSeparator / joinList / cultivationListSeparator 随语言切换（BUG-329）', async () => {
    const { zh } = await import('../../../packages/company-pack/src/client/locales.ts')
    expect(listSeparator(((key: keyof typeof zh) => zh[key]) as never)).toBe('、')
    expect(listSeparator(tEn)).toBe(', ')
    expect(joinList(['a', '', 'b'], '、')).toBe('a、b')
    expect(joinList(['a', 'b'], ', ')).toBe('a, b')
    expect(joinList([], '、')).toBe('')
    expect(cultivationListSeparator('en')).toBe(', ')
    expect(cultivationListSeparator('zh')).toBe('、')
  })

  // 负例留证 2026-12-04：BUG-515 —— interrupt_agent 误读 args.name 而非 schema 的 args.target；
  // team_task_update 的 TASK_ACTION_KEYS 漏 release/edit/set_dependencies 退回英文原词 ⇒ 本用例红；修复后绿。BUG-515
  it('BUG-515：interrupt_agent 优先读 0.2.2 args.agent 并兼容 target；team_task_update 本地化 release/edit/set_dependencies 与 edit 摘要', () => {
    const v022Interrupt = teamCardModel('interrupt_agent', running('interrupt_agent', JSON.stringify({ agent: 'vp-eng' })))
    expect(v022Interrupt.title).toContain('VP-Eng')

    const interruptModel = teamCardModel('interrupt_agent', running('interrupt_agent', JSON.stringify({ target: 'vp-eng' })))
    expect(interruptModel.title).toContain('VP-Eng')

    for (const action of ['release', 'edit', 'set_dependencies'] as const) {
      const m = teamCardModel('team_task_update', running('team_task_update', JSON.stringify({
        task_id: 't9',
        action,
        ...(action === 'edit' ? { subject: '补充验收清单' } : {}),
      })))
      expect(m.title).not.toContain(action)
      if (action === 'edit') expect(m.detail).toContain('补充验收清单')
    }
  })

  // 负例留证 2026-12-07：BUG-617 —— TeamToolCard 跨 standard 会话强译 lead→CEO、把 wait_agent timedOut 标成已完成、展开吐裸 JSON ⇒ 本用例红；
  // 按会话门控 + 状态与结构化摘要修复后绿。BUG-617
  it('BUG-617：非公司会话不译 lead→CEO，wait_agent 超时显示等待超时，且结构化工具结果格式化摘要', () => {
    const stdSendModel = teamCardModel(
      'send_message',
      running('send_message', JSON.stringify({ agent: 'lead', message: 'check status' })),
      tEn,
      false,
    )
    expect(stdSendModel.title).toContain('lead')
    expect(stdSendModel.title).not.toContain('CEO')

    const companySendModel = teamCardModel(
      'send_message',
      running('send_message', JSON.stringify({ agent: 'lead', message: 'check status' })),
      tEn,
      true,
    )
    expect(companySendModel.title).toContain('CEO')

    const stdTaskUpdate = teamCardModel(
      'team_task_update',
      running('team_task_update', JSON.stringify({ task_id: 't-1', action: 'reassign', owner: 'lead' })),
      tEn,
      false,
    )
    expect(stdTaskUpdate.detail).toContain('lead')
    expect(stdTaskUpdate.detail).not.toContain('CEO')

    const timedOutWait = teamCardModel('wait_agent', settled('wait_agent', '{}', JSON.stringify({ timedOut: true })))
    expect(timedOutWait.state).toBe('timed_out')

    const waitHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'wait_agent',
      block: settled('wait_agent', '{}', JSON.stringify({ timedOut: true })),
      t: tEn,
    } as Parameters<typeof TeamToolCard>[0]))
    expect(waitHtml).toContain('data-state="timed_out"')
    expect(waitHtml).toContain('Timed out')
    expect(waitHtml).not.toContain('Completed')
    expect(waitHtml).not.toContain('"timedOut":true')

    const noProgModel = teamCardModel(
      'wait_agent',
      settled('wait_agent', '{}', JSON.stringify({ timedOut: false, noProgress: { message: 'idle on mutex' } })),
    )
    expect(noProgModel.output).toContain('idle on mutex')
    expect(noProgModel.output).not.toContain('"noProgress"')

    const taskListStd = teamCardModel(
      'team_task_list',
      settled('team_task_list', '{}', JSON.stringify({
        tasks: [{ id: 'task-1', subject: 'Review pricing memo', status: 'in_progress', owner: 'lead' }],
      })),
      tEn,
      false,
    )
    expect(taskListStd.output ?? '').toContain('Review pricing memo')
    expect(taskListStd.output ?? '').toContain('lead')
    expect(taskListStd.output ?? '').not.toContain('CEO')
    expect(taskListStd.output ?? '').not.toContain('{"tasks":[')

    const agentListStd = teamCardModel(
      'list_agents',
      settled('list_agents', '{}', JSON.stringify([{ agent: 'lead', status: 'running', title: 'Coordinate' }])),
      tEn,
      false,
    )
    expect(agentListStd.output ?? '').toContain('Coordinate')
    expect(agentListStd.output ?? '').not.toContain('CEO')
    expect(agentListStd.output ?? '').not.toContain('[{')
  })

  it('覆盖 wait/task/list_agents/send_message/spawn_teammate/interrupt_agent/default 全结构化结果分支与错误态样式', () => {
    const cases: Array<readonly [string, ReturnType<typeof settled>, string, string | null]> = [
      ['wait_agent', running('wait_agent', '{}'), 'running', null],
      ['wait_agent', failed('wait_agent', '{}', 'err'), 'error', 'err'],
      ['wait_agent', settled('wait_agent', '{}', JSON.stringify({ timedOut: false })), 'ok', zh['teamCard.waitEnded']],
      ['wait_agent', settled('wait_agent', '{}', JSON.stringify({ other: 1 })), 'ok', '{"other":1}'],
      ['team_task_list', settled('team_task_list', '{}', JSON.stringify({ tasks: [] })), 'ok', zh['teamCard.emptyTasks']],
      ['team_task_list', settled('team_task_list', '{}', JSON.stringify({ tasks: ['bad'] })), 'ok', '{"tasks":["bad"]}'],
      ['team_task_list', settled('team_task_list', '{}', JSON.stringify({ nope: true })), 'ok', '{"nope":true}'],
      ['team_task_create', settled('team_task_create', '{}', JSON.stringify({ subject: 'Draft', description: 'Details' })), 'ok', 'Draft - Details'],
      ['team_task_get', settled('team_task_get', '{}', JSON.stringify({ invalid: true })), 'ok', '{"invalid":true}'],
      ['list_agents', settled('list_agents', '{}', JSON.stringify([])), 'ok', zh['teamCard.emptyAgents']],
      ['list_agents', settled('list_agents', '{}', JSON.stringify([42, {}, { id: 'raw-id' }, { name: 'cfo', status: 'idle' }])), 'ok', 'raw-id\n[idle] CFO · 首席财务官'],
      ['list_agents', settled('list_agents', '{}', JSON.stringify({ notArray: true })), 'ok', '{"notArray":true}'],
      ['send_message', settled('send_message', '{}', JSON.stringify({ status: 'queued' })), 'ok', zh['teamCard.messageQueued']],
      ['send_message', settled('send_message', '{}', JSON.stringify({ status: 'accepted' })), 'ok', zh['teamCard.messageAccepted']],
      ['send_message', settled('send_message', '{}', JSON.stringify({ status: 'other' })), 'ok', '{"status":"other"}'],
      ['send_message', settled('send_message', '{}', JSON.stringify({ nope: 1 })), 'ok', '{"nope":1}'],
      ['spawn_teammate', settled('spawn_teammate', '{}', JSON.stringify({ member: { name: 'coo', status: 'ready' } })), 'ok', '[ready] COO · 首席运营官'],
      ['spawn_teammate', settled('spawn_teammate', '{}', JSON.stringify({ member: {} })), 'ok', '{"member":{}}'],
      ['interrupt_agent', settled('interrupt_agent', '{}', JSON.stringify({ previousStatus: 'running' })), 'ok', '叫停前状态：running'],
      ['interrupt_agent', settled('interrupt_agent', '{}', JSON.stringify({ nope: 1 })), 'ok', '{"nope":1}'],
      ['custom_team_tool', settled('custom_team_tool', '{}', '{"a":1}'), 'ok', '{"a":1}'],
    ]
    for (const [tool, block, expectedState, expectedOutput] of cases) {
      const m = teamCardModel(tool, block, tZh, true)
      expect(m.state, `${tool} state`).toBe(expectedState)
      expect(m.output, `${tool} output`).toBe(expectedOutput)
    }

    const stoppedHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'wait_agent',
      block: running('wait_agent', '{}'),
      t: tZh,
      inspect: () => {},
      isCompanySession: () => true,
    } as Parameters<typeof TeamToolCard>[0]))
    expect(stoppedHtml).toContain('data-tool="wait_agent"')

    const errHtml = renderToStaticMarkup(createElement(TeamToolCard, {
      toolName: 'team_task_create',
      block: failed('team_task_create', JSON.stringify({ subject: 'S', blocked_by: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11'] }), 'failed create'),
      t: tZh,
      isCompanySession: () => false,
    } as Parameters<typeof TeamToolCard>[0]))
    expect(errHtml).toContain('data-state="error"')
  })

  // 负例留证 2026-12-23：BUG-1050 —— localizedTaskAction 等 5 处 UI 查表未用 Object.hasOwn，
  // 传入 constructor/toString/__proto__ 时命中原型函数并传入 t() 崩溃。
  it('BUG-1050：action 为 constructor/toString/__proto__ 时不把原型函数传入 t()', () => {
    const strictT = ((key: string, params?: Record<string, string | number>) => {
      if (typeof key !== 'string') throw new TypeError(`non-string i18n key: ${String(key)}`)
      const tpl = key
      return params === undefined ? tpl : `${tpl}:${JSON.stringify(params)}`
    }) as typeof tZh
    for (const protoKey of ['constructor', 'toString', '__proto__']) {
      const model = teamCardModel(
        'team_task_update',
        running('team_task_update', JSON.stringify({ task_id: 't-proto', action: protoKey })),
        strictT,
        true,
      )
      expect(model.title).toContain(protoKey)
    }
  })
})
