import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { backupHubDatabase } from '../../tools/lib/dev/hub-backup.ts'

const root = mkdtempSync(join(tmpdir(), 'dsh-hub-backup-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

describe('Hub 单文件备份', () => {
  it('Given 一个仍在使用的 WAL Hub，When backup，Then 快照可读且 seat token 可鉴权', async () => {
    const source = join(root, 'hub.sqlite')
    const out = join(root, 'snapshot.sqlite')
    const store = new HubStore({ dbPath: source, companyId: 'co-test' })
    store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'token-ceo', endpoint: 'http://127.0.0.1:1' })
    try {
      await backupHubDatabase(source, out)
      const copy = new HubStore({ dbPath: out, companyId: 'co-test' })
      try {
        expect(copy.authenticate('token-ceo')?.seat).toBe('ceo')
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
})
