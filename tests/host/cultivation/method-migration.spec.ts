/**
 * 方法层迁移（2026-10-28 M3）：旧 `<home>/profiles/<p>/company-cultivation/` → 公司级
 * `<home>/company/methods/`。只读旧文件、不覆盖新根、冲突落 `.legacy/<profile>/`、marker 幂等。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { migrateLegacyMethodLayers, METHOD_MIGRATION_MARKER, nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

let env: TempEnv
let methodRoot: string

beforeEach(() => {
  env = createTempEnv('method-migration-')
  methodRoot = join(env.home, 'company', 'methods')
})
afterEach(() => { env.cleanup() })

function seed(profile: string, role: string, slug: string, description: string): string {
  const dir = join(env.home, 'profiles', profile, 'company-cultivation', role, slug)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, 'SKILL.md')
  writeFileSync(path, `---\nname: ${slug}\ndescription: ${description}\n---\n\n# ${slug}\n`)
  return path
}

describe('方法层旧 profile → 公司级迁移', () => {
  it('复制缺失方法到新根；旧文件保留；marker 幂等', () => {
    const foo = seed('web', 'ceo', 'foo', 'from web')
    seed('web', 'cfo', 'bar', 'from web')
    const first = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(first.skipped).toBe(false)
    expect([...first.copied].sort()).toEqual(['ceo/foo', 'cfo/bar'])
    expect(readFileSync(join(methodRoot, 'ceo/foo/SKILL.md'), 'utf8')).toContain('from web')
    expect(existsSync(foo)).toBe(true)
    expect(existsSync(join(methodRoot, METHOD_MIGRATION_MARKER))).toBe(true)

    const second = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(second.skipped).toBe(true)
    expect(second.copied).toEqual([])
  })

  it('新根已有且内容不同：新根保留；旧版本落 .legacy/<profile>/', () => {
    seed('web', 'ceo', 'foo', 'from web')
    seed('web-b', 'ceo', 'foo', 'from web-b')
    const first = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(first.copied).toContain('ceo/foo')
    expect(first.conflicts).toContain('ceo/foo (web-b)')
    expect(readFileSync(join(methodRoot, 'ceo/foo/SKILL.md'), 'utf8')).toContain('from web')
    expect(readFileSync(join(methodRoot, 'ceo/.legacy/web-b/foo.md'), 'utf8')).toContain('from web-b')
  })

  it('已有 .legacy 冲突备份不被覆盖（EXCL 发布）', () => {
    seed('web', 'ceo', 'foo', 'from web')
    seed('web-b', 'ceo', 'foo', 'from web-b')
    const backup = join(methodRoot, 'ceo', '.legacy', 'web-b', 'foo.md')
    mkdirSync(join(methodRoot, 'ceo', '.legacy', 'web-b'), { recursive: true })
    writeFileSync(backup, 'sentinel')
    const result = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(result.conflicts).toContain('ceo/foo (web-b)')
    expect(readFileSync(backup, 'utf8')).toBe('sentinel')
  })

  it('非名册角色不迁；根目录按需创建（含 company 父目录）', () => {
    seed('web', 'researcher', 'research-method', 'not a company role')
    const result = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(result.copied).toEqual([])
    expect(existsSync(join(methodRoot, 'researcher'))).toBe(false)
    expect(existsSync(methodRoot)).toBe(true)
  })

  it('非法 slug 不进方法根：隔离 .legacy-invalid，listMethods 不列，check 不会报孤儿', () => {
    seed('web', 'ceo', 'Bad Slug', 'bad')
    seed('web', 'ceo', 'UPPER', 'bad2')
    seed('web', 'ceo', 'good-slug', 'good')
    const result = migrateLegacyMethodLayers(env.home, methodRoot)
    expect(result.copied).toEqual(['ceo/good-slug'])
    expect([...result.invalid].sort()).toEqual(['ceo/Bad Slug', 'ceo/UPPER'])
    expect(result.warnings.some(warning => warning.includes('slug 不合法'))).toBe(true)
    expect(existsSync(join(methodRoot, 'ceo/Bad Slug'))).toBe(false)
    expect(readFileSync(join(methodRoot, 'ceo/.legacy-invalid/web/Bad Slug.md'), 'utf8')).toContain('bad')
    expect(nodeCultivationStorage.listMethods(methodRoot, 'ceo')).toEqual(['good-slug'])
  })

  // 负例留证 2026-12-23：BUG-1091 —— migrateLegacyMethodLayers 漏检 <profile> 软链隔离目录且绕过全局写闸（红）。
  it('BUG-1091：.legacy-invalid/<profile> 与 .legacy/<profile> 为软链时拒绝写出 methodRoot', () => {
    const outside = mkdtempSync(join(tmpdir(), 'bug1091-out-'))
    try {
      seed('web', 'ceo', 'Bad Slug', 'secret-escape')
      mkdirSync(join(methodRoot, 'ceo/.legacy-invalid'), { recursive: true })
      symlinkSync(outside, join(methodRoot, 'ceo/.legacy-invalid/web'))
      const result = migrateLegacyMethodLayers(env.home, methodRoot)
      expect(existsSync(join(outside, 'Bad Slug.md'))).toBe(false)
      expect(result.warnings.some(w => /symlink|软链/i.test(w))).toBe(true)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('BUG-1091：全局写闸封锁时 migrateLegacyMethodLayers 抛出阻塞错误且不建目录', async () => {
    const { blockCompanyWrites, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    seed('web', 'ceo', 'good-slug', 'body')
    blockCompanyWrites('locked')
    try {
      expect(() => migrateLegacyMethodLayers(env.home, methodRoot)).toThrow()
      expect(existsSync(methodRoot)).toBe(false)
    } finally {
      unblockCompanyWrites()
    }
  })
})
