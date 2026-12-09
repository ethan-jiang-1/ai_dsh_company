// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 8. client 两半声明一致（DSH verify-cordis-config 的 validateClientHalvesDeclared 同构）──
// 负例留证 2026-09-27：删 dsh.client 声明（导出仍在）→ client-half 红。
// 规则：导出 "./client" ⟺ 声明 dsh.client。不一致时该包"组合得上、激活得了、什么都不贡献"，
// 且**任何地方都不报错**。⚠ 宿主那条门禁只扫 `packages/client/*/package.json`，**覆盖不到本仓
// 的 client 面**（R1 实证：这条缺口让一个 client 插件静默挂不上，UI 里什么都没有）。
interface PackManifestShape {
  readonly name?: unknown
  readonly exports?: Record<string, unknown>
  readonly dsh?: { readonly client?: unknown }
}

export function run({ root, ok, fail }: GateContext): void {
  const packagesDir = join(root, 'packages')
  if (!existsSync(packagesDir)) {
    fail('client-halves', 'packages/ 不在盘上——目录改名后门禁跑空就是假绿，应扫到 >0 个包')
    return
  }
  const ownPackages = readdirSync(packagesDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && existsSync(join(packagesDir, e.name, 'package.json')))
  // 零包 fail-closed（2026-12-09，FAQ 32 借鉴 A2）：`packages/` 改名或清空后本门会以 ×0 静默全绿。
  // 负例留证 2026-12-09：临时空根目录调用 → 红；还原 → 绿。
  if (ownPackages.length === 0) {
    fail('client-halves', 'packages/ 下没有任何带 package.json 的包——目录改名后门禁跑空就是假绿，应扫到 >0 个包')
    return
  }
  const clientHalves: string[] = []
  for (const entry of ownPackages) {
    const dir = join(root, 'packages', entry.name)
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as PackManifestShape
    const pkgName = unknownText(manifest.name, entry.name)
    const shipsClient = manifest.exports !== undefined && Object.hasOwn(manifest.exports, './client')
    const declaresClient = manifest.dsh?.client !== undefined
    if (shipsClient !== declaresClient) {
      fail(
        'client-half',
        shipsClient
          ? `${pkgName} 导出 "./client" 但没声明 dsh.client → 浏览器半永远不会被伺服`
          : `${pkgName} 声明 dsh.client 但没导出 "./client" → 组合得上却什么都不贡献，且不报错`,
      )
      continue
    }
    if (!declaresClient) continue
    clientHalves.push(pkgName)
    // 产物面：只在构建过（lib/ 存在）时检查——lib/ 是 gitignore 的产物，未构建时由
    // preset-smoke 的"真 profile + 浏览器模块表"断言兜底（guides/bootstrap）。
    const clientRel = manifest.exports?.['./client']
    const clientPath = typeof clientRel === 'string'
      ? clientRel
      : (clientRel !== null && typeof clientRel === 'object' ? (clientRel as { default?: unknown }).default : undefined)
    if (existsSync(join(dir, 'lib')) && typeof clientPath === 'string' && !existsSync(join(dir, clientPath))) {
      fail('client-half', `${pkgName} 的 "./client" 指向 ${clientPath}，但产物不存在（重新构建？guides/bootstrap）`)
    }
  }
  // 零 client 半 fail-closed（2026-12-09 盲审）：包都在但没有任何一个声明并导出 "./client"，
  // 说明声明面被整体拿掉/改名——`×0` 必须是红，不是通过。
  if (clientHalves.length === 0) {
    fail('client-halves', '没有任何包同时声明 dsh.client 并导出 "./client"——零 client 半不是通过（检查导出面是否被改名/删除）')
    return
  }
  ok(`client-halves ×${String(clientHalves.length)}`)
}
