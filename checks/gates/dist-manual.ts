// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { manualProductProblem } from '../../tools/lib/release/readiness.ts'
import { expectedTag } from '../../tools/lib/core/pin.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2g. 手动分发手册版本 + 安装形状 + README dsh 命令集合门禁（合并 dist-manual + readme-manual-commands）──
// 负例留证：删「Plugins」或写入 `--workspace` → FAIL dist-manual；重跑 export-dist → 绿。
// 负例留证 2026-11-08：README 临时加 `dsh plugin --profile nope add` → FAIL readme-manual-commands；还原 → 绿。
const README_REL = 'README.md'
const MANUAL_REL = '_dist/安装手册.md'

function canonicalDshCommand(span: string): string | undefined {
  let text = span.trim().replace(/^\$\s+/, '')
  if (!/^dsh(?:\s|$)/.test(text)) return undefined
  text = text.split(/\s+#/)[0]?.trim() ?? text
  return text.replace(/\s+/g, ' ')
}

function dshCommands(text: string): Array<{ command: string; line: number }> {
  const commands: Array<{ command: string; line: number }> = []
  let fenced = false
  text.split('\n').forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return }
    const spans = fenced ? [line] : [...line.matchAll(/`([^`]+)`/g)].map(match => match[1] ?? '')
    for (const span of spans) {
      const command = canonicalDshCommand(span)
      if (command !== undefined) commands.push({ command, line: index + 1 })
    }
  })
  return commands
}

function checkReadmeManualCommands(root: string, ok: GateContext['ok'], fail: GateContext['fail']): void {
  if (!existsSync(join(root, README_REL))) {
    fail('readme-manual-commands', `${README_REL} 不在盘上——产品首屏入口不许消失`)
    return
  }
  if (!existsSync(join(root, MANUAL_REL))) {
    fail('readme-manual-commands', `${MANUAL_REL} 不在盘上——跑 pnpm exec tsx tools/release/export-dist.ts 生成（手册是 README 命令的事实家）`)
    return
  }
  const readmeCommands = dshCommands(readFileSync(join(root, README_REL), 'utf8'))
  if (readmeCommands.length === 0) {
    fail('readme-manual-commands', `${README_REL} 没有任何 dsh 命令——README 至少要给出「第一条命令」，且它必须能在手册里核对`)
    return
  }
  const manualCommands = new Set(dshCommands(readFileSync(join(root, MANUAL_REL), 'utf8')).map(entry => entry.command))
  const missing = readmeCommands.filter(entry => !manualCommands.has(entry.command))
  if (missing.length > 0) {
    fail(
      'readme-manual-commands',
      missing
        .map(entry => `${README_REL}:${String(entry.line)} → ${entry.command} 不在《安装手册》里（README 只留最短路径；完整命令与分支归手册）`)
        .join('；'),
    )
    return
  }
  ok(`readme-manual-commands ×${String(readmeCommands.length)}（README 的 dsh 命令全在手册里）`)
}

export function run({ root, ok, fail }: GateContext): void {
  const pkg = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8')) as { version?: unknown }
  const packVersion = unknownText(pkg.version)
  const manualPath = join(root, MANUAL_REL)
  if (!existsSync(manualPath)) {
    fail('dist-manual', '_dist/安装手册.md 缺失——跑 `pnpm exec tsx tools/release/export-dist.ts` 生成（tracked 生成物，随版本变更同 diff 重导）')
    return
  }
  const manual = readFileSync(manualPath, 'utf8')
  const header = manual.split('| 版本 |')[1]?.split('|')[0]?.trim()
  const problems: string[] = []
  if (header !== packVersion) {
    problems.push(`表头版本（${header ?? '解析不到'}）≠ pack package.json（${packVersion}）——重跑 \`pnpm exec tsx tools/release/export-dist.ts\` 再提交，别手改手册`)
  }
  const required = [
    'Plugins', 'dsh --profile company', '.dsh-company/bundle.json', 'content/', 'kb/',
    'deliverables/', 'exports', 'company/ledger', 'sha256', 'DSH', 'dsh --version', '卸载', '回退',
    'DSH_COMPANY_BROWSER', 'dsh-web-app', '仅 `dsh web`', '三个成功', 'pnpm', 'Desktop', 'npm CLI',
  ]
  const missing = required.filter(phrase => !manual.includes(phrase))
  if (missing.length > 0) problems.push(`手册缺安装形状/契约关键句：${missing.join(' / ')}`)
  const forbidden = [
    '--workspace', '--profile desktop', 'bin/dsh-company', 'seed-consent',
    'handbookTarget', '一次安装 = 一个 DSH home', '换项目 = 新建一个 home',
  ]
  const found = forbidden.filter(phrase => manual.includes(phrase))
  if (found.length > 0) problems.push(`手册仍教旧形状：${found.join(' / ')}（以 .dsh-company/ 与 named profile 为准）`)
  if (!/Plugins/.test(manual)) problems.push('手册缺应用内 Plugins 页默认安装路径')
  if (!/Desktop.*自带|自带.*pnpm/.test(manual)) problems.push('手册应写 Desktop 自带 Node/pnpm')
  if (!/npm CLI|`dsh web`/.test(manual) || !/PATH/.test(manual)) problems.push('手册应写 npm CLI / dsh web 需要 pnpm 在 PATH')
  if (!/仅 `dsh web`/.test(manual)) problems.push('手册的 CLI 段缺「仅 `dsh web`」边界')
  if (!manual.includes(expectedTag)) problems.push(`手册缺验证基线 \`${expectedTag}\`（pin 漂了或没重导）`)
  const manualHash = /[0-9a-f]{64}/.exec(manual)?.[0]
  if (manualHash === undefined) problems.push('手册缺 tgz 的 sha256（64 位十六进制）——重跑 `pnpm exec tsx tools/release/export-dist.ts`')
  const tarball = join(root, '_dist', `dsh-company-pack-${packVersion}.tgz`)
  if (existsSync(tarball) && manualHash !== undefined) {
    const digest = createHash('sha256').update(readFileSync(tarball)).digest('hex')
    if (digest !== manualHash) {
      problems.push(`手册 sha256（${manualHash}）≠ tgz 本体（${digest}）——重跑 \`pnpm exec tsx tools/release/export-dist.ts\``)
    }
    const sidecar = `${tarball}.sha256`
    if (!existsSync(sidecar)) problems.push('_dist 缺 tgz 的 .sha256 旁文件——重跑 `pnpm exec tsx tools/release/export-dist.ts`')
    else if (!readFileSync(sidecar, 'utf8').trim().startsWith(digest)) {
      problems.push('_dist 的 .sha256 旁文件与 tgz 本体不一致——重跑 `pnpm exec tsx tools/release/export-dist.ts`')
    }
  }
  const packReadmePath = join(root, 'packages/company-pack/README.md')
  if (!existsSync(packReadmePath)) {
    problems.push('pack README 缺失——无法核对安装手册指针')
  } else {
    const packReadme = readFileSync(packReadmePath, 'utf8')
    const manualUrl = 'https://github.com/ethan-jiang-1/ai_dsh_company/blob/master/_dist/安装手册.md'
    if (!packReadme.includes(manualUrl)) {
      problems.push('pack README 缺指向仓库绝对 URL 的《安装手册》指针（相对 `_dist/安装手册.md` 在包外不可达）')
    }
  }
  const productProblem = manualProductProblem({ manual, version: packVersion, expectedTag })
  if (productProblem !== undefined) {
    problems.push(`${productProblem}——重跑 \`pnpm exec tsx tools/release/export-dist.ts\`（或 release --prepare）`)
  }
  if (problems.length === 0) {
    ok(`dist-manual（版本 ${packVersion} + DSH 安装形状 + sha256 + 模板同源 + pin ${expectedTag}）`)
  } else {
    fail('dist-manual', problems.join('；'))
  }

  checkReadmeManualCommands(root, ok, fail)
}
