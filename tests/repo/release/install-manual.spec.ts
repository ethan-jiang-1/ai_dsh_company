/**
 * 《安装手册》纯模板判据（2026-11-03 第六轮 F 批）。
 *
 * 为什么补：`tools/lib/release/install-manual.ts`（`renderInstallManual`）是收件人拿到的唯一安装/卸载文档的
 * **唯一事实源**，此前零覆盖——第六轮修了两处真实错误（lease 路径写错、workspace 登记/客户端日志/
 * localStorage 未披露），没有判据就还会漂回去。
 *
 * 证明不了：手册是否被正确打包进 `_dist`/发布（归 release-smoke 与 `dist-manual` 门禁）；
 * 版本/日期/sha 与真实 tarball 一致（归 `dist-manual` 门禁）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { renderInstallManual } from '../../../tools/lib/release/install-manual.ts'

const INPUT = {
  version: '9.8.7',
  tarballName: 'dsh-company-pack-9.8.7.tgz',
  digest: 'a'.repeat(64),
  date: '2026-11-03',
  expectedTag: 'dsh-v0.2.1-rc.2',
  entries: 133,
}

const manual = renderInstallManual(INPUT)

describe('安装手册模板（renderInstallManual）', () => {
  it('头部注入版本 / 包名 / .sha256 旁文件指针 / DSH 窗口 / 许可（不含易变 sha256 与打包日期）', () => {
    expect(manual).toContain('# 梦之队（dsh-company-pack）安装与使用手册')
    expect(manual).toContain('| 版本 | 9.8.7 |')
    expect(manual).toContain('dsh-company-pack-9.8.7.tgz')
    expect(manual).toContain('dsh-company-pack-9.8.7.tgz.sha256')
    expect(manual).not.toContain('a'.repeat(64))
    expect(manual).not.toContain('| 打包日期 |')
    expect(manual).toContain('engines.dsh')
    expect(manual).toContain('MIT')
  })

  it('安装入口写的是 DSH 原生路径（Plugins 页 + CLI web 自动化 + 首次建 profile）', () => {
    expect(manual).toContain('Plugins')
    expect(manual).toContain('dsh plugin --profile company add')
    expect(manual).toContain('--from-default-profile web')
    expect(manual).toContain('Enable now')
    expect(manual).toContain('Installed plugins')
    // 没有自造启动器/bin 的承诺（DSH 约定：只有 named profile 启动应用）
    expect(manual).not.toMatch(/bin\/|launcher|启动器脚本/)
  })

  it('卸载清单披露真实残留路径（lease 在 home 根、workspace 登记、客户端日志、浏览器本地）', () => {
    expect(manual).toContain('## 八、卸载')
    expect(manual).toContain('<DSH_HOME>/company-pack.lock')
    expect(manual).toContain('在 home 根，不在')
    expect(manual).toContain('<DSH_HOME>/storages/workspace.json')
    expect(manual).toContain('<DSH_HOME>/logs/company-client-errors.log')
    expect(manual).toContain('localStorage')
    // 旧错误：把 lease 归到 company/ 下（2026-11-03 修）；这条断言防止回退
    expect(manual).not.toContain('presented 账本、lease 残留')
    // 彻底删除的命令必须点名锁与日志（只删 company/ 会留下它们）
    expect(manual).toMatch(/rm -f\s+<DSH_HOME>\/company-pack\.lock/)
    expect(manual).toMatch(/rm -f\s+<DSH_HOME>\/logs\/company-client-errors\.log/)
  })

  it('使用者面向：第一次经营一家公司、凭据入口与支持渠道在场（2026-11-08）', () => {
    expect(manual).toContain('## 四、第一次经营一家公司')
    expect(manual).toContain('## 九、故障排查与支持')
    expect(manual).toContain('Settings → Models')
    expect(manual).toContain('INVALID_CREDENTIAL')
    expect(manual).toContain('仓库 issue')
    expect(manual).toContain('Installed plugins')
    expect(manual).toContain('Dream Team Company Pack')
    // 首用终点必须给到可核对的落点
    expect(manual).toContain('deliverables/<日期>-<slug>/final.md')
    // 未发布期分发不得退化成「输入包名即可」
    expect(manual).toContain('向发布方索取')
  })

  it('安装形态与「不要删整个 home」的边界在场（防止卸载建议造成数据损失）', () => {
    expect(manual).toContain('不要**为了清插件删除整个')
    expect(manual).toContain('本包不代删用户项目')
    expect(manual).toContain('<workspace>/.dsh-company/')
  })

  // 负例留证 2026-12-07：BUG-578 —— README.shipped.md/README.md 缺 Node >=24.9.0 或手册残留已退役 Team 名册 / Custom plugin markets 时红；对齐 0.2.2 后绿。
  it('BUG-578：随包 README 与根 README 显式声明 engines.node，手册零残留已退役 Team 名册与旧市场英文名', () => {
    const pack = JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as { engines: { node: string } }
    const nodeReq = pack.engines.node
    const shippedReadme = readFileSync(join(ROOT, 'packages/company-pack/README.shipped.md'), 'utf8')
    const packReadme = readFileSync(join(ROOT, 'packages/company-pack/README.md'), 'utf8')
    const rootReadme = readFileSync(join(ROOT, 'README.md'), 'utf8')
    expect(manual).toContain(nodeReq)
    expect(shippedReadme).toContain(nodeReq)
    expect(packReadme).toContain(nodeReq)
    expect(rootReadme).toContain(nodeReq)
    expect(manual).not.toContain('Team 名册')
    expect(manual).not.toContain('Custom plugin markets')
    expect(packReadme).not.toContain('Custom plugin markets')
    expect(rootReadme).not.toContain('Team 名册')
  })

  it('安装文案只给可执行的 CLI 形态，并把 Enable now 写成完成条件', () => {
    const docs = [
      ['manual', manual],
      ['README.shipped.md', readFileSync(join(ROOT, 'packages/company-pack/README.shipped.md'), 'utf8')],
      ['pack README.md', readFileSync(join(ROOT, 'packages/company-pack/README.md'), 'utf8')],
      ['root README.md', readFileSync(join(ROOT, 'README.md'), 'utf8')],
    ] as const
    for (const [name, text] of docs) {
      expect(text, name).toContain('Enable now')
      expect(text, name).not.toMatch(/(^|[^\w-])dsh plugin add(?![\w-])/m)
    }
    const shipped = docs[1][1]
    expect(shipped).toContain('dsh plugin --profile')
    expect(shipped).toContain('--from-default-profile')
    expect(shipped).toContain('dsh: pnpm was not found')
  })
})
