// 负例留证 2026-12-14：BUG-708 —— 去掉迁移 symlink 阶梯 ⇒ 目标链接写出方法根外断言红。
// 负例留证 2026-12-14：BUG-709 —— SLUG_RE 放宽到允许纯数字/布尔 ⇒ loader 不认的 slug 采纳断言红。
// 负例留证 2026-12-14：BUG-710 —— applyRecordUpdates 只改首行 ⇒ 重复 status 残留断言红。
// 负例留证 2026-12-14：BUG-711 —— archive 移动生效 adopted/归档不参与读模型 ⇒ check 报孤儿断言红。
// 负例留证 2026-12-14：BUG-712 —— check 只看当前角色/吞 --role ⇒ 跨角色缺方法未报断言红。
/**
 * 培养账本的读写模型回归（BUG-708/709/710/711/712）：迁移 symlink、slug 文法、重复 frontmatter 键、
 * archive 隐藏生效记录、check 跨角色对账。
 *
 * 负例留证 2026-12-14：把迁移的 symlink 守卫、SLUG_RE 收紧、applyRecordUpdates 去重、archive 的
 * adopted 跳过、check 的 --role/跨角色对账任一退回，本文件对应断言即红；接回绿。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseRecord } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import { methodSkillText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import {
  SLUG_RE,
  migrateLegacyMethodLayers,
  nodeCultivationStorage,
} from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { cultivationRegistrations, invokeCultivation, withCultivationWorkspace } from '../../support/cultivation-harness.ts'

const record = (id: string, overrides: Record<string, string> = {}): string => {
  const fields = {
    kind: 'correction',
    targetRole: 'ceo',
    proposerRole: 'ceo',
    proposerKind: 'human',
    source: 'test',
    expectation: '收口前列出未决项',
    status: 'adopted',
    methodSlug: 'old-method',
    ...overrides,
  }
  return `---\n${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n\n先列清单。\n`
}

describe('培养账本读写模型回归', () => {
  it('迁移不跟随目标方法层的 symlink 写到根外（BUG-708）', () => {
    const dshHome = mkdtempSync(join(tmpdir(), 'cult-mig-708-'))
    const methods = mkdtempSync(join(tmpdir(), 'cult-mig-708-m-'))
    const outside = mkdtempSync(join(tmpdir(), 'cult-mig-708-out-'))
    try {
      const legacyRole = join(dshHome, 'profiles', 'p', 'company-cultivation', 'ceo')
      mkdirSync(join(legacyRole, 'legacy-a'), { recursive: true })
      writeFileSync(join(legacyRole, 'legacy-a', 'SKILL.md'), '---\nname: legacy-a\ndescription: "d"\n---\n\nbody\n')
      // 另一个非法 slug：会走 .legacy-invalid 隔离通道，同样不得穿过 symlink
      mkdirSync(join(legacyRole, 'Bad Slug'), { recursive: true })
      writeFileSync(join(legacyRole, 'Bad Slug', 'SKILL.md'), '---\nname: bad\ndescription: "d"\n---\n\nbody\n')
      // 目标方法层的角色目录是 symlink：旧实现 mkdirSync 会穿过它写到根外
      symlinkSync(outside, join(methods, 'ceo'))
      const result = migrateLegacyMethodLayers(dshHome, methods)
      expect(existsSync(join(outside, 'legacy-a', 'SKILL.md'))).toBe(false)
      expect(existsSync(join(outside, '.legacy-invalid'))).toBe(false)
      expect(result.warnings.some(warning => warning.includes('symlink'))).toBe(true)
      expect(result.copied).toHaveLength(0)
    } finally {
      rmSync(dshHome, { recursive: true, force: true })
      rmSync(methods, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('slug 文法与 vendor loader 对齐：纯数字/布尔/尾连字符/双连字符在 adopt 前被拒（BUG-709）', () => {
    for (const slug of ['123', 'true', 'false', 'trailing-', 'double--hyphen', '-lead', 'Bad']) {
      expect(SLUG_RE.test(slug), slug).toBe(false)
    }
    for (const slug of ['ok-method', 'cfo-1', 'coaching-v2', '3d-printing', '4k-tv']) expect(SLUG_RE.test(slug), slug).toBe(true)
    const methods = mkdtempSync(join(tmpdir(), 'cult-slug-709-'))
    try {
      expect(() => nodeCultivationStorage.installMethod(methods, 'ceo', '123', methodSkillText({
        slug: '123', expectation: 'e', body: 'b',
      }))).toThrow(/不安全|不合法/)
      expect(nodeCultivationStorage.installMethod(methods, 'ceo', 'ok-method', methodSkillText({
        slug: 'ok-method', expectation: 'e', body: 'b',
      }))).toBe(true)
      expect(nodeCultivationStorage.readMethod(methods, 'ceo', 'ok-method')).toContain('name: ok-method')
    } finally {
      rmSync(methods, { recursive: true, force: true })
    }
  })

  it('重复 status 键在更新时收敛为一行，parse 与磁盘一致（BUG-710）', () => {
    const root = mkdtempSync(join(tmpdir(), 'cult-dup-710-'))
    const records = join(root, 'records')
    mkdirSync(records, { recursive: true })
    const id = '20260101-000000-dup'
    try {
      writeFileSync(join(records, `${id}.md`), '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\nstatus: open\n---\n\nbody\n')
      const before = readFileSync(join(records, `${id}.md`), 'utf8')
      expect(parseRecord(id, before)?.status).toBe('open')
      expect(nodeCultivationStorage.updateRecord(records, id, { status: 'rejected', reason: 'dup' }, before)).toBe(true)
      const after = readFileSync(join(records, `${id}.md`), 'utf8')
      expect(after.match(/^status:/gm)).toHaveLength(1)
      expect(after).toContain('status: rejected')
      expect(parseRecord(id, after)?.status).toBe('rejected')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('archive 不移动生效的 adopted 记录；归档后的记录仍被 check/readRecord 看见（BUG-711）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const records = join(workspace, '.dsh-company', 'cultivation', 'records')
      const archive = join(workspace, '.dsh-company', 'cultivation', 'records-archive')
      const id = '20200101-000000-old'
      writeFileSync(join(records, `${id}.md`), record(id))
      expect(nodeCultivationStorage.installMethod(methods, 'ceo', 'old-method', methodSkillText({
        slug: 'old-method', expectation: '收口前列出未决项', body: '先列清单。',
      }))).toBe(true)

      const archived = await invokeCultivation(command, 'ceo', workspace, 'archive 30')
      expect(archived).toMatchObject({ kind: 'success' })
      expect(existsSync(join(records, `${id}.md`))).toBe(true)

      const checked = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(checked).toMatchObject({ kind: 'success' })
      expect((checked as { text: string }).text).toContain('一致')

      // 手工搬进归档（模拟历史盘）：check 仍能看见记录，不把方法报成孤儿
      mkdirSync(archive, { recursive: true })
      renameSync(join(records, `${id}.md`), join(archive, `${id}.md`))
      const afterMove = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect((afterMove as { text: string }).text).toContain('一致')
      expect(nodeCultivationStorage.readRecord(records, id)).not.toBeNull()

      // purge 不删仍生效的唯一引用
      const purged = await invokeCultivation(command, 'ceo', workspace, 'purge 1')
      expect(purged).toMatchObject({ kind: 'success' })
      expect(existsSync(join(archive, `${id}.md`))).toBe(true)
    })
  })

  it('check 跨角色对账：CEO 全量能发现 cfo 记录缺方法，--role 指定且拒绝未知参数（BUG-712）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const records = join(workspace, '.dsh-company', 'cultivation', 'records')
      const id = '20200101-000000-cfo'
      writeFileSync(join(records, `${id}.md`), record(id, { targetRole: 'cfo', methodSlug: 'missing-method' }))

      const ceoCheck = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(ceoCheck).toMatchObject({ kind: 'success' })
      expect((ceoCheck as { text: string }).text).toContain('cfo')
      expect((ceoCheck as { text: string }).text).toContain('missing-method')

      const cfoCheck = await invokeCultivation(command, 'ceo', workspace, 'check --role=cfo')
      expect((cfoCheck as { text: string }).text).toContain('missing-method')

      const unknownFlag = await invokeCultivation(command, 'ceo', workspace, 'check --bogus')
      expect(unknownFlag).toMatchObject({ kind: 'error' })
      const unknownRole = await invokeCultivation(command, 'ceo', workspace, 'check --role=cto')
      expect(unknownRole).toMatchObject({ kind: 'error' })
    })
  })
})
