/**
 * 工作区读围栏的接线面（`tools/pre-execute`）：哪种会话被拦、cwd 从哪来、deny 长什么样、什么时候放行。
 *
 * 负例留证 2026-12-01：把接线面里的 deny 分支换成 `return next()` ⇒ 「公司会话越界读 → deny」用例红（3 failed）；
 *   把 `isCompanyPreset` 改回「永远 true」⇒「非公司会话放行」用例红；
 * 把 cwd 解析从 `workingDirectory.ensure` 改回 `header.cwd` ⇒「cd 之后按新 cwd 判」用例红；
 * 把 deny 分支删成 `return next()` ⇒「越界读被拒」用例红。接回即绿。
 */
// 负例留证 2026-12-01：接线面的 deny 分支换成 `return next()` ⇒ 本文件「公司会话越界读 → deny」红（3 failed | 5 passed）；
//   还原即 22 passed。BUG-429
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { isCompanyPreset, registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'

type Exec = { name: string; arguments: unknown; agent?: unknown; signal?: AbortSignal }
type Listener = (exec: Exec, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>

const root = mkdtempSync(join(tmpdir(), 'workspace-fence-wire-'))
const ws = join(root, 'ws')
const other = join(root, 'other')
const content = join(root, 'content')
for (const dir of [ws, other, content]) mkdirSync(dir, { recursive: true })
writeFileSync(join(other, 'ledger.md'), '# theirs\n')
writeFileSync(join(content, 'handbook.md'), '# handbook\n')

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/**
 * 挂一份围栏（真 `Context` + 真 `waterfall` 事件）。
 * @param options.preset - `agentPresets.composedPreset` 返回值（undefined = 没有 preset 服务）。
 * @param options.ensuredCwd - `workingDirectory.ensure` 返回值；undefined = 服务缺席（回退 header.cwd）。
 */
function mount({ preset = 'ceo', ensuredCwd = ws }: { preset?: string | undefined; ensuredCwd?: string | null } = {}) {
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  // 真实组合里 agent.ctx 是宿主 ctx 的子 scope（服务向上可见）；测试用同形：preset 服务挂在 agent ctx 上。
  const agentCtx = new Context()
  disposers.push(() => agentCtx.fiber.dispose())
  if (preset !== undefined) agentCtx.provide('agentPresets', { composedPreset: () => preset } as never)
  let ensureCalls = 0
  if (ensuredCwd !== null) {
    ctx.provide('workingDirectory', {
      ensure: async () => { ensureCalls += 1; return ensuredCwd },
    } as never)
  }
  registerWorkspaceFence(ctx, {
    contentDir: content,
    methodsRoot: join(root, 'methods'),
    attachmentsRoot: join(root, 'attachments'),
    wikiRootFor: () => join(root, 'external-wiki'),
  })
  const listener: Listener = (exec, next) =>
    (ctx as unknown as {
      waterfall(thisArg: unknown, event: string, payload: Exec, fallback: () => Promise<PreToolDecision>): Promise<PreToolDecision>
    }).waterfall(null, 'tools/pre-execute', exec, next)
  return {
    listener,
    agentCtx,
    ensureCalls: () => ensureCalls,
    dispose: () => ctx.fiber.dispose(),
  }
}

/** 造一个带 agent/session 的调用载荷（agent.ctx 是判定 preset 的那支）。 */
function execFor(agentCtx: Context, name: string, args: unknown, headerCwd = ws): Exec {
  return { name, arguments: args, agent: { ctx: agentCtx, session: { header: { cwd: headerCwd } } } }
}

describe('registerWorkspaceFence（接线面，BUG-429）', () => {
  it('公司会话越界读 → deny，reason 点名工作区；界内与白名单放行', async () => {
    const fence = mount()
    const agentCtx = fence.agentCtx
    let nextCalled = 0
    const next = async (): Promise<PreToolDecision> => { nextCalled += 1; return { kind: 'allow' } }

    const denied = await fence.listener(execFor(agentCtx, 'read', { file_path: join(other, 'ledger.md') }), next)
    expect(denied.kind).toBe('deny')
    if (denied.kind === 'deny') expect(denied.reason).toContain(ws)
    expect(nextCalled).toBe(0)

    const inside = await fence.listener(execFor(agentCtx, 'glob', { pattern: '**/*.md' }), next)
    expect(inside.kind).toBe('allow')
    expect(nextCalled).toBe(1)

    const allowed = await fence.listener(execFor(agentCtx, 'read', { file_path: join(content, 'handbook.md') }), next)
    expect(allowed.kind).toBe('allow')

    // 用户递进来的附件（<DSH_HOME>/attachments）必须可读：那是「看这张图」的唯一通路
    const attachment = await fence.listener(execFor(agentCtx, 'read_image', { file_path: join(root, 'attachments', 'shot.png') }), next)
    expect(attachment.kind).toBe('allow')

    // 外置 wiki（workspace 外、只读可查）必须可读——startup.json 的 wiki 指针指向它
    const wiki = await fence.listener(execFor(agentCtx, 'read', { file_path: join(root, 'external-wiki', 'index.md') }), next)
    expect(wiki.kind).toBe('allow')

    // 会话库不是白名单：别的 workspace 的会话文本仍要拦（与 sessions/ 不入白名单同源）
    const sessions = await fence.listener(execFor(agentCtx, 'read', { file_path: join(root, 'sessions', 'other', 'log.jsonl') }), next)
    expect(sessions.kind).toBe('deny')
  })

  it('cwd 走 workingDirectory.ensure（会话 cd 后 header.cwd 过期——与 present 闸门同源口径）', async () => {
    const moved = join(root, 'moved')
    mkdirSync(moved, { recursive: true })
    const fence = mount({ ensuredCwd: moved })
    const agentCtx = fence.agentCtx
    const next = async (): Promise<PreToolDecision> => ({ kind: 'allow' })
    // header.cwd 还是 ws，但服务说现在在 moved ⇒ 读 moved 下的文件必须放行
    const inMoved = await fence.listener(execFor(agentCtx, 'read', { file_path: join(moved, 'a.md') }), next)
    expect(inMoved.kind).toBe('allow')
    expect(fence.ensureCalls()).toBeGreaterThan(0)
  })

  it('非公司会话放行（不替别的 preset 立规矩）', async () => {
    const fence = mount({ preset: 'standard' })
    const agentCtx = fence.agentCtx
    const verdict = await fence.listener(execFor(agentCtx, 'read', { file_path: join(other, 'ledger.md') }), async () => ({ kind: 'allow' }))
    expect(verdict.kind).toBe('allow')

    const support = mount({ preset: 'quality-loop-producer' })
    const supportVerdict = await support.listener(execFor(support.agentCtx, 'read', { file_path: join(other, 'ledger.md') }), async () => ({ kind: 'allow' }))
    expect(supportVerdict.kind).toBe('deny')   // support 能力档同样是公司会话 ⇒ 界外读一样被拦
  })

  it('support 能力档算公司会话（同样不许越界读）', async () => {
    const fence = mount({ preset: 'worker' })
    const agentCtx = fence.agentCtx
    const verdict = await fence.listener(execFor(agentCtx, 'read', { file_path: join(other, 'ledger.md') }), async () => ({ kind: 'allow' }))
    expect(verdict.kind).toBe('deny')
  })

  it('cwd 解析不到 → 放行（fail-open，不卡正常调用）', async () => {
    const fence = mount({ ensuredCwd: null })
    const agentCtx = fence.agentCtx
    const exec = { name: 'read', arguments: { file_path: join(other, 'ledger.md') }, agent: { ctx: agentCtx, session: { header: {} } } }
    const verdict = await fence.listener(exec, async () => ({ kind: 'allow' }))
    expect(verdict.kind).toBe('allow')
  })

  it('没有 agent / 没有 preset 服务 → 放行', async () => {
    const fence = mount({ preset: undefined })
    const verdict = await fence.listener({ name: 'read', arguments: { file_path: join(other, 'ledger.md') } }, async () => ({ kind: 'allow' }))
    expect(verdict.kind).toBe('allow')
  })

  it('isCompanyPreset 覆盖六个角色 + 五个 support 档，其余 false', () => {
    for (const preset of ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales', 'worker', 'worker-researcher', 'worker-orchestrator', 'quality-loop-producer', 'quality-loop-verifier']) {
      expect(isCompanyPreset(preset), preset).toBe(true)
    }
    for (const preset of ['standard', 'ptc', 'cordis', 'hb', undefined]) expect(isCompanyPreset(preset)).toBe(false)
  })

  it('清理临时树', () => {
    rmSync(root, { recursive: true, force: true })
    expect(true).toBe(true)
  })
})
