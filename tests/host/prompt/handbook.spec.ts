// 负例留证 2026-12-14：BUG-683 —— handbook 退回启动盘闭包 ⇒ 跨工作区 override 泄漏断言红。
/** 公司手册注入 v3：只读内容来自 pack content/；override 优先；system prompt section 注册。 */
// 负例留证 2026-11-09：把 NON_ROLE_PRESETS 只留 ['worker'] ⇒「默认跳过整张非角色表」用例红；
// 还原 ⇒ 绿。BUG-047
// 负例留证 2026-11-23：把 readHandbook 改回 existsSync + readFileSync ⇒ BUG-342（外部 symlink 注入、中间段 symlink、目录 EISDIR）红；还原 ⇒ 绿。BUG-342
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readHandbook, registerHandbook, HANDBOOK_MAX_BYTES, HANDBOOK_SECTION } from '../../../packages/company-pack/src/host/prompt/handbook.ts'
import { handbookSkipPresets } from '../../../tools/lib/company/delegation-model.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function content(): string {
  const dir = mkdtempSync(join(tmpdir(), 'handbook-content-'))
  writeFileSync(join(dir, 'AGENTS.md'), '# 公司手册\n\n只认本手册的规则：先读再写。\n')
  return dir
}

describe('readHandbook', () => {
  it('默认读 pack content/AGENTS.md，并给出内容目录/override 规则', () => {
    const dir = content()
    try {
      const handbook = readHandbook(dir)
      expect(handbook.source).toBe(join(dir, 'AGENTS.md'))
      expect(handbook.text).toContain('只认本手册的规则')
      expect(handbook.text).toContain(`Company content (read-only): ${dir}`)
      expect(handbook.text).toContain('Pack-relative paths like `content/...`')
      expect(handbook.text).toContain('.dsh-company/overrides')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('workspace override 优先', () => {
    const dir = content()
    const workspace = mkdtempSync(join(tmpdir(), 'handbook-ws-'))
    try {
      mkdirSync(join(workspace, RUN_BUNDLE_PATHS.overrides), { recursive: true })
      writeFileSync(join(workspace, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), '# 项目覆盖手册\n')
      const handbook = readHandbook(dir, workspace)
      expect(handbook.source).toContain('.dsh-company/overrides/AGENTS.md')
      expect(handbook.text).toContain('项目覆盖手册')
      expect(handbook.text).not.toContain('只认本手册的规则')
    } finally { rmSync(dir, { recursive: true, force: true }); rmSync(workspace, { recursive: true, force: true }) }
  })

  it('BUG-342：override 为外部 symlink、中间段 symlink 或目录时安全回退 pack 手册并附 warning', () => {
    const dir = content()
    const outside = mkdtempSync(join(tmpdir(), 'handbook-outside-'))
    const wsSymlink = mkdtempSync(join(tmpdir(), 'handbook-ws-sym-'))
    const wsParentSym = mkdtempSync(join(tmpdir(), 'handbook-ws-psym-'))
    const wsDir = mkdtempSync(join(tmpdir(), 'handbook-ws-dir-'))
    try {
      const secret = join(outside, 'secret.md')
      writeFileSync(secret, 'OUTSIDE_SECRET\n')
      mkdirSync(join(outside, 'dir'), { recursive: true })
      writeFileSync(join(outside, 'dir', 'AGENTS.md'), 'OUTSIDE_DIR_SECRET\n')

      // 1. 叶子 symlink 指向 workspace 外
      mkdirSync(join(wsSymlink, RUN_BUNDLE_PATHS.overrides), { recursive: true })
      symlinkSync(secret, join(wsSymlink, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'))
      const h1 = readHandbook(dir, wsSymlink)
      expect(h1.source).toBe(join(dir, 'AGENTS.md'))
      expect(h1.text).not.toContain('OUTSIDE_SECRET')
      expect(h1.text).toContain('只认本手册的规则')
      expect(h1.warning).toBeTruthy()

      // 2. 中间段 overrides 为 symlink 指向 workspace 外目录
      mkdirSync(join(wsParentSym, '.dsh-company'), { recursive: true })
      symlinkSync(join(outside, 'dir'), join(wsParentSym, RUN_BUNDLE_PATHS.overrides))
      const h2 = readHandbook(dir, wsParentSym)
      expect(h2.source).toBe(join(dir, 'AGENTS.md'))
      expect(h2.text).not.toContain('OUTSIDE_DIR_SECRET')
      expect(h2.warning).toBeTruthy()

      // 3. overrides/AGENTS.md 为目录：不抛 EISDIR，安全回退
      mkdirSync(join(wsDir, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), { recursive: true })
      const h3 = readHandbook(dir, wsDir)
      expect(h3.source).toBe(join(dir, 'AGENTS.md'))
      expect(h3.text).toContain('只认本手册的规则')
      expect(h3.warning).toBeTruthy()
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
      rmSync(wsSymlink, { recursive: true, force: true })
      rmSync(wsParentSym, { recursive: true, force: true })
      rmSync(wsDir, { recursive: true, force: true })
    }
  })
})

describe('registerHandbook', () => {
  it('agent/created 时注册 systemPrompt section（agent 作用域）', async () => {
    const dir = content()
    const host = new Context()
    const agentHarness = createRealAgentHarness()
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir)
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(agentHarness.sections.size).toBe(1)
      expect(agentHarness.sections.has(HANDBOOK_SECTION)).toBe(true)
      expect(agentHarness.readSectionText(HANDBOOK_SECTION)).toContain('只认本手册的规则')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('BUG-683：按 agent 自己的会话盘根注入 override，启动盘覆盖不得跨工作区泄漏', async () => {
    const dir = content()
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'handbook-ws-')))
    const wsA = join(root, 'ws-a')
    const wsB = join(root, 'ws-b')
    for (const ws of [wsA, wsB]) {
      mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
      mkdirSync(join(ws, RUN_BUNDLE_PATHS.overrides), { recursive: true })
    }
    writeFileSync(join(wsA, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), 'WS_A_CONFIDENTIAL_OVERRIDE\n')
    writeFileSync(join(wsB, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), 'WS_B_EXPECTED_POLICY\n')
    const host = new Context()
    const agentA = createRealAgentHarness({ preset: 'ceo', cwd: wsA })
    const agentB = createRealAgentHarness({ preset: 'ceo', cwd: wsB })
    disposers.push(() => agentA.disposeAgent(host), () => agentB.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir, wsA)
      emitAgentCreated(host, agentA.agent)
      emitAgentCreated(host, agentB.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      const textA = agentA.readSectionText(HANDBOOK_SECTION) ?? ''
      const textB = agentB.readSectionText(HANDBOOK_SECTION) ?? ''
      expect(textA).toContain('WS_A_CONFIDENTIAL_OVERRIDE')
      expect(textA).not.toContain('WS_B_EXPECTED_POLICY')
      expect(textB).toContain('WS_B_EXPECTED_POLICY')
      expect(textB).not.toContain('WS_A_CONFIDENTIAL_OVERRIDE')
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('skipPresets：worker 不注册公司手册（执行手不是公司角色）', async () => {
    const dir = content()
    const host = new Context()
    const agentHarness = createRealAgentHarness({ preset: 'worker' })
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir, undefined, { skipPresets: ['worker'] })
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(agentHarness.sections.size).toBe(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('BUG-342：override 为目录或 symlink 时 registerHandbook 记录 warn 且不打崩注册', async () => {
    const dir = content()
    const workspace = mkdtempSync(join(tmpdir(), 'handbook-reg-dir-'))
    const warnings: string[] = []
    const host = new Context()
    const warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    Object.defineProperty(host, 'logger', {
      configurable: true,
      value: Object.assign(() => ({ info: () => {}, warn, error: () => {} }), { info: () => {}, warn, error: () => {} }),
    })
    const agentHarness = createRealAgentHarness()
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    try {
      mkdirSync(join(workspace, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), { recursive: true })
      registerHandbook(host, dir, workspace)
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(warnings.some(w => w.includes('AGENTS.md') || w.includes('覆盖'))).toBe(true)
      expect(agentHarness.sections.size).toBe(1)
      expect(agentHarness.readSectionText(HANDBOOK_SECTION)).toContain('只认本手册的规则')
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})

/** 注册一次 handbook，返回该 preset 被注册的 section（`agent/created` 触发）。 */
async function sectionsFor(dir: string, preset: string, options?: { skipPresets?: readonly string[] }): Promise<Array<{ name: string }>> {
  const host = new Context()
  const agentHarness = createRealAgentHarness({ preset })
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
  registerHandbook(host, dir, undefined, options)
  emitAgentCreated(host, agentHarness.agent)
  await new Promise((resolve) => { setImmediate(resolve) })
  return [...agentHarness.sections.values()]
}

describe('worker family 的 handbook 边界（BUG-047）', () => {
  it('默认跳过整张非角色表：worker family 与质量环能力档都不注入', async () => {
    const dir = content()
    try {
      // 期望集合来自模型（不是被删窄的运行时表），这样“少跳一个 profile”会真红。
      expect([...handbookSkipPresets()]).toEqual(['worker', 'worker-researcher', 'worker-orchestrator', 'quality-loop-producer', 'quality-loop-verifier'])
      for (const preset of handbookSkipPresets()) {
        expect(await sectionsFor(dir, preset), preset).toHaveLength(0)
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('full role 仍注入；显式 skipPresets 仍是覆盖旋钮', async () => {
    const dir = content()
    try {
      expect(await sectionsFor(dir, 'vp-eng')).toHaveLength(1)
      expect(await sectionsFor(dir, 'ceo', { skipPresets: ['ceo'] })).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  // 负例留证 2026-12-04：若 registerHandbook 仍仅按 NON_ROLE_PRESETS 黑名单跳过而不按公司角色白名单过滤 ⇒ standard 也会被注入公司手册，BUG-470 红；白名单放行后绿。BUG-470
  it('BUG-470：standard 等非公司 preset 默认不注入 handbook（即使配置自定义 skipPresets）', async () => {
    const dir = content()
    try {
      expect(await sectionsFor(dir, 'standard')).toHaveLength(0)
      expect(await sectionsFor(dir, 'standard', { skipPresets: ['worker'] })).toHaveLength(0)
      expect(await sectionsFor(dir, 'custom-other')).toHaveLength(0)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

// 覆盖率补钉 2026-12-14（只加 keyless 行为用例，不改生产代码）：pack 缺默认手册、超预算告警、
// warnOnce 同消息去重、agent 盘根解析不到时回退默认手册、显式 skipPresets 且无 preset 服务。
describe('handbook 覆盖率补钉', () => {
  function loggerHost(warnings: string[]): Context {
    const host = new Context()
    const warn = (...args: unknown[]): void => { warnings.push(args.map(String).join(' ')) }
    Object.defineProperty(host, 'logger', {
      configurable: true,
      value: Object.assign(() => ({ info: () => {}, warn, error: () => {} }), { info: () => {}, warn, error: () => {} }),
    })
    return host
  }

  it('pack 里没有 AGENTS.md → 正文为空但注入头仍在（不抛）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handbook-empty-'))
    try {
      const handbook = readHandbook(dir)
      expect(handbook.source).toBe(join(dir, 'AGENTS.md'))
      expect(handbook.text).toContain(`Company content (read-only): ${dir}`)
      expect(handbook.bytes).toBe(Buffer.byteLength(handbook.text, 'utf8'))
      expect(handbook.text).not.toContain('只认本手册的规则')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('手册超过注入预算 → 启动期 warn（不静默截断）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handbook-big-'))
    const warnings: string[] = []
    const host = loggerHost(warnings)
    disposers.push(() => host.fiber.dispose())
    try {
      writeFileSync(join(dir, 'AGENTS.md'), 'x'.repeat(HANDBOOK_MAX_BYTES + 1))
      registerHandbook(host, dir)
      expect(warnings.some(w => w.includes('超过注入预算'))).toBe(true)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('同一 unsafe override 被多个 agent 读到 → warning 只报一次（warnOnce 去重）', async () => {
    const dir = content()
    const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'handbook-dedupe-')))
    mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(join(workspace, RUN_BUNDLE_PATHS.overrides, 'AGENTS.md'), { recursive: true })
    const warnings: string[] = []
    const host = loggerHost(warnings)
    const agentA = createRealAgentHarness({ preset: 'ceo', cwd: workspace })
    const agentB = createRealAgentHarness({ preset: 'ceo', cwd: workspace })
    disposers.push(() => agentA.disposeAgent(host), () => agentB.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir)
      emitAgentCreated(host, agentA.agent)
      emitAgentCreated(host, agentB.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(agentA.sections.has(HANDBOOK_SECTION)).toBe(true)
      expect(agentB.sections.has(HANDBOOK_SECTION)).toBe(true)
      expect(warnings.filter(w => w.includes('覆盖')).length).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('agent 的 cwd 不是公司盘 → 回退 pack 默认手册（盘根解析不到）', async () => {
    const dir = content()
    const plain = realpathSync(mkdtempSync(join(tmpdir(), 'handbook-plain-')))
    const host = new Context()
    const agentHarness = createRealAgentHarness({ cwd: plain })
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir)
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(agentHarness.sections.has(HANDBOOK_SECTION)).toBe(true)
      expect(agentHarness.readSectionText(HANDBOOK_SECTION)).toContain('只认本手册的规则')
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(plain, { recursive: true, force: true })
    }
  })

  it('显式 skipPresets 且无 preset 服务 → 按空串判定并注入（旋钮不误杀）', async () => {
    const dir = content()
    const host = new Context()
    const agentHarness = createRealAgentHarness()
    disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
    try {
      registerHandbook(host, dir, undefined, { skipPresets: ['ceo'] })
      emitAgentCreated(host, agentHarness.agent)
      await new Promise((resolve) => { setImmediate(resolve) })
      expect(agentHarness.sections.has(HANDBOOK_SECTION)).toBe(true)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
