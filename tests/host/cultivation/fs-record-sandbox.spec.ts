/**
 * 真 fs-sandbox + 真 sandboxPolicy 的写通道测试（2026-10-28 削洋葱轮）：证明
 * `writeRecordViaFs` 传入的 per-call policy 确实把写入限制在会话 workspace 根。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SandboxPolicyService from '../../../vendor/dsh/packages/sandbox/sandbox-policy/src/index.ts'
import SandboxedFileSystem from '../../../vendor/dsh/packages/fs/fs-sandbox/src/index.ts'
import { writeRecordViaFs } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'

let dir: string
let ctx: Context

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'fs-record-sandbox-'))
  mkdirSync(join(dir, 'cultivation', 'records'), { recursive: true })
  ctx = new Context()
  ctx.provide('sessionProjections', { register: () => ({ stateOf: () => null, dispose: () => {} }), stateOf: () => null } as never)
  ctx.provide('systemPrompt', { context: () => {}, getContextOrder: () => 0 } as never)
})
afterEach(async () => { await ctx.fiber.dispose(); rmSync(dir, { recursive: true, force: true }) })

describe('writeRecordViaFs 的真 fs-sandbox 行为', () => {
  it('policy 根内的记录可写；根外写入被拒（FS_SANDBOX_DENIED）', async () => {
    await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: dir })
    await ctx.plugin(SandboxedFileSystem, { cwd: dir })
    expect(ctx.fs.sandboxMode).toBe('workspace-write')
    const session = { id: 'session-test', header: { cwd: dir } } as never
    const policy = ctx.sandboxPolicy.resolve({ session })
    const recordsDir = join(dir, 'cultivation', 'records')
    const id = await writeRecordViaFs(ctx.fs, recordsDir, {
      kind: 'correction',
      targetRole: 'ceo',
      proposerRole: 'ceo',
      proposerKind: 'agent',
      source: 'test',
      expectation: 'sandbox 写',
      body: '正文',
    }, undefined, policy)
    expect(existsSync(join(recordsDir, `${id}.md`))).toBe(true)
    expect(readFileSync(join(recordsDir, `${id}.md`), 'utf8')).toContain('sandbox 写')

    // 平台 temp 本身是 writableRoots 允许面；用 home（非 temp、非 policy 根）当反例。
    // 2026-11-11 clean clone 实测：clone 在 /tmp 时 process.cwd() 落在平台 temp 允许面，
    // 原写法会误判为“可写”；home 在两种 checkout 位置下都稳定在允许面外。
    const deniedPath = join(process.env.HOME ?? '/', `.fs-sandbox-denied-${process.pid}.md`)
    const outside = await ctx.fs.resolve(deniedPath)
    await expect(
      ctx.fs.writeText(outside, 'x', { kind: 'createIfAbsent' }, undefined, policy),
    ).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
    expect(existsSync(deniedPath)).toBe(false)
  })
})


// 负例留证 2026-12-21：BUG-852 —— read-only 下 ensureRecordsDirectory 在 fs.writeText 拒写前先建目录。
describe('BUG-852：read-only 沙箱不先建 records 目录', () => {
  it('BUG-852：recordsDir 不存在且 policy 为 read-only 时，writeText 拒绝后磁盘无目录', async () => {
    const base = mkdtempSync(join(tmpdir(), 'fs-record-ro-852-'))
    try {
      const recordsDir = join(base, 'cultivation', 'records')
      const failingFs = {
        resolve: async (path: string) => path,
        writeText: async () => {
          const error = new Error('sandbox denied') as Error & { code?: string }
          error.code = 'FS_SANDBOX_DENIED'
          throw error
        },
      }
      await expect(writeRecordViaFs(failingFs, recordsDir, {
        kind: 'correction',
        targetRole: 'ceo',
        proposerRole: 'ceo',
        proposerKind: 'agent',
        source: 'test',
        expectation: '只读不建目录',
        body: '正文',
      }, undefined, { mode: 'read-only' })).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
      expect(existsSync(recordsDir)).toBe(false)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
