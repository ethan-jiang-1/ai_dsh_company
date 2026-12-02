/**
 * 归档封存的纯逻辑：封条、清单解析/渲染、盘面一致性、append-only、追加派生。
 *
 * 为什么：冻结层此前只是散文承诺（60 天里 archived 被改 44 次）。这里把「封存是事实」钉在判据上；
 * 判据写松 = 冻结层又变成橡皮章。
 */
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ARCHIVE_MANIFEST_REL,
  ARCHIVE_MANIFEST_VERSION,
  extendArchiveManifest,
  parseArchiveManifest,
  renderArchiveManifest,
  sha256Text,
  validateArchiveArtifacts,
  validateArchiveExtension,
} from '../../tools/lib/core/note-archive.mjs'
import { collectArchiveArtifacts, hasArchiveManifest } from '../../tools/lib/core/note-archive-store.mjs'

const root = mkdtempSync(join(tmpdir(), 'note-archive-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

describe('sha256Text / 清单解析', () => {
  it('封条形状固定，同内容同封条', () => {
    const seal = sha256Text('hello\n')
    expect(seal).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(sha256Text('hello\n')).toBe(seal)
    expect(sha256Text('hello')).not.toBe(seal)
  })

  it('坏形状一律抛错（清单坏了就停，不猜）', () => {
    expect(() => parseArchiveManifest('not json')).toThrow(/不是合法 JSON/)
    expect(() => parseArchiveManifest('[]')).toThrow(/顶层必须是对象/)
    expect(() => parseArchiveManifest('{"version":2,"files":{}}')).toThrow(/version 必须是 1/)
    expect(() => parseArchiveManifest('{"version":1,"files":[]}')).toThrow(/files 必须是对象/)
    expect(() => parseArchiveManifest('{"version":1,"files":{"a.md":"nope"}}')).toThrow(/封条必须是 sha256/)
  })

  it('合法清单往返：键排序 + 末尾换行，渲染稳定', () => {
    const manifest = { version: ARCHIVE_MANIFEST_VERSION, files: { 'b.md': sha256Text('b'), 'a.md': sha256Text('a') } }
    const text = renderArchiveManifest(manifest)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.indexOf('"a.md"')).toBeLessThan(text.indexOf('"b.md"'))
    expect(parseArchiveManifest(text)).toEqual(manifest)
    expect(renderArchiveManifest(parseArchiveManifest(text))).toBe(text)
  })
})

describe('validateArchiveArtifacts', () => {
  const a = sha256Text('a\n')

  it('全部封好 = 无问题', () => {
    expect(validateArchiveArtifacts(new Map([['x.md', 'a\n']]), { 'x.md': a })).toEqual([])
  })

  it('未封存 / 内容变了 / 清单多一条 各报一条', () => {
    expect(validateArchiveArtifacts(new Map([['y.md', 'y\n']]), {})[0]).toContain('未封存')
    expect(validateArchiveArtifacts(new Map([['x.md', 'changed\n']]), { 'x.md': a })[0]).toContain('内容与封条不一致')
    expect(validateArchiveArtifacts(new Map(), { 'z.md': a })[0]).toContain('盘上文件已消失')
  })
})

describe('validateArchiveExtension（append-only）', () => {
  const a = sha256Text('a\n')
  it('只追加 = 无问题；删条目/改值 各报一条', () => {
    expect(validateArchiveExtension({ files: { 'x.md': a } }, { files: { 'x.md': a, 'y.md': sha256Text('y\n') } })).toEqual([])
    expect(validateArchiveExtension({ files: { 'x.md': a } }, { files: {} })[0]).toContain('被删除')
    expect(validateArchiveExtension({ files: { 'x.md': a } }, { files: { 'x.md': sha256Text('b') } })[0]).toContain('被改写')
  })

  it('extendArchiveManifest 保留旧值、只补新键', () => {
    const next = extendArchiveManifest({ files: { 'x.md': a } }, new Map([['x.md', 'changed\n'], ['y.md', 'y\n']]))
    expect(next.files['x.md']).toBe(a)          // 旧值不被盘面覆盖
    expect(next.files['y.md']).toBe(sha256Text('y\n'))
    expect(next.version).toBe(ARCHIVE_MANIFEST_VERSION)
  })
})

describe('note-archive-store：盘面读取', () => {
  it('collectArchiveArtifacts 取归档区 Note 与 .json 伴生件，键相对 notes/archived/', () => {
    const repo = join(root, 'repo')
    mkdirSync(join(repo, 'notes/archived/feature'), { recursive: true })
    mkdirSync(join(repo, 'notes/implemented/feature'), { recursive: true })
    writeFileSync(join(repo, 'notes/README.md'), '# notes\n')
    writeFileSync(join(repo, 'notes/archived/feature/2026-11-01-old.md'), '# old\n')
    writeFileSync(join(repo, 'notes/archived/feature/2026-11-01-old.json'), '{}\n')
    writeFileSync(join(repo, 'notes/implemented/feature/2026-12-01-live.md'), '# live\n')
    const artifacts = collectArchiveArtifacts(repo)
    expect([...artifacts.keys()].sort()).toEqual(['feature/2026-11-01-old.json', 'feature/2026-11-01-old.md'])
    expect(hasArchiveManifest(repo)).toBe(false)
    mkdirSync(join(repo, 'notes/archived'), { recursive: true })
    writeFileSync(join(repo, ARCHIVE_MANIFEST_REL), renderArchiveManifest({ version: 1, files: {} }))
    expect(hasArchiveManifest(repo)).toBe(true)
  })
})
