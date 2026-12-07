// 负例留证 2026-10-27：BUG-033 的“revokedAt + 正文被改”在旧实现会回滚旧全文；本 spec 该用例先红（expected conflict, received rolled-back）→ 修复后绿。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { applyRecordUpdates, nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import {
  clearPendingRevoke,
  pendingRevokePath,
  recoverPendingRevoke,
  writePendingRevoke,
} from '../../../packages/company-pack/src/host/cultivation/revoke-journal.ts'

function fixture(): { root: string; records: string; methods: string; id: string; text: string } {
  const root = mkdtempSync(join(tmpdir(), 'revoke-journal-'))
  const records = join(root, '.dsh-company/cultivation/records')
  const methods = join(root, 'methods')
  const id = nodeCultivationStorage.writeRecord(records, {
    kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human',
    source: 'test', expectation: 'e', body: 'body',
  })
  const text = nodeCultivationStorage.readRecord(records, id)?.text ?? ''
  nodeCultivationStorage.updateRecord(records, id, { status: 'adopted', methodSlug: 'm', decidedAt: 'x' }, text)
  nodeCultivationStorage.installMethod(methods, 'ceo', 'm', 'skill body')
  return { root, records, methods, id, text }
}

describe('revoke pending journal 恢复（2026-10-27 R4）', () => {
  it('方法还在 + 记录已改 ⇒ 回滚记录并清日志', () => {
    const f = fixture()
    try {
      const old = nodeCultivationStorage.readRecord(f.records, f.id)!.text
      nodeCultivationStorage.updateRecord(f.records, f.id, { revokedAt: '2026-10-27T00:00:00.000Z' }, old)
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      const result = recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage)
      expect(result.status).toBe('rolled-back')
      expect(nodeCultivationStorage.readRecord(f.records, f.id)?.text).toBe(old)
      expect(existsSync(pendingRevokePath(f.root))).toBe(false)
      expect(existsSync(join(f.methods, 'ceo/m/SKILL.md'))).toBe(true)
    } finally {
      rmSync(f.root, { recursive: true, force: true })
    }
  })

  it('方法已删 + 记录仍旧 ⇒ 补完 revokedAt 并清日志', () => {
    const f = fixture()
    try {
      const old = nodeCultivationStorage.readRecord(f.records, f.id)!.text
      nodeCultivationStorage.removeMethod(f.methods, 'ceo', 'm')
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      const result = recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage)
      expect(result.status).toBe('completed')
      expect(nodeCultivationStorage.readRecord(f.records, f.id)?.text).toContain('revokedAt: 2026-10-27T00:00:00.000Z')
      expect(existsSync(pendingRevokePath(f.root))).toBe(false)
    } finally {
      rmSync(f.root, { recursive: true, force: true })
    }
  })

  it('记录已有 revokedAt 但正文被用户改过 ⇒ conflict，不覆盖用户正文（BUG-033）', () => {
    const f = fixture()
    try {
      const old = nodeCultivationStorage.readRecord(f.records, f.id)!.text
      const target = applyRecordUpdates(old, { revokedAt: '2026-10-27T00:00:00.000Z' })!
      const edited = target.replace('body', 'body edited by user')
      writeFileSync(join(f.records, `${f.id}.md`), edited)
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      const result = recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage)
      expect(result.status).toBe('conflict')
      expect(readFileSync(join(f.records, `${f.id}.md`), 'utf8')).toBe(edited)
      expect(existsSync(pendingRevokePath(f.root))).toBe(true)
      clearPendingRevoke(f.root)
    } finally {
      rmSync(f.root, { recursive: true, force: true })
    }
  })

  it('记录被外部改成第三种形状 ⇒ conflict，日志保留', () => {
    const f = fixture()
    try {
      const old = nodeCultivationStorage.readRecord(f.records, f.id)!.text
      nodeCultivationStorage.updateRecord(f.records, f.id, { status: 'rejected', reason: 'manual' }, old)
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      const result = recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage)
      expect(result.status).toBe('conflict')
      expect(readFileSync(pendingRevokePath(f.root), 'utf8')).toContain('"schema": 1')
      clearPendingRevoke(f.root)
    } finally {
      rmSync(f.root, { recursive: true, force: true })
    }
  })
})

describe('host apply() 启动期 revoke journal 恢复（下沉自 revoke-recovery.entry.mjs）', () => {
  it('真实 Context + apply(ctx, { cultivationRoot }) 恢复两态（方法还在→回滚，方法已删→补完）并清 journal', async () => {
    const base = mkdtempSync(join(tmpdir(), 'revoke-apply-'))
    const dshHome = join(base, 'home')
    const ws = join(base, 'workspace')
    const methods = join(base, 'methods')
    const records = join(ws, '.dsh-company/cultivation/records')
    const methodSkill = join(methods, 'ceo/recovery-method/SKILL.md')
    const REVOKED_AT = '2026-10-27T00:00:00.000Z'

    const bootHost = async (): Promise<void> => {
      const saved = {
        DSH_HOME: process.env.DSH_HOME,
        DSH_COMPANY_HOME: process.env.DSH_COMPANY_HOME,
        DSH_COMPANY_BOOTSTRAP: process.env.DSH_COMPANY_BOOTSTRAP,
      }
      const ctx = new Context()
      ctx.provide('tools', { register: () => () => {} } as never)
      ctx.provide('commands', { register: () => () => {} } as never)
      ctx.provide('approval', { request: async () => 'denied' } as never)
      ctx.provide('workspaceRegistry', {
        list: () => [],
        getDefaultWorkspaceId: () => undefined,
        create: async (path: string) => ({ id: 'ws-1', path }),
      } as never)
      process.env.DSH_HOME = dshHome
      process.env.DSH_COMPANY_HOME = ws
      process.env.DSH_COMPANY_BOOTSTRAP = 'if-missing'
      try {
        await apply(ctx, { cultivationRoot: methods })
        await new Promise(resolve => setTimeout(resolve, 20))
      } finally {
        await ctx.fiber.dispose()
        for (const [k, v] of Object.entries(saved)) {
          if (v === undefined) Reflect.deleteProperty(process.env, k)
          else process.env[k] = v
        }
      }
    }

    try {
      mkdirSync(dshHome, { recursive: true })
      mkdirSync(records, { recursive: true })
      await bootHost()
      expect(existsSync(join(ws, '.dsh-company/kb/company.md'))).toBe(true)

      const id = nodeCultivationStorage.writeRecord(records, {
        kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human',
        source: 'smoke', expectation: 'recovery', body: 'the body',
      })
      const baseText = nodeCultivationStorage.readRecord(records, id)!.text
      nodeCultivationStorage.updateRecord(records, id, { status: 'adopted', methodSlug: 'recovery-method' }, baseText)
      const oldText = nodeCultivationStorage.readRecord(records, id)!.text
      nodeCultivationStorage.installMethod(methods, 'ceo', 'recovery-method', '# recovery-method')

      // 状态 A：方法还在 + 记录已写 revokedAt ⇒ 启动恢复回滚记录、保留方法、清理 journal
      nodeCultivationStorage.updateRecord(records, id, { revokedAt: REVOKED_AT }, oldText)
      writePendingRevoke(ws, {
        schema: 1, role: 'ceo', slug: 'recovery-method', revokedAt: REVOKED_AT, createdAt: REVOKED_AT,
        records: [{ id, text: oldText }],
      })
      await bootHost()
      expect(nodeCultivationStorage.readRecord(records, id)?.text).toBe(oldText)
      expect(existsSync(methodSkill)).toBe(true)
      expect(existsSync(pendingRevokePath(ws))).toBe(false)

      // 状态 B：方法已删 + 记录仍旧 ⇒ 启动恢复补完 revokedAt、清理 journal
      nodeCultivationStorage.removeMethod(methods, 'ceo', 'recovery-method')
      writePendingRevoke(ws, {
        schema: 1, role: 'ceo', slug: 'recovery-method', revokedAt: REVOKED_AT, createdAt: REVOKED_AT,
        records: [{ id, text: oldText }],
      })
      await bootHost()
      expect(nodeCultivationStorage.readRecord(records, id)?.text).toContain(`revokedAt: ${REVOKED_AT}`)
      expect(existsSync(pendingRevokePath(ws))).toBe(false)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

describe('revoke journal 异常与损坏日志分支恢复', () => {
  it('损坏 JSON/缺字段、methodRoot 缺失、记录缺失/缺 frontmatter 与 storage 失败均 fail-loud 不抛', () => {
    const f = fixture()
    try {
      for (const bad of ['{not-json', '{}', JSON.stringify({ schema: 1, role: 1 }), JSON.stringify({ schema: 1, role: 'ceo', slug: 'm', revokedAt: 'r', createdAt: 'c', records: [123] })]) {
        mkdirSync(join(f.root, '.dsh-company/cultivation'), { recursive: true })
        writeFileSync(pendingRevokePath(f.root), bad)
        expect(recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage).status).toBe('conflict')
      }

      const old = nodeCultivationStorage.readRecord(f.records, f.id)!.text
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      expect(recoverPendingRevoke(f.root, join(f.root, 'missing-methods'), nodeCultivationStorage).status).toBe('conflict')

      const badRecStub = { ...nodeCultivationStorage, readRecord: () => ({ id: f.id, text: 'no-fm' }) }
      expect(recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage).status).toBe('rolled-back')

      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: 'plain-without-frontmatter' }],
      })
      expect(recoverPendingRevoke(f.root, f.methods, badRecStub).status).toBe('conflict')

      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: 'missing-rec', text: old }],
      })
      expect(recoverPendingRevoke(f.root, f.methods, nodeCultivationStorage).status).toBe('rolled-back')

      nodeCultivationStorage.updateRecord(f.records, f.id, { revokedAt: '2026-10-27T00:00:00.000Z' }, old)
      writePendingRevoke(f.root, {
        schema: 1, role: 'ceo', slug: 'm', revokedAt: '2026-10-27T00:00:00.000Z', createdAt: 'x',
        records: [{ id: f.id, text: old }],
      })
      expect(recoverPendingRevoke(f.root, f.methods, { ...nodeCultivationStorage, restoreRecord: () => false }).status).toBe('error')

      nodeCultivationStorage.removeMethod(f.methods, 'ceo', 'm')
      nodeCultivationStorage.restoreRecord(f.records, f.id, old)
      expect(recoverPendingRevoke(f.root, f.methods, { ...nodeCultivationStorage, updateRecord: () => false }).status).toBe('conflict')
      expect(recoverPendingRevoke(f.root, f.methods, { ...nodeCultivationStorage, readMethod: () => { throw Object.assign(new Error('io'), { messageEn: 'io en' }) } })).toMatchObject({ status: 'error', problemEn: 'io en' })
      expect(recoverPendingRevoke(f.root, f.methods, { ...nodeCultivationStorage, readMethod: () => { throw 'plain-err' } })).toMatchObject({ status: 'error', problem: 'plain-err' })
    } finally {
      rmSync(f.root, { recursive: true, force: true })
    }
  })
})
