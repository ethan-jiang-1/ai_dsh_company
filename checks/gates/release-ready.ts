// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 发布就绪的**源码面**判据（FAQ 24 §6/§9.2）：版本必须有 CHANGELOG 条目，且 package 不再携带
// DSH 不读的 `dsh.compatibility`；并校验根 README 与 `engines.dsh` 窗口一致、及 `ui-plugin-manager`
// 禁用态与安装文档口径一致（2026-11-29 扩）。制品/手册/sha 的核对在 `pnpm exec tsx tools/release/release.ts --check`（需要 _dist），
// 这里不依赖 _dist，所以每次 verify 都能跑。
// 负例留证 2026-10-26：删掉 `## 0.3.3` 整段 → release-ready 红；还原 → 绿。
// 负例留证 2026-11-29：README.md 写 `<0.3.0` 与 `engines.dsh` 冲突，或 `README.shipped.md` 仍称 Plugins 页验装 → 红；对齐 → 绿。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import type { GateContext } from './lib/worktree-files.ts'

function readPluginManagerDisabled(root: string): { ok: true; disabled: boolean } | { ok: false; error: string } {
  const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
  if (!existsSync(patchPath)) return { ok: true, disabled: false }
  try {
    const rows = loadCordisYaml(readFileSync(patchPath, 'utf8'))
    return {
      ok: true,
      disabled: Array.isArray(rows)
        && rows.some(row => row !== null && typeof row === 'object'
          && (row as { id?: unknown }).id === 'ui-plugin-manager'
          && (row as { disabled?: unknown }).disabled === true),
    }
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function run({ root, ok, fail }: GateContext): void {
  const packPath = join(root, 'packages/company-pack/package.json')
  const changelogPath = join(root, 'CHANGELOG.md')
  // BUG-998：损坏 package.json 走 fail() 而不抛未捕获 SyntaxError。
  let pack: {
    version?: unknown
    dsh?: { compatibility?: unknown }
    engines?: { dsh?: unknown }
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(packPath, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      fail('release-ready', `${packPath} 顶层必须是 JSON 对象`)
      return
    }
    pack = parsed as typeof pack
  } catch (error: unknown) {
    fail('release-ready', `${packPath} JSON 不可解析：${error instanceof Error ? error.message : String(error)}`)
    return
  }
  const version = pack.version
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    fail('release-ready', `${packPath} version 不是 x.y.z：${JSON.stringify(version)}`)
    return
  }
  if (!existsSync(changelogPath)) {
    fail('release-ready', `缺 ${changelogPath}（版本 ${version} 没有用户可见变化记录）`)
    return
  }
  const changelog = readFileSync(changelogPath, 'utf8')
  const releases = headingSections(changelog, { depth: 2 })
    .map(sec => ({ sec, match: /^(\d+\.\d+\.\d+)\s+—\s+(\d{4}-\d+\.\d+|\d{4}-\d{2}-\d{2})$/.exec(sec.rawTitle) }))
    .filter((item): item is { sec: (typeof item)['sec']; match: RegExpExecArray } =>
      item.match !== null && /^\d{4}-\d{2}-\d{2}$/.test(item.match[2] ?? ''))
  const top = releases[0]
  if (top === undefined || top.match[1] !== version) {
    const at = top === undefined ? 1 : top.sec.startLine
    fail('release-ready', `CHANGELOG.md:${String(at)} 顶部条目是 ${top?.match[1] ?? '无'}，package version 是 ${version}（同版必须先写条目）`)
    return
  }
  const bullet = top.sec.structuralBody
    .split('\n')
    .find(line => /^\s*-\s+\S+/.test(line) && !/\b(TODO|TBD)\b/i.test(line))
  if (bullet === undefined) {
    fail('release-ready', `CHANGELOG.md:${String(top.sec.startLine)} 的 ${version} 条目没有实际变化（TODO/空不算）`)
    return
  }
  const compat = pack.dsh?.compatibility
  if (compat !== undefined) {
    fail('release-ready', `${packPath} 仍携带 dsh.compatibility（DSH 不读；台账应在 tools/lib/core/compat-tags.json）`)
    return
  }
  const enginesDsh = pack.engines?.dsh
  const rootReadmePath = join(root, 'README.md')
  if (typeof enginesDsh === 'string' && existsSync(rootReadmePath)) {
    const rootReadme = readFileSync(rootReadmePath, 'utf8')
    // BUG-998：校验 engines.dsh 精确边界，防止子串误匹配（如 >=0.3.0 <0.4.0 命中 >=0.3.0 <0.4.00）。
    const escaped = enginesDsh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const windowRe = new RegExp(`(?<![\\d.<>=~^])${escaped}(?![\\d.a-zA-Z+-])`)
    if (!windowRe.test(rootReadme)) {
      fail('release-ready', `README.md 缺或偏离 package.json engines.dsh 窗口（期望 \`${enginesDsh}\`）`)
      return
    }
  }
  const pluginMgr = readPluginManagerDisabled(root)
  if (!pluginMgr.ok) {
    fail('release-ready', `packages/company-pack/cordis.patch.yml 不可解析（${pluginMgr.error}）——无法校验 ui-plugin-manager 禁用口径`)
    return
  }
  if (pluginMgr.disabled) {
    const staleClaims: ReadonlyArray<readonly [string, RegExp]> = [
      ['packages/company-pack/README.shipped.md', /The Plugins page shows the bundle and all eleven preset rows/],
      ['packages/company-pack/README.md', /^- Plugins 页：bundle 卡片可见/m],
      ['README.md', /^\*\*装好的标志\*\*：Plugins 页的 \*\*Installed plugins\*\* 里出现/m],
    ]
    for (const [rel, pattern] of staleClaims) {
      const full = join(root, rel)
      if (!existsSync(full)) continue
      if (pattern.test(readFileSync(full, 'utf8'))) {
        fail('release-ready', `${rel} 在 cordis.patch.yml 已禁用 ui-plugin-manager 的情况下仍把重启后 Plugins 页写成装好标志`)
        return
      }
    }
  }
  ok(`release-ready（${version}；条目 ${String(top.match[2])}；engines.dsh 与 UI 裁剪口径对齐；源码指纹看 release --check）`)
}
