// 负例留证 2026-12-14：BUG-702 —— 恢复 reqDocs.length>0 跳过与只查 drafts/meta.md ⇒ 空 drafts/根目录错位断言红。
// 负例留证 2026-12-14：BUG-703 —— seen 键退回 slug ⇒ 跨盘同 slug 第二份漏检断言红。
// 负例留证 2026-12-14：BUG-714 —— deny reason 绕过 text() ⇒ en 含中文/回显绝对路径断言红。
/**
 * 交付闸门（方案 A）：present 前跑 `/prd check` 同一判据；红 → deny，旧动议按 numbering 豁免。
 *
 * 负例留证 2026-11-13：不注册 `tools/pre-execute`（或直接 `next()`）→ 坏 PRD 的 present 放行
 * ⇒「坏 PRD 被拦」用例红；接上闸门即绿。
 * 负例留证 2026-11-14（BUG-154/155/156）：把闸门改回 header.cwd / `/^numbering:\s*\S/m` /
 * `readTextInside`（undefined 折成旧动议）⇒ 本文件「cd 后」「numbering 空值」「symlink」三组各红。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { buildRealPrdGateDeps, deliverableOf, gateToolCall, registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import { checkRequirements } from '../../../packages/company-pack/src/lib/docs/requirements-check.ts'
import { readCompanyFileAt } from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import type { CompanyFileRead } from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import { validateProductDocs } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'

const MRD = '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\n{"mrd":{"version":"0.1","status":"draft","opportunities":[{"id":"MR-001","title":"机会","segment":"细分","pain":"痛点","evidence":[{"kind":"fact","source":"访谈"}],"recommendation":"go"}]}}\n```\n'
const PRD = '---\nlayer: PRD\ndefinition: headings\n---\n\n# PRD\n\n## Slices\n\n| slice | Goal | Requirements (explicit ids) | Exit condition |\n|---|---|---|---|\n| S1 | 端到端 | REQ-001 | ok |\n\n## Requirements (definition point)\n\n### REQ-001 需求\n\n- userStory: 作为用户我要它\n- acceptance:\n  - AC-001-1\n    - given: g\n    - when: w\n    - then: t\n- source: [MR-001]\n- traces: [REQ-001]\n- slice: S1\n- type: functional\n- priority: P0\n- status: draft\n- verification: test\n- dependsOn: []\n- openQuestions: []\n- changeLog: []\n'

function fixture({ meta = 'slug: demo\nnumbering: identity\n', prd = PRD, mrd = MRD }: { meta?: string; prd?: string; mrd?: string } = {}) {
  const workspace = mkdtempSync(join(tmpdir(), 'prd-gate-'))
  const dir = join(workspace, '.dsh-company/deliverables/2026-11-13-demo')
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'meta.md'), meta)
  writeFileSync(join(dir, 'drafts/mrd.md'), mrd)
  writeFileSync(join(dir, 'drafts/prd.md'), prd)
  writeFileSync(join(dir, 'final.md'), '# final\n')
  return { workspace, dir, cleanup: () =>{  rmSync(workspace, { recursive: true, force: true }) } }
}

const present = (workspace: string, path: string, cwd?: string) => ({
  name: 'present',
  arguments: { files: [{ path }] },
  agent: { session: { header: { cwd: cwd ?? workspace } } },
})

/** 合成读取面：按文件名给 text；缺席 = missing。 */
function texts(files: { meta?: string; mrd?: string; strs?: string; prd?: string; company?: string }) {
  return (_root: string, rel: string): CompanyFileRead => {
    const name = rel.slice(rel.lastIndexOf('/') + 1)
    const text = name === 'meta.md'
      ? files.meta
      : name === 'mrd.md'
        ? files.mrd
        : name === 'strs.md'
          ? files.strs
          : name === 'prd.md'
            ? files.prd
            : name === 'company.md'
              ? files.company
              : undefined
    return text === undefined ? { kind: 'missing' } : { kind: 'text', text }
  }
}

const badCheck = { check: () => ({ ok: false, errors: ['bad'], mrdCount: 0, reqCount: 0, acCount: 0 }) }
const goodCheck = { check: () => ({ ok: true, errors: [], mrdCount: 1, reqCount: 1, acCount: 1 }) }

describe('deliverableOf', () => {
  it('解出 .dsh-company/deliverables/<slug>；相对路径按会话 cwd；非成品路径 → undefined', () => {
    expect(deliverableOf('/w/.dsh-company/deliverables/2026-01-01-a/final.md', undefined)?.slug).toBe('2026-01-01-a')
    expect(deliverableOf('.dsh-company/deliverables/2026-01-01-a/final.md', '/w')?.dir).toBe('/w/.dsh-company/deliverables/2026-01-01-a')
    expect(deliverableOf('notes/x.md', '/w')).toBeUndefined()
    expect(deliverableOf('.dsh-company/deliverables/2026-01-01-a/final.md', undefined)).toBeUndefined()
  })
})

describe('gateToolCall', () => {
  it('非 present 工具 / 非成品路径 → 放行', () => {
    expect(gateToolCall({ name: 'write', arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, agent: undefined }, { ...badCheck, readFile: texts({ meta: 'numbering: identity\n' }) })).toBeUndefined()
    expect(gateToolCall({ name: 'present', arguments: { files: [{ path: 'notes/x.md' }] }, agent: undefined }, { ...badCheck, readFile: texts({ meta: 'numbering: identity\n' }) })).toBeUndefined()
  })

  it('合法 PRD → 放行；坏 PRD（MR 不存在）→ deny 并给条目与修复命令', () => {
    expect(gateToolCall(present('/w', '.dsh-company/deliverables/2026-11-13-demo/final.md'), { ...goodCheck, readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }) })).toBeUndefined()
    const verdict = gateToolCall(present('/w', '.dsh-company/deliverables/2026-11-13-demo/final.md'), {
      check: () => ({ ok: false, errors: ['REQ-001.source 指向不存在的 MR：MR-999'], mrdCount: 1, reqCount: 1, acCount: 1 }),
      readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }),
    })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') {
      expect(verdict.reason).toContain('交付前 PRD 校验未过')
      expect(verdict.reason).toContain('MR-999')
      expect(verdict.reason).toContain('/prd check 2026-11-13-demo')
    }
  })

  it('旧动议（meta 无 numbering）/ meta 缺失 → 放行（只读豁免，不卡旧交付）', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    expect(gateToolCall(present('/w', path), { ...badCheck, readFile: texts({ meta: 'slug: demo\n', mrd: MRD, prd: PRD }) })).toBeUndefined()
    expect(gateToolCall(present('/w', path), { ...badCheck, readFile: texts({}) })).toBeUndefined()
  })

  it('BUG-702：声明 numbering 但 drafts 为空 → 不再跳过 req 校验，deny 与 /req 同源', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const verdict = gateToolCall(present('/w', path), {
      ...badCheck,
      checkReq: checkRequirements,
      readFile: texts({ meta: 'numbering: identity\n' }),
    })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') expect(verdict.reason).toContain('/req check')
  })

  it('BUG-702：mrd/prd 放在交付目录根（drafts 空）→ deny 错位并给出归位路径', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const readFile = (root: string, rel: string): CompanyFileRead => {
      if (rel.endsWith('meta.md')) return { kind: 'text', text: 'numbering: identity\n' }
      if (rel.endsWith('/mrd.md') && !rel.includes('/drafts/')) return { kind: 'text', text: MRD }
      return { kind: 'missing' }
    }
    const verdict = gateToolCall(present('/w', path), { ...badCheck, readFile, text: (_zh, en) => en })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') {
      expect(verdict.reason).toContain('misplaced')
      expect(verdict.reason).toContain('drafts/')
      expect(verdict.reason).toContain('2026-11-13-demo')
    }
  })

  it('BUG-714：en 面 deny 回执全英文、不回显主机绝对路径；zh 面全中文', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const readFile = (_root: string, rel: string): CompanyFileRead => {
      if (rel.endsWith('meta.md')) return { kind: 'text', text: 'numbering: bogus\n' }
      return { kind: 'missing' }
    }
    const en = gateToolCall(present('/w', path), { ...badCheck, readFile, text: (_zh, e) => e })
    expect(en?.kind).toBe('deny')
    if (en?.kind === 'deny') {
      expect(en.reason).not.toMatch(/[\u3400-\u9fff]/u)
      expect(en.reason).not.toMatch(/\/var\/|\/private\/var\/|\/Users\//)
      expect(en.reason).toContain('identity')
    }
    const zh = gateToolCall(present('/w', path), { ...badCheck, readFile, text: zhText => zhText })
    expect(zh?.kind).toBe('deny')
    if (zh?.kind === 'deny') {
      expect(zh.reason).toMatch(/[\u3400-\u9fff]/u)
      expect(zh.reason).not.toMatch(/\/var\/|\/private\/var\/|\/Users\//)
    }
    // 缺 root meta（drafts 有 mrd/prd）同样本地化
    const readMissingMeta = (_root: string, rel: string): CompanyFileRead => {
      if (rel.endsWith('drafts/mrd.md')) return { kind: 'text', text: MRD }
      if (rel.endsWith('drafts/prd.md')) return { kind: 'text', text: PRD }
      return { kind: 'missing' }
    }
    const enMissing = gateToolCall(present('/w', path), { ...badCheck, readFile: readMissingMeta, text: (_zh, e) => e })
    expect(enMissing?.kind).toBe('deny')
    if (enMissing?.kind === 'deny') expect(enMissing.reason).not.toMatch(/[\u3400-\u9fff]/u)
  })

  it('BUG-714：unsafe 详情里的主机绝对路径被剔除，en/zh 都不回显', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const readFile = (): CompanyFileRead => ({
      kind: 'unsafe',
      reason: '公司盘子目录是 symlink，拒绝：/var/folders/x/workspace/.dsh-company/deliverables/escape',
    })
    const en = gateToolCall(present('/w', path), { ...badCheck, readFile, text: (_zh, e) => e })
    expect(en?.kind).toBe('deny')
    if (en?.kind === 'deny') {
      expect(en.reason).not.toMatch(/[\u3400-\u9fff]/u)
      expect(en.reason).not.toMatch(/\/var\/|\/private\/var\/|\/Users\//)
    }
    const zh = gateToolCall(present('/w', path), { ...badCheck, readFile, text: zhText => zhText })
    expect(zh?.kind).toBe('deny')
    if (zh?.kind === 'deny') {
      expect(zh.reason).not.toMatch(/\/var\/|\/private\/var\/|\/Users\//)
      expect(zh.reason).toContain('.dsh-company/deliverables/escape')
    }
  })

  it('BUG-703：不同公司盘的同 slug 两份交付物各自校验，clean 先 + red 后仍 deny', () => {
    const readFile = (_root: string, rel: string): CompanyFileRead => {
      if (rel.endsWith('meta.md')) return { kind: 'text', text: 'numbering: identity\n' }
      if (rel.includes('/drafts/mrd.md')) return { kind: 'text', text: MRD }
      if (rel.includes('/drafts/prd.md')) return { kind: 'text', text: PRD }
      return { kind: 'missing' }
    }
    const verdict = gateToolCall({
      name: 'present',
      arguments: { files: [
        { path: '/wA/.dsh-company/deliverables/2026-11-13-shared/final.md' },
        { path: '/wB/.dsh-company/deliverables/2026-11-13-shared/final.md' },
      ] },
      agent: undefined,
    }, {
      ...badCheck,
      check: () => ({ ok: false, errors: ['bad PRD in second company root'], mrdCount: 1, reqCount: 1, acCount: 1 }),
      readFile,
    })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') expect(verdict.reason).toContain('bad PRD in second company root')
  })

  it('numbering 四形状：整行缺失=豁免，空值/非法值=deny，identity=进校验（与 /req check 同判）', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const empty = gateToolCall(present('/w', path), { ...badCheck, readFile: texts({ meta: 'slug: demo\nnumbering:\n', mrd: MRD, prd: PRD }) })
    expect(empty?.kind).toBe('deny')
    if (empty?.kind === 'deny') {
      expect(empty.reason).toContain('不在词表（只认 identity）')
      expect(empty.reason).toContain('/req check 2026-11-13-demo')
    }
    const invalid = gateToolCall(present('/w', path), { ...badCheck, readFile: texts({ meta: 'numbering: numbering-v2\n', mrd: MRD, prd: PRD }) })
    expect(invalid?.kind).toBe('deny')
    const identity = gateToolCall(present('/w', path), { ...badCheck, readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }) })
    expect(identity?.kind).toBe('deny')
    if (identity?.kind === 'deny') expect(identity.reason).toContain('交付前 PRD 校验未过')
  })

  it('读面形状不安全（deliverables 根 symlink / meta symlink / drafts symlink）→ deny，不当旧动议', () => {
    const path = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const real = { check: validateProductDocs, readFile: readCompanyFileAt }

    const rootLink = fixture()
    const outside = mkdtempSync(join(tmpdir(), 'prd-gate-out-'))
    try {
      mkdirSync(join(outside, '2026-11-13-demo/drafts'), { recursive: true })
      writeFileSync(join(outside, '2026-11-13-demo/meta.md'), 'numbering: identity\n')
      writeFileSync(join(outside, '2026-11-13-demo/drafts/mrd.md'), MRD)
      writeFileSync(join(outside, '2026-11-13-demo/drafts/prd.md'), PRD.replace('[MR-001]', '[MR-999]'))
      rmSync(join(rootLink.workspace, '.dsh-company/deliverables'), { recursive: true, force: true })
      symlinkSync(outside, join(rootLink.workspace, '.dsh-company/deliverables'))
      const verdict = gateToolCall(present(rootLink.workspace, path), real)
      expect(verdict?.kind).toBe('deny')
      if (verdict?.kind === 'deny') expect(verdict.reason).toContain('文件形状挡住')
    } finally {
      rootLink.cleanup()
      rmSync(outside, { recursive: true, force: true })
    }

    const metaLink = fixture({ meta: 'numbering: identity\n' })
    const outsideMeta = join(mkdtempSync(join(tmpdir(), 'prd-gate-meta-')), 'meta.md')
    try {
      writeFileSync(outsideMeta, 'numbering: identity\n')
      rmSync(join(metaLink.dir, 'meta.md'))
      symlinkSync(outsideMeta, join(metaLink.dir, 'meta.md'))
      const verdict = gateToolCall(present(metaLink.workspace, path), real)
      expect(verdict?.kind).toBe('deny')
      if (verdict?.kind === 'deny') expect(verdict.reason).toContain('meta.md')
    } finally { metaLink.cleanup() }

    const draftsLink = fixture({ prd: PRD })
    const outsidePrd = join(mkdtempSync(join(tmpdir(), 'prd-gate-prd-')), 'prd.md')
    try {
      writeFileSync(outsidePrd, PRD.replace('[MR-001]', '[MR-999]'))
      rmSync(join(draftsLink.dir, 'drafts/prd.md'))
      symlinkSync(outsidePrd, join(draftsLink.dir, 'drafts/prd.md'))
      const verdict = gateToolCall(present(draftsLink.workspace, path), real)
      expect(verdict?.kind).toBe('deny')
      if (verdict?.kind === 'deny') expect(verdict.reason).toContain('drafts/prd.md')
    } finally { draftsLink.cleanup() }
  })

  it('cwd 解析不到 + 相对成品路径 → deny（不静默跳过）', () => {
    const verdict = gateToolCall({ name: 'present', arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, agent: undefined }, { ...badCheck, readFile: () => ({ kind: 'missing' }) })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') expect(verdict.reason).toContain('解析不到工作目录')
  })

  it('带重音盘根与带重音 slug 的交付物按真实路径读盘，不被规范化误判成 no-meta 放行；含不可见字符一律拒斥', () => {
    const rootAcc = mkdtempSync(join(tmpdir(), 'prd-gate-acc-'))
    const accentedWs = join(rootAcc, 'Ren\u00e9-ws')
    const dir = join(accentedWs, '.dsh-company', 'deliverables', 'caf\u00e9-launch')
    mkdirSync(join(dir, 'drafts'), { recursive: true })
    writeFileSync(join(dir, 'meta.md'), 'slug: demo\nnumbering: identity\n')
    writeFileSync(join(dir, 'drafts/mrd.md'), MRD)
    writeFileSync(join(dir, 'drafts/prd.md'), PRD)
    writeFileSync(join(dir, 'final.md'), '# final\n')
    try {
      const verdict = gateToolCall(present(accentedWs, join(dir, 'final.md')), {
        check: badCheck.check,
        readFile: readCompanyFileAt,
      })
      expect(verdict?.kind).toBe('deny')
      if (verdict?.kind === 'deny') expect(verdict.reason).toContain('caf\u00e9-launch')

      const invisible = gateToolCall(present(accentedWs, '.dsh-company/deliverables/demo/final\u200b.md'), {
        check: badCheck.check,
        readFile: readCompanyFileAt,
      })
      expect(invisible?.kind).toBe('deny')
      if (invisible?.kind === 'deny') expect(invisible.reason).toContain('invisible or Unicode bidirectional')
    } finally {
      rmSync(rootAcc, { recursive: true, force: true })
    }
  })
})

describe('registerPrdGate（真 ToolRuntime）', () => {
  const disposers: Array<() => Promise<void>> = []
  afterEach(async () => {
    while (disposers.length > 0) await disposers.pop()!()
  })

  function provideService(ctx: Context, name: string, value: unknown): void {
    const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
    provide.call(ctx, name, value)
  }

  function resultText(contentBlocks: readonly { readonly type: string; readonly text?: string }[]): string {
    return contentBlocks.filter(block => block.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
  }

  async function mount({
    overrides = {},
    cwd,
    withoutGet = false,
  }: {
    overrides?: Parameters<typeof registerPrdGate>[1]
    cwd?: string | undefined
    /** 抹掉注册期 `.get` 服务查询面（覆盖「查不到服务 → 回退 header.cwd」兜底）。 */
    withoutGet?: boolean
  } = {}) {
    const ensured: string[] = []
    let nextCalls = 0
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })

    ctx.tools.register(defineContentToolFixture({
      name: 'present',
      description: 'fixture present',
      parameters: {
        files: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: { path: { type: 'string' } },
          },
        },
      },
      async execute() {
        nextCalls += 1
        return [{ type: 'text', text: 'presented' }]
      },
    }))
    ctx.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'fixture write',
      parameters: { files: { type: 'array', items: { type: 'object', additionalProperties: true, properties: {} } } },
      async execute() {
        nextCalls += 1
        return [{ type: 'text', text: 'wrote' }]
      },
    }))

    if (cwd !== undefined) {
      provideService(ctx, 'workingDirectory', {
        get: () => {
          ensured.push('workingDirectory')
          return cwd
        },
      })
    }
    if (withoutGet) Object.defineProperty(ctx, 'get', { configurable: true, value: undefined })
    registerPrdGate(ctx, overrides)
    if (withoutGet) Reflect.deleteProperty(ctx, 'get')

    const harness = await mountAgentLoopTestHarness(ctx)
    const agents = new Map<string, Agent>()
    let callCounter = 0

    const getAgent = async (headerCwd?: string): Promise<Agent> => {
      const key = headerCwd === undefined ? '__none__' : headerCwd
      const existing = agents.get(key)
      if (existing !== undefined) return existing
      const created = await harness.create(
        SessionId(`prd-gate-${String(agents.size)}-${String(Date.now())}`),
        {},
        headerCwd === undefined ? {} : { cwd: headerCwd },
      )
      agents.set(key, created)
      return created
    }

    const callTool = async (
      name: string,
      args: unknown,
      headerCwd?: string,
      withoutAgent = false,
    ): Promise<{ readonly kind: 'allow' | 'deny'; readonly reason: string; readonly nextCalledDelta: number }> => {
      const before = nextCalls
      callCounter += 1
      const agent = withoutAgent ? undefined : await getAgent(headerCwd)
      const res = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`pg-${String(callCounter)}`),
        name,
        arguments: args,
        ...(agent === undefined ? {} : { agent }),
        signal: new AbortController().signal,
      })
      const delta = nextCalls - before
      if (res.isError) return { kind: 'deny', reason: res.error.message, nextCalledDelta: delta }
      return { kind: 'allow', reason: resultText(res.content), nextCalledDelta: delta }
    }

    return { ctx, callTool, ensured, dispose: () => ctx.fiber.dispose() }
  }

  it('allow / deny 两条路；内部抛错 → 脱敏 fail-closed 拒绝（绝不放行危险交付）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const allow = await mount({ overrides: { ...goodCheck, readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }) } })
      const verdict = await allow.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(verdict.kind).toBe('allow')
      expect(verdict.nextCalledDelta).toBe(1)

      const deny = await mount({ overrides: { ...badCheck, readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }) } })
      const denied = await deny.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(denied.kind).toBe('deny')
      expect(denied.nextCalledDelta).toBe(0)

      const throwing = await mount({ overrides: { readFile: () => { throw 'boom-str' } } })
      const failedClosed = await throwing.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(failedClosed.kind).toBe('deny')
      expect(failedClosed.nextCalledDelta).toBe(0)
      expect(failedClosed.reason).toContain('fail-closed')
      expect(failedClosed.reason).not.toContain('boom-str')

      const skipped = await allow.callTool('present', { files: [{ path: 'README.md' }] }, workspace)
      expect(skipped.kind).toBe('allow')
      const noCwdExec = await allow.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, undefined, true)
      expect(noCwdExec.kind).toBe('deny')
      const emptyCtxGate = new Context()
      expect(() => { registerPrdGate({ on: emptyCtxGate.on.bind(emptyCtxGate) } as never, { readFile: () => ({ kind: 'missing' }) }) }).not.toThrow()
      await emptyCtxGate.fiber.dispose()

      const defaultDeps = buildRealPrdGateDeps()
      expect(defaultDeps.readFile).toBe(readCompanyFileAt)
      expect(defaultDeps.text).toBeUndefined()
      expect(defaultDeps.contentDir).toBeUndefined()
      const tr = (zh: string): string => zh
      const customDeps = buildRealPrdGateDeps({ contentDir: '/tmp/content', text: tr, readFile: () => ({ kind: 'missing' }) })
      expect(customDeps.contentDir).toBe('/tmp/content')
      expect(customDeps.text).toBe(tr)
    } finally { cleanup() }
  })

  it('cd 后相对路径按 workingDirectory projection 解析（header.cwd 过期不再生效；get 抛错回退 header.cwd）', async () => {
    const old = fixture({ prd: PRD })
    const next = fixture({ prd: PRD.replace('[MR-001]', '[MR-999]') })
    try {
      const mounted = await mount({ cwd: next.workspace, overrides: { check: validateProductDocs, readFile: readCompanyFileAt } })
      const verdict = await mounted.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, old.workspace)
      expect(mounted.ensured).toHaveLength(1)
      expect(verdict.kind).toBe('deny')
      expect(verdict.reason).toContain('MR-999')

      const fallbackCtx = new Context()
      disposers.push(() => fallbackCtx.fiber.dispose())
      await mountAgentLoopTestDependencies(fallbackCtx, { tools: { mode: 'native' } })
      fallbackCtx.tools.register(defineContentToolFixture({
        name: 'present',
        description: 'fixture present',
        parameters: { files: { type: 'array', items: { type: 'object', additionalProperties: true, properties: {} } } },
        async execute() { return [{ type: 'text', text: 'ok' }] },
      }))
      provideService(fallbackCtx, 'workingDirectory', { get: () => { throw new Error('wd-fail') } })
      registerPrdGate(fallbackCtx, { check: validateProductDocs, readFile: readCompanyFileAt })
      const fallbackHarness = await mountAgentLoopTestHarness(fallbackCtx)
      const fallbackAgent = await fallbackHarness.create(SessionId('pg-wd-fail'), {}, { cwd: next.workspace })
      const res = await executeModelToolFixture(fallbackCtx, {
        callId: ToolCallId('pg-wd-fail-call'),
        name: 'present',
        arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] },
        agent: fallbackAgent,
        signal: new AbortController().signal,
      })
      expect(res.isError).toBe(true)
      if (res.isError) expect(res.error.message).toContain('MR-999')
    } finally {
      old.cleanup()
      next.cleanup()
    }
  })

  // 负例留证 2026-11-28：去掉 prd-gate 的 req/delivery/错位缺失 meta.md 校验或恢复静默空 catch {} ⇒ 本组用例红；修复后绿。BUG-421
  it('BUG-421：present 串联 /req check 与 /delivery check、拦错位 drafts/meta.md 且异常打 logger.warn', async () => {
    const STRS = '---\nlayer: StRS\ndefinition: headings\n---\n\n### REQ-002 利益相关方诉求\n- traces: [MR-001]\n'
    const VALID_PRD = PRD.replace('- traces: [REQ-001]', '- traces: [REQ-002]')
    const CONTENT_DIR = join(process.cwd(), 'packages/company-pack/content')
    const p = '.dsh-company/deliverables/2026-11-13-demo/final.md'

    // 1. project-services 缺交付文档 → deny（指出 /delivery check）
    const missingDelivery = fixture({
      meta: 'slug: demo\nnumbering: identity\ndeliveryMode: project-services\n',
      prd: VALID_PRD,
    })
    writeFileSync(join(missingDelivery.dir, 'drafts/strs.md'), STRS)
    try {
      const mounted = await mount({ overrides: { contentDir: CONTENT_DIR } })
      const verdict = await mounted.callTool('present', { files: [{ path: p }] }, missingDelivery.workspace)
      expect(verdict.kind).toBe('deny')
      expect(verdict.reason).toContain('/delivery check 2026-11-13-demo')
      expect(verdict.reason).toContain('SOW')
    } finally { missingDelivery.cleanup() }

    // 2. drafts/strs.md 有孤儿（缺 traces:）→ PRD check 过但 /req check 红 → deny
    const badReq = fixture({
      meta: 'slug: demo\nnumbering: identity\n',
      prd: VALID_PRD,
    })
    writeFileSync(join(badReq.dir, 'drafts/strs.md'), '---\nlayer: StRS\ndefinition: headings\n---\n\n### REQ-002 孤儿诉求\n')
    try {
      const mounted = await mount({ overrides: { contentDir: CONTENT_DIR } })
      const verdict = await mounted.callTool('present', { files: [{ path: p }] }, badReq.workspace)
      expect(verdict.kind).toBe('deny')
      expect(verdict.reason).toContain('/req check 2026-11-13-demo')
    } finally { badReq.cleanup() }

    // 3. meta.md 错放到 drafts/meta.md（根目录缺失）→ deny 指出错位
    const misplaced = fixture({ prd: VALID_PRD })
    rmSync(join(misplaced.dir, 'meta.md'))
    writeFileSync(join(misplaced.dir, 'drafts/meta.md'), 'slug: demo\nnumbering: identity\n')
    try {
      const mounted = await mount({ overrides: { contentDir: CONTENT_DIR } })
      const verdict = await mounted.callTool('present', { files: [{ path: p }] }, misplaced.workspace)
      expect(verdict.kind).toBe('deny')
      expect(verdict.reason).toContain('drafts/meta.md')
    } finally { misplaced.cleanup() }

    // 4. 异常不静默吞掉，通过真 ToolRuntime 返回脱敏 fail-closed 拒绝，且 logger 抛错不穿透
    const warned: unknown[][] = []
    const hostLeakPath = ['', 'Users', 'secret', 'path'].join('/')
    const throwingMount = await mount({
      overrides: {
        readFile: () => { throw new Error(`boom ${hostLeakPath}`) },
        logger: { warn: (...args: unknown[]) => { warned.push(args) } },
      },
    })
    const { workspace, cleanup } = fixture()
    try {
      const verdict = await throwingMount.callTool('present', { files: [{ path: p }] }, workspace)
      expect(verdict.kind).toBe('deny')
      expect(verdict.nextCalledDelta).toBe(0)
      expect(verdict.reason).toContain('fail-closed')
      expect(verdict.reason).not.toContain('boom')
      expect(verdict.reason).not.toContain(hostLeakPath)
      expect(warned.length).toBeGreaterThanOrEqual(1)

      const brokenLoggerMount = await mount({
        overrides: {
          readFile: () => { throw new Error(`boom ${hostLeakPath}`) },
          logger: { warn: () => { throw new Error('logger broken') } },
        },
      })
      const loggerSafeVerdict = await brokenLoggerMount.callTool('present', { files: [{ path: p }] }, workspace)
      expect(loggerSafeVerdict.kind).toBe('deny')
      expect(loggerSafeVerdict.reason).toContain('fail-closed')
      expect(loggerSafeVerdict.reason).not.toContain('logger broken')
    } finally {
      cleanup()
    }

    // 5. unsafe 文件读取与非 productized 旧动议交付缺项（>12 条截断 + listDrafts unsafe）
    const pRel = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    for (const badRel of ['drafts/meta.md', 'drafts/mrd.md', 'drafts/prd.md', 'drafts/strs.md']) {
      const v = gateToolCall(present('/w', pRel), {
        ...goodCheck,
        checkReq: () => ({ ok: true, skipped: false, reason: '', errors: [], warnings: [], layers: [], index: { definitions: [], edges: [], counts: { MR: 0, REQ: 0, IF: 0, TC: 0, AC: 0 }, matrix: {}, uncovered: [], exemptedNoGo: [] } }),
        readFile: (_r: string, rel: string): CompanyFileRead => {
          if (rel.endsWith(badRel)) return { kind: 'unsafe', reason: 'symlink' }
          if (badRel === 'drafts/meta.md') return { kind: 'missing' }
          if (rel.endsWith('/meta.md')) return { kind: 'text', text: 'slug: demo\nnumbering: identity\n' }
          if (rel.endsWith('/mrd.md')) return { kind: 'text', text: MRD }
          if (rel.endsWith('/prd.md')) return { kind: 'text', text: PRD }
          return { kind: 'missing' }
        },
      })
      expect(v?.kind, badRel).toBe('deny')
    }

    const unsafeDraftsDir = gateToolCall(present('/w', pRel), {
      ...goodCheck,
      checkReq: () => ({ ok: true, skipped: false, reason: '', errors: [], warnings: [], layers: [], index: { definitions: [], edges: [], counts: { MR: 0, REQ: 0, IF: 0, TC: 0, AC: 0 }, matrix: {}, uncovered: [], exemptedNoGo: [] } }),
      listDrafts: () => ({ kind: 'unsafe', reason: 'dir-symlink' }),
      readFile: texts({ meta: 'slug: demo\nnumbering: identity\n', mrd: MRD, prd: PRD }),
    })
    expect(unsafeDraftsDir?.kind).toBe('deny')

    const legacyNonProd = gateToolCall(present('/w', pRel), {
      ...goodCheck,
      contentDir: CONTENT_DIR,
      readFile: texts({ meta: 'slug: demo\ndeliveryMode: managed-service\n' }),
    })
    expect(legacyNonProd?.kind).toBe('deny')
    if (legacyNonProd?.kind === 'deny') expect(legacyNonProd.reason).toContain('/delivery check 2026-11-13-demo')

    // 6. 缺 meta.md 但 mrd+prd 已在场 → deny；缺 meta 时 mrd unsafe → deny；未知 deliveryMode → deny；非数组 files → allow
    expect(gateToolCall(present('/w', pRel), { ...goodCheck, readFile: texts({ mrd: MRD, prd: PRD }) })?.kind).toBe('deny')
    expect(gateToolCall(present('/w', pRel), {
      ...goodCheck,
      readFile: (_r: string, rel: string): CompanyFileRead => (rel.endsWith('drafts/mrd.md') ? { kind: 'unsafe', reason: 'symlink' } : { kind: 'missing' }),
    })?.kind).toBe('deny')
    expect(gateToolCall(present('/w', pRel), {
      ...goodCheck,
      contentDir: CONTENT_DIR,
      readFile: texts({ meta: 'slug: demo\ndeliveryMode: unknown-mode\nnumbering: identity\n', mrd: MRD, prd: PRD }),
    })?.kind).toBe('deny')
    expect(gateToolCall({ name: 'present', arguments: null, agent: undefined }, { ...goodCheck, readFile: texts({}) })).toBeUndefined()
    expect(gateToolCall({ name: 'present', arguments: { files: 'bad' }, agent: undefined }, { ...goodCheck, readFile: texts({}) })).toBeUndefined()
  })

  // 负例留证 2026-12-04：BUG-467
  it('BUG-467：大小写混写 .DSH-COMPANY/Deliverables/demo/FINAL.MD 仍被 prd-gate 拦截并执行校验', () => {
    const { workspace, cleanup } = fixture({
      meta: 'slug: demo\nnumbering: identity\n',
      prd: '# PRD\n\nno req ids\n',
    })
    try {
      const { readFileSync: rfs } = process.getBuiltinModule('node:fs')
      const verdict = gateToolCall(
        {
          name: 'present',
          cwd: workspace,
          arguments: { files: [{ path: '.DSH-COMPANY/Deliverables/2026-11-13-demo/FINAL.MD' }] },
        },
        {
          check: validateProductDocs,
          readFile: (root, rel) => {
            try { return { kind: 'text', text: rfs(join(root, rel), 'utf8') } } catch { return { kind: 'missing' } }
          },
        },
      )
      expect(verdict?.kind).toBe('deny')
    } finally {
      cleanup()
    }
  })

  // 负例留证 2026-12-04：BUG-494
  it('BUG-494：prd-gate 与 /req check 共用 productType rules，拦截退役前缀与不支持层并按包默认层收敛', () => {
    const CONTENT_DIR = join(process.cwd(), 'packages/company-pack/content')
    const p = '.dsh-company/deliverables/2026-11-13-demo/final.md'
    const STRS = '---\nlayer: StRS\ndefinition: headings\n---\n\n### REQ-001 诉求\n- traces: [MR-001]\n'
    const PRD_OK = '---\nlayer: PRD\ndefinition: headings\n---\n\n## Slices\n| slice | Goal | Requirements (explicit ids) | Exit condition |\n|---|---|---|---|\n| S1 | 闭环 | REQ-002 | ok |\n\n### REQ-002 功能\n- userStory: 作为用户我要它\n- acceptance:\n  - AC-002-1\n    - given: g\n    - when: w\n    - then: t\n- source: [MR-001]\n- traces: [REQ-001]\n- slice: S1\n- type: functional\n- priority: P0\n- status: draft\n- verification: test\n- dependsOn: []\n- openQuestions: []\n- changeLog: []\n'
    const PRD_RETIRED = PRD_OK.replace('### REQ-002 功能', '### PRD-002 功能').replace('REQ-002 | ok', 'PRD-002 | ok')

    const verdict = gateToolCall(present('/w', p), {
      check: validateProductDocs,
      checkReq: checkRequirements,
      contentDir: CONTENT_DIR,
      readFile: texts({
        meta: 'slug: demo\nnumbering: identity\nproductType: business-software\n',
        mrd: MRD,
        strs: STRS,
        prd: PRD_RETIRED,
      }),
    })
    expect(verdict?.kind).toBe('deny')
    if (verdict?.kind === 'deny') expect(verdict.reason).toContain('PRD-002')

    const okVerdict = gateToolCall(present('/w', p), {
      check: validateProductDocs,
      checkReq: checkRequirements,
      contentDir: CONTENT_DIR,
      readFile: texts({
        meta: 'slug: demo\nnumbering: identity\nproductType: business-software\n',
        mrd: MRD,
        strs: STRS,
        prd: PRD_OK,
      }),
    })
    expect(okVerdict).toBeUndefined()
  })

  // 负例留证 2026-12-05：BUG-528
  it('BUG-528：工作区内目录或文件 symlink 指向坏 PRD 交付物时仍触发交付前校验并 deny', () => {
    const PRD_BAD = PRD.replace('source: [MR-001]', 'source: [MR-999]')
    const { workspace, dir, cleanup } = fixture({ prd: PRD_BAD })
    try {
      symlinkSync(dir, join(workspace, 'out'))
      symlinkSync(join(dir, 'final.md'), join(workspace, 'linked-final.md'))
      const CONTENT_DIR = join(process.cwd(), 'packages/company-pack/content')
      const viaDirSym = gateToolCall(
        { name: 'present', arguments: { files: [{ path: 'out/final.md' }] }, cwd: workspace },
        { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, contentDir: CONTENT_DIR },
      )
      expect(viaDirSym?.kind).toBe('deny')
      const viaFileSym = gateToolCall(
        { name: 'present', arguments: { files: [{ path: 'linked-final.md' }] }, cwd: workspace },
        { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, contentDir: CONTENT_DIR },
      )
      expect(viaFileSym?.kind).toBe('deny')
      mkdirSync(join(workspace, 'sub'), { recursive: true })
      const fromSubdir = gateToolCall(
        { name: 'present', arguments: { files: [{ path: '../out/final.md' }] }, cwd: join(workspace, 'sub') },
        { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, contentDir: CONTENT_DIR },
      )
      expect(fromSubdir?.kind).toBe('deny')
      expect((fromSubdir as { readonly reason?: string } | undefined)?.reason).toContain('PRD')
    } finally {
      cleanup()
    }
  })

  // 负例留证 2026-12-05：BUG-543
  it('BUG-543：json-ledger 含 null 或 checkReq 抛错时不穿透 prd-gate 绕过既有交付闸门', () => {
    const BAD_MRD = '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\nnull\n```\n'
    const BAD_PRD = '---\nlayer: PRD\ndefinition: headings\n---\n\n# broken PRD missing everything\n'
    const { workspace, cleanup } = fixture({ mrd: BAD_MRD, prd: BAD_PRD })
    try {
      const CONTENT_DIR = join(process.cwd(), 'packages/company-pack/content')
      const viaNullJson = gateToolCall(
        { name: 'present', arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, cwd: workspace },
        { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, contentDir: CONTENT_DIR },
      )
      expect(viaNullJson?.kind).toBe('deny')

      const viaThrowingReq = gateToolCall(
        { name: 'present', arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, cwd: workspace },
        { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: () => { throw new TypeError('boom') }, contentDir: CONTENT_DIR },
      )
      expect(viaThrowingReq?.kind).toBe('deny')
      expect((viaThrowingReq as { readonly reason?: string } | undefined)?.reason).toContain('boom')
      const outsidePath = join(workspace, 'outside-plain.md')
      writeFileSync(outsidePath, '# plain\n')
      expect(deliverableOf(outsidePath, undefined)).toBeUndefined()
    } finally {
      cleanup()
    }
  })

  // 覆盖率补钉 2026-12-14：ctx 没有 `.get` 服务查询面时按 header.cwd 退化（经真 ToolRuntime pre-execute fallback）。
  it('ctx 没有 get 服务查询面 → 按 header.cwd 退化（不炸闸门）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const gated = await mount({
        withoutGet: true,
        overrides: { ...goodCheck, readFile: texts({ meta: 'numbering: identity\n', mrd: MRD, prd: PRD }) },
      })
      const verdict = await gated.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(verdict.kind).toBe('allow')
      expect(verdict.nextCalledDelta).toBe(1)
    } finally { cleanup() }
  })

  it('内部异常 fail-closed 拒斥随公司语言本地化，且不泄漏原始异常路径', async () => {
    const { workspace, cleanup } = fixture()
    const hostLeak = ['', 'Users', 'alice', 'secret.txt'].join('/')
    try {
      const en = await mount({ overrides: { readFile: () => { throw new Error(`io boom ${hostLeak}`) }, text: (_zh, e) => e } })
      const enDeny = await en.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(enDeny.kind).toBe('deny')
      expect(enDeny.reason).toContain('Pre-present verification encountered an internal error')
      expect(enDeny.reason).toContain('fail-closed')
      expect(enDeny.reason).not.toMatch(/[\u3400-\u9fff]/u)
      expect(enDeny.reason).not.toContain('io boom')
      expect(enDeny.reason).not.toContain(hostLeak)

      const zh = await mount({ overrides: { readFile: () => { throw new Error('io boom') } } })
      const zhDeny = await zh.callTool('present', { files: [{ path: '.dsh-company/deliverables/2026-11-13-demo/final.md' }] }, workspace)
      expect(zhDeny.kind).toBe('deny')
      expect(zhDeny.reason).toContain('交付前 PRD 校验内部异常')
      expect(zhDeny.reason).toContain('fail-closed')
      expect(zhDeny.reason).not.toContain('io boom')
    } finally { cleanup() }
  })

  it('非 present 工具在 cwd 解析前快速返回，不读取 workingDirectory 服务', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const gated = await mount({ cwd: workspace, overrides: { ...goodCheck, readFile: texts({ meta: 'numbering: identity\n' }) } })
      const verdict = await gated.callTool('write', { files: [] }, workspace)
      expect(verdict.kind).toBe('allow')
      expect(verdict.nextCalledDelta).toBe(1)
      expect(gated.ensured).toHaveLength(0)
    } finally { cleanup() }
  })
})

// 覆盖率补钉 2026-12-14（只加 keyless 行为用例，不改生产代码）：词法路径段归一、presentedPaths 非对象元素、
// 同盘同 slug 去重、相对 cwd 拼不出盘根、根级 `/` 盘、`..` 回退出 deliverables，以及 req/delivery 的
// 不安全读面、类型解析与截断分支。
describe('交付闸门覆盖率补钉', () => {
  const PACK_CONTENT = join(process.cwd(), 'packages/company-pack/content')
  const P = '.dsh-company/deliverables/2026-11-13-demo/final.md'
  const IDENTITY_META = 'slug: demo\nnumbering: identity\n'

  it('presentedPaths：非对象/空 path 元素被跳过；同盘同 slug 第二份不再重复校验', () => {
    const verdict = gateToolCall({
      name: 'present',
      cwd: '/w',
      arguments: { files: [null, 'junk', { description: 'no path' }, { path: `/w/${P}` }, { path: `/w/${P}` }] },
    }, { ...goodCheck, readFile: texts({ meta: IDENTITY_META, mrd: MRD, prd: PRD }) })
    expect(verdict).toBeUndefined()
  })

  it('路径段 `.`/空段被跳过，根级盘根不多拼斜杠', () => {
    expect(deliverableOf('/w/./.dsh-company/deliverables/2026-11-13-demo/final.md', undefined)?.dir)
      .toBe('/w/.dsh-company/deliverables/2026-11-13-demo')
    expect(deliverableOf('/w//.dsh-company/deliverables/2026-11-13-demo/final.md', undefined)?.dir)
      .toBe('/w/.dsh-company/deliverables/2026-11-13-demo')
    expect(deliverableOf('/.dsh-company/deliverables/2026-11-13-demo/final.md', undefined)?.dir)
      .toBe('/.dsh-company/deliverables/2026-11-13-demo')
  })

  it('`.dsh-company` 末尾 / 相对 deliverables 根 / `..` 回退出 deliverables → 不成品并讲清原因', () => {
    expect(deliverableOf('/w/.dsh-company', undefined)).toBeUndefined()
    expect(deliverableOf('.dsh-company/deliverables', '/w')).toBeUndefined()

    const rootOnly = gateToolCall(present('/w', '.dsh-company/deliverables'), { ...goodCheck, readFile: texts({}) })
    expect(rootOnly?.kind).toBe('deny')
    if (rootOnly?.kind === 'deny') expect(rootOnly.reason).toContain('<slug>')

    const escape = gateToolCall(present('/w', '.dsh-company/deliverables/../evil/final.md'), { ...goodCheck, readFile: texts({}) })
    expect(escape?.kind).toBe('deny')
    if (escape?.kind === 'deny') expect(escape.reason).toContain('回退出了 deliverables')
  })

  it('相对 cwd 拼不出盘根：成品形状 → missing-cwd；非成品 → 放行', () => {
    const missing = gateToolCall(present('/w', P, 'relative/ws'), { ...goodCheck, readFile: texts({}) })
    expect(missing?.kind).toBe('deny')
    if (missing?.kind === 'deny') expect(missing.reason).toContain('解析不到工作目录')
    expect(gateToolCall(present('/w', 'notes/x.md', 'relative/ws'), { ...goodCheck, readFile: texts({}) })).toBeUndefined()
  })

  it('req 判据：kb/company.md 不安全、未知 productType、层不支持、checkReq 抛非 Error', () => {
    const kbUnsafe = gateToolCall(present('/w', P), {
      ...goodCheck,
      checkReq: checkRequirements,
      readFile: (_root, rel): CompanyFileRead => {
        if (rel.endsWith('kb/company.md')) return { kind: 'unsafe', reason: 'symlink' }
        if (rel.endsWith('/meta.md')) return { kind: 'text', text: IDENTITY_META }
        if (rel.includes('/drafts/mrd.md')) return { kind: 'text', text: MRD }
        return { kind: 'missing' }
      },
    })
    expect(kbUnsafe?.kind).toBe('deny')
    if (kbUnsafe?.kind === 'deny') expect(kbUnsafe.reason).toContain('kb/company.md')

    const unknownType = gateToolCall(present('/w', P), {
      ...goodCheck,
      checkReq: checkRequirements,
      contentDir: PACK_CONTENT,
      readFile: texts({ meta: 'slug: demo\nnumbering: identity\nproductType: no-such-type\n', mrd: MRD, prd: PRD }),
    })
    expect(unknownType?.kind).toBe('deny')
    if (unknownType?.kind === 'deny') expect(unknownType.reason).toContain('no-such-type')

    const badLayer = gateToolCall(present('/w', P), {
      ...goodCheck,
      checkReq: checkRequirements,
      contentDir: PACK_CONTENT,
      readFile: texts({ meta: 'slug: demo\nnumbering: identity\nproductType: business-software\nlayers: [SyRS]\n', mrd: MRD, prd: PRD }),
    })
    expect(badLayer?.kind).toBe('deny')
    if (badLayer?.kind === 'deny') expect(badLayer.reason).toContain('SyRS')

    const reqBoom = gateToolCall(present('/w', P), {
      ...goodCheck,
      checkReq: () => { throw 'req-boom' },
      contentDir: PACK_CONTENT,
      readFile: texts({ meta: IDENTITY_META, mrd: MRD, prd: PRD }),
    })
    expect(reqBoom?.kind).toBe('deny')
    if (reqBoom?.kind === 'deny') expect(reqBoom.reason).toContain('req-boom')
  })

  it('自定义文档层产品类型 → 跳过 /req 五层校验（判据不双源）', () => {
    const content = mkdtempSync(join(tmpdir(), 'prd-gate-custom-'))
    try {
      mkdirSync(join(content, 'product-types', 'custom-docs'), { recursive: true })
      writeFileSync(join(content, 'product-types', 'custom-docs', 'check-rules.json'), JSON.stringify({
        productType: 'custom-docs',
        layers: ['MRD', 'THREAT_MODEL'],
        files: { MRD: 'mrd.md' },
      }))
      const verdict = gateToolCall(present('/w', P), {
        ...goodCheck,
        checkReq: checkRequirements,
        contentDir: content,
        readFile: texts({ meta: 'slug: demo\nnumbering: identity\nproductType: custom-docs\n', mrd: MRD, prd: PRD }),
      })
      expect(verdict).toBeUndefined()
    } finally {
      rmSync(content, { recursive: true, force: true })
    }
  })

  it('meta 缺失但 drafts/prd.md 不安全 → deny；PRD 错误超过 12 条补「+N more」', () => {
    const unsafePrd = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: (_root, rel): CompanyFileRead => (rel.endsWith('/drafts/prd.md') ? { kind: 'unsafe', reason: 'symlink' } : { kind: 'missing' }),
    })
    expect(unsafePrd?.kind).toBe('deny')
    if (unsafePrd?.kind === 'deny') expect(unsafePrd.reason).toContain('drafts/prd.md')

    const rootDoc = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: (_root, rel): CompanyFileRead => {
        if (rel.endsWith('/meta.md')) return { kind: 'text', text: IDENTITY_META }
        if (rel.endsWith('/drafts/mrd.md') || rel.endsWith('/drafts/prd.md')) return { kind: 'missing' }
        if (rel.endsWith('/mrd.md')) return { kind: 'unsafe', reason: 'symlink' }
        return { kind: 'missing' }
      },
    })
    expect(rootDoc?.kind).toBe('deny')
    if (rootDoc?.kind === 'deny') expect(rootDoc.reason).toContain('mrd.md')

    const many = gateToolCall(present('/w', P), {
      check: () => ({ ok: false, errors: Array.from({ length: 13 }, (_, i) => `REQ-0${String(i)} bad`), mrdCount: 1, reqCount: 1, acCount: 1 }),
      readFile: texts({ meta: IDENTITY_META, mrd: MRD, prd: PRD }),
    })
    expect(many?.kind).toBe('deny')
    if (many?.kind === 'deny') {
      expect(many.reason).toContain('+1 more')
      expect(many.reason).toContain('/prd check 2026-11-13-demo')
    }
  })

  it('非 productized 交付：文档读面不安全 → deny；齐全且含必需小节 → 放行', () => {
    const SECTIONS = [
      '## 2. Service hours and availability',
      '## 3. Response and recovery',
      '## Tiers / packages',
      '## 4. On-call and escalation',
      '## Postmortem rules',
      '## 1. SLA actuals',
      '## 3. Exit / handover',
    ].join('\n')
    const managedMeta = 'slug: demo\nnumbering: identity\ndeliveryMode: managed-service\n'

    const unsafeDoc = gateToolCall(present('/w', P), {
      ...goodCheck,
      contentDir: PACK_CONTENT,
      readFile: (_root, rel): CompanyFileRead => {
        if (rel.endsWith('/meta.md')) return { kind: 'text', text: managedMeta }
        if (rel.endsWith('/drafts/sla.md')) return { kind: 'unsafe', reason: 'symlink' }
        if (rel.includes('/drafts/mrd.md')) return { kind: 'text', text: MRD }
        if (rel.includes('/drafts/prd.md')) return { kind: 'text', text: PRD }
        return { kind: 'missing' }
      },
    })
    expect(unsafeDoc?.kind).toBe('deny')
    if (unsafeDoc?.kind === 'deny') expect(unsafeDoc.reason).toContain('sla.md')

    const okDelivery = gateToolCall(present('/w', P), {
      ...goodCheck,
      contentDir: PACK_CONTENT,
      readFile: (_root, rel): CompanyFileRead => {
        if (rel.endsWith('/meta.md')) return { kind: 'text', text: managedMeta }
        if (rel.includes('/drafts/mrd.md')) return { kind: 'text', text: MRD }
        if (rel.includes('/drafts/prd.md')) return { kind: 'text', text: PRD }
        if (rel.includes('/drafts/')) return { kind: 'text', text: SECTIONS }
        return { kind: 'missing' }
      },
    })
    expect(okDelivery).toBeUndefined()
  })

  it('旧动议交付缺项超过 12 条 → 截断并补「+N more」；en 面不回显 zh 问题串', () => {
    const content = mkdtempSync(join(tmpdir(), 'prd-gate-bulk-'))
    try {
      mkdirSync(join(content, 'delivery-modes', 'bulk-mode'), { recursive: true })
      const documents = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [
        `DOC${String(i)}`,
        { file: `drafts/doc-${String(i)}.md`, owner: 'COO', template: `templates/doc-${String(i)}.md` },
      ]))
      writeFileSync(join(content, 'delivery-modes', 'bulk-mode', 'delivery-rules.json'), JSON.stringify({
        deliveryMode: 'bulk-mode',
        kind: 'delivery',
        entry: 'overview.md',
        documents,
      }))
      const legacyMeta = 'slug: demo\ndeliveryMode: bulk-mode\n'
      const zh = gateToolCall(present('/w', P), {
        ...goodCheck,
        contentDir: content,
        readFile: texts({ meta: legacyMeta }),
      })
      expect(zh?.kind).toBe('deny')
      if (zh?.kind === 'deny') {
        expect(zh.reason).toContain('+2 more')
        expect(zh.reason).toContain('/delivery check 2026-11-13-demo')
      }

      const en = gateToolCall(present('/w', P), {
        ...goodCheck,
        contentDir: content,
        text: (_zh, e) => e,
        readFile: texts({ meta: legacyMeta }),
      })
      expect(en?.kind).toBe('deny')
      if (en?.kind === 'deny') {
        expect(en.reason).toContain('validation problem')
        expect(en.reason).not.toMatch(/[\u3400-\u9fff]/u)
      }
    } finally {
      rmSync(content, { recursive: true, force: true })
    }
  })

  it('工作区内目录软链指向盘外交付物 → 不算成品，deny 逃逸', () => {
    const ws = mkdtempSync(join(tmpdir(), 'prd-gate-escape-ws-'))
    const outside = mkdtempSync(join(tmpdir(), 'prd-gate-escape-out-'))
    try {
      mkdirSync(join(outside, '.dsh-company/deliverables/demo/drafts'), { recursive: true })
      writeFileSync(join(outside, '.dsh-company/deliverables/demo/meta.md'), 'numbering: identity\n')
      writeFileSync(join(outside, '.dsh-company/deliverables/demo/drafts/mrd.md'), MRD)
      writeFileSync(join(outside, '.dsh-company/deliverables/demo/drafts/prd.md'), PRD)
      symlinkSync(join(outside, '.dsh-company/deliverables/demo'), join(ws, 'out'))
      const verdict = gateToolCall(
        { name: 'present', arguments: { files: [{ path: 'out/final.md' }] }, cwd: ws },
        { check: validateProductDocs, readFile: readCompanyFileAt },
      )
      expect(verdict?.kind).toBe('deny')
      if (verdict?.kind === 'deny') expect(verdict.reason).toContain('逃出了当前工作区')
    } finally {
      rmSync(ws, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-20：BUG-801 —— `prd-gate` 忽略 `deliverables-archive/` ⇒ 归档目录 `final.md` 绕过门禁放行（红）。
  it('BUG-801：present 指向 deliverables-archive 不得绕过 prd-gate', () => {
    const ws = mkdtempSync(join(tmpdir(), 'prd-gate-arch-'))
    try {
      const arch = join(ws, '.dsh-company/deliverables-archive/2026-12-20-deal')
      mkdirSync(arch, { recursive: true })
      writeFileSync(join(arch, 'final.md'), '# Final\n')
      const verdict = gateToolCall(
        present(ws, '.dsh-company/deliverables-archive/2026-12-20-deal/final.md'),
        { check: validateProductDocs, readFile: readCompanyFileAt },
      )
      expect(verdict?.kind).toBe('deny')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1089 —— prd-gate.ts 用 findIndex 定位 .dsh-company，祖先目录同名时绕过整套 present 质量门禁（红）。
  it('BUG-1089：祖先目录名为 .dsh-company 或尾部含诱饵 .dsh-company 时仍对交付物执行校验', () => {
    const outer = mkdtempSync(join(tmpdir(), 'bug1089-'))
    const ws = join(outer, '.dsh-company', 'proj')
    try {
      const target = join(ws, '.dsh-company/deliverables/red-motion/final.md')
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, '# Final\n')
      let readCount = 0
      const mockRead = (_companyRoot: string, rel: string) => {
        readCount += 1
        if (rel.endsWith('/meta.md')) return { kind: 'text' as const, text: 'numbering: identity\n' }
        if (rel.endsWith('/mrd.md')) return { kind: 'text' as const, text: '# MRD\n' }
        if (rel.endsWith('/prd.md')) return { kind: 'text' as const, text: '# PRD\n' }
        return { kind: 'missing' as const }
      }
      const verdict = gateToolCall(
        present(ws, '.dsh-company/deliverables/red-motion/final.md'),
        { check: () => ({ ok: false, errors: ['missing prd'], mrdCount: 0, reqCount: 0, acCount: 0 }), readFile: mockRead },
      )
      expect(readCount).toBeGreaterThan(0)
      expect(verdict?.kind).toBe('deny')

      const decoy = gateToolCall(
        present(ws, '.dsh-company/deliverables/red-motion/drafts/.dsh-company/final.md'),
        { check: () => ({ ok: false, errors: ['missing prd'], mrdCount: 0, reqCount: 0, acCount: 0 }), readFile: mockRead },
      )
      expect(decoy?.kind).toBe('deny')
    } finally {
      rmSync(outer, { recursive: true, force: true })
    }
  })

  it('W3-S2：meta.md 残留 to-fill / <lowercase-placeholder> 在 numbering 早退前即拦截；合法 HTML/链接与最小旧 meta 放行', () => {
    const withToFill = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: to-fill\nresult: accepted\n' }),
    })
    expect(withToFill?.kind).toBe('deny')
    if (withToFill?.kind === 'deny') expect(withToFill.reason).toContain('to-fill')

    const withAngle = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: <lowercase-slug>\nresult: accepted\n' }),
    })
    expect(withAngle?.kind).toBe('deny')
    if (withAngle?.kind === 'deny') expect(withAngle.reason).toContain('<lowercase-slug>')

    // 无 numbering 的合法极简 meta + 多行 HTML 注释/URL 不误杀；大写与全角竖线模板占位符必拦
    const cleanMinimal = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: demo\n<!-- multi-line\n<placeholder> to-fill\n-->\nnote: see <https://example.com> <br>\n' }),
    })
    expect(cleanMinimal).toBeUndefined()

    const upperTemplate = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: demo\nkickoff: <YYYY-MM-DD — real date>\ntype: <decision｜production｜diagnostic｜qa>\n' }),
    })
    expect(upperTemplate?.kind).toBe('deny')
  })

  it('W3-S2：quality-loop/ 存在时校验多轮 artifact-sha256、防逃逸、缺产物 fail-closed 与跨轮处置承接', async () => {
    const { createHash } = await import('node:crypto')
    const { listCompanyDraftsAt } = await import('../../../packages/company-pack/src/host/run-bundle/company-root.ts')
    const ws = mkdtempSync(join(tmpdir(), 'prd-gate-ql-'))
    try {
      const deliv = join(ws, '.dsh-company/deliverables/m-ql')
      const ql = join(deliv, 'quality-loop')
      mkdirSync(join(deliv, 'drafts'), { recursive: true })
      mkdirSync(ql, { recursive: true })
      mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/kb/org.md'), '# Org\n', 'utf8')
      const prdV1 = '# PRD v1\n'
      const prdV2 = '# PRD v2 fixed\n'
      writeFileSync(join(deliv, 'meta.md'), 'slug: m-ql\nresult: accepted\n', 'utf8')
      writeFileSync(join(deliv, 'final.md'), '# Final\n', 'utf8')
      writeFileSync(join(deliv, 'drafts/prd.md'), prdV1, 'utf8')
      // 英文 `Artifact path` 行必须命中 drafts/prd.md
      writeFileSync(join(ql, 'brief.md'), '| Artifact path | drafts/prd.md |\n', 'utf8')

      const bodyR1 = '## Verdict: fail\n- F1 [RT-01][blocker] missing trace\n'
      const bodyR1Sha = createHash('sha256').update(bodyR1.replace(/\s+$/u, ''), 'utf8').digest('hex')
      const artV1Sha = createHash('sha256').update(prdV1, 'utf8').digest('hex')
      const artV2Sha = createHash('sha256').update(prdV2, 'utf8').digest('hex')

      // 1. 损坏 body-sha256 → 拦截
      writeFileSync(
        join(ql, 'verdict-r1.md'),
        `<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 body-sha256=deadbeef artifact-sha256=${artV1Sha} -->\n${bodyR1}`,
        'utf8',
      )
      const badBody = gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(badBody?.kind).toBe('deny')
      if (badBody?.kind === 'deny') expect(badBody.reason).toContain('body-sha256')

      // 2. body-sha256 正确但未处置 blocker → 拦截
      writeFileSync(
        join(ql, 'verdict-r1.md'),
        `<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 body-sha256=${bodyR1Sha} artifact-sha256=${artV1Sha} -->\n${bodyR1}`,
        'utf8',
      )
      const openBlocker = gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(openBlocker?.kind).toBe('deny')
      if (openBlocker?.kind === 'deny') expect(openBlocker.reason).toContain('unresolved blocker')

      // 3. R2 升级：写 dispositions-r1.md（无尾竖线）+ 更新 drafts/prd.md 到 v2 + verdict-r2 绑定 v2 → 放行（r1 旧 artifact-sha256 不阻断）
      writeFileSync(join(ql, 'dispositions-r1.md'), '| 发现 | 处置 | 说明\n|---|---|---\n| F1 | fixed | 已补齐\n', 'utf8')
      writeFileSync(join(deliv, 'drafts/prd.md'), prdV2, 'utf8')
      const bodyR2 = '## Verdict: pass\n- F1 [RT-01][blocker] resolved in r2\n'
      const bodyR2Sha = createHash('sha256').update(bodyR2.replace(/\s+$/u, ''), 'utf8').digest('hex')
      writeFileSync(
        join(ql, 'verdict-r2.md'),
        `<!-- quality-loop: round=2 session=s2 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 body-sha256=${bodyR2Sha} artifact-sha256=${artV2Sha} -->\n${bodyR2}`,
        'utf8',
      )
      expect(gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })).toBeUndefined()

      // 4. 裁决后篡改 drafts/prd.md → artifact-sha256 拦截
      writeFileSync(join(deliv, 'drafts/prd.md'), '# PRD v3 TAMPERED\n', 'utf8')
      const tampered = gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(tampered?.kind).toBe('deny')
      if (tampered?.kind === 'deny') expect(tampered.reason).toContain('artifact-sha256')

      // 5. artifact= 越界逃出 deliverables/<slug>/ → unsafe 拦截
      writeFileSync(
        join(ql, 'verdict-r2.md'),
        `<!-- quality-loop: round=2 session=s2 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 artifact=../../kb/org.md body-sha256=${bodyR2Sha} artifact-sha256=${artV2Sha} -->\n${bodyR2}`,
        'utf8',
      )
      const escaped = gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(escaped?.kind).toBe('deny')
      if (escaped?.kind === 'deny') expect(escaped.reason).toContain('escapes deliverables/m-ql')

      // 6. 声明 artifact-sha256 但目标文件缺失 → fail-closed 拦截
      writeFileSync(
        join(ql, 'verdict-r2.md'),
        `<!-- quality-loop: round=2 session=s2 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 artifact=drafts/missing.md body-sha256=${bodyR2Sha} artifact-sha256=${artV2Sha} -->\n${bodyR2}`,
        'utf8',
      )
      const missingArt = gateToolCall(present(ws, '.dsh-company/deliverables/m-ql/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(missingArt?.kind).toBe('deny')
      if (missingArt?.kind === 'deny') expect(missingArt.reason).toContain('is missing')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  it('meta 围栏内占位符与空尖括号不误报；deliveryMode 标量语法错 → deny', () => {
    const fencedMeta = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: demo\nnote: <> <   >\n```\nto-fill <placeholder>\n```\n' }),
    })
    expect(fencedMeta).toBeUndefined()

    const badDeliveryMode = gateToolCall(present('/w', P), {
      ...goodCheck,
      readFile: texts({ meta: 'slug: demo\ndeliveryMode: "unterminated\n' }),
    })
    expect(badDeliveryMode?.kind).toBe('deny')
    if (badDeliveryMode?.kind === 'deny') expect(badDeliveryMode.reason).toContain('deliveryMode')
  })

  it('quality-loop 坏头、越界 artifact 路径、rebut/空说明处置，及前缀符号链接回退', async () => {
    const { createHash } = await import('node:crypto')
    const { listCompanyDraftsAt } = await import('../../../packages/company-pack/src/host/run-bundle/company-root.ts')
    const ws = mkdtempSync(join(tmpdir(), 'prd-gate-edge-'))
    try {
      const deliv = join(ws, '.dsh-company/deliverables/m-edge')
      const ql = join(deliv, 'quality-loop')
      mkdirSync(join(deliv, 'drafts'), { recursive: true })
      mkdirSync(ql, { recursive: true })
      writeFileSync(join(deliv, 'meta.md'), 'slug: m-edge\nresult: accepted\n', 'utf8')
      writeFileSync(join(deliv, 'final.md'), '# Final\n', 'utf8')
      writeFileSync(join(deliv, 'drafts/prd.md'), '# PRD\n', 'utf8')

      // 1. 缺 quality-loop 头 → invalid verdict header
      writeFileSync(join(ql, 'verdict-r1.md'), '## Verdict: fail\nno header\n', 'utf8')
      const badHeader = gateToolCall(present(ws, '.dsh-company/deliverables/m-edge/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(badHeader?.kind).toBe('deny')
      if (badHeader?.kind === 'deny') expect(badHeader.reason).toContain('invalid verdict header')

      // 2. artifact 含越界相对段触发 resolveCompanySegments 抛错 → unsafe invalid
      const body = '## Verdict: pass\n- F1 [RT-01][blocker] rebutted\n- F2 [RT-02][blocker] blank note\n'
      const bodySha = createHash('sha256').update(body.replace(/\s+$/u, ''), 'utf8').digest('hex')
      const artSha = createHash('sha256').update('# PRD\n', 'utf8').digest('hex')
      writeFileSync(
        join(ql, 'verdict-r1.md'),
        `<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 artifact=../../../../etc/passwd body-sha256=${bodySha} artifact-sha256=${artSha} -->\n${body}`,
        'utf8',
      )
      const invalidArtifact = gateToolCall(present(ws, '.dsh-company/deliverables/m-edge/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(invalidArtifact?.kind).toBe('deny')
      if (invalidArtifact?.kind === 'deny') expect(invalidArtifact.reason).toContain('is invalid')

      // 3. rebut 带说明可解除 F1；fixed 空说明不得解除 F2
      writeFileSync(
        join(ql, 'verdict-r1.md'),
        `<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 body-sha256=${bodySha} -->\n${body}`,
        'utf8',
      )
      writeFileSync(join(ql, 'dispositions-r1.md'), '| F1 | rebut | out of scope |\n| F2 | fixed |   |\n', 'utf8')
      const partial = gateToolCall(present(ws, '.dsh-company/deliverables/m-edge/final.md'), {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listQualityLoop: listCompanyDraftsAt,
      })
      expect(partial?.kind).toBe('deny')
      if (partial?.kind === 'deny') {
        expect(partial.reason).toContain('F2')
        expect(partial.reason).not.toContain('F1')
      }

      // 4. 路径前缀含 symlink/.. 回退 → unsafe
      mkdirSync(join(ws, 'real-dir'), { recursive: true })
      symlinkSync(join(ws, 'real-dir'), join(ws, 'link-dir'))
      const symPrefix = gateToolCall(
        present(ws, `${ws}/link-dir/../.dsh-company/deliverables/m-edge/final.md`),
        { check: validateProductDocs, readFile: readCompanyFileAt },
      )
      expect(symPrefix?.kind).toBe('deny')
      if (symPrefix?.kind === 'deny') expect(symPrefix.reason).toContain('link-dir/..')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })
})
