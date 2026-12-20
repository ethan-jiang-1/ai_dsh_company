/**
 * `/deliverables audit` 解析与注册（2026-11-03 从 src/index 抽出）。
 * 解析分支 + dataBlocked/无账本/成功路径；账本实现本身归 presented-domain-real.spec。
 */
// 负例留证 2026-11-10：去掉 blockedReason / 改回旧「无 workspace/身份/lease 问题」文案 ⇒「回执点名真实原因（BUG-058）」用例红；还原即绿。
// 负例留证 2026-12-20：BUG-782（损坏 collaboration.json 仍可 request-signoff）、BUG-781（请求方无 outbound 签字记录/回执丢弃）——下列用例实跑红→绿。
// 负例留证 2026-12-20：BUG-794 —— `--slug=alpha deal` 的空白被截成 alpha + line deal；改尾置 slug 校验后红→绿。

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { auditLedger } from '../../../packages/company-pack/src/host/ledger/presented-domain.ts'
import { regenerateCatalog } from '../../../packages/company-pack/src/host/ledger/catalog.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { ledgerStoreLabel, parseDeliverablesAudit, parseDeliverablesRequestSignoff, registerDeliverablesCommand } from '../../../packages/company-pack/src/host/commands/deliverables-command.ts'
import { commandWorkspace } from '../../../packages/company-pack/src/host/commands/command-workspace.ts'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { readCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { routeIncomingHubNotice } from '../../../packages/company-pack/src/host/company-node/notice-router.ts'
import { encodeHubNoticePayload } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  unblockCompanyWrites()
  while (disposers.length > 0) await disposers.pop()!()
})

function mount(options = {}) {
  type Def = {
    handler: (input: { readonly rawInput: string; readonly agent?: unknown }) => Promise<{ readonly kind: string; readonly text: string }>
  }
  let definition: Def | undefined
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  ctx.provide('commands', { register: (def: Def) => { definition = def; return () => {} } } as never)
  const audit = vi.fn(async () => ({ ledger: { schema: 1, updatedAt: '', paths: {}, slugs: {} }, path: 'p' }))
  const regenerate = vi.fn(() => ({ warnings: [], badShapeCount: 0, written: false, catalog: null, path: 'x' }))
  const exportNow = vi.fn()
  registerDeliverablesCommand(ctx, {
    dataBlocked: false,
    workspace: '/w',
    ledgerStorePromise: Promise.resolve({ kind: 'domain' }) as never,
    exportNow,
    audit: audit as never,
    regenerate,
    ...options,
  })
  return { definition: definition as Def, audit, regenerate, exportNow }
}

describe('parseDeliverablesAudit', () => {
  it('audit <path> true/false；path 可含空格', () => {
    expect(parseDeliverablesAudit('audit .dsh-company/deliverables/a/final.md true'))
      .toEqual({ ok: true, path: '.dsh-company/deliverables/a/final.md', value: true })
    expect(parseDeliverablesAudit('audit .dsh-company/deliverables/a b/final.md false'))
      .toEqual({ ok: true, path: '.dsh-company/deliverables/a b/final.md', value: false })
    expect(parseDeliverablesAudit('audit .dsh-company/deliverables/a  b/final.md true'))
      .toEqual({ ok: true, path: '.dsh-company/deliverables/a  b/final.md', value: true })
  })

  it('缺 audit / 缺 path / 结论非 true|false → 用法错误', () => {
    expect(parseDeliverablesAudit('audit only-path').ok).toBe(false)
    expect(parseDeliverablesAudit('nope path true').ok).toBe(false)
    const bad = parseDeliverablesAudit('audit path maybe')
    expect(bad).toMatchObject({ ok: false })
    if (!bad.ok) expect(bad.text).toContain('只认 true/false')
  })
})

describe('registerDeliverablesCommand', () => {
  it('dataBlocked → 错误，不碰账本；回执点名真实原因（BUG-058）', async () => {
    const { definition, audit } = mount({ dataBlocked: true, blockedReason: 'bundle.json 损坏：test' })
    const result = await definition.handler({ rawInput: 'audit x true' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('公司数据已停写')
    expect(result.text).toContain('原因：bundle.json 损坏：test')
    expect(result.text).not.toContain('无 workspace/身份/lease 问题')
    expect(audit).not.toHaveBeenCalled()
  })

  it('无账本 → 错误', async () => {
    const { definition } = mount({ ledgerStorePromise: undefined })
    const result = await definition.handler({ rawInput: 'audit x true' })
    expect(result).toEqual({ kind: 'error', text: 'presented 账本未初始化（无 workspace）。' })
  })

  // 负例留证 2026-12-05：BUG-552 —— audit/regenerate 不接语言、命令用中文正则判写败 ⇒ en 下路径/目标/写败回执全中文；本用例红；下传 lang 与结构化 writeError 后绿。
  it('BUG-552：en 下路径校验、缺目标与账本写败回执零中文', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'deliverables-en-'))
    const store = {
      kind: 'file' as const,
      workspace: ws,
      read: () => ({ status: 'missing' as const, path: join(ws, 'ledger.json') }),
      write: async () => ({ warning: 'presented 账本文件写入失败（磁盘满）', warningEn: 'Writing the presented ledger file failed (disk full)' }),
      close: () => {},
    }
    try {
      const language = createCompanyLanguageState('en')
      const { definition } = mount({
        workspace: ws,
        language,
        audit: auditLedger,
        regenerate: regenerateCatalog,
        ledgerStorePromise: Promise.resolve(store),
      })
      const badPath = await definition.handler({ rawInput: 'audit bad-path true' })
      expect(badPath.kind).toBe('error')
      expect(badPath.text).not.toMatch(/[\u3400-\u9fff]/u)

      const missing = await definition.handler({ rawInput: 'audit .dsh-company/deliverables/missing/final.md true' })
      expect(missing.kind).toBe('error')
      expect(missing.text).not.toMatch(/[\u3400-\u9fff]/u)

      mkdirSync(join(ws, '.dsh-company', 'deliverables', 'd1'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company', 'deliverables', 'd1', 'final.md'), '# final\n')
      const writeFailed = await definition.handler({ rawInput: 'audit .dsh-company/deliverables/d1/final.md true' })
      expect(writeFailed.kind).toBe('error')
      expect(writeFailed.text).not.toMatch(/[\u3400-\u9fff]/u)

      // 读取层 state.error 是中文诊断串；en 回执必须改用语言中立分类（BUG-552 复审阻断）。
      const corruptStore = {
        kind: 'file' as const,
        workspace: ws,
        read: () => ({ status: 'corrupt' as const, path: join(ws, 'ledger.json'), error: '记录不是对象' }),
        write: async () => ({}),
        close: () => {},
      }
      const corrupt = mount({
        workspace: ws,
        language,
        audit: auditLedger,
        regenerate: regenerateCatalog,
        ledgerStorePromise: Promise.resolve(corruptStore),
      })
      const corruptResult = await corrupt.definition.handler({ rawInput: 'audit .dsh-company/deliverables/d1/final.md true' })
      expect(corruptResult.kind).toBe('error')
      expect(corruptResult.text).not.toMatch(/[\u3400-\u9fff]/u)
      expect(corruptResult.text).toContain('unreadable')
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-09：BUG-656。回执原来直接拼 `store.kind`（`domain`/`file` 是内部存法术语），
  // 用户看到「presented 账本 = domain」不知道是什么；映射成「应用存储 / 工作区文件」后绿。
  it('BUG-656：成功回执用用户话术描述账本存法，不吐内部 kind', async () => {
    const { definition, audit, regenerate, exportNow } = mount()
    const result = await definition.handler({ rawInput: 'audit x true' })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('presented 账本存于应用存储')
    expect(result.text).not.toContain('= domain')
    expect(audit).toHaveBeenCalledWith('/w', { kind: 'domain' }, 'x', true, expect.any(Date), 'zh')
    expect(regenerate).toHaveBeenCalled()
    expect(exportNow).toHaveBeenCalled()
    // 工作区文件存法
    expect(ledgerStoreLabel('file', zh => zh)).toBe('工作区文件')
    // 未知存法原样保留（fail-visible）
    expect(ledgerStoreLabel('sqlite', zh => zh)).toBe('sqlite')
    // en 面
    expect(ledgerStoreLabel('domain', (_zh, en) => en)).toBe('app storage')
  })

  // 负例留证 2026-12-09：BUG-654。回执原来用 `warnings.length` 当"坏形状条数"，而 warnings 里还混着
  // 「旧索引不可读」「备份失败」等告警 ⇒ 会把它们一起说成"坏形状被跳过"。
  it('BUG-654：只有坏形状条数才进回执，其它告警不冒充坏形状', async () => {
    const { definition } = mount({
      regenerate: vi.fn(() => ({
        warnings: ['<kb>/deliverables-index.json 旧索引不可读（corrupt record），按重建处理', '旧索引备份失败：EACCES'],
        badShapeCount: 0,
        written: true,
        catalog: null,
        path: 'x',
      })),
    })
    const result = await definition.handler({ rawInput: 'audit x true' })
    expect(result.kind).toBe('success')
    expect(result.text).not.toContain('坏形状被跳过')
  })

  it('坏形状被跳过时回执点名数量', async () => {
    const { definition } = mount({
      regenerate: vi.fn(() => ({ warnings: ['bad meta', 'bad final'], badShapeCount: 2, written: true, catalog: null, path: 'x' })),
    })
    const result = await definition.handler({ rawInput: 'audit x true' })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('2 条坏形状被跳过')
  })

  // 负例留证 2026-12-04：若 commandWorkspace 仍优先 boot workspace 且 deliverables-command 忽略 agent.session.header.cwd ⇒ 次工作区会话跑 /req /prd
  // /delivery /deliverables 全落回 boot 盘，BUG-465 红；会话 cwd 优先且按 targetWorkspace 取 store 后绿。BUG-465
  it('BUG-465：commandWorkspace 优先会话公司盘根，/deliverables 针对次工作区落账与重生成目录', async () => {
    const bootDir = realpathSync(mkdtempSync(join(tmpdir(), 'deliverables-boot-')))
    const secDir = realpathSync(mkdtempSync(join(tmpdir(), 'deliverables-sec-')))
    for (const ws of [bootDir, secDir]) mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    try {
      expect(commandWorkspace(bootDir, { session: { header: { cwd: secDir } } })).toBe(secDir)
      // 盘外/危险 cwd 不再回退启动盘（BUG-685）：返回空串，由命令给可操作错误。
      expect(commandWorkspace(bootDir, { session: { header: { cwd: '/' } } })).toBe('')
      expect(commandWorkspace(bootDir, undefined)).toBe(bootDir)

      const secondaryStore = { kind: 'domain', workspace: secDir }
      const ledgerStoreFor = vi.fn((ws: string) => Promise.resolve(ws === secDir ? secondaryStore : { kind: 'domain', workspace: ws }))
      const { definition, audit, regenerate, exportNow } = mount({
        workspace: bootDir,
        ledgerStorePromise: undefined,
        ledgerStoreFor,
      })
      const result = await definition.handler({
        rawInput: 'audit .dsh-company/deliverables/m1/final.md true',
        agent: { session: { header: { cwd: secDir } } },
      })
      expect(result.kind).toBe('success')
      expect(ledgerStoreFor).toHaveBeenCalledWith(secDir)
      expect(audit).toHaveBeenCalledWith(secDir, secondaryStore, '.dsh-company/deliverables/m1/final.md', true, expect.any(Date), 'zh')
      expect(regenerate).toHaveBeenCalledWith(secDir, expect.anything(), 'zh')
      expect(exportNow).toHaveBeenCalledWith(secondaryStore, secDir)
    } finally {
      rmSync(bootDir, { recursive: true, force: true })
      rmSync(secDir, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-04：BUG-477 —— 运行期丢锁 blockCompanyWrites 后 /deliverables 仅读启动 dataBlocked 仍写盘、catalog 写败仍回 success ⇒ 以下两用例红；修复后绿。
  it('BUG-477：运行期失去 lease 后，/deliverables 实时拒绝写盘并返回 error', async () => {
    const { definition, audit, regenerate } = mount({ dataBlocked: false })
    blockCompanyWrites('writer lease 已被接管', 'Writer lease was taken over')
    const result = await definition.handler({ rawInput: 'audit .dsh-company/deliverables/m1/final.md true' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('writer lease 已被接管')
    expect(audit).not.toHaveBeenCalled()
    expect(regenerate).not.toHaveBeenCalled()
  })

  it('BUG-477：regenerateCatalog 写入失败（written=false 且含写败 warning）时返回 kind=error 而非假成功', async () => {
    const { definition } = mount({
      regenerate: vi.fn(() => ({
        written: false,
        catalog: null,
        path: '/w/.dsh-company/kb/deliverables-index.json',
        warnings: ['catalog 写入失败：EACCES'],
        writeError: 'catalog 写入失败：EACCES',
      })),
    })
    const result = await definition.handler({ rawInput: 'audit .dsh-company/deliverables/m1/final.md true' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('EACCES')

    const { definition: okDef } = mount()
    expect((await okDef.handler({ rawInput: 'bad' })).kind).toBe('error')
    expect((await okDef.handler({ rawInput: 'audit \t true' })).kind).toBe('error')
  })

  // 负例留证 2026-12-13：BUG-677 —— 主盘健康时次工作区 `bundle.json` 损坏/v99 原先绕过停写闸门写入，
  // 接入 `targetWorkspaceWriteBlockReason` 后确定性拒绝且不调用审计或重生成索引（先红后绿）。
  it('BUG-677：主盘正常时，次工作区 bundle.json 损坏或高版本 v99 均被实时拒绝写账本与索引', async () => {
    const bootWs = mkdtempSync(join(tmpdir(), 'deliv-boot-'))
    const secCorrupt = mkdtempSync(join(tmpdir(), 'deliv-sec-corrupt-'))
    const secV99 = mkdtempSync(join(tmpdir(), 'deliv-sec-v99-'))
    try {
      mkdirSync(join(bootWs, '.dsh-company/kb'), { recursive: true })
      mkdirSync(join(secCorrupt, '.dsh-company/kb'), { recursive: true })
      mkdirSync(join(secV99, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(secCorrupt, '.dsh-company/bundle.json'), '{bad json')
      writeFileSync(join(secV99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future-bundle' }))

      const { definition, audit, regenerate } = mount({ workspace: bootWs, dataBlocked: false })
      const corruptRes = await definition.handler({
        rawInput: 'audit .dsh-company/deliverables/m1/final.md true',
        agent: { session: { header: { cwd: secCorrupt } } },
      })
      expect(corruptRes.kind).toBe('error')
      expect(corruptRes.text).toContain('bundle.json')
      expect(corruptRes.text).not.toContain(secCorrupt)

      const v99Res = await definition.handler({
        rawInput: 'audit .dsh-company/deliverables/m1/final.md true',
        agent: { session: { header: { cwd: secV99 } } },
      })
      expect(v99Res.kind).toBe('error')
      expect(v99Res.text).toContain('v99')
      expect(v99Res.text).not.toContain(secV99)

      expect(audit).not.toHaveBeenCalled()
      expect(regenerate).not.toHaveBeenCalled()
    } finally {
      rmSync(bootWs, { recursive: true, force: true })
      rmSync(secCorrupt, { recursive: true, force: true })
      rmSync(secV99, { recursive: true, force: true })
    }
  })

  it('2B-3: multi-node audit 仅 ceo 可写（cfo 与损坏配置 fail-closed），request-signoff 发跨节点通知并拒自签/坏 slug', async () => {
    const cfoWs = mkdtempSync(join(tmpdir(), 'deliv-cfo-'))
    const corruptWs = mkdtempSync(join(tmpdir(), 'deliv-corrupt-'))
    const ceoWs = mkdtempSync(join(tmpdir(), 'deliv-ceo-'))
    try {
      for (const dir of [cfoWs, corruptWs, ceoWs]) mkdirSync(join(dir, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(cfoWs, '.dsh-company/collaboration.json'), JSON.stringify({
        enabled: true,
        self: 'cfo',
        seats: { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' } },
      }))
      writeFileSync(join(corruptWs, '.dsh-company/collaboration.json'), '{bad json')
      writeFileSync(join(ceoWs, '.dsh-company/collaboration.json'), JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))
      const notices: string[] = []
      const cfoCmd = mount({ workspace: cfoWs, dataBlocked: false }).definition
      expect((await cfoCmd.handler({ rawInput: 'audit .dsh-company/deliverables/m1/final.md true' })).kind).toBe('error')

      const corruptCmd = mount({ workspace: corruptWs, dataBlocked: false }).definition
      expect((await corruptCmd.handler({ rawInput: 'audit .dsh-company/deliverables/m1/final.md true' })).kind).toBe('error')

      const ceoCmd = mount({
        workspace: ceoWs,
        dataBlocked: false,
        hubCollaboration: {
          self: 'ceo',
          hubUrl: 'http://hub.local',
          hubToken: 'tok',
          fetchImpl: async (_url: string, init: { readonly body?: string }) => {
            notices.push(init.body ?? '')
            return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 })
          },
        },
      }).definition
      expect((await ceoCmd.handler({ rawInput: 'audit .dsh-company/deliverables/m1/final.md true' })).kind).toBe('success')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff ceo Margin :: self' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff cfo Margin --slug=../bad :: nope' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff unknown-role Margin :: nope' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff cfo --slug=alpha-deal' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff cfo Margin without sep' })).kind).toBe('error')
      expect((await ceoCmd.handler({ rawInput: 'request-signoff cfo :: empty line' })).kind).toBe('error')
      const reqRes = await ceoCmd.handler({ rawInput: 'request-signoff cfo Margin --slug=alpha-deal :: Approve alpha' })
      expect(reqRes.kind).toBe('success')
      expect(notices.some(raw => raw.includes('signoff-request') && raw.includes('alpha-deal'))).toBe(true)

      const noHubCmd = mount({ workspace: ceoWs, dataBlocked: false }).definition
      expect((await noHubCmd.handler({ rawInput: 'request-signoff cfo Margin :: Approve' })).kind).toBe('error')

      const failingHubCmd = mount({
        workspace: ceoWs,
        dataBlocked: false,
        hubCollaboration: {
          self: 'ceo',
          hubUrl: 'http://hub.local',
          hubToken: 'tok',
          fetchImpl: async () => new Response('boom', { status: 500 }),
        },
      }).definition
      // BUG-821：可重试 5xx 已入 durable outbox 并返回 `{ delivery: 'queued' }`，仍记录 outboundSignoffs 防重发锁死 ambiguous。
      const queuedRes = await failingHubCmd.handler({ rawInput: 'request-signoff cfo Margin :: Approve' })
      expect(queuedRes.kind).toBe('success')
      expect(readCollaborationInbox(ceoWs).outboundSignoffs.length).toBeGreaterThanOrEqual(2)

      const bad400HubCmd = mount({
        workspace: ceoWs,
        dataBlocked: false,
        hubCollaboration: {
          self: 'ceo',
          hubUrl: 'http://hub.local',
          hubToken: 'tok',
          fetchImpl: async () => new Response('bad request', { status: 400 }),
        },
      }).definition
      expect((await bad400HubCmd.handler({ rawInput: 'request-signoff cfo Margin :: Bad' })).kind).toBe('error')
    } finally {
      rmSync(cfoWs, { recursive: true, force: true })
      rmSync(corruptWs, { recursive: true, force: true })
      rmSync(ceoWs, { recursive: true, force: true })
    }
  })
  it('BUG-782: request-signoff fail-closed on corrupt collaboration.json', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'deliv-signoff-corrupt-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/collaboration.json'), '{bad json')
      let calls = 0
      const cmd = mount({
        workspace: ws, dataBlocked: false,
        hubCollaboration: {
          self: 'ceo', hubUrl: 'http://hub.local', hubToken: 'tok',
          fetchImpl: async () => { calls += 1; return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) },
        },
      }).definition
      const res = await cmd.handler({ rawInput: 'request-signoff cfo Margin :: Approve' })
      expect(res.kind).toBe('error')
      expect(res.text).toContain('collaboration.json')
      expect(calls).toBe(0)
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  it('BUG-781: request-signoff 写 outbound 记录，signoff-receipt 将其置为 decided', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'deliv-signoff-outbound-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/collaboration.json'), JSON.stringify({
        enabled: true, self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))
      const cmd = mount({
        workspace: ws, dataBlocked: false,
        hubCollaboration: {
          self: 'ceo', hubUrl: 'http://hub.local', hubToken: 'tok',
          fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }),
        },
      }).definition
      expect((await cmd.handler({ rawInput: 'request-signoff cfo Margin --slug=alpha :: Approve' })).kind).toBe('success')
      const outbound = readCollaborationInbox(ws).outboundSignoffs
      expect(outbound).toHaveLength(1)
      const requestId = outbound[0]!.requestId
      expect(outbound[0]).toMatchObject({ toSeat: 'cfo', deliverableSlug: 'alpha', status: 'sent' })
      routeIncomingHubNotice({
        workspace: ws, self: 'ceo',
        message: { id: 'receipt-1', seq: 1, fromSeat: 'cfo', toSeat: 'ceo', threadKey: `signoff:${requestId}`, kind: 'notice', state: 'sent', createdAt: 1, updatedAt: 1,
          body: encodeHubNoticePayload({ kind: 'signoff-receipt', requestId, role: 'cfo', decision: 'allowed-once', path: '.dsh-company/deliverables/alpha/signoffs/cfo.md', decidedAt: '2026-12-20T00:00:00.000Z' }) },
        deliverOwnerAnswer: () => {},
      })
      expect(readCollaborationInbox(ws).outboundSignoffs[0]).toMatchObject({ status: 'decided', decision: 'allowed-once' })
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  })

  it('BUG-794: parser rejects whitespace-truncated --slug and accepts trailing slug only', () => {
    const bad = parseDeliverablesRequestSignoff('request-signoff cfo --slug=alpha deal Margin :: Approve')
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.text).toContain('非法动议 slug')
    const oldPlacement = parseDeliverablesRequestSignoff('request-signoff cfo --slug=alpha-deal Margin :: Approve')
    expect(oldPlacement.ok).toBe(false)
    const good = parseDeliverablesRequestSignoff('request-signoff cfo Margin --slug=alpha-deal :: Approve')
    expect(good).toMatchObject({ ok: true, deliverableSlug: 'alpha-deal', line: 'Margin', summary: 'Approve' })
  })

  // 负例留证 2026-12-20：BUG-826 —— `request-signoff` 在 `targetWorkspaceWriteBlockReason` 之前提前执行并返回，
  //   导致 v99 副工作区仍写 inbox 且空根/危险根会话仍外发 Hub 通知（红）。
  it('BUG-826：request-signoff 在 v99 副工作区与无合法根会话下 fail-closed 拒写拒发', async () => {
    const bootWs = mkdtempSync(join(tmpdir(), 'deliv-boot-826-'))
    const v99Ws = mkdtempSync(join(tmpdir(), 'deliv-v99-826-'))
    try {
      mkdirSync(join(bootWs, '.dsh-company'), { recursive: true })
      mkdirSync(join(v99Ws, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(v99Ws, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
      let hubCalls = 0
      const cmd = mount({
        workspace: bootWs,
        dataBlocked: false,
        hubCollaboration: {
          self: 'ceo', hubUrl: 'http://hub.local', hubToken: 'tok',
          fetchImpl: async () => { hubCalls += 1; return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 }) },
        },
      }).definition
      const v99Res = await cmd.handler({ rawInput: 'request-signoff cfo Margin --slug=alpha :: Approve', agent: { session: { header: { cwd: v99Ws } } } })
      expect(v99Res.kind).toBe('error')
      expect(hubCalls).toBe(0)
      const rootRes = await cmd.handler({ rawInput: 'request-signoff cfo Margin --slug=alpha :: Approve', agent: { session: { header: { cwd: '/' } } } })
      expect(rootRes.kind).toBe('error')
      expect(hubCalls).toBe(0)
    } finally {
      rmSync(bootWs, { recursive: true, force: true })
      rmSync(v99Ws, { recursive: true, force: true })
    }
  })

})
