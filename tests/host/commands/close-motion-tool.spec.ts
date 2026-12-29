import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { registerCloseMotionTool } from '../../../packages/company-pack/src/host/commands/close-motion-tool.ts'
import {
  archiveDeliverableDir,
  checkArchiveDeliverableReady,
  unarchiveDeliverableDir,
} from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import { parseMotionLedger } from '../../../packages/company-pack/src/lib/accounting/ledger.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

interface CloseToolResult {
  readonly ok: boolean
  readonly errorCode?: string
  readonly dir?: string
  readonly metaPath?: string
  readonly ledgerPath?: string
  readonly archived?: boolean
  readonly reason?: string
}

interface ToolDef {
  readonly name: string
  readonly output?: { render(args: unknown, value: CloseToolResult): readonly { readonly type: string; readonly text: string }[] }
  execute(args: unknown, exec: unknown): Promise<CloseToolResult>
}

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

const CONTENT_DIR = join(process.cwd(), 'packages/company-pack/content')

function setup(options: { readonly readOnly?: boolean; readonly dataBlocked?: boolean; readonly workspace?: string } = {}): ToolDef {
  let captured: ToolDef | undefined
  const ctx = new Context()
  if (options.readOnly === true) {
    provideTypedService(ctx, 'sandboxPolicy', { resolve: () => ({ mode: 'read-only' }) })
  }
  Object.assign(ctx, {
    tools: {
      register(def: ToolDef) {
        if (def.name === 'close_motion') captured = def
        return () => {}
      },
    },
  })
  registerCloseMotionTool(ctx, {
    contentDir: CONTENT_DIR,
    ...(options.workspace === undefined ? {} : { workspace: options.workspace }),
    ...(options.dataBlocked === true ? { dataBlocked: true, blockedReasonEn: 'maintenance' } : {}),
  })
  if (captured === undefined) throw new Error('close_motion not registered')
  return captured
}

function seedReadyMotion(ws: string, slug = 'demo-close', extra: { readonly numbering?: boolean; readonly badMrd?: boolean } = {}): string {
  const dirName = `2026-12-20-${slug}`
  const dir = join(ws, '.dsh-company/deliverables', dirName)
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
  const metaLines = [
    `slug: ${slug}`,
    'kickoff: 2026-12-20',
    'type: decision',
    ...(extra.numbering === false ? [] : ['numbering: identity']),
    'productType: business-software',
    'deliveryMode: productized',
    ...(extra.numbering === false ? [] : ['layers: MRD']),
    'result: in-progress',
    'participants:',
    'closed:',
    'wallClock: untracked',
    'summary:',
  ]
  writeFileSync(join(dir, 'meta.md'), `${metaLines.join('\n')}\n`)
  writeFileSync(join(dir, 'final.md'), '# Final Decision\n\nOne-minute summary: Ship pilot in Q1.\n')
  if (extra.badMrd === true) {
    writeFileSync(join(dir, 'drafts/mrd.md'), '# Broken MRD without json ledger\n')
  } else {
    writeFileSync(join(dir, 'drafts/mrd.md'), [
      '---',
      'layer: MRD',
      'definition: json-ledger',
      '---',
      '',
      'By: cmo｜Version v1',
      '',
      '# MRD: Pilot',
      '',
      '```json',
      '{"mrd":{"version":"0.1","status":"draft","productType":"business-software","opportunities":[{"id":"MR-001","title":"Pilot","segment":"SME","buyer":"Ops","pain":"Slow setup","evidence":[{"kind":"assumption","source":"Pending"}],"alternatives":["Manual"],"competitors":["None"],"value":"Fast setup","success":["Cut time 50%"],"confidence":"medium","recommendation":"go"}],"openQuestions":[]}}',
      '```',
      '',
    ].join('\n'))
  }
  return dir
}

describe('close_motion host tool', () => {
  it('rejects missing agent context, non-CEO callers, read-only sandbox, and dataBlocked with zero writes', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'close-motion-guard-'))
    dirs.push(ws)
    const dir = seedReadyMotion(ws)
    const beforeMeta = readFileSync(join(dir, 'meta.md'), 'utf8')
    const baseArgs = { slug: 'demo-close', result: 'accepted', participants: 'CEO+CMO', summary: 'Proceed' }

    const tool = setup()
    expect((await tool.execute(baseArgs, {})).errorCode).toBe('WORKSPACE_UNRESOLVED')
    expect((await setup({ workspace: ws }).execute(baseArgs, {})).errorCode).toBe('AGENT_CONTEXT_REQUIRED')
    expect((await setup({ workspace: ws }).execute(baseArgs, { agent: null })).errorCode).toBe('FORBIDDEN_ROLE')
    expect((await tool.execute(baseArgs, { agent: { ctx: 'not-obj', session: null } })).errorCode)
      .toBe('WORKSPACE_UNRESOLVED')
    expect((await setup({ workspace: ws }).execute(baseArgs, { agent: { ctx: 'not-obj', session: null } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    expect((await setup({ workspace: ws }).execute(baseArgs, { agent: { session: { header: null } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    const emptyCtx = new Context()
    expect((await tool.execute(baseArgs, { agent: { ctx: emptyCtx, session: { header: { cwd: ws } } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    await emptyCtx.fiber.dispose()
    expect((await tool.execute(baseArgs, { agent: { session: { header: { cwd: ws } } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    expect((await tool.execute(baseArgs, { agent: { agentPreset: 'cmo', session: { header: { cwd: ws } } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    expect((await tool.execute(baseArgs, { agent: { session: { header: { cwd: ws, agentPreset: 'vp-eng' } } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    expect((await setup({ readOnly: true }).execute(baseArgs, { agent: { agentPreset: 'ceo', session: { header: { cwd: ws } } } })).errorCode)
      .toBe('READ_ONLY_SANDBOX')
    expect((await setup({ dataBlocked: true }).execute(baseArgs, { agent: { agentPreset: 'ceo', session: { header: { cwd: ws } } } })).errorCode)
      .toBe('WRITE_PAUSED')

    // composedPresetOf(agent.ctx) takes precedence over untrusted agentPreset field
    const cmoCtx = new Context()
    provideTypedService(cmoCtx, 'agentPresets', { composedPreset: () => 'cmo' })
    expect((await tool.execute(baseArgs, { agent: { ctx: cmoCtx, agentPreset: 'ceo', session: { header: { cwd: ws } } } })).errorCode)
      .toBe('FORBIDDEN_ROLE')
    const ceoCtx = new Context()
    provideTypedService(ceoCtx, 'agentPresets', { composedPreset: () => 'ceo' })
    expect((await tool.execute({ ...baseArgs, participants: 'to-fill' }, { agent: { ctx: ceoCtx, agentPreset: 'cmo', session: { header: { cwd: ws } } } })).errorCode)
      .toBe('INVALID_PARTICIPANTS')
    await cmoCtx.fiber.dispose()
    await ceoCtx.fiber.dispose()

    expect(tool.output?.render(baseArgs, { ok: true })).toEqual([{ type: 'text', text: '{"ok":true}' }])
    expect(readFileSync(join(dir, 'meta.md'), 'utf8')).toBe(beforeMeta)
    expect(existsSync(join(ws, '.dsh-company/kb/motion-ledger.md'))).toBe(false)
  })

  it('rejects missing final.md, missing meta.md, invalid args, missing/ambiguous slugs, and failing prd-gate with zero writes', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'close-motion-neg-'))
    dirs.push(ws)
    const badDir = seedReadyMotion(ws, 'bad-prd', { badMrd: true })
    const beforeBadMeta = readFileSync(join(badDir, 'meta.md'), 'utf8')
    const exec = { agent: { agentPreset: 'ceo', session: { header: { cwd: ws } } } }
    const tool = setup()

    expect((await tool.execute({ slug: 'bad-prd', result: 'accepted', participants: 'to-fill', summary: 'Nope' }, exec)).errorCode)
      .toBe('INVALID_PARTICIPANTS')
    expect((await tool.execute({ slug: 'missing-one', result: 'accepted', participants: 'CEO', summary: 'Nope' }, exec)).errorCode)
      .toBe('DELIVERABLE_NOT_FOUND')
    expect((await tool.execute({ slug: 'bad-prd', result: 'accepted', participants: 'CEO+CMO', summary: 'Blocked' }, exec)).errorCode)
      .toBe('VALIDATION_FAILED')
    expect(readFileSync(join(badDir, 'meta.md'), 'utf8')).toBe(beforeBadMeta)

    const noFinalDir = seedReadyMotion(ws, 'no-final')
    rmSync(join(noFinalDir, 'final.md'))
    expect((await tool.execute({ slug: 'no-final', result: 'accepted', participants: 'CEO', summary: 'No final' }, exec)).errorCode)
      .toBe('FINAL_MISSING')
    writeFileSync(join(noFinalDir, 'final.md'), '   \n')
    expect((await tool.execute({ slug: 'no-final', result: 'accepted', participants: 'CEO', summary: 'Blank final' }, exec)).errorCode)
      .toBe('FINAL_MISSING')
    rmSync(join(noFinalDir, 'final.md'))
    symlinkSync(join(badDir, 'final.md'), join(noFinalDir, 'final.md'))
    expect((await tool.execute({ slug: 'no-final', result: 'accepted', participants: 'CEO', summary: 'Symlink final' }, exec)).errorCode)
      .toBe('FINAL_MISSING')

    const noMetaDir = seedReadyMotion(ws, 'no-meta')
    rmSync(join(noMetaDir, 'meta.md'))
    expect((await tool.execute({ slug: 'no-meta', result: 'accepted', participants: 'CEO', summary: 'No meta' }, exec)).errorCode)
      .toBe('META_MISSING')
    symlinkSync(join(badDir, 'meta.md'), join(noMetaDir, 'meta.md'))
    expect((await tool.execute({ slug: 'no-meta', result: 'accepted', participants: 'CEO', summary: 'Symlink meta' }, exec)).errorCode)
      .toBe('META_MISSING')

    // Missing optional type/kickoff/wallClock fields fall back cleanly when closing
    const minDir = seedReadyMotion(ws, 'minimal-meta')
    writeFileSync(join(minDir, 'meta.md'), 'slug: minimal-meta\nnumbering: identity\nproductType: business-software\ndeliveryMode: productized\nlayers: MRD\nresult: in-progress\n')
    const minRes = await tool.execute({ slug: 'minimal-meta', result: 'accepted', participants: 'CEO', summary: 'Defaults used' }, exec)
    expect(minRes.ok).toBe(true)
    const minLedger = parseMotionLedger(readFileSync(join(ws, '.dsh-company/kb/motion-ledger.md'), 'utf8'))
    const minRow = minLedger.rows.find(r => r.slug === 'minimal-meta')
    expect(minRow?.kind).toBe('decision')
    expect(minRow?.wallClock).toBe('untracked')

    seedReadyMotion(ws, 'dup-slug')
    mkdirSync(join(ws, '.dsh-company/deliverables/2026-12-21-dup-slug'), { recursive: true })
    expect((await tool.execute({ slug: 'dup-slug', result: 'accepted', participants: 'CEO', summary: 'Ambiguous' }, exec)).errorCode)
      .toBe('AMBIGUOUS_SLUG')
  })

  it('atomically updates meta.md and motion-ledger.md, replaces existing row idempotently, and archives when requested', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'close-motion-ok-'))
    dirs.push(ws)
    const dir = seedReadyMotion(ws, 'pilot-go')
    const exec = { agent: { agentPreset: 'ceo', session: { header: { cwd: ws } } } }
    const tool = setup()

    const first = await tool.execute({
      slug: 'pilot-go',
      result: 'accepted',
      participants: 'CEO+CMO',
      summary: 'Approve pilot launch',
      closed: '2026-12-29',
      wallClock: '14m',
    }, exec)
    expect(first).toEqual({
      ok: true,
      dir: '.dsh-company/deliverables/2026-12-20-pilot-go',
      metaPath: '.dsh-company/deliverables/2026-12-20-pilot-go/meta.md',
      ledgerPath: '.dsh-company/kb/motion-ledger.md',
      archived: false,
    })

    const meta = readFileSync(join(dir, 'meta.md'), 'utf8')
    expect(meta).toContain('result: accepted')
    expect(meta).toContain('participants: CEO+CMO')
    expect(meta).toContain('closed: 2026-12-29')
    expect(meta).toContain('wallClock: 14m')
    expect(meta).toContain('summary: Approve pilot launch')

    const parsed1 = parseMotionLedger(readFileSync(join(ws, '.dsh-company/kb/motion-ledger.md'), 'utf8'))
    expect(parsed1.headerOk).toBe(true)
    expect(parsed1.badRows).toEqual([])
    expect(parsed1.rows).toHaveLength(1)
    expect(parsed1.rows[0]?.summary).toBe('Approve pilot launch')

    // Pre-existing archive collision fails closed before writing meta.md
    mkdirSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'), { recursive: true })
    const collide = await tool.execute({
      slug: 'pilot-go',
      result: 'completed',
      participants: 'CEO+CMO',
      summary: 'Archive collide',
      archive: true,
    }, exec)
    expect(collide.errorCode).toBe('ARCHIVE_EXISTS')
    expect(readFileSync(join(dir, 'meta.md'), 'utf8')).toContain('result: accepted')

    // File collision, dangling symlink collision, and symlinked archive root fail closed before mutating meta.md
    rmSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'), 'block')
    const fileCollide = await tool.execute({
      slug: 'pilot-go',
      result: 'completed',
      participants: 'CEO+CMO',
      summary: 'File collide',
      archive: true,
    }, exec)
    expect(fileCollide.errorCode).toBe('ARCHIVE_EXISTS')
    expect(readFileSync(join(dir, 'meta.md'), 'utf8')).toContain('result: accepted')
    rmSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'))

    symlinkSync(join(ws, 'does-not-exist-target'), join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'))
    const symlinkCollide = await tool.execute({
      slug: 'pilot-go',
      result: 'completed',
      participants: 'CEO+CMO',
      summary: 'Dangling symlink collide',
      archive: true,
    }, exec)
    expect(symlinkCollide.errorCode).toBe('ARCHIVE_EXISTS')
    expect(readFileSync(join(dir, 'meta.md'), 'utf8')).toContain('result: accepted')
    rmSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go'))

    rmSync(join(ws, '.dsh-company/deliverables-archive'), { recursive: true })
    symlinkSync(ws, join(ws, '.dsh-company/deliverables-archive'))
    const badRoot = await tool.execute({
      slug: 'pilot-go',
      result: 'completed',
      participants: 'CEO+CMO',
      summary: 'Symlink archive root',
      archive: true,
    }, exec)
    expect(badRoot.errorCode).toBe('ARCHIVE_UNSAFE')
    expect(readFileSync(join(dir, 'meta.md'), 'utf8')).toContain('result: accepted')
    rmSync(join(ws, '.dsh-company/deliverables-archive'))

    // Archive cleanly; ledger row is replaced in place
    const archived = await tool.execute({
      slug: 'pilot-go',
      result: 'completed',
      participants: 'CEO+CMO',
      summary: 'Pilot delivered',
      closed: '2026-12-30',
      archive: true,
    }, exec)
    expect(archived).toEqual({
      ok: true,
      dir: '.dsh-company/deliverables-archive/2026-12-20-pilot-go',
      metaPath: '.dsh-company/deliverables-archive/2026-12-20-pilot-go/meta.md',
      ledgerPath: '.dsh-company/kb/motion-ledger.md',
      archived: true,
    })
    expect(existsSync(dir)).toBe(false)
    expect(existsSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-pilot-go/final.md'))).toBe(true)
    const parsed2 = parseMotionLedger(readFileSync(join(ws, '.dsh-company/kb/motion-ledger.md'), 'utf8'))
    expect(parsed2.rows).toHaveLength(1)
    expect(parsed2.rows[0]?.final).toBe('.dsh-company/deliverables-archive/2026-12-20-pilot-go/final.md')
    expect(parsed2.rows[0]?.summary).toBe('Pilot delivered')
  })

  it('rejects unsafe archive paths and symlinks in archiveDeliverableDir and unsafe ledger in close_motion', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'close-motion-unsafe-'))
    const outside = mkdtempSync(join(tmpdir(), 'close-motion-out-'))
    dirs.push(ws, outside)
    seedReadyMotion(ws, 'safe-one')

    expect(checkArchiveDeliverableReady(ws, '')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(checkArchiveDeliverableReady(ws, '.')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(checkArchiveDeliverableReady(ws, '..')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(checkArchiveDeliverableReady(ws, 'a\\b')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(checkArchiveDeliverableReady(ws, 'a\0b')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(checkArchiveDeliverableReady(join(outside, 'no-company-root'), '2026-12-20-safe-one'))
      .toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    expect(() => archiveDeliverableDir(ws, '../escape')).toThrow()
    expect(() => archiveDeliverableDir(ws, 'a/b')).toThrow()
    expect(() => archiveDeliverableDir(ws, 'does-not-exist')).toThrow()
    symlinkSync(outside, join(ws, '.dsh-company/deliverables/2026-12-20-link'))
    expect(() => archiveDeliverableDir(ws, '2026-12-20-link')).toThrow()

    mkdirSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-safe-one'), { recursive: true })
    expect(() => archiveDeliverableDir(ws, '2026-12-20-safe-one')).toThrow()
    rmSync(join(ws, '.dsh-company/deliverables-archive'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/deliverables-archive'), 'not-a-dir')
    expect(checkArchiveDeliverableReady(ws, '2026-12-20-safe-one')).toMatchObject({ ok: false, code: 'ARCHIVE_UNSAFE' })
    rmSync(join(ws, '.dsh-company/deliverables-archive'))

    // Unsafe ledger symlink aborts before mutating meta.md
    writeFileSync(join(outside, 'ledger.md'), 'outside')
    symlinkSync(join(outside, 'ledger.md'), join(ws, '.dsh-company/kb/motion-ledger.md'))
    const beforeMeta = readFileSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/meta.md'), 'utf8')
    const exec = { agent: { agentPreset: 'ceo', session: { header: { cwd: ws } } } }
    const res = await setup().execute({ slug: 'safe-one', result: 'accepted', participants: 'CEO', summary: 'Blocked ledger' }, exec)
    expect(res.errorCode).toBe('LEDGER_UNSAFE')
    expect(readFileSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/meta.md'), 'utf8')).toBe(beforeMeta)

    // Rollback meta.md + unarchive deliverable when ledger write fails after archive succeeds
    rmSync(join(ws, '.dsh-company/kb/motion-ledger.md'))
    const kbDir = join(ws, '.dsh-company/kb')
    chmodSync(kbDir, 0o555)
    try {
      const rollbackRes = await setup().execute({
        slug: 'safe-one',
        result: 'completed',
        participants: 'CEO',
        summary: 'Rollback expected',
        archive: true,
      }, exec)
      if (process.getuid?.() !== 0) {
        expect(rollbackRes.ok).toBe(false)
        expect(rollbackRes.errorCode).toBe('CLOSEOUT_WRITE_FAILED')
        expect(existsSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/meta.md'))).toBe(true)
        expect(existsSync(join(ws, '.dsh-company/deliverables-archive/2026-12-20-safe-one'))).toBe(false)
        expect(readFileSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/meta.md'), 'utf8')).toBe(beforeMeta)

        const nonArchiveRollback = await setup().execute({
          slug: 'safe-one',
          result: 'completed',
          participants: 'CEO',
          summary: 'Non-archive rollback',
          archive: false,
        }, exec)
        expect(nonArchiveRollback.ok).toBe(false)
        expect(nonArchiveRollback.errorCode).toBe('CLOSEOUT_WRITE_FAILED')
        expect(readFileSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/meta.md'), 'utf8')).toBe(beforeMeta)
      }
    } finally {
      chmodSync(kbDir, 0o755)
    }

    // Direct unarchiveDeliverableDir is idempotent when archive source is absent
    expect(() => { unarchiveDeliverableDir(ws, '2026-12-20-safe-one') }).not.toThrow()
    archiveDeliverableDir(ws, '2026-12-20-safe-one')
    unarchiveDeliverableDir(ws, '2026-12-20-safe-one')
    expect(existsSync(join(ws, '.dsh-company/deliverables/2026-12-20-safe-one/final.md'))).toBe(true)
  })
})
