// 负例留证 2026-11-13：null 基座只看 task 事件 ⇒ member-only 事件返回 null（BUG-118）；消费 member 即绿。
// 负例留证 2026-11-13：去掉 members/tasks 的 `?? []` ⇒ partial view 抛 reading map（BUG-145）；兜底即绿。
// 负例留证 2026-11-18：diffActivity({}, {members:[],tasks:[]}) 不兜底即抛（BUG-229）；补 ?? [] 后绿。
// 负例留证 2026-11-18：投影 completed 无 revision + 旧 pending 事件即覆盖（BUG-230）；保留投影后绿。
// 负例留证 2026-11-18：投影 in_progress 无 revision + 旧 pending 事件即回退（BUG-240）；状态序保护后绿。
// 负例留证 2026-11-18：未知 phase 事件板 inactive vs live unknown（BUG-241）；共用映射后绿。
// 负例留证 2026-11-18：message.content 缺失抛 content is not iterable（BUG-242）；firstText 兜底后绿。
// 负例留证 2026-11-18：未知 status（paused）被当后退静默丢弃（BUG-257）；保留 + revisionGap 后绿。
// 负例留证 2026-11-18：deleted 投影被任何事件永久忽略（BUG-258）；显式事件重建 + revisionGap 后绿。
/** 在场板读模型（R5b，Q5–Q8 定案的 keyless 完成定义——提案验收判据 1/4）。 */
// 负例留证 2026-11-13：把 teamWithEventTasks 改成直接返回 view ⇒「事件流补任务板」用例红（BUG-103）；还原即绿。
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { readFileSync } from 'node:fs'
import { roleLabel } from '../../../packages/company-pack/src/lib/presence/presence-status.ts'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  PRESET_DISPLAY_NAMES,
  activityFromEvents,
  diffActivity,
  displayNameFor,
  isFailureTerminal,
  memberNames,
  presenceFromEvents,
  presenceStatusFromPhase,
  synthesizeTeamViewFromCatalog,
  teamWithEventTasks,
  rowsFromTeamView,
  statusLabelFor,
  type TeamEventLike,
  type TeamViewLike,
} from '../../../packages/company-pack/src/lib/presence/presence.ts'

/**
 * 只测纯函数（毫秒级）。真浏览器 / 真模型的端到端（槽在场、5s 转「执行中」、行点击进成员
 * 空间）是认证档：`client-load-smoke` / `ui-scene-smoke` / 排练场小动议（guides/dev-loop §9.1）。
 */

const LEAD = 'session-lead-0001'
const TEAM = 'session-lead-0001'

/** r2-motion 实测事件形状的最小镜像（`snapshots/replay/r2-motion/sessions/lead.jsonl`）。 */
function memberEvent(id: string, name: string, phase: 'provisioning' | 'active', time: number): TeamEventLike {
  return {
    type: 'team/member',
    time,
    data: {
      version: 2,
      teamId: TEAM,
      member: { id, name, description: `${name} 的任务`, provider: 'spawn', context: 'fresh', phase },
    },
  }
}

function taskEvent(
  id: string,
  revision: number,
  subject: string,
  status: 'pending' | 'in_progress' | 'completed' | 'deleted',
  ownerId: string | undefined,
  time: number,
): TeamEventLike {
  return {
    type: 'team/task',
    time,
    data: {
      version: 2,
      teamId: TEAM,
      task: { id, revision, subject, description: '任务全文', status, blockedBy: [], writeScopes: [], ...(ownerId === undefined ? {} : { ownerId }) },
    },
  }
}

function messageEvent(senderId: string, senderName: string, targetId: string, text: string, time: number): TeamEventLike {
  return {
    type: 'team/message/queued',
    time,
    data: {
      version: 2,
      teamId: TEAM,
      message: { id: `msg-${time}`, senderId, senderName, targetId, content: [{ type: 'text', text }] },
    },
  }
}

const VP_SALES = 'f753efb5-0000-0000-0000-000000000001'
const VP_ENG = '71a770f0-0000-0000-0000-000000000002'
const COO = '86257b46-0000-0000-0000-000000000003'
const CFO = '171c064b-0000-0000-0000-000000000004'

/** r2 五人动议的骨架事件流：4 分身上线 → 任务建/领/完 → 一条回报消息 → 合稿任务进行中。 */
const R2_LIKE_EVENTS: readonly TeamEventLike[] = [
  memberEvent(VP_SALES, 'vp-sales', 'provisioning', 1_000),
  memberEvent(VP_SALES, 'vp-sales', 'active', 1_050),
  memberEvent(VP_ENG, 'vp-eng', 'provisioning', 1_100),
  memberEvent(VP_ENG, 'vp-eng', 'active', 1_150),
  memberEvent(COO, 'coo', 'provisioning', 1_200),
  memberEvent(COO, 'coo', 'active', 1_250),
  memberEvent(CFO, 'cfo', 'provisioning', 1_300),
  memberEvent(CFO, 'cfo', 'active', 1_350),
  taskEvent('task-1', 1, 'VP-Sales：市场与定价结论（9 家客户 / 可复制交付包）', 'pending', undefined, 2_000),
  taskEvent('task-1', 2, 'VP-Sales：市场与定价结论（9 家客户 / 可复制交付包）', 'in_progress', VP_SALES, 2_100),
  taskEvent('task-1', 3, 'VP-Sales：市场与定价结论（9 家客户 / 可复制交付包）', 'completed', VP_SALES, 2_200),
  taskEvent('task-2', 1, 'VP-Eng：技术可行性结论（可复制交付包）', 'pending', undefined, 2_300),
  taskEvent('task-2', 2, 'VP-Eng：技术可行性结论（可复制交付包）', 'in_progress', VP_ENG, 2_400),
  taskEvent('task-2', 3, 'VP-Eng：技术可行性结论（可复制交付包）', 'completed', VP_ENG, 2_500),
  taskEvent('task-7', 1, 'VP-Eng：合稿引用校对（防数字漂移）', 'pending', undefined, 3_000),
  taskEvent('task-7', 2, 'VP-Eng：合稿引用校对（防数字漂移）', 'in_progress', VP_ENG, 3_100),
  messageEvent(VP_SALES, 'vp-sales', LEAD, '回执 · task-1：结论一句话——有条件做，市场侧放行。', 2_250),
]

// 负例留证 2026-11-27：presenceFromEvents 对 member.name=lead 仍传 'teammate' 给 displayNameFor ⇒ 动态流露出 'lead 上线'（BUG-390）；还原后绿。BUG-390
describe('presenceFromEvents（回放 / 离线路径，验收判据 4：非空在场板）', () => {
  const board = presenceFromEvents(R2_LIKE_EVENTS)

  it('折出 lead + 4 分身共五行，主键 = team roster（D-a）', () => {
    expect(board.rows).toHaveLength(5)
    expect(board.rows[0]!.role).toBe('lead')
    expect(board.rows[0]!.displayName).toBe('CEO')
    expect(board.rows.slice(1).map(row => row.displayName)).toEqual([
      'VP-Sales', 'VP-Eng', 'COO', 'CFO',
    ])
  })

  it('纯事件（无进程、无 sessionQuery）下成员显示「未上线」而不是行消失（D-b）', () => {
    for (const row of board.rows.slice(1)) {
      expect(row.status).toBe('inactive')
      expect(row.statusLabel).toBe('未上线')
    }
  })

  it('当前任务 = 本人 in_progress 任务的 subject（D-a 第三列）', () => {
    const byName = new Map(board.rows.map(row => [row.name, row]))
    expect(byName.get('vp-eng')!.currentTasks).toEqual(['VP-Eng：合稿引用校对（防数字漂移）'])
    expect(byName.get('vp-sales')!.currentTasks).toBeNull()
    expect(byName.get('cfo')!.currentTasks).toBeNull()
  })

  it('动态流含成员上线 / 任务生命周期 / 消息投递（sender → target + 首行预览）', () => {
    const texts = board.activity.map(entry => entry.text)
    expect(texts.some(text => text.includes('VP-Sales') && text.includes('上线'))).toBe(true)
    expect(texts.some(text => text.includes('新任务 task-1'))).toBe(true)
    expect(texts.some(text => text.includes('认领 task-1'))).toBe(true)
    expect(texts.some(text => text.includes('完成 task-1'))).toBe(true)
    const message = texts.find(text => text.includes('→'))
    expect(message).toContain('VP-Sales → CEO')
    expect(message).toContain('回执 · task-1')
  })

  it('lead 成员上线事件映射为 CEO 而非裸 lead（BUG-390）', () => {
    const board = presenceFromEvents([
      memberEvent(LEAD, 'lead', 'active', 1_500),
      memberEvent('team-lead-id', 'custom-lead', 'active', 1_600),
      taskEvent('t-lead-1', 1, 'Lead owns this', 'pending', 'm-lead', 1_700),
      taskEvent('t-lead-1', 2, 'Lead owns this', 'in_progress', 'm-lead', 1_800),
    ], new Map([['m-lead', 'lead']]))
    expect(board.activity[0]?.text).toContain(`${PRESET_DISPLAY_NAMES.ceo} 上线`)
    expect(board.activity[0]?.text).not.toContain('lead')
    expect(board.activity[0]?.token).toEqual({
      key: 'presence.activity.memberOnline',
      params: { name: PRESET_DISPLAY_NAMES.ceo },
    })
    expect(board.activity[1]?.text).toContain('custom-lead 上线')
    expect(board.activity.at(-1)?.text).toContain(`${PRESET_DISPLAY_NAMES.ceo} 认领 t-lead-1`)
  })
})

describe('rowsFromTeamView（live 路径：Lead 的 agentTeam 投影 → 行）', () => {
  // 0.1.7 起成员只有持久生命周期 `phase`（provisioning/active/failed）；live 忙闲不在投影里。
  const view: TeamViewLike = {
    members: [
      { id: LEAD, name: 'lead', role: 'lead', phase: 'active' },
      { id: VP_ENG, name: 'vp-eng', role: 'teammate', phase: 'active' },
      { id: COO, name: 'coo', role: 'teammate', phase: 'provisioning' },
    ],
    tasks: [
      { id: 'task-2', revision: 2, subject: 'VP-Eng：技术可行性结论', status: 'in_progress', blockedBy: [], ownerName: 'vp-eng', ready: true },
      { id: 'task-3', revision: 3, subject: 'COO：交付承接结论', status: 'completed', blockedBy: [], ownerName: 'coo', ready: true },
    ],
  }

  it('lead 行显示 CEO 显示名；phase 按 D-c 中文映射（active → 待命）', () => {
    const rows = rowsFromTeamView(view)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ displayName: 'CEO', statusLabel: '待命', currentTasks: null })
    const eng = rows.find(row => row.name === 'vp-eng')
    expect(eng).toMatchObject({ displayName: 'VP-Eng', statusLabel: '待命' })
    expect(eng!.currentTasks).toEqual(['VP-Eng：技术可行性结论'])
    expect(rows.find(row => row.name === 'coo')).toMatchObject({ statusLabel: '启动中', currentTasks: null })
  })

  it('按 ownerName 关联当前任务（TeamTaskView 无 ownerId，只有 ownerName）', () => {
    const rows = rowsFromTeamView(view)
    expect(rows.every(row => row.currentTasks === null || row.name === 'vp-eng')).toBe(true)
  })
})

describe('缺失 / 未知不崩（验收判据 1 的后半句）', () => {
  it('未知 status 值 → 「未知」，不抛', () => {
    expect(statusLabelFor('warping')).toBe('未知')
    const rows = rowsFromTeamView({ members: [{ id: 'x', name: 'coo', role: 'teammate', phase: 'warping' }], tasks: [] })
    expect(rows[0]).toMatchObject({ status: 'unknown', statusLabel: '未知' })
  })

  it('未命中 preset 名册的成员名原样显示（任意组队名不崩）', () => {
    const rows = rowsFromTeamView({ members: [{ id: 'x', name: 'contractor-a', role: 'teammate', phase: 'active' }], tasks: [] })
    expect(rows[0]!.displayName).toBe('contractor-a')
  })

  it('空事件流 → 空板（不凭空造 lead 行）；空消息内容 → 「（空）」', () => {
    expect(presenceFromEvents([])).toEqual({ teamId: null, rows: [], activity: [] })
    const board = presenceFromEvents([messageEvent(VP_SALES, 'vp-sales', LEAD, '', 9_999)])
    expect(board.activity.at(-1)!.text).toContain('（空）')
  })

  it('未知 ownerId 的任务不抛、不串行', () => {
    const board = presenceFromEvents([
      memberEvent(VP_SALES, 'vp-sales', 'active', 1),
      taskEvent('task-9', 2, '幽灵任务', 'in_progress', 'ghost-session-id', 2),
    ])
    expect(board.rows.map(row => row.currentTasks)).toEqual([null, null])
  })
})

describe('teamWithEventTasks（事件补投影）', () => {
  it('投影缺 revision 时旧事件不覆盖 completed（BUG-230）', () => {
    const base = {
      members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'active' }],
      tasks: [{ id: 't1', subject: 'done task', status: 'completed' }],
    } as TeamViewLike
    const merged = teamWithEventTasks(base, [taskEvent('t1', 1, 'done task', 'pending', undefined, 1)])
    expect(merged?.tasks?.[0]?.status).toBe('completed')
    const pendingBase = {
      members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'active' }],
      tasks: [{ id: 't2', subject: 'open task', status: 'pending' }],
    } as TeamViewLike
    const advanced = teamWithEventTasks(pendingBase, [taskEvent('t2', 1, 'open task', 'completed', undefined, 2)])
    expect(advanced?.tasks?.[0]?.status).toBe('completed')
    const deletedBase = {
      members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'active' }],
      tasks: [{ id: 't3', subject: 'gone task', status: 'deleted' }],
    } as TeamViewLike
    const recreated = teamWithEventTasks(deletedBase, [taskEvent('t3', 1, 'gone task', 'completed', undefined, 3)])
    expect(recreated?.tasks?.[0]?.status).toBe('completed')
    expect(recreated?.tasks?.[0]?.revisionGap).toBe(true)
    const runningBase = {
      members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'active' }],
      tasks: [{ id: 't4', subject: 'running task', status: 'in_progress' }],
    } as TeamViewLike
    const stillRunning = teamWithEventTasks(runningBase, [taskEvent('t4', 1, 'running task', 'pending', undefined, 4)])
    expect(stillRunning?.tasks?.[0]?.status).toBe('in_progress')
  })
})

describe('teamWithEventTasks 未知 status / deleted 重建（BUG-257/258）', () => {
  it('未知 status 不静默丢弃，标 revisionGap（BUG-257）', () => {
    const base = { members: [], tasks: [{ id: 't1', subject: 'x', status: 'pending' }] } as TeamViewLike
    const event = { type: 'team/task', time: 1, data: { teamId: TEAM, task: { id: 't1', revision: 1, subject: 'x', status: 'paused' } } } as unknown as TeamEventLike
    const merged = teamWithEventTasks(base, [event])
    expect(merged?.tasks?.[0]?.status).toBe('paused')
    expect(merged?.tasks?.[0]?.revisionGap).toBe(true)
  })

  it('deleted 投影可被显式事件重建，标 revisionGap（BUG-258）', () => {
    const base = { members: [], tasks: [{ id: 't1', subject: 'x', status: 'deleted' }] } as TeamViewLike
    const merged = teamWithEventTasks(base, [taskEvent('t1', 2, 'x', 'pending', undefined, 2)])
    expect(merged?.tasks?.[0]?.status).toBe('pending')
    expect(merged?.tasks?.[0]?.revisionGap).toBe(true)
    const known = teamWithEventTasks({ members: [], tasks: [{ id: 't2', subject: 'x', status: 'pending' }] }, [taskEvent('t2', 1, 'x', 'in_progress', undefined, 1)])
    expect(known?.tasks?.[0]?.revisionGap).toBeUndefined()
    const stillDeleted = teamWithEventTasks({ members: [], tasks: [{ id: 't3', subject: 'x', status: 'deleted' }] }, [taskEvent('t3', 1, 'x', 'deleted', undefined, 1)])
    expect(stillDeleted?.tasks?.[0]?.status).toBe('deleted')
  })
})

describe('teamWithEventTasks 缺 revision 状态序（BUG-240）', () => {
  it('in_progress 不被旧 pending 打回（BUG-240）', () => {
    const base = { members: [], tasks: [{ id: 't1', subject: 'running', status: 'in_progress' }] } as TeamViewLike
    const merged = teamWithEventTasks(base, [taskEvent('t1', 1, 'running', 'pending', undefined, 1)])
    expect(merged?.tasks?.[0]?.status).toBe('in_progress')
  })
})

describe('presenceFromEvents 部分 wire（BUG-241/242）', () => {
  it('未知 phase 与 live 读模型同义落 unknown（BUG-241）', () => {
    const events = [{
      type: 'team/member', time: 1,
      data: { teamId: 'lead', member: { id: 'm1', name: 'vp-eng', phase: 'warping' } },
    }] as unknown as TeamEventLike[]
    const board = presenceFromEvents(events)
    expect(board.rows.find(row => row.id === 'm1')?.status).toBe('unknown')
    expect(board.activity[0]?.token?.key).toBe('presence.activity.memberUnknown')
    const live = rowsFromTeamView({ members: [{ id: 'm1', name: 'vp-eng', role: 'teammate', phase: 'warping' }], tasks: [] })
    expect(live[0]?.status).toBe('unknown')
  })

  it('failed 成员与 deleted/未知任务事件仍折算（BUG-241 边界）', () => {
    const failed = (id: string, error?: string) => ({
      type: 'team/member', time: 1,
      data: { teamId: TEAM, member: { id, name: id, phase: 'failed', ...(error === undefined ? {} : { error }) } },
    })
    const events = [
      failed('m1'),
      failed('m2', 'boom'),
      taskEvent('t1', 1, 'x', 'pending', undefined, 1),
      taskEvent('t1', 2, 'x', 'deleted', undefined, 2),
      taskEvent('t2', 1, 'y', 'pending', undefined, 3),
      { type: 'team/task', time: 4, data: { teamId: TEAM, task: { id: 't2', revision: 2, subject: 'y', status: 'paused' } } },
    ]
    const board = presenceFromEvents(events)
    expect(board.activity.some(entry => entry.text.includes('故障'))).toBe(true)
    expect(board.activity.some(entry => entry.text.includes('已删除'))).toBe(true)
    expect(board.activity.some(entry => entry.text.includes('状态未知'))).toBe(true)
    expect(activityFromEvents(events).length).toBe(board.activity.length)
  })

  it('缺 content / 字符串 content 的 message 不抛，落（空）（BUG-242）', () => {
    const base = { type: 'team/message/queued', time: 1, data: { teamId: 'lead', message: { id: 'm', senderId: 'a', senderName: 'A', targetId: 'b' } } }
    expect(() => presenceFromEvents([base])).not.toThrow()
    expect(presenceFromEvents([base]).activity[0]?.text).toContain('（空）')
    const stringContent = { ...base, data: { ...base.data, message: { ...base.data.message, content: 'text' } } }
    expect(presenceFromEvents([stringContent]).activity[0]?.text).toContain('（空）')
  })
})

describe('diffActivity（live 动态流 = 快照差分）', () => {
  // 0.1.7：成员只有持久生命周期 phase（live 忙闲来自 Session 状态，不在这条读模型里）。
  const member = (id: string, name: string, role: 'lead' | 'teammate', phase: string) => ({ id, name, role, phase })
  const task = (id: string, subject: string, status: string, ownerName?: string) =>
    ({ id, subject, status, ...(ownerName === undefined ? {} : { ownerName }) })

  it('首次同步不产动态（板即状态）', () => {
    expect(diffActivity(undefined, { members: [member('l', 'lead', 'lead', 'active')], tasks: [] }, 1)).toEqual([])
  })
  it('部分视图（空对象 / 缺 tasks）不抛，按空板降级（BUG-229）', () => {
    expect(diffActivity({} as TeamViewLike, { members: [], tasks: [] }, 0)).toEqual([])
    expect(diffActivity({ members: [], tasks: [] }, {} as TeamViewLike, 0)).toEqual([])
  })

  it('成员出现 → 上线；phase 迁移 → 转启动中 / 转待命 / 故障', () => {
    // 0.1.7：差分按持久生命周期 phase（active → 「待命」；live 忙闲不在投影里）。
    const t0 = { members: [member('s1', 'vp-eng', 'teammate', 'active')], tasks: [] }
    const t1 = { members: [member('s1', 'vp-eng', 'teammate', 'provisioning'), member('s2', 'coo', 'teammate', 'active')], tasks: [] }
    const texts = diffActivity(t0, t1, 5).map(entry => entry.text)
    expect(texts).toContain('VP-Eng 转启动中')
    expect(texts).toContain('COO 上线')
    const t2 = { members: [member('s1', 'vp-eng', 'teammate', 'failed')], tasks: [] }
    expect(diffActivity(t1, t2, 9).map(entry => entry.text)).toEqual(['VP-Eng 故障'])
    expect(diffActivity(t1, t2, 9)[0]?.token?.key).toBe('presence.activity.memberFailed')
  })

  it('任务：新任务 / 认领 / 完成；仅 revision 变化不产动态', () => {
    const t0: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'pending')] }
    const t1: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'in_progress', 'vp-sales')] }
    const t2: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论（修订）', 'in_progress', 'vp-sales')] }
    const t3: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论（修订）', 'completed', 'vp-sales')] }
    expect(diffActivity(t0, t1, 1).map(entry => entry.text)).toEqual(['VP-Sales 认领 task-1'])
    expect(diffActivity(t1, t2, 2)).toEqual([])
    expect(diffActivity(t2, t3, 3).map(entry => entry.text)).toEqual(['VP-Sales 完成 task-1'])
    const fresh: TeamViewLike = { members: [], tasks: [task('task-2', '承接结论', 'pending')] }
    expect(diffActivity({ members: [], tasks: [] }, fresh, 4).map(entry => entry.text)).toEqual(['新任务 task-2：承接结论'])
  })
})

describe('显示名映射与 preset 声明同源（防漂移）', () => {
  it('PRESET_DISPLAY_NAMES 与 presets/*/agent.cordis.yml 行内 config.name 逐字一致', () => {
    const packRoot = join(ROOT, 'packages', 'company-pack')
    for (const [id, expected] of Object.entries(PRESET_DISPLAY_NAMES)) {
      // 0.1.7 起显示名内联进预设声明行（原 preset.yml 已并入）：config.name 缩进 8 空格。
      const text = readFileSync(join(packRoot, 'presets', id, 'agent.cordis.yml'), 'utf8')
      const match = /^ {8}name:\s*(.+)$/m.exec(text)
      expect(match, `${id} 预设行缺 config.name`).not.toBeNull()
      expect(match![1]!.trim(), `${id} 的显示名与 PRESET_DISPLAY_NAMES 漂移`).toBe(expected)
    }
  })
})

/**
 * live 流（`session/follow`）的名册补充表：快照只带最新一页，成员 provisioning 事件可能在页外，
 * 动态里的**目标** id 就解析不出名字（发送方有 `senderName` 兜底，所以只有目标会裸 id）。
 * 这是 2026-09-23 真页面截图抓到的缺陷的回归测试。
 */
describe('presenceFromEvents · nameById 名册补充表', () => {
  it('名册外的目标 id：无补充表时裸 id，有补充表时显示成员名', () => {
    const events = [messageEvent('session-sender', 'vp-eng', 'session-target', '对齐一下', 5)]
    expect(presenceFromEvents(events).activity[0]?.text).toContain('session-target')
    const names = new Map([['session-target', 'coo']])
    expect(presenceFromEvents(events, names).activity[0]?.text).toContain('COO')
  })

  it('memberNames 从 agentTeam 投影建 id → 成员名表', () => {
    const view: TeamViewLike = {
      members: [
        { id: 's-lead', name: 'lead', role: 'lead', phase: 'active' },
        { id: 's-eng', name: 'vp-eng', role: 'teammate', phase: 'active' },
      ],
      tasks: [],
    }
    const names = memberNames(view)
    expect(names.get('s-eng')).toBe('vp-eng')
    expect(names.get('s-lead')).toBe('lead')
  })
})

describe('第六角色 CMO 的显示名映射（防漂移）', () => {
  it('displayNameFor / roleLabel 认识 cmo', () => {
    expect(displayNameFor('cmo', 'teammate')).toBe('CMO')
    expect(roleLabel('cmo')).toBe('CMO')
  })

  it('in_progress → pending：退回待办（不是已删除）；→ deleted 才删除', () => {
    const task = (id: string, subject: string, status: string, ownerName?: string) =>
      ({ id, subject, status, ...(ownerName === undefined ? {} : { ownerName }) })
    const t1: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'in_progress', 'vp-sales')] }
    const tPending: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'pending')] }
    const tDeleted: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'deleted')] }
    const reopened = diffActivity(t1, tPending, 1)
    expect(reopened.map(entry => entry.text)).toEqual(['task-1 退回待办'])
    expect(reopened[0]?.token?.key).toBe('presence.activity.taskReopened')
    expect(diffActivity(tPending, tDeleted, 2).map(entry => entry.text)).toEqual(['task-1 已删除'])
  })

  it('未知状态显式说「状态未知」，不落删除兜底', () => {
    const task = (id: string, subject: string, status: string) => ({ id, subject, status })
    const t1: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'in_progress')] }
    const weird: TeamViewLike = { members: [], tasks: [task('task-1', '定价结论', 'paused')] }
    expect(diffActivity(t1, weird, 1).map(entry => entry.text)).toEqual(['task-1 状态未知（paused）'])
  })

  it('事件路径：pending 回退同口径；首次 deleted 不报新任务', () => {
    const board = presenceFromEvents([
      taskEvent('task-1', 1, '定价结论', 'in_progress', undefined, 1),
      taskEvent('task-1', 2, '定价结论', 'pending', undefined, 2),
    ])
    expect(board.activity.map(entry => entry.text)).toEqual(['新任务 task-1：定价结论', 'task-1 退回待办'])
    const deletedOnly = presenceFromEvents([taskEvent('task-2', 1, '幽灵', 'deleted', undefined, 3)])
    expect(deletedOnly.activity).toEqual([])
  })

  it('事件流补任务板：投影 tasks 为空时，team/task 事件仍进板（BUG-103）', () => {
    const view: TeamViewLike = {
      members: [
        { id: LEAD, name: 'lead', role: 'lead', phase: 'active' },
        { id: VP_SALES, name: 'vp-sales', role: 'teammate', phase: 'active' },
      ],
      tasks: [],
    }
    const merged = teamWithEventTasks(view, [
      taskEvent('task-1', 1, '写 PRD', 'pending', undefined, 1),
      taskEvent('task-1', 2, '写 PRD', 'in_progress', VP_SALES, 2),
      taskEvent('task-2', 1, '复核 PRD', 'pending', undefined, 3),
      taskEvent('task-2', 2, '复核 PRD', 'deleted', undefined, 4),
    ])
    expect(merged?.tasks).toMatchObject([
      { id: 'task-1', subject: '写 PRD', status: 'in_progress', ownerName: 'vp-sales', revision: 2 },
    ])
  })

  it('merge 顺序与基座：旧 revision 不回滚、null 视图建板、取消认领清 owner', () => {
    const members = [{ id: LEAD, name: 'lead', role: 'lead' as const, phase: 'active' }]
    const newer: TeamViewLike = { members, tasks: [{ id: 't1', revision: 5, subject: 'new', status: 'completed', ownerName: 'lead' }] }
    const stale = teamWithEventTasks(newer, [taskEvent('t1', 1, 'old', 'pending', undefined, 1)])
    expect(stale?.tasks[0]).toMatchObject({ revision: 5, subject: 'new', status: 'completed', ownerName: 'lead' })

    const fromNull = teamWithEventTasks(null, [taskEvent('t2', 1, 'A', 'pending', undefined, 2)])
    expect(fromNull?.tasks).toMatchObject([{ id: 't2', subject: 'A', status: 'pending' }])

    const assigned: TeamViewLike = { members, tasks: [{ id: 't3', revision: 1, subject: 'x', status: 'in_progress', ownerName: 'lead' }] }
    const unassigned = teamWithEventTasks(assigned, [taskEvent('t3', 2, 'x', 'in_progress', undefined, 3)])
    expect(unassigned?.tasks[0]?.ownerName).toBeUndefined()
  })

  it('投影缺席时 member 事件也建最小视图；空事件仍 null（BUG-118）', () => {
    const merged = teamWithEventTasks(null, [memberEvent(VP_SALES, 'vp-sales', 'active', 1)])
    expect(merged?.members).toMatchObject([{ id: VP_SALES, name: 'vp-sales', role: 'teammate', phase: 'active' }])
    expect(merged?.tasks).toEqual([])
    expect(teamWithEventTasks(null, [])).toBeNull()
  })

  it('partial view（缺 members/tasks）不崩，按空数组归一（BUG-145）', () => {
    expect(() => teamWithEventTasks({ tasks: [] }, [])).not.toThrow()
    expect(teamWithEventTasks({} as never, [])?.members).toEqual([])
    expect(teamWithEventTasks({ members: [] } as never, [])?.tasks).toEqual([])
  })
})

// 负例留证 2026-11-24：diffActivity 任务 owner 硬编码 'teammate' ⇒ CEO 显示成裸 lead，本组红。BUG-372
// 负例留证 2026-11-24：回放 lead 行手拼 inactive/null ⇒ 与 live 投影不一致，本组红。BUG-376
describe('live/replay 的 CEO 身份与任务（BUG-372/376）', () => {
  const member = (id: string, name: string, role: 'lead' | 'teammate', phase: string): NonNullable<TeamViewLike['members']>[number] => ({ id, name, role, phase })

  it('diffActivity：lead 拥有的任务显示 CEO（token owner 也是 CEO）', () => {
    const before: TeamViewLike = { members: [member('team-1', 'lead', 'lead', 'active')], tasks: [{ id: 'task-1', revision: 1, subject: 's', status: 'pending' }] }
    const after: TeamViewLike = { members: [member('team-1', 'lead', 'lead', 'active')], tasks: [{ id: 'task-1', revision: 2, subject: 's', status: 'in_progress', ownerName: 'lead' }] }
    const [entry] = diffActivity(before, after, 1)
    expect(entry?.text).toBe('CEO 认领 task-1')
    expect(entry?.token).toEqual({ key: 'presence.activity.taskClaimed', params: { owner: 'CEO', id: 'task-1' } })
  })

  it('presenceFromEvents：lead 行的 status/currentTasks 与 live 投影一致（BUG-376）', () => {
    const events = [
      { type: 'team/member', time: 1, seq: 1, data: { teamId: 'team-1', member: { id: 'm-vp', name: 'vp-eng', phase: 'active' } } },
      { type: 'team/task', time: 2, seq: 2, data: { teamId: 'team-1', task: { id: 'task-1', revision: 1, subject: 'CEO work', status: 'in_progress', ownerId: 'team-1' } } },
    ]
    const replay = presenceFromEvents(events).rows.find(row => row.role === 'lead')
    const live = rowsFromTeamView({
      members: [member('team-1', 'lead', 'lead', 'active')],
      tasks: [{ id: 'task-1', revision: 1, subject: 'CEO work', status: 'in_progress', ownerName: 'lead' }],
    }).find(row => row.role === 'lead')
    expect(replay?.currentTasks).toEqual(['CEO work'])
    expect(live?.currentTasks).toEqual(['CEO work'])
    expect(replay?.status).toBe(live?.status)
  })

  // 负例留证 2026-12-04：① 若 teamWithEventTasks 只按 team/member 建 nameById ⇒ teamId 为 ownerId 时丢失 ownerName=lead；
  // ② 若对未知新 ownerId 无条件保留 previous?.ownerName ⇒ 转派后残留旧认领人，BUG-463 红；两处修正后皆绿。BUG-463
  it('BUG-463：teamWithEventTasks 补齐 teamId->lead 且重派到未知 ownerId 时清除旧 ownerName', () => {
    const view = teamWithEventTasks(null, [
      {
        type: 'team/member',
        time: 1,
        data: { teamId: 'team-root', member: { id: 'm-a', name: 'backend-eng', role: 'teammate', phase: 'active' } },
      },
      {
        type: 'team/task',
        time: 2,
        data: { teamId: 'team-root', task: { id: 't-lead', revision: 1, subject: 'CEO统筹', status: 'in_progress', ownerId: 'team-root' } },
      },
      {
        type: 'team/task',
        time: 3,
        data: { teamId: 'team-root', task: { id: 't-reassign', revision: 1, subject: '模块开发', status: 'in_progress', ownerId: 'm-a' } },
      },
      {
        type: 'team/task',
        time: 4,
        data: { teamId: 'team-root', task: { id: 't-reassign', revision: 2, subject: '模块开发', status: 'in_progress', ownerId: 'm-new-unknown' } },
      },
    ])
    expect(view?.tasks.find(t => t.id === 't-lead')?.ownerName).toBe('lead')
    expect(view?.tasks.find(t => t.id === 't-reassign')?.ownerName).toBeUndefined()
  })

  it('DSH 0.2.2：synthesizeTeamViewFromCatalog 排除 external/one-shot，且 running/agent-1 在 diffActivity 与 memberNames 零泄漏', () => {
    expect(presenceStatusFromPhase('running')).toBe('running')

    // external-only 目录且无 team 投影时不得伪造仅含 Lead 的假团队。
    expect(synthesizeTeamViewFromCatalog({
      leadId: 'lead-1',
      team: null,
      catalog: [
        { id: 'ext-1', name: 'ext-worker', mode: 'external', label: 'External' },
        { id: 'oneshot-1', name: 'researcher', mode: 'one-shot', label: 'One-shot' },
      ],
    })).toBeNull()

    const synthesized = synthesizeTeamViewFromCatalog({
      leadId: 'lead-1',
      team: { enabled: true, tasks: [] },
      catalog: [
        { id: 'kid-cfo', name: 'agent-1', mode: 'continuable', label: 'CFO' },
        { id: 'ext-1', name: 'ext-worker', mode: 'external', label: 'External' },
        { id: 'oneshot-1', name: 'researcher', mode: 'one-shot', label: 'One-shot' },
      ],
      byId: {
        'lead-1': { running: false, projectionValues: { agentPreset: 'ceo' } },
        'kid-cfo': { running: true, projectionValues: { agentPreset: 'cfo' } },
      },
    })
    expect(synthesized?.members?.map(m => m.id)).toEqual(['lead-1', 'kid-cfo'])
    expect(memberNames(synthesized!).get('kid-cfo')).toBe('cfo')

    const entries = diffActivity(
      {
        members: [{ id: 'kid-cfo', name: 'agent-1', role: 'teammate', phase: 'active', preset: 'cfo' }],
        tasks: [{ id: 'task-1', subject: '测毛利', status: 'pending', revision: 1 }],
      },
      {
        members: [{ id: 'kid-cfo', name: 'agent-1', role: 'teammate', phase: 'running', preset: 'cfo' }],
        tasks: [{ id: 'task-1', subject: '测毛利', status: 'in_progress', ownerId: 'kid-cfo', ownerName: 'agent-1', revision: 2 }],
      },
      1000,
    )
    expect(entries.map(e => e.text)).toEqual(['CFO 转执行中', 'CFO 认领 task-1'])
    expect(entries[0]?.token).toEqual({ key: 'presence.activity.memberRunning', params: { name: 'CFO' } })
  })

  // 负例留证 2026-12-07：BUG-623 —— synthesizeTeamViewFromCatalog 让子会话继承的 agentPreset:'ceo' 抢先覆盖 catalog name/label 且忽略 live
  // projectionsBySession ⇒ 成员与任务错标成 CEO 首席执行官红；修复后绿。BUG-623
  it('BUG-623：synthesizeTeamViewFromCatalog 优先 catalog 角色名/标签（不被继承 ceo 盖掉）且合并实时 projectionsBySession', () => {
    const team = synthesizeTeamViewFromCatalog({
      leadId: 'lead-ceo',
      team: { enabled: true, tasks: [] },
      catalog: [
        { id: 'kid-eng', name: 'vp-eng-q3', mode: 'continuable', label: '架构评审' },
        { id: 'kid-agent1', name: 'agent-1', mode: 'continuable', label: 'VP-Eng: review' },
        { id: 'kid-live', name: 'agent-2', mode: 'continuable', label: 'CFO: margin' },
      ],
      byId: {
        'lead-ceo': { running: false, projectionValues: { agentPreset: 'ceo' } },
        'kid-eng': { running: true, projectionValues: { agentPreset: 'ceo' } },
        'kid-agent1': { running: false, projectionValues: { agentPreset: 'ceo' } },
        'kid-live': { running: false, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {
        'kid-live': { values: { agentPreset: 'cfo' } },
      },
    })
    const eng = team?.members?.find(m => m.id === 'kid-eng')
    const agent1 = team?.members?.find(m => m.id === 'kid-agent1')
    const liveKid = team?.members?.find(m => m.id === 'kid-live')
    expect(eng?.preset).toBe('vp-eng')
    expect(agent1?.preset).toBe('vp-eng')
    expect(liveKid?.preset).toBe('cfo')
    expect(rowsFromTeamView(team!).filter(r => r.role === 'teammate' && r.displayName === 'CEO')).toEqual([])
  })
})

// 负例留证 2026-12-23：BUG-1034 & BUG-1036 —— normalizeSeatRoleId 返回原型函数；STATUS_ORDER 原型查找致 NaN 绕过回退保护。
describe('BUG-1034/1036：原型键隔离（session-events / presence）', () => {
  it('BUG-1034：normalizeSeatRoleId 对原型键返回 undefined', async () => {
    const { normalizeSeatRoleId } = await import('../../../packages/company-pack/src/lib/presence/session-events.ts')
    for (const key of ['constructor', 'toString', 'valueOf', '__proto__']) {
      expect(normalizeSeatRoleId(key), key).toBeUndefined()
    }
  })

  it('BUG-1036：teamWithEventTasks 遇到 status=toString 时标 revisionGap 而非正常推进', () => {
    const merged = teamWithEventTasks(
      { members: [], tasks: [{ id: 't1', status: 'completed', subject: 'x' }] },
      [{ type: 'team/task', time: 1, data: { task: { id: 't1', status: 'toString', subject: 'x' } } }],
    )
    expect(merged?.tasks?.[0]?.revisionGap).toBe(true)
  })

  it('覆盖 session-events 全部辅助解析分支（retry/teammate/workflow/settled/alias/compactLabel）', async () => {
    const se = await import('../../../packages/company-pack/src/lib/presence/session-events.ts')
    expect(se.toolResultCallId({ message: { source: { kind: 'x', callId: 'src-1' } } })).toBe('src-1')
    expect(se.toolResultCallId({ message: { content: [] } })).toBe('')
    expect(se.isPendingQuestionResult({ error: { code: 'TOOL_OUTCOME_UNKNOWN' } })).toBe(true)
    expect(se.isPendingQuestionResult({ message: { content: [{ type: 'text', text: '[1,2]' }] } })).toBe(false)
    expect(se.questionReplyCallId({ source: { kind: 'user-question-reply', callId: 'q-1' } })).toBe('q-1')
    expect(se.questionReplyCallId({ source: { kind: 'user' } })).toBe('')
    expect(se.subagentActivationChildId({ message: { content: [{ type: 'text', text: 'started subagent child-a' }] } })).toBe('child-a')
    expect(se.subagentActivationChildId({ message: { content: [{ type: 'text', text: JSON.stringify({ kind: 'activation', name: 'kid-n' }) }] } })).toBe('kid-n')
    expect(se.subagentActivationChildId({ message: { content: [{ type: 'text', text: JSON.stringify({ kind: 'activation', subagentId: 'kid-id' }) }] } })).toBe('kid-id')
    expect(se.subagentActivationChildId({ message: { content: [{ type: 'text', text: JSON.stringify({ kind: 'other' }) }] } })).toBe('')
    expect(se.subagentRetryAttempts({ message: { content: [{ type: 'text', text: JSON.stringify({ childIds: ['c1'], attempts: 2 }) }] } })).toBe(2)
    expect(se.subagentRetryAttempts({ message: { content: [{ type: 'text', text: JSON.stringify({ childIds: ['c1'], attempts: 'x' }) }] } })).toBeNull()
    expect(se.subagentRetryAttempts({ message: { content: [{ type: 'text', text: '{}' }] } })).toBeNull()
    expect(se.subagentRetryFailed({ message: { content: [{ type: 'text', text: JSON.stringify({ childIds: ['c1'], exhausted: true }) }] } })).toBe(true)
    expect(se.subagentRetryFailed({ message: { content: [{ type: 'text', text: JSON.stringify({ childIds: ['c1'], stopReason: 'error' }) }] } })).toBe(true)
    expect(se.subagentRetryFailed({ message: { content: [{ type: 'text', text: JSON.stringify({ childIds: ['c1'], stopReason: 'completed' }) }] } })).toBe(false)
    expect(se.teammateActivationMemberId({ message: { content: [{ type: 'text', text: JSON.stringify({ member: { id: 'm-id' } }) }] } })).toBe('m-id')
    expect(se.teammateActivationMemberId({ message: { content: [{ type: 'text', text: JSON.stringify({ member: { target: 'm-tgt' } }) }] } })).toBe('m-tgt')
    expect(se.teammateActivationMemberId({ message: { content: [{ type: 'text', text: JSON.stringify({ member: [] }) }] } })).toBe('')
    expect(se.isBackgroundWorkflowCall({ arguments: JSON.stringify({ run_in_background: true }) })).toBe(true)
    expect(se.isBackgroundWorkflowCall({ arguments: '{bad' })).toBe(false)
    expect(se.isBackgroundWorkflowCall({ arguments: { run_in_background: true } })).toBe(true)
    expect(se.isBackgroundWorkflowCall({ arguments: 42 })).toBe(false)
    expect(se.backgroundWorkflowResult({ message: { content: [{ type: 'text', text: JSON.stringify({ kind: 'background', runId: 'r-1' }) }] } })).toEqual({ background: true, runId: 'r-1' })
    expect(se.backgroundWorkflowResult({ message: { content: [{ type: 'text', text: JSON.stringify({ kind: 'background' }) }] } })).toEqual({ background: true })
    expect(se.backgroundWorkflowResult({ message: { content: [{ type: 'text', text: 'workflow started in the background as job j1' }] } })).toEqual({ background: true })
    expect(se.backgroundWorkflowResult({ message: { content: [{ type: 'text', text: 'ok' }] } })).toBeNull()
    expect(se.subagentSettledIsFailure({ source: { kind: 'subagent-settled', stopReason: 'aborted' } })).toBe(true)
    expect(se.subagentSettledIsFailure({ source: { kind: 'subagent-settled', stopReason: 'interrupted' } })).toBe(true)
    expect(se.subagentSettledIsFailure({ source: { kind: 'subagent-settled', stopReason: 'lost' } })).toBe(true)
    expect(se.subagentSettledIsFailure({ message: { source: { kind: 'subagent-settled', outcome: 'failed' } } })).toBe(true)
    expect(se.subagentSettledChildId({ message: { source: { kind: 'subagent-settled', senderSessionId: 'kid-msg' } } })).toBe('kid-msg')
    expect(se.subagentSettledChildId({ source: { kind: 'other' } })).toBe('')
    expect(se.subagentSettledIsFailure({ source: { kind: 'subagent-settled', summary: 'Task timed out waiting' } })).toBe(true)
    expect(se.subagentSettledIsFailure({ source: { kind: 'other' } })).toBe(false)
    expect(se.normalizeSeatRoleId('team/vp-eng:review')).toBe('vp-eng')
    expect(se.normalizeSeatRoleId('  ')).toBeUndefined()
    expect(se.compactSeatLabel('  ')).toBeUndefined()
    expect(se.compactSeatLabel('x'.repeat(80), 10)?.endsWith('…')).toBe(true)
    expect(se.extractDelegationCallMeta('spawn_teammate', { arguments: JSON.stringify({ name: 'cfo', description: 'audit' }) })).toMatchObject({ roleId: 'cfo', label: 'audit', mode: 'continuable' })
    expect(se.extractDelegationCallMeta('subagent', { arguments: '{bad' })).toEqual({ mode: 'unknown' })
    expect(se.extractDelegationCallMeta('subagent', { arguments: { preset: 'coo', title: 'ops' } })).toMatchObject({ roleId: 'coo', label: 'ops', mode: 'unknown' })
    expect(se.extractDelegationCallMeta('subagent', { arguments: '[]' })).toEqual({ mode: 'unknown' })
    expect(se.subagentSettledChildId({ source: { kind: 'subagent-settled' } })).toBe('')
    expect(se.compactSeatLabel(123)).toBeUndefined()
    expect(se.normalizeSeatRoleId(123)).toBeUndefined()
    expect(se.isBackgroundWorkflowCall({ arguments: JSON.stringify({ run_in_background: false }) })).toBe(false)
    expect(se.teammateActivationMemberId({ message: { content: [{ type: 'text', text: '{}' }] } })).toBe('')
  })

  it('W1A：synthesizeTeamViewFromCatalog 与 isFailureTerminal 统一识别 interrupted 与 max-tokens 为失败态', () => {
    for (const term of ['error', 'failed', 'interrupted', 'aborted', 'lost', 'max-tokens', 'refusal']) {
      expect(isFailureTerminal(term), `expected failure terminal: ${term}`).toBe(true)
    }
    expect(isFailureTerminal('completed')).toBe(false)
    expect(isFailureTerminal(undefined)).toBe(false)

    const team = synthesizeTeamViewFromCatalog({
      leadId: 'lead-1',
      team: { enabled: true, tasks: [] },
      catalog: [
        { id: 'kid-int', name: 'cfo', mode: 'continuable' },
        { id: 'kid-max', name: 'cmo', mode: 'continuable' },
        { id: 'kid-ok', name: 'coo', mode: 'continuable' },
      ],
      byId: {
        'kid-int': { running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'interrupted' } } },
        'kid-max': { running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'max-tokens' } } },
        'kid-ok': { running: false, projectionValues: { companyDelegationTerminal: { lastTurnEnd: 'completed' } } },
      },
    })
    expect(team?.members?.find(m => m.id === 'kid-int')?.phase).toBe('failed')
    expect(team?.members?.find(m => m.id === 'kid-max')?.phase).toBe('failed')
    expect(team?.members?.find(m => m.id === 'kid-ok')?.phase).toBe('active')
  })
})
