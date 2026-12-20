// 负例留证 2026-12-20：BUG-830 —— hub-backup 以读写模式打开 WAL DB、无 busy_timeout/0600 原子写，失败遗留半截文件。
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { backupHubDatabase } from '../../tools/lib/dev/hub-backup.ts'

const root = mkdtempSync(join(tmpdir(), 'dsh-hub-backup-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

describe('Hub 单文件备份', () => {
  it('Given 一个仍在使用的 WAL Hub，When backup，Then 快照可读、mode 0600、无残留临时文件且 seat token 可鉴权', async () => {
    const source = join(root, 'hub.sqlite')
    const outDir = join(root, 'out-ok')
    const out = join(outDir, 'snapshot.sqlite')
    const store = new HubStore({ dbPath: source, companyId: 'co-test' })
    store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'token-ceo', endpoint: 'http://127.0.0.1:1' })
    try {
      // Simulate ongoing WAL writes right before and after online backup.
      store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'token-cfo', endpoint: 'http://127.0.0.1:2' })
      await backupHubDatabase(source, out)
      expect(statSync(out).mode & 0o777).toBe(0o600)
      expect(readdirSync(outDir)).toEqual(['snapshot.sqlite'])
      const copy = new HubStore({ dbPath: out, companyId: 'co-test' })
      try {
        expect(copy.authenticate('token-ceo')?.seat).toBe('ceo')
        expect(copy.authenticate('token-cfo')?.seat).toBe('cfo')
      } finally {
        copy.close()
      }
    } finally {
      store.close()
    }
  })

  it('Given 源 DB 不存在，When backup，Then 明确报错而不是产出空文件', async () => {
    await expect(backupHubDatabase(join(root, 'missing.sqlite'), join(root, 'empty.sqlite')))
      .rejects.toThrow(/source database not found/)
  })

  it('BUG-830：Given 源 DB 损坏非 SQLite，When backup，Then 报错且不留目标文件或临时文件', async () => {
    const badSource = join(root, 'corrupt.sqlite')
    const badOutDir = join(root, 'out-bad')
    const badOut = join(badOutDir, 'bad-snapshot.sqlite')
    writeFileSync(badSource, 'definitely not a sqlite database')
    await expect(backupHubDatabase(badSource, badOut)).rejects.toThrow()
    expect(existsSync(badOut)).toBe(false)
    expect(readdirSync(badOutDir)).toEqual([])
  })
})
