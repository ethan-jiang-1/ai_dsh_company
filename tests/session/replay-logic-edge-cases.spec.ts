import { describe, expect, it } from 'vitest'
import { judgeReplaySessions, normalizeReplayTimeContext, tasksFromSessionLog } from '../../checks/lib/replay-logic.ts'

// 覆盖率补测：presence 判据的「期望多会话 / 双空」分支、posture 事件缺 data、
// 以及 user/message 内容不是单文本块时不得被误当任务。
describe('replay-logic · 判据边界输入', () => {
  it('presence 模式对「期望比实际多」的会话逐个报缺，并保留排序后的期望行', () => {
    const actual = [[{ type: 'team/member', data: { id: 'member-1' } }]]
    const expected = [
      [{ type: 'team/member', data: { id: 'member-1' } }],
      [{ type: 'team/task', data: { id: 'task-2' } }],
      [{ type: 'team/task', data: { id: 'task-3' } }],
    ]
    const differences = judgeReplaySessions(actual, expected, 'presence')
    expect(differences).toEqual([
      {
        sessionIndex: 1,
        differingIndex: 0,
        expectedRows: ['{"type":"team/task","data":{"id":"task-2"}}'],
        actualRows: [],
      },
      {
        sessionIndex: 2,
        differingIndex: 0,
        expectedRows: ['{"type":"team/task","data":{"id":"task-3"}}'],
        actualRows: [],
      },
    ])
  })

  it('presence 模式的双空输入仍然报一条 difference（不得静默通过）', () => {
    expect(judgeReplaySessions([], [], 'presence')).toEqual([
      { sessionIndex: 0, differingIndex: 0, expectedRows: [], actualRows: [] },
    ])
    expect(judgeReplaySessions([], [], 'full')).toEqual([
      { sessionIndex: 0, rowIndex: 0, expected: undefined, actual: undefined },
    ])
  })

  it('posture 事件缺 data 时补空对象且保持 type/source 形状', () => {
    expect(normalizeReplayTimeContext('{"type":"permission/preset"}')).toBe('{"type":"permission/preset","data":{}}')
    expect(normalizeReplayTimeContext('{"type":"approval/policy","data":null}')).toBe('{"type":"approval/policy","data":{}}')
    expect(normalizeReplayTimeContext('{"type":"sandbox/mode","data":{"source":"user","mode":"x"}}'))
      .toBe('{"type":"sandbox/mode","data":{"source":"user","mode":"{{posture}}"}}')
  })

  it('tasksFromSessionLog 跳过内容不是单文本块的 user 消息', () => {
    const log = [
      '{"type":"user/message","data":{"source":{"kind":"user"},"content":[{"type":"text","text":"a"},{"type":"text","text":"b"}]}}',
      '{"type":"user/message","data":{"source":{"kind":"user"},"content":[{"type":"image","url":"x"}]}}',
      '{"type":"user/message","data":{"source":{"kind":"user"},"content":[{"type":"text","text":"唯一任务"}]}}',
    ].join('\n')
    expect(tasksFromSessionLog(log)).toEqual(['唯一任务'])
  })
})
