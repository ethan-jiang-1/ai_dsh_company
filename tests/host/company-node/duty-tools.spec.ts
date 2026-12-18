/**
 * Duty pre-execute allowlist (S1): consult-only tools.
 * 证明：只放行 read/glob/grep/skill/ask_user_question；其他工具被拒并提供可读原因。
 * 不证明：真实 DSH pre-execute 接线（真实双节点场景另证）。
 */
import { describe, expect, it } from 'vitest'
import {
  DUTY_ASK_TIMEOUT_MAX_SECONDS,
  dutyAskTimeoutDenial,
  dutyToolDenialReason,
} from '../../../packages/company-pack/src/host/company-node/duty-tools.ts'

describe('Scenario: 值班 consult-only 工具白名单', () => {
  it('Given 允许工具，When 判，Then 放行', () => {
    for (const tool of ['read', 'glob', 'grep', 'skill', 'ask_user_question']) {
      expect(dutyToolDenialReason(tool), tool).toBeUndefined()
    }
  })

  it('Given 越界工具，When 判，Then 拒绝并给出可读替代路径', () => {
    for (const tool of [
      'write', 'edit', 'apply_patch', 'present', 'request_signoff', 'web_fetch', 'web_search',
      'read_image', 'subagent', 'subagent_fork', 'send_message', 'team_task_create', 'schedule_create',
      'exit_plan_mode', 'browser_use', 'mcp__playwright-mcp__browser_evaluate',
    ]) {
      const reason = dutyToolDenialReason(tool)
      expect(reason, tool).toBeDefined()
      expect(reason, tool).toMatch(/ask_user_question|owner/i)
    }
  })
})

describe('Scenario: duty ask_user_question 的时间预算', () => {
  it('Given timeout 1..60，Then 放行；省略/超 60/负数或非整数，Then 拒绝', () => {
    expect(DUTY_ASK_TIMEOUT_MAX_SECONDS).toBe(60)
    for (const timeout of [1, 30, 60]) expect(dutyAskTimeoutDenial({ timeout }), String(timeout)).toBeUndefined()
    for (const args of [{}, { timeout: 61 }, { timeout: 120 }, { timeout: -1 }, { timeout: 1.5 }, null, 'x']) {
      const reason = dutyAskTimeoutDenial(args)
      expect(reason, JSON.stringify(args)).toBeDefined()
      expect(reason, JSON.stringify(args)).toContain('60')
    }
  })
})
