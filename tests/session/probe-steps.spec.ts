import { describe, expect, it } from 'vitest'
import { SLASH_COMMAND_CHECKLIST_STEPS, parseProbeSteps, stepLabel } from '../../probes/lib/probe-steps.ts'

describe('probe-steps：--steps 的受控动作集', () => {
  it('解析 clickText / waitText / expectText / typeText 与 timeoutMs', () => {
    const steps = parseProbeSteps(JSON.stringify([
      { clickText: '成品' },
      { waitText: '成品目录', timeoutMs: 3000 },
      { typeText: ['[data-composer-input]', '你好'] },
      { expectText: '你好' },
    ]))
    expect(steps).toHaveLength(4)
    const [s0, , s2] = steps
    expect(s0).toEqual({ action: 'clickText', value: '成品' })
    expect(steps[1]).toEqual({ action: 'waitText', value: '成品目录', timeoutMs: 3000 })
    expect(s2).toEqual({ action: 'typeText', value: ['[data-composer-input]', '你好'] })
    if (s0 === undefined || s2 === undefined) throw new Error('expected parsed steps')
    expect(stepLabel(s0)).toBe('clickText 成品')
    expect(stepLabel(s2)).toBe('typeText [data-composer-input]')
  })

  it('拒绝非数组、空数组、非对象元素与多动作键', () => {
    expect(() => parseProbeSteps('{}')).toThrow(/顶层必须是数组/)
    expect(() => parseProbeSteps('[]')).toThrow(/至少一步/)
    expect(() => parseProbeSteps('[null]')).toThrow(/必须是对象/)
    expect(() => parseProbeSteps('[[]]')).toThrow(/必须是对象/)
    expect(() => parseProbeSteps(JSON.stringify([{ clickText: 'a', waitText: 'b' }]))).toThrow(/恰好一个动作键/)
  })

  it('clickSelector 走选择器（图标按钮只有 aria-label，没有可读文本）', () => {
    const steps = parseProbeSteps(JSON.stringify([{ clickSelector: '[aria-label="搜索会话"]' }]))
    expect(steps[0]).toEqual({ action: 'clickSelector', value: '[aria-label="搜索会话"]' })
    expect(() => parseProbeSteps(JSON.stringify([{ clickSelector: '  ' }]))).toThrow(/非空选择器/)
  })

  it('pressKey 只接受受控键，且能进入步骤序列（Enter 提交 = 发消息/跑命令的真实入口）', () => {
    const steps = parseProbeSteps(JSON.stringify([{ typeText: ['[data-composer-input]', '/company-settings'] }, { pressKey: 'Enter' }]))
    const [, s1] = steps
    expect(s1).toEqual({ action: 'pressKey', value: 'Enter' })
    if (s1 === undefined) throw new Error('expected parsed pressKey step')
    expect(stepLabel(s1)).toBe('pressKey Enter')
    expect(() => parseProbeSteps(JSON.stringify([{ pressKey: 'F5' }]))).toThrow(/Enter\/Tab\/Escape/)
    expect(() => parseProbeSteps(JSON.stringify([{ pressKey: '' }]))).toThrow()
  })

  it('拒绝未知动作、空文本、非法 typeText 与 timeoutMs', () => {
    expect(() => parseProbeSteps(JSON.stringify([{ click: 'a' }]))).toThrow(/未知动作/)
    expect(() => parseProbeSteps(JSON.stringify([{ clickText: '  ' }]))).toThrow(/非空字符串/)
    expect(() => parseProbeSteps(JSON.stringify([{ typeText: ['x'] }]))).toThrow(/\[选择器, 文本\]/)
    expect(() => parseProbeSteps(JSON.stringify([{ typeText: [123, 'x'] }]))).toThrow(/\[选择器, 文本\]/)
    expect(() => parseProbeSteps(JSON.stringify([{ typeText: ['  ', 'x'] }]))).toThrow(/不能为空/)
    expect(() => parseProbeSteps(JSON.stringify([{ waitText: 'x', timeoutMs: 0 }]))).toThrow(/正整数/)
    expect(parseProbeSteps(JSON.stringify([{ typeText: ['[data-composer-input]', 'hi'], timeoutMs: 2500 }]))[0]).toEqual({
      action: 'typeText',
      value: ['[data-composer-input]', 'hi'],
      timeoutMs: 2500,
    })
  })

  it('坏 JSON 给出可读错误，而不是栈', () => {
    expect(() => parseProbeSteps('{')).toThrow(/JSON 解析失败/)
  })

  it('高频斜杠命令固定走查单覆盖 4 条生产核心命令（/company-diagnostics 切 dev-only）、先开活跃会话且 waitText 绝不自回显输入命令', () => {
    const parsed = parseProbeSteps(JSON.stringify(SLASH_COMMAND_CHECKLIST_STEPS))
    expect(parsed.length).toBe(SLASH_COMMAND_CHECKLIST_STEPS.length)
    // 必须先点进活跃会话（斜杠命令在无活跃会话时被 BUG-290 拦截）
    expect(parsed[0]).toEqual({ action: 'clickText', value: 'REQ-001' })
    const typed = parsed
      .filter(step => step.action === 'typeText')
      .map(step => (step.value)[1])
    for (const cmd of ['/delivery', '/prd', '/req', '/company-settings']) {
      expect(typed, `固定走查单必须覆盖 ${cmd}`).toContain(cmd)
    }
    expect(typed, '生产斜杠走查单不再包含 dev-only 的 /company-diagnostics').not.toContain('/company-diagnostics')
    // 防真空自回显假绿：每条命令配对的 waitText 特征串绝不能是刚键入命令的子串
    let lastCommand = ''
    let waitCount = 0
    for (const step of parsed) {
      if (step.action === 'typeText') {
        lastCommand = (step.value)[1]
      } else if (step.action === 'waitText') {
        waitCount += 1
        expect(lastCommand, `waitText "${step.value}" 必须紧跟命令输入`).not.toBe('')
        expect(lastCommand.includes(step.value), `waitText "${step.value}" 不得命中输入命令 "${lastCommand}"（防自回显假绿）`).toBe(false)
      }
    }
    expect(waitCount).toBe(4)
  })
})
