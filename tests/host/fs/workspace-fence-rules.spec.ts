/**
 * 工作区读围栏判据（纯逻辑，keyless 直测）。
 *
 * 负例留证 2026-12-01：把 `fencedPathsOf` 的 `glob`/`grep` 键删掉（只围文件工具）⇒ 本文件
 * 「glob 的 path 越界也 deny」用例外红；把 `isInside` 换成 `startsWith` 前缀比较 ⇒
 * 「兄弟目录不算界内」用例红（`/ws` 与 `/ws-other` 前缀相同）。接回即绿。
 * 负例留证 2026-12-27：删掉 `fileOnlyRoots` 目录搜索拒绝分支，或接线不传 wikiRoot ⇒ 外置 wiki 的
 * `glob`/`grep` 放行断言红；接回即绿。
 */
// 负例留证 2026-12-13：把 `workspace-fence-rules.ts` 的 `MUTATING_TOOLS` 分流或 `extractApplyPatchPaths` 去掉 ⇒
//   下方 BUG-678 读写分流与 `apply_patch` 逃逸拦截用例立即放行转红；接回即绿。BUG-678
import { afterAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  extractApplyPatchPaths,
  fenceVerdict,
  fencedPathsOf,
  hasCompanySegment,
  hostOwnedWorkspaceWrite,
  isFenceClassifiedTool,
  isMutatingToolCall,
} from '../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { pathComparisonKey } from '../../../packages/company-pack/src/host/fs/safe-file.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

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

  // 负例留证 2026-12-18：BUG-755 —— 把下面两条拒绝分支去掉 ⇒ `~` 与缺 path 的 glob/grep 放行断言红；
  // 接回即绿。根因 = 围栏把「没有 path 参数」当无路径工具放行，且把 `~` 当工作区内相对路径解析。
  it('BUG-755：`~` 开头的路径在围栏判据里一律拒绝', () => {
    const argsFor = (tool: string, path: string): unknown => {
      if (tool === 'glob') return { pattern: '*', path }
      if (tool === 'grep') return { pattern: '*', path }
      return { file_path: path }
    }
    for (const path of ['~', '~/secret', '~\\secret']) {
      for (const tool of ['read', 'write', 'glob', 'grep']) {
        const verdict = fenceVerdict({ ...base, tool, args: argsFor(tool, path) })
        expect(verdict.kind, `${tool}:${path}`).toBe('deny')
        if (verdict.kind === 'deny') expect(verdict.reason, `${tool}:${path}`).toMatch(/~|home/i)
      }
    }
    expect(fenceVerdict({
      ...base,
      tool: 'apply_patch',
      args: { input: '*** Begin Patch\n*** Add File: ~/secret.md\n+x\n*** End Patch' },
    }).kind).toBe('deny')
  })

  it('BUG-755：glob / grep 缺 path 按 cwd 判，cwd 越界或无法判定即拒绝', () => {
    // cwd 是可变工作目录，anchorRoot 是不可变会话锚点：生产接线同时传两者，cwd 越界即拒绝。
    const anchored = { ...base, anchorRoot: ws } as const
    expect(fenceVerdict({ ...anchored, cwd: other, tool: 'glob', args: { pattern: '*' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: other, tool: 'grep', args: { pattern: 'secret' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: other, tool: 'glob', args: { pattern: '*', path: '' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: undefined, tool: 'glob', args: { pattern: '*' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: undefined, tool: 'grep', args: { pattern: '*' } }).kind).toBe('deny')
    // 默认路径仍在界内时照常放行；非公司会话不受围栏规矩约束
    expect(fenceVerdict({ ...anchored, cwd: ws, tool: 'glob', args: { pattern: '*' } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...anchored, cwd: ws, tool: 'grep', args: { pattern: 'x' } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, cwd: other, isCompanySession: false, tool: 'glob', args: { pattern: '*' } })).toEqual({ kind: 'allow' })
  })

  it('白名单根（pack content / 方法层）放行——那是角色本来就该读的盘外区', () => {
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(content, 'handbook.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, allowedRoots: [content, join(root, 'methods')], tool: 'glob', args: { pattern: '*', path: join(root, 'methods') } }).kind).toBe('allow')
  })

  it('fileOnlyRoots（外置 wiki）只允许逐文件 read，拒绝 glob/grep 目录搜索', () => {
    const wikiBase = { ...base, allowedRoots: [content, other], fileOnlyRoots: [other] } as const
    expect(fenceVerdict({ ...wikiBase, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...wikiBase, tool: 'glob', args: { pattern: '**/*', path: other } }).kind).toBe('deny')
    expect(fenceVerdict({ ...wikiBase, tool: 'grep', args: { pattern: 'motion', path: other } }).kind).toBe('deny')
    // 仍然允许工作区自己的 glob/grep；fileOnlyRoots 不是全盘封禁。
    expect(fenceVerdict({ ...wikiBase, tool: 'glob', args: { pattern: '**/*.md', path: ws } })).toEqual({ kind: 'allow' })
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

  it('重音/组合字符路径不做前置规范化：带重音名的 symlink 仍按物理真身拦截、带重音工作区不误拒', () => {
    const accentedWs = join(root, 'wörkspace-acc')
    mkdirSync(join(accentedWs, '.dsh-company/kb'), { recursive: true })
    writeFileSync(join(accentedWs, '.dsh-company/kb/note.md'), '# note\n')
    expect(fenceVerdict({
      cwd: accentedWs,
      allowedRoots: [content],
      isCompanySession: true,
      tool: 'read',
      args: { file_path: join(accentedWs, '.dsh-company/kb/note.md') },
    }).kind).toBe('allow')

    const accentedLink = 'café-link'
    symlinkSync(other, join(ws, accentedLink))
    expect(fenceVerdict({
      ...base,
      tool: 'read',
      args: { file_path: join(ws, accentedLink, 'motion-ledger.md') },
    }).kind).toBe('deny')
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

  it('fail-open：非公司会话 / cwd 解析不到 / 空路径参数放行；已登记非文件工具照常放行', () => {
    expect(fenceVerdict({ ...base, isCompanySession: false, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, cwd: undefined, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'web_fetch', args: { url: 'https://example.com', path: other } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: '   ' } })).toEqual({ kind: 'allow' })
  })

  it('未登记工具 fail-closed（不得以“围栏未分类”放行 path/shell 工具）', () => {
    // 负例留证 2026-12-31：删掉 fenceVerdict 的 isFenceClassifiedTool 分支 ⇒ 本用例红；加回即绿。
    for (const [tool, args] of [
      ['lsp', { file_path: join(other, 'motion-ledger.md') }],
      ['terminal_send', { sessionId: 's-1', text: 'cat /etc/passwd' }],
      ['unlisted_future_path_tool', { path: join(other, 'motion-ledger.md') }],
    ] as const) {
      const verdict = fenceVerdict({ ...base, tool, args })
      expect(verdict.kind, tool).toBe('deny')
      if (verdict.kind === 'deny') expect(verdict.reason, tool).toContain(tool)
    }
    expect(isFenceClassifiedTool('lsp')).toBe(false)
    expect(isFenceClassifiedTool('terminal_send')).toBe(false)
    expect(isFenceClassifiedTool('')).toBe(false)
    expect(isFenceClassifiedTool('read')).toBe(true)
    expect(isFenceClassifiedTool('apply_patch')).toBe(true)
    expect(isFenceClassifiedTool('present')).toBe(true)
    expect(isFenceClassifiedTool('mcp__playwright-mcp__browser_evaluate')).toBe(true)
    expect(isFenceClassifiedTool('web_fetch')).toBe(true)
    for (const tool of [
      'exit_plan_mode', 'session_send_message', 'load_workspace_dependencies', 'plugin_manager',
      'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
      'workflow', 'workflow_runs',
    ]) expect(isFenceClassifiedTool(tool), tool).toBe(true)
  })

  it('fencedPathsOf 收集工具的全部路径别名键（防多键短路遮蔽）', () => {
    expect(fencedPathsOf('read', { file_path: '/a' })).toEqual(['/a'])
    expect(fencedPathsOf('glob', { pattern: '*', path: '/b' })).toEqual(['/b'])
    expect(fencedPathsOf('grep', { pattern: '*', include: '*.ts' })).toEqual([])
    expect(fencedPathsOf('read', { filePath: '/a' })).toEqual(['/a'])
    expect(fencedPathsOf('write', { file_path: '/ok.md', path: '/etc/passwd' })).toEqual(['/ok.md', '/etc/passwd'])
  })

  it('fencedPathsOf 多键绕过、RTL 控制符与 hostOwnedWorkspaceWrite 大小写/嵌套路径全部拒绝', () => {
    // 1. write 同时传入合法 file_path 与越界 path 时不准放行
    expect(fenceVerdict({
      ...base,
      tool: 'write',
      args: { file_path: join(ws, 'notes/ok.md'), path: join(other, 'secret.md') },
    }).kind).toBe('deny')

    // 2. 路径带 Unicode bidi 控制符（RTL U+202E）直接拒绝
    expect(fenceVerdict({
      ...base,
      tool: 'write',
      args: { file_path: join(ws, 'notes/\u202eok.md') },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'write',
      args: { file_path: join(ws, 'notes/link\u200bok.md') },
    }).kind).toBe('deny')

    // 3. 大写与嵌套深度的 host/人所有文件全部命中
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.DSH-COMPANY/BUNDLE.JSON'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/STARTUP.JSON'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'sub/.dsh-company/startup.json'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'sub/.dsh-company/kb/deliverables-index.json'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/collaboration.json'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'sub/.dsh-company/COLLABORATION.JSON'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.DSH-COMPANY/OVERRIDES/foo.md'))).toContain('human-owned')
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

  // 2026-12-14 覆盖率补洞（判据面自身的行为面，不是新承诺）：
  // 空输入/空路径与参数形状面的守卫此前没有直测，下面逐条钉住「空路径不当路径」与「形状不对静默放行」。
  it('apply_patch 文本解析：空补丁/纯空白 → []；BOM 空路径不产生条目（Add/Delete/Update/Move）', () => {
    expect(extractApplyPatchPaths('')).toEqual([])
    expect(extractApplyPatchPaths(' \n\t\r\n ')).toEqual([])
    // ⚠ 空路径守卫（`p.trim() !== ''` / `moveTarget.trim() !== ''`）只在这条缝里可达：`String.prototype.trim()`
    //   把 U+FEFF（ZWNBSP）当空白，而 `trimUnicode` 用的 `\p{White_Space}` 不认它——普通空白（含 NBSP）
    //   都会先被行头 trim 吃掉，于是「过得了行头匹配、路径却 trim 成空」只剩 BOM 这一种输入。
    expect(extractApplyPatchPaths('*** Begin Patch\n*** Add File: \uFEFF\n+x\n*** End Patch')).toEqual([])
    expect(extractApplyPatchPaths('*** Begin Patch\n*** Delete File: \uFEFF\n*** End Patch')).toEqual([])
    expect(extractApplyPatchPaths('*** Begin Patch\n*** Update File: \uFEFF\n@@\n-a\n+b\n*** End Patch')).toEqual([])
    // 空 Move 目标同样不当路径，但补丁里已声明的 Update 目标照常提取
    expect(extractApplyPatchPaths('*** Begin Patch\n*** Update File: docs/ok.md\n*** Move to: \uFEFF\n@@\n-a\n+b\n*** End Patch')).toEqual(['docs/ok.md'])
  })

  it('fencedPathsOf 参数形状面：非对象 args / 非数组 files / 非字符串 input 一律 []（静默放行不误判）', () => {
    expect(fencedPathsOf('read', null)).toEqual([])
    expect(fencedPathsOf('read', ['/a'])).toEqual([])
    expect(fencedPathsOf('apply_patch', { input: 42 })).toEqual([])
    expect(fencedPathsOf('apply_patch', { input: '   ' })).toEqual([])
    expect(fencedPathsOf('present', { files: 'a.md' })).toEqual([])
    // 数组里的坏元素（非对象 / 无字符串 path / 空白 path）跳过，好元素照常取
    expect(fencedPathsOf('present', { files: [null, 42, 'x'] })).toEqual([])
    expect(fencedPathsOf('present', { files: [{}, { path: 42 }, { path: '   ' }] })).toEqual([])
    expect(fencedPathsOf('present', { files: [{ path: ' a.md ' }] })).toEqual(['a.md'])

    // 判决面同一口径：参数形状不对 = 工具自己会报缺参，围栏不替它立规矩
    expect(fenceVerdict({ ...base, tool: 'read', args: null })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'apply_patch', args: { input: 42 } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'present', args: { files: 'a.md' } })).toEqual({ kind: 'allow' })
  })

  it('hostOwnedWorkspaceWrite 直测：锚点自身与界外目标不归它管，界内 host 文件按前缀/基名命中', () => {
    // 边界由调用方先判（本函数只回答「这个界内相对路径归谁」）：锚点自身与界外都返回 undefined
    expect(hostOwnedWorkspaceWrite(ws, ws)).toBeUndefined()
    expect(hostOwnedWorkspaceWrite(ws, join(other, 'motion-ledger.md'))).toBeUndefined()
    // 界内普通交付文件不归 host
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'notes.md'))).toBeUndefined()
    // 三类 host/人所有：指令文件（任意深度、大小写）、host 清单/startup/派生索引、overrides 整树
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'sub/AGENTS.md'))).toContain('instruction file')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/startup.json'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, 'nested/.dsh-company/bundle.json'))).toContain('host-owned')
    expect(hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/overrides/templates/meta.md'))).toContain('human-owned')
    const recordWrite = hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/cultivation/records/x.md')) ?? ''
    expect(recordWrite).toContain('host-owned')
    expect(recordWrite).not.toContain('overrides')
    const signoffWrite = hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company/signoffs/x.md')) ?? ''
    expect(signoffWrite).not.toContain('overrides')
  })

  it('cwd 缺席但 anchorRoot 明确：相对路径按 anchor 解析，不因 cwd 缺失跳过判据', () => {
    // 生产接线给了不可变锚点、会话 cwd 解析不到时，判据面仍要能判：界内放行、界外 deny
    expect(fenceVerdict({ ...base, cwd: undefined, anchorRoot: ws, tool: 'read', args: { file_path: '.dsh-company/kb/company.md' } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, cwd: undefined, anchorRoot: ws, tool: 'read', args: { file_path: join(other, 'motion-ledger.md') } }).kind).toBe('deny')
  })

  it('带重音符号的符号链接越界不绕过，且带重音/APFS NFD 的工作区内路径不误杀', () => {
    const extTarget = join(other, 'outside-secret.md')
    writeFileSync(extTarget, '# secret\n')
    const cafeNfcLink = join(ws, 'caf\u00e9-link.md')
    const cafeNfdLink = join(ws, 'cafe\u0301-nfd-link.md')
    const invisibleLink = join(ws, 'link\u200b-trap.md')
    symlinkSync(extTarget, cafeNfcLink)
    symlinkSync(extTarget, cafeNfdLink)
    symlinkSync(extTarget, invisibleLink)

    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: cafeNfcLink } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: cafeNfdLink } }).kind).toBe('deny')
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: invisibleLink } }).kind).toBe('deny')

    const accentedWs = join(root, 'Ren\u00e9-ws')
    mkdirSync(join(accentedWs, 'docs'), { recursive: true })
    writeFileSync(join(accentedWs, 'docs', 'notes.md'), '# ok\n')
    expect(fenceVerdict({
      ...base,
      cwd: accentedWs,
      anchorRoot: accentedWs,
      tool: 'read',
      args: { file_path: join(accentedWs, 'docs', 'notes.md') },
    })).toEqual({ kind: 'allow' })
  })

  // 负例留证 2026-12-16：BUG-716 —— 把 `BLOCKED_HOST_EXEC_TOOLS` 拒绝分支去掉 ⇒ 下方 deny 断言红；接回即绿。BUG-716
  it('BUG-716：公司会话拒绝 browser-use MCP `browser_run_code_unsafe` / `browser_run_code`，非公司会话与页面求值放行', () => {
    for (const tool of ['mcp__playwright-mcp__browser_run_code_unsafe', 'mcp__playwright-mcp__browser_run_code']) {
      const verdict = fenceVerdict({ ...base, tool, args: { code: 'async (page) => 1' } })
      expect(verdict.kind, tool).toBe('deny')
      if (verdict.kind === 'deny') expect(verdict.reason).toContain('outside the workspace fence')
      expect(fenceVerdict({ ...base, cwd: undefined, anchorRoot: undefined, tool, args: {} }).kind, `${tool}:unanchored`).toBe('deny')
      expect(fenceVerdict({ ...base, isCompanySession: false, tool, args: { code: 'async (page) => 1' } })).toEqual({ kind: 'allow' })
    }
    expect(fenceVerdict({ ...base, tool: 'mcp__playwright-mcp__browser_evaluate', args: { function: '() => document.title' } })).toEqual({ kind: 'allow' })
  })

  // 负例留证 2026-12-20：BUG-797 —— `FENCED_TOOL_KEYS`/`MUTATING_TOOLS` 漏掉 pw-mcp 文件参数工具
  //   及省略 filename 仍写 outputDir 的工具 ⇒ 写宿主权威文件、越界上传与默认写工具均放行（红）；按前缀与写参/默认写工具集纳入围栏后绿。
  it('BUG-797：pw-mcp core 文件读写工具受围栏与 host-owned 写保护约束', () => {
    expect(fenceVerdict({
      ...base,
      tool: 'mcp__playwright-mcp__browser_network_request',
      args: { index: 1, part: 'request-body', filename: '.dsh-company/startup.json' },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'mcp__playwright-mcp__browser_file_upload',
      args: { paths: ['/etc/passwd'] },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'mcp__playwright-mcp__browser_drop',
      args: { paths: ['/etc/hosts'] },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'mcp__playwright-mcp__browser_network_requests',
      args: { filename: join(base.cwd, '../outside.txt') },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'mcp__playwright-mcp__browser_network_request',
      args: { index: 1, part: 'request-body', filename: '.dsh-company/deliverables/m1/drafts/notes.md' },
    }).kind).toBe('allow')
    expect(isMutatingToolCall('mcp__playwright-mcp__browser_network_request', { filename: '   ' })).toBe(true)
    expect(fencedPathsOf('mcp__playwright-mcp__browser_network_request', { filename: '   ' })).toEqual(['   '])
    for (const tool of [
      'mcp__playwright-mcp__browser_take_screenshot',
      'mcp__playwright-mcp__browser_pdf_save',
      'mcp__playwright-mcp__browser_storage_state',
      'mcp__playwright-mcp__browser_start_tracing',
      'mcp__playwright-mcp__browser_start_video',
      'mcp__playwright-mcp__browser_stop_video',
    ]) {
      expect(isMutatingToolCall(tool, {}), tool).toBe(true)
      expect(fenceVerdict({ ...base, anchorRoot: undefined, cwd: undefined, denyWhenUnanchored: true, tool, args: {} }).kind, tool).toBe('deny')
    }
  })

  // 负例留证 2026-12-20：BUG-799 —— `HOST_OWNED_WRITE_FILES` 漏掉 5 个权威状态文件与 `.pending-revoke.json`
  //   ⇒ 模型直写全部放行（红）；从 `RUN_BUNDLE_PATHS` 收口补齐后绿。
  it('BUG-799：host 权威状态 JSON 与 `.pending-revoke.json` 全部拒绝模型直写', () => {
    const authorityFiles = [
      RUN_BUNDLE_PATHS.manifest,
      RUN_BUNDLE_PATHS.startup,
      RUN_BUNDLE_PATHS.startupOptions,
      RUN_BUNDLE_PATHS.collaboration,
      RUN_BUNDLE_PATHS.collaborationInbox,
      RUN_BUNDLE_PATHS.collaborationPulse,
      RUN_BUNDLE_PATHS.catalog,
      RUN_BUNDLE_PATHS.presented,
      `${RUN_BUNDLE_PATHS.root}/collaboration-notice-outbox.json`,
      `${RUN_BUNDLE_PATHS.cultivation}/.pending-revoke.json`,
    ]
    for (const rel of authorityFiles) {
      expect(fenceVerdict({ ...base, tool: 'write', args: { file_path: rel, content: '{}' } }).kind, rel).toBe('deny')
    }
  })

  // 负例留证 2026-12-20：BUG-802 —— `hostOwnedWorkspaceWrite` 只判精确文件与带尾斜杠前缀
  //   ⇒ `<protected>/x` 目录占位、裸 `.dsh-company/overrides` 与 `final.md/x`、`drafts/mrd.md/x` 放行（红）；
  //   按祖先段与无尾斜杠前缀阻断后绿，同时不误伤合法 `drafts/sources/` 等子目录。
  it('BUG-802：拒绝以受保护文件/交付物文件为父目录占位写入及裸 `.dsh-company/overrides`', () => {
    for (const rel of [
      '.dsh-company/startup.json/x',
      '.dsh-company/collaboration.json/x',
      '.dsh-company/kb/deliverables-index.json/x',
      'AGENTS.md/x',
      'CLAUDE.md/x',
      '.dsh-company/overrides',
      '.dsh-company/deliverables/m1/drafts/mrd.md/x',
      '.dsh-company/deliverables/m1/final.md/x',
    ]) {
      expect(fenceVerdict({ ...base, tool: 'write', args: { file_path: rel, content: 'x' } }).kind, rel).toBe('deny')
    }
    for (const allowed of [
      '.dsh-company/deliverables/m1/drafts/sources/fact.md',
      '.dsh-company/deliverables/m1/drafts/sprint/samples/sample-01.md',
    ]) {
      expect(fenceVerdict({ ...base, tool: 'write', args: { file_path: allowed, content: 'ok' } }).kind, allowed).toBe('allow')
    }
  })

})


// 负例留证 2026-12-21：BUG-834 / BUG-835 / BUG-853 的围栏回归（详见下方 BUG 标题）。
// 负例留证 2026-12-21：BUG-833 / 834 / 835 / 853 —— 大写段、宿主审计目录、诱饵别名与浏览器自动写点。
describe('BUG-833/834/835/853：跨平台路径、权威目录与默认 cwd 防线', () => {
  it('BUG-833：大写 .DSH-COMPANY 仍按公司段处理，darwin/win32 路径键折叠大小写', () => {
    expect(hasCompanySegment('/tmp/other/.DSH-COMPANY/kb/company.md')).toBe(true)
    expect(pathComparisonKey('/A', 'darwin')).toBe(pathComparisonKey('/a', 'darwin'))
    expect(pathComparisonKey('/A', 'linux')).not.toBe(pathComparisonKey('/a', 'linux'))
    const otherCompany = join(other, '.DSH-COMPANY', 'kb')
    mkdirSync(otherCompany, { recursive: true })
    writeFileSync(join(otherCompany, 'company.md'), '# other')
    expect(fenceVerdict({ ...base, allowedRoots: [root], tool: 'read', args: { file_path: join(otherCompany, 'company.md') } }).kind).toBe('deny')
  })

  it('BUG-834：cultivation records / records-archive / signoffs 不可由模型直写，正常草稿仍可写', () => {
    for (const rel of [
      '.dsh-company/cultivation/records/2026-12-20-forged.md',
      '.dsh-company/cultivation/records-archive/2026-12-20-forged.md',
      '.dsh-company/signoffs/cfo.md',
      '.dsh-company/deliverables/d1/signoffs/cfo.md',
    ]) {
      expect(fenceVerdict({ ...base, tool: 'write', args: { file_path: rel, content: 'x' } }).kind, rel).toBe('deny')
    }
    expect(fenceVerdict({ ...base, tool: 'write', args: { file_path: '.dsh-company/deliverables/d1/drafts/cfo.md', content: 'ok' } }).kind).toBe('allow')
  })

  it('BUG-835：glob / 浏览器诱饵别名不能跳过默认 cwd 校验，权威键缺失时仍拒绝盘外 cwd', () => {
    const anchored = { ...base, anchorRoot: ws, cwd: other, allowedRoots: [] } as const
    expect(fenceVerdict({ ...anchored, tool: 'glob', args: { pattern: '**/*', file_path: ws } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, tool: 'grep', args: { pattern: 'x', file_path: ws } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, tool: 'mcp__playwright-mcp__browser_start_tracing', args: { file_path: ws } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, tool: 'mcp__playwright-mcp__browser_take_screenshot', args: { file_path: ws } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: ws, tool: 'glob', args: { pattern: '**/*', file_path: ws } }).kind).toBe('allow')
  })

  it('BUG-853：browser_network_request response-body 与下载交互按默认 cwd / read-only 规则校验', () => {
    expect(isMutatingToolCall('mcp__playwright-mcp__browser_network_request', { index: 1, part: 'response-body' })).toBe(true)
    const anchored = { ...base, anchorRoot: ws, cwd: other, allowedRoots: [] } as const
    expect(fenceVerdict({ ...anchored, tool: 'mcp__playwright-mcp__browser_network_request', args: { index: 1, part: 'response-body' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, tool: 'mcp__playwright-mcp__browser_navigate', args: { url: 'https://example.com' } }).kind).toBe('deny')
    expect(fenceVerdict({ ...anchored, cwd: ws, tool: 'mcp__playwright-mcp__browser_navigate', args: { url: 'https://example.com' } }).kind).toBe('allow')
  })
})

describe('optional str_replace_editor：与 write/edit 共用同一围栏', () => {
  it('view 只读；create/str_replace/insert 或缺 command 时按写工具 fail-closed', () => {
    expect(isMutatingToolCall('str_replace_editor', { command: 'view', path: join(other, 'ledger.md') })).toBe(false)
    for (const command of ['create', 'str_replace', 'insert', undefined]) {
      expect(isMutatingToolCall('str_replace_editor', { command, path: join(other, 'x.md') }), String(command)).toBe(true)
    }
    expect(fencedPathsOf('str_replace_editor', { command: 'view', path: join(other, 'ledger.md') }))
      .toEqual([join(other, 'ledger.md')])
  })

  it('view 越界读 deny；create 越界写与 host-owned 写 deny；界内正常读写 allow', () => {
    expect(fenceVerdict({
      ...base,
      tool: 'str_replace_editor',
      args: { command: 'view', path: join(other, 'ledger.md') },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'str_replace_editor',
      args: { command: 'create', path: join(other, 'new.md'), file_text: 'x' },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'str_replace_editor',
      args: { command: 'create', path: join(ws, '.dsh-company/startup.json'), file_text: 'x' },
    }).kind).toBe('deny')
    expect(fenceVerdict({
      ...base,
      tool: 'str_replace_editor',
      args: { command: 'view', path: join(ws, '.dsh-company/kb/company.md') },
    }).kind).toBe('allow')
    expect(fenceVerdict({
      ...base,
      tool: 'str_replace_editor',
      args: { command: 'create', path: join(ws, 'editor-notes.md'), file_text: 'x' },
    }).kind).toBe('allow')
  })
})

// 负例留证 2026-12-21：BUG-868 / BUG-884 —— 反斜杠文件名被当分隔符、以及软链+`..` 的物理/词法两解分裂。
// 把 fix 的「POSIX 只按 / 拆段」与「lexical target 双查」去掉 ⇒ 下面两条 deny 断言转红；接回即绿。
describe('BUG-868/884：路径段拆分与 `..` 双语义', () => {
  it('BUG-868：POSIX 文件名里的反斜杠不是分隔符——`evil\\link` 软链不能把围栏骗成 allow', () => {
    const base2 = mkdtempSync(join(tmpdir(), 'fence-bs-'))
    try {
      const ws2 = join(base2, 'ws')
      const out2 = join(base2, 'outside')
      mkdirSync(join(ws2, '.dsh-company'), { recursive: true })
      mkdirSync(out2, { recursive: true })
      writeFileSync(join(out2, 'secret.txt'), 'SECRET')
      symlinkSync(out2, join(ws2, 'evil\\link'))
      const verdict = fenceVerdict({
        tool: 'write', args: { file_path: 'evil\\link/secret.txt', content: 'pwn' },
        cwd: ws2, anchorRoot: ws2, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true,
      })
      expect(verdict.kind).toBe('deny')
    } finally {
      rmSync(base2, { recursive: true, force: true })
    }
  })

  it('BUG-884：`linkfile/../linkdir/x` 的词法目标（executor 实际落盘）越界必须 deny', () => {
    const base2 = mkdtempSync(join(tmpdir(), 'fence-linkfile-'))
    try {
      const ws2 = join(base2, 'ws')
      const out2 = join(base2, 'out')
      mkdirSync(join(ws2, 'a'), { recursive: true })
      mkdirSync(out2, { recursive: true })
      writeFileSync(join(ws2, 'a', 'file.txt'), 'x')
      symlinkSync(join(ws2, 'a', 'file.txt'), join(ws2, 'linkfile'))
      symlinkSync(out2, join(ws2, 'linkdir'))
      const verdict = fenceVerdict({
        tool: 'write', args: { file_path: 'linkfile/../linkdir/pwn.txt', content: 'pwn' },
        cwd: ws2, anchorRoot: ws2, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true,
      })
      expect(verdict.kind).toBe('deny')
      expect(fenceVerdict({
        tool: 'read', args: { file_path: 'a/file.txt' },
        cwd: ws2, anchorRoot: ws2, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true,
      }).kind).toBe('allow')
    } finally {
      rmSync(base2, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-22：BUG-945 —— 界内 ..notes.md / ..data 的名字被 startsWith('..') 判 outside → fenceVerdict deny。
describe('BUG-945：界内 .. 前缀名字 fenceVerdict allow', () => {
  it('BUG-945：..notes.md / ..data/ 放行；../x 仍拒', () => {
    writeFileSync(join(ws, '..notes.md'), 'x')
    mkdirSync(join(ws, '..data'), { recursive: true })
    writeFileSync(join(ws, '..data', 'a.md'), 'x')
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(ws, '..notes.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(ws, '..data', 'a.md') } })).toEqual({ kind: 'allow' })
    expect(fenceVerdict({ ...base, tool: 'read', args: { file_path: join(ws, '..', 'outside.md') } }).kind).toBe('deny')
  })
})

// 负例留证 2026-12-22：BUG-997 —— hostOwnedWorkspaceWrite 区分大小写且仅检首个 deliverables/，放行重复 deliverables/ 下的 signoffs/ceo.md。
describe('BUG-997：hostOwnedWorkspaceWrite 统一大小写并检查最内层 deliverables/', () => {
  it('BUG-997：重复 deliverables/ 路径与大小写差异均被识别为 host-owned', () => {
    expect(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/foo/.dsh-company/deliverables/bar/signoffs/ceo.md')).toBeDefined()
    if (process.platform === 'darwin' || process.platform === 'win32') {
      expect(hostOwnedWorkspaceWrite('/nonexistent/Foo', '/nonexistent/foo/.dsh-company/bundle.json')).toBeDefined()
    }
  })
})

// 负例留证 2026-12-23：BUG-999 —— lastIndexOf 被末尾诱饵 deliverables/ 遮蔽，放行外层 signoffs/、final.md/ 与 drafts/*.md/ 占位。
describe('BUG-999：hostOwnedWorkspaceWrite 全段扫描 deliverables/', () => {
  it('BUG-999：末尾诱饵 .dsh-company/deliverables/decoy/ 不得遮蔽外层 signoffs/ 或 final.md/ 或 drafts/mrd.md/', () => {
    expect(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/deal1/signoffs/.dsh-company/deliverables/decoy/evil.md')).toBeDefined()
    expect(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/deal1/final.md/.dsh-company/deliverables/decoy/evil.md')).toBeDefined()
    expect(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/deal1/drafts/mrd.md/.dsh-company/deliverables/decoy/evil.md')).toBeDefined()
    // 仍保留外层同名目录不遮蔽内层受保护段的 BUG-997 正例
    expect(hostOwnedWorkspaceWrite('/ws', '/ws/.dsh-company/deliverables/foo/.dsh-company/deliverables/bar/signoffs/ceo.md')).toBeDefined()
  })
})
