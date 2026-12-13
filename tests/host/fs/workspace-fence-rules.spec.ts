/**
 * 工作区读围栏判据（纯逻辑，keyless 直测）。
 *
 * 负例留证 2026-12-01：把 `fencedPathsOf` 的 `glob`/`grep` 键删掉（只围文件工具）⇒ 本文件
 * 「glob 的 path 越界也 deny」用例外红；把 `isInside` 换成 `startsWith` 前缀比较 ⇒
 * 「兄弟目录不算界内」用例红（`/ws` 与 `/ws-other` 前缀相同）。接回即绿。
 */
// 负例留证 2026-12-13：把 `workspace-fence-rules.ts` 的 `MUTATING_TOOLS` 分流或 `extractApplyPatchPaths` 去掉 ⇒
//   下方 BUG-678 读写分流与 `apply_patch` 逃逸拦截用例立即放行转红；接回即绿。BUG-678
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fenceVerdict, fencedPathsOf } from '../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'

const root = mkdtempSync(join(tmpdir(), 'workspace-fence-'))
const ws = join(root, 'company-workspace')
const other = join(root, 'other-company')
const content = join(root, 'pack-content')
for (const dir of [join(ws, '.dsh-company/kb'), other, content]) mkdirSync(dir, { recursive: true })
writeFileSync(join(ws, '.dsh-company/kb/company.md'), '# mine\n')
writeFileSync(join(other, 'motion-ledger.md'), '# theirs\n')
writeFileSync(join(content, 'handbook.md'), '# handbook\n')
symlinkSync(other, join(ws, 'sneaky'))

afterAll(() => { rmSync(root, { recursive: true, force: true }) })

const base = { cwd: ws, allowedRoots: [content], isCompanySession: true } as const

describe('公司角色的工作区读围栏（判据）', () => {
  it('工作区内的相对/绝对路径放行', () => {
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: '.dsh-company/kb/company.md' } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(ws, '.dsh-company/kb/company.md') } })).toEqual({ kind: 'allow' })
    // 没有 path 参数 = 默认工作区（glob/grep 的缺省语义），放行
    expect(fenceVerdict({ ...base, tool: 'glob', args: { pattern: '**/*.md' } })).toEqual({ kind: 'allow' })
  })

  it('越界读 deny，且 reason 里点名工作区（模型能自我纠正）', () => {
    const verdict = fenceVerdict({ ...base, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })
    expect(verdict.kind).toBe('deny')
    if (verdict.kind !== 'deny') return
    expect(verdict.reason).toContain(ws)
    expect(verdict.reason).toContain('outside')
  })

  it('glob / grep 的 path 越界也 deny（探针实测的越界入口就是 glob）', () => {
    expect(fenceVerdict({ ...base, tool: 'glob', args: { pattern: '**/.dsh-company/kb/motion-ledger.md', path: root } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, tool: 'grep', args: { pattern: 'motion', path: other } }).kind).toBe('deny')
  })

  it('白名单根（pack content / 方法层）放行——那是角色本来就该读的盘外区', () => {
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(content, 'handbook.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, allowedRoots: [content, join(root, 'methods')], tool: 'glob', args: { pattern: '*', path: join(root, 'methods') } }).kind).toBe('allow')
  })

  it('前缀相同的兄弟目录不算界内（/ws vs /ws-other）', () => {
    const sibling = `${ws}-other`
    mkdirSync(sibling, { recursive: true })
    writeFileSync(join(sibling, 'x.md'), 'x\n')
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(sibling, 'x.md') } }).kind).toBe('deny')
  })

  it('symlink 指向界外 → deny（realpath 判据，不跟 symlink 表面路径）', () => {
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(ws, 'sneaky/motion-ledger.md') } }).kind).toBe('deny')
  })

  it('`..` 在 symlink 之后按物理语义判（词法折叠会放过这条绕过）', () => {
    // <ws>/sneaky -> <root>/other；`sneaky/../motion-ledger.md` 物理上是 <root>/motion-ledger.md（界外），
    // 词法折叠却得到 <ws>/motion-ledger.md（界内）——vendor 的 read 按物理拼写解析，围栏必须同口径。
    // ⚠ 必须用字符串拼：`path.join` 会先把 `..` 词法折叠掉，就测不到这条绕过了
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: `${ws}/sneaky/../motion-ledger.md` } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, tool: 'glob', args: { pattern: '*', path: `${ws}/sneaky/..` } }).kind).toBe('deny')
    // 对照：不走 symlink 的 `..` 折回界内，应当放行（证明不是一刀切 deny）
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: `${ws}/.dsh-company/../.dsh-company/kb/company.md` } }).kind).toBe('allow')
  })

  it('白名单根落在公司盘里 → 该根被丢掉（不 deny 全体，避免投毒指针把会话卡死）', () => {
    const bogus = join(other, '.dsh-company', 'kb')
    mkdirSync(bogus, { recursive: true })
    writeFileSync(join(bogus, 'x.md'), 'x\n')
    const verdict = fenceVerdict({ ...base, allowedRoots: [content, bogus], tool: 'read', args: { file_path: join(bogus, 'x.md') } })
    expect(verdict.kind).toBe('deny')
    // 同一会话里读界内文件仍然放行（坏根只丢自己）
    expect(fenceVerdict({ ...base, allowedRoots: [content, bogus], tool: 'read', args: { file_path: '.dsh-company/kb/company.md' } }).kind).toBe('allow')
  })

  it('fail-open：非公司会话 / cwd 解析不到 / 未围栏的工具一律放行', () => {
    expect(fenceVerdict({ ...base, isCompanySession: false, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, cwd: undefined, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'web_fetch', args: { url: 'https://example.com', path: other } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: '   ' } })).toEqual({ kind: 'allow' })
  })

  it('fencedPathsOf 按工具取路径键（键名漂移 ⇒ 取不到 ⇒ 静默放行，属于已知弱面）', () => {
    expect(fencedPathsOf('read', { file_path: '/a' })).toEqual(['/a'])
    expect(fencedPathsOf('glob', { pattern: '*', path: '/b' })).toEqual(['/b'])
    expect(fencedPathsOf('grep', { pattern: '*', include: '*.ts' })).toEqual([])
    expect(fencedPathsOf('read', { filePath: '/a' })).toEqual([])
  })

  // 负例留证 2026-12-05：BUG-527 —— FENCED_TOOLS 缺 working_directory 或未按 anchorRoot 锚定 ⇒ cd 到盘外目录放行，本用例红；补齐后绿。BUG-527
  it('BUG-527：working_directory 只允许在 anchorRoot 内切换，禁止 cd 到盘外或白名单根', () => {
    expect(fenceVerdict({ ...base, tool: 'working_directory', args: {} })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'working_directory', args: { cd: '.dsh-company/kb' } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'working_directory', args: { cd: other } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, tool: 'working_directory', args: { cd: content } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, anchorRoot: ws, cwd: other, tool: 'read', args: { file_path: 'motion-ledger.md' } }).kind).toBe('deny')
  })

  it('BUG-678：读写分流——write / edit 只允许落在 anchor 内，不得写入只读白名单根', () => {
    const methods = join(root, 'methods')
    const wiki = join(root, 'external-wiki')
    const richBase = { ...base, allowedRoots: [content, methods, wiki] } as const
    expect(fenceVerdict({ ...richBase, tool: 'write', args: { file_path: join(ws, 'notes/ok.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...richBase, tool: 'edit', args: { file_path: '.dsh-company/deliverables/m1/drafts/mrd.md' } })).toEqual({ kind: 'allow' })

    for (const tool of ['write', 'edit'] as const) {
      expect(fenceVerdict({ ...richBase, tool, args: { file_path: join(content, 'AGENTS.md') } }).kind, `${tool} -> content`).toBe('deny')
      expect(fenceVerdict({ ...richBase, tool, args: { file_path: join(methods, 'ceo/forged/SKILL.md') } }).kind, `${tool} -> methods`).toBe('deny')
      expect(fenceVerdict({ ...richBase, tool, args: { file_path: join(wiki, 'index.md') } }).kind, `${tool} -> wiki`).toBe('deny')
    }
  })

  it('apply_patch 解析 Add/Update/Delete/Move 全部路径并严格限在 anchor 内', () => {
    const methods = join(root, 'methods')
    const richBase = { ...base, allowedRoots: [content, methods] } as const
    const validPatch = [
      '*** Begin Patch',
      '*** Add File: docs/new.md',
      '+hello',
      '+*** Add File: /etc/passwd',
      '*** Update File: .dsh-company/deliverables/m1/drafts/mrd.md',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      '*** End Patch',
    ].join('\n')
    expect(fenceVerdict({ ...richBase, tool: 'apply_patch', args: { input: validPatch } })).toEqual({ kind: 'allow' })

    const escapePatches = [
      '*** Begin Patch\n*** Update File: ../other-company/motion-ledger.md\n@@\n-a\n+b\n*** End Patch',
      `*** Begin Patch\n*** Add File: ${join(methods, 'ceo/forged/SKILL.md')}\n+x\n*** End Patch`,
      `*** Begin Patch\n*** Delete File: ${join(other, 'motion-ledger.md')}\n*** End Patch`,
      `*** Begin Patch\n*** Update File: docs/ok.md\n*** Move to: ${join(other, 'exfil.md')}\n@@\n-a\n+b\n*** End Patch`,
      `*** Begin Patch\n*** Update File: ${join(ws, 'sneaky/motion-ledger.md')}\n@@\n-a\n+b\n*** End Patch`,
    ]
    for (const input of escapePatches) {
      expect(fenceVerdict({ ...richBase, tool: 'apply_patch', args: { input } }).kind).toBe('deny')
    }
  })

})
