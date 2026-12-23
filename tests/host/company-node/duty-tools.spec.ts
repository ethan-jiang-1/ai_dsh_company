/**
 * Duty pre-execute allowlist (S1): consult-only tools.
 * 证明：只放行 read/glob/grep/skill/ask_user_question；其他工具被拒并提供可读原因。
 * 不证明：真实 DSH pre-execute 接线（真实双节点场景另证）。
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DUTY_ASK_TIMEOUT_MAX_SECONDS,
  dutyAskTimeoutDenial,
  dutyDraftWriteProblem,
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

describe('Scenario: tier1Scope=draft 的写路径归属', () => {
  it('Given self 的 drafts/<self>.md，Then 允许；其他角色/定稿/meta/越界/空路径拒绝', () => {
    const workspace = '/tmp/duty-workspace'
    expect(dutyDraftWriteProblem({ file_path: '.dsh-company/deliverables/acme/drafts/cfo.md' }, 'cfo', workspace)).toBeUndefined()
    expect(dutyDraftWriteProblem({
      file_path: '/tmp/duty-workspace/.dsh-company/deliverables/acme/drafts/cfo.md',
    }, 'cfo', workspace)).toBeUndefined()
    for (const args of [
      { file_path: '.dsh-company/deliverables/acme/drafts/cmo.md' },
      { file_path: '.dsh-company/deliverables/acme/final.md' },
      { file_path: '.dsh-company/deliverables/acme/meta.md' },
      { file_path: '.dsh-company/deliverables/acme/drafts/cfo.md/../cmo.md' },
      { file_path: '../../outside.md' },
      { file_path: '' },
      {},
      null,
    ]) {
      expect(dutyDraftWriteProblem(args, 'cfo', workspace), JSON.stringify(args)).toBeDefined()
    }
  })

  // 负例留证 2026-12-20：BUG-808 —— dutyDraftWriteProblem 仅做词法 path.resolve，软链父目录可绕出 dutyWorkspace（红）。
  it('BUG-808: 经软链逃逸 dutyWorkspace 的 draft 路径被物理解析拒绝', () => {
    const root = mkdtempSync(join(tmpdir(), 'duty-draft-sym-'))
    try {
      const ws = join(root, 'duty-ws')
      const outside = join(root, 'outside')
      mkdirSync(join(ws, '.dsh-company/deliverables/acme'), { recursive: true })
      mkdirSync(outside, { recursive: true })
      symlinkSync(outside, join(ws, '.dsh-company/deliverables/acme/drafts'))
      expect(dutyDraftWriteProblem({ file_path: '.dsh-company/deliverables/acme/drafts/cfo.md' }, 'cfo', ws)).toBeDefined()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1080 —— resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路径，放行指向他人文件的悬空软链（红）。
  it('BUG-1080: 指向不存在他人路径的悬空软链被 dutyDraftWriteProblem 拒绝', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug1080-'))
    try {
      const ws = join(root, 'duty-ws')
      mkdirSync(join(ws, '.dsh-company/deliverables/acme/drafts'), { recursive: true })
      symlinkSync('../../../signoffs/ceo.md', join(ws, '.dsh-company/deliverables/acme/drafts/cfo.md'))
      expect(dutyDraftWriteProblem({ file_path: '.dsh-company/deliverables/acme/drafts/cfo.md' }, 'cfo', ws)).toBeDefined()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('BUG-1080: 自环软链（ELOOP）被 dutyDraftWriteProblem fail-closed 拒绝', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug1080-loop-'))
    try {
      const ws = join(root, 'duty-ws')
      mkdirSync(join(ws, '.dsh-company/deliverables/acme/drafts'), { recursive: true })
      symlinkSync('cfo.md', join(ws, '.dsh-company/deliverables/acme/drafts/cfo.md'))
      expect(dutyDraftWriteProblem({ file_path: '.dsh-company/deliverables/acme/drafts/cfo.md' }, 'cfo', ws)).toBeDefined()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
