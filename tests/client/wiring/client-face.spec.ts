import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DELEGATION_TOOL_KEYS } from '../../../packages/company-pack/src/client/wiring/delegation-keys.ts'
import { makeWorkspaceTextReader } from '../../../packages/company-pack/src/client/contract/cultivation-data.ts'
import { createCompanyDataPlane, WORKSPACE_TEXT_PATHS } from '../../../packages/company-pack/src/client/contract/company-data-plane.ts'
import { Context } from '@deepseek-ai/cordis'
import { TestSessions } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { readAllClientCss } from '../../support/client-css-sources.ts'

const PACK = join(ROOT, 'packages/company-pack')
const PRESETS_DIR = join(PACK, 'presets')

describe('client 面（R3：委派工具卡）', () => {
  it('工具卡的 key 与 CEO preset 的命名委托工具逐字一致（keyed slot 拼错不报错，只是永不渲染）', () => {
    const ceo = readFileSync(join(PRESETS_DIR, 'ceo', 'agent.cordis.yml'), 'utf8')
    const toolNames = [...ceo.matchAll(/toolName: (vp_[a-z]+|coo|cfo)$/gm)].map(m => m[1] as string).sort()
    expect(toolNames.length, 'CEO preset 里没找到命名委托工具').toBeGreaterThan(0)
    expect([...DELEGATION_TOOL_KEYS].sort(), 'key 与 preset 的 toolName 不一致 → 卡片永远不渲染').toEqual(toolNames)
  })

  it('台账摘要的样式边界：两行 clamp + 不许给短行开免裁口子', () => {
    const styles = readAllClientCss()
    expect(styles, '摘要行必须有行数边界（line-clamp，不是任意 height:）').toMatch(/-webkit-line-clamp/)
    // 行高稳定 = 所有行都吃边界；不许留「短行免裁」的口子（那正是行高在 6–9 行间跳的成因）。
    expect(styles, '不许给短行开免裁的口子（否则窄栏里 80 字的行也会长到 3–4 行）')
      .not.toMatch(/\.wk-row-summary:not\(/)
  })

  it('台账/成品数据面 = 两条常量路径，读取闭包按它请求（接口断言，不扫 index.ts 源码）', async () => {
    // 为什么钉这条：BUG-025 的成因不是面板坏了，是「台账 = 993 份成品」被写进卡与调研，而面板只读 40 行的动议表。
    // 2026-10-23 起读取闭包唯一实现 = makeWorkspaceTextReader；本测试直接调用它，断言面板真正请求的路径与 limit，
    // 不再对 index.ts 做正则（接线一变就红，但不再依赖源码排版）。
    const seen: Array<{ path: string; limit: number }> = []
    const remote = {
      workspaceFiles: {
        read: async (_sessionId: string, path: string, options: { limit: number }) => {
          seen.push({ path, limit: options.limit })
          return { ok: true as const, value: { text: 'x', eof: true } }
        },
      },
    }
    const read = makeWorkspaceTextReader(remote as never, sessionId => sessionId)
    const signal = new AbortController().signal
    expect(await read(WORKSPACE_TEXT_PATHS.ledger, 240)('s' as never, signal)).toEqual({ ok: true, text: 'x', eof: true })
    expect(await read(WORKSPACE_TEXT_PATHS.catalog, 2000)('s' as never, signal)).toEqual({ ok: true, text: 'x', eof: true })
    expect(seen).toEqual([
      { path: '.dsh-company/kb/motion-ledger.md', limit: 240 },
      { path: '.dsh-company/kb/deliverables-index.json', limit: 2000 },
    ])
  })

  it('client 入口确实注册了 tool.call.toolview，且 key 走共享常量（不写死）', () => {
    const index = readFileSync(join(PACK, 'src/client/index.ts'), 'utf8')
    expect(index, 'client 入口没有注册 tool.call.toolview').toContain("'tool.call.toolview'")
    expect(index, '注册必须遍历 DELEGATION_TOOL_KEYS').toContain('DELEGATION_TOOL_KEYS')
    // 委派卡只依赖 slots，不该被 team remote 的缺席拖住（与品牌/任务板分开 inject）。
    expect(index, "委派卡应单独 ctx.inject(['slots'], …)").toMatch(/ctx\.inject\(\['slots'\]/)
  })

  it('tool.call.toolview 注册必须带 priority -1（同键同优先级 = 注册 throw）', () => {
    // rc.2 的 vendor details-toolview 也在 spawn_teammate / send_message / list_agents / team_task_* 上
    // 注册（priority 0）；keyed 槽"同键同优先级"直接 throw（vendor ui-slots：lowest renders）。
    // ⚠ 这条**只能靠源码钉**：2026-09-26 实测把 priority 去掉后 `client-load-smoke` 仍全绿
    //   （冲突要等该 key 的一次工具调用渲染才炸）⇒ 加载档不是这个虫类的防线。
    const index = readFileSync(join(PACK, 'src/client/index.ts'), 'utf8')
    const calls = [...index.matchAll(/registerCompanySlot\(\s*[^,]+,\s*\{([^}]*)/g)].map(match => match[1]!)
    const toolviews = calls.filter(call => call.includes("'tool.call.toolview'"))
    expect(toolviews.length, 'tool.call.toolview 注册数变了，复核本断言').toBe(2)
    for (const call of toolviews) {
      expect(call, '缺 priority（或非负）= 与 vendor details-toolview 同键同优先级 ⇒ 注册 throw').toMatch(/priority:\s*-\d/)
    }
  })

  it('createCompanyDataPlane.rawFollow 透传可选 assistantStream', async () => {
    const seen: unknown[] = []
    const rootCtx = new Context()
    const sessions = new TestSessions(async (fn) => { await fn() }, rootCtx)
    const plane = createCompanyDataPlane({
      sessions,
      remote: {
        session: {
          follow: (request: unknown) => {
            seen.push(request)
            return {
              send: () => {},
              end: () => {},
              dispose: () => {},
              [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true as const, value: undefined }) }),
            }
          },
        },
        workspaceFiles: {
          read: async () => ({ ok: true, value: { text: '', eof: true } }),
          list: async () => ({ ok: true as const, value: { entries: [] } }),
        },
        commands: {
          execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok' } } }),
        },
      },
    })
    const signal = new AbortController().signal
    const baseAddr = { kind: 'session' as const, sessionId: 's-1' as SessionId }
    plane.rawFollow({ address: baseAddr, maxMessages: 1, turnWindow: { minMessages: 1, minTurns: 1 } }, signal)
    plane.rawFollow({ address: baseAddr, maxMessages: 2, turnWindow: { minMessages: 2, minTurns: 2 }, assistantStream: true }, signal)
    expect(seen).toEqual([
      { address: baseAddr, maxMessages: 1, turnWindow: { minMessages: 1, minTurns: 1 } },
      { address: baseAddr, maxMessages: 2, turnWindow: { minMessages: 2, minTurns: 2 }, assistantStream: true },
    ])
  })
})
