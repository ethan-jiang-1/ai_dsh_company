#!/usr/bin/env node
// 状态：常驻
// client-load 冒烟（client 面完成定义）：headless 浏览器加载真 web 页面，断言零插件挂载失败。
// 何时跑：客户端装配/入口改变、且接受条件涉及挂载时（真页面零挂载失败，keyless ~25s；失败现场落 runtime/harness-home/diagnosis/）
//
// 为什么必须有它（postmortem 0003）：preset-smoke 只打 RPC 面（roster / session/create），
// **client 入口的 apply 抛错**（如重复 `$mount`）只有浏览器能抓——这类失败不静默，会把整个
// Web UI 砖在 BootPage 错误屏。本检查对该事故类修前 RED、修后 GREEN 均已实证（0003）。
//
// 断言三件事：① 无 "Failed to load plugins" banner；② console 无 `failed to apply loader
// entry`；③ 品牌槽在场（`DSH_CLIENT_TITLE`，guides/bootstrap 的构建期品牌 = 本仓固定值）——
// 它证明 app 渲染完成且本包 client 入口成功 apply。
// R5b 起：驾驶舱页签（sidebarRightTabs 注册 + keyed 槽体）走同一条 apply 路径，注册抛错
// 会被 ①② 抓到；**页签在场 + 行可点**的功能断言在 `probes/browser-visual/cdp-probe.ts`
// （活体页签扫）与 `tests/client`（渲染/交互断言）。
//
// 前置：与 preset-smoke 相同（dev home 已装 pack 的 company profile；车道自动切到 runtime/e2e/home；
//       前端与 client 面已构建）；另需
//       playwright（vendor 全树 `pnpm install` 后在 .pnpm store，本脚本自动定位）与一份
//       chromium（缺 playwright 期望的版本时自动回退缓存里最新一份）。
// 用法：source tools/dev/env.sh && tsx checks/lanes/client-load.entry.ts [--port 0] [--profile company]
import { type ChildProcess } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { clientBundleProblem } from '../../tools/lib/core/client-bundle.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.ts'
import { inventoryProblems } from '../../tools/lib/core/window-contract.ts'
import { shouldIgnoreTripwireHttpUrl, WIRE_RESYNC_TRIPWIRE_RE } from '../../tools/lib/probe/browser-audit.ts'
import { activateE2eRuntime } from '../../tools/lib/core/e2e-runtime.ts'
import { launchChromium, loadChromium } from '../../tools/drivers/playwright.ts'
import { spawnDetached, terminateProcessGroup } from '../../tools/drivers/process-group.ts'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.ts'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`)
  const value = i >= 0 ? process.argv[i + 1] : undefined
  return value ?? fallback
}
const PORT = Number(arg('port', '0'))
const PROFILE = arg('profile', 'company')
const BRAND = /DSH (梦之队|Dream Team)/
const CLIENT_LOAD_TRIPWIRE_RE = new RegExp(`${WIRE_RESYNC_TRIPWIRE_RE.source}|failed to apply loader entry|slot entry crashed`, 'i')

let home: string
try {
  home = activateE2eRuntime(ROOT, 'client-load-smoke').home
} catch (error: unknown) {
  console.error(errorMessage(error))
  process.exit(2)
}

// 真页面判据必须跑在当前源码构建出的字节上（BUG-296）：存在 ≠ 新鲜。
{
  const bundleProblem = clientBundleProblem(ROOT)
  if (bundleProblem !== undefined) {
    console.error(`client-load-smoke: ${bundleProblem.detail}`)
    process.exit(2)
  }
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

const chromiumApi = await loadChromium(ROOT)
// 启动块收成 tools/lib/probe/probe-web.ts（2026-10-10 卡）：本 smoke 只 boot——token 直接进浏览器 URL，
// 不取 cookie、不发 RPC ⇒ 只走 startWeb 这一层；spawn 注入（tools/lib 是 keyless 纯逻辑缝）。
let webChild: ChildProcess | undefined
let failures = 0
const fail = (label: string, detail: string): void => {
  failures++
  console.log(`  FAIL ${label}: ${detail}`)
}
type Page = Awaited<ReturnType<Awaited<ReturnType<typeof launchChromium>>['newPage']>>
let page: Page | undefined
const loaderErrors: string[] = []
try {
  const { port, token, base } = await startWeb({
    spawn: (cmd, args, opts) => {
      const proc = spawnDetached(cmd, args, opts)
      webChild = proc
      return proc
    },
    root: ROOT,
    home,
    port: PORT,
    profile: PROFILE,
  })
  const browser = await launchChromium(chromiumApi)
  try {
    page = await browser.newPage()
    page.on('console', (m: { type: () => string; text: () => string; location: () => { url: string } }) => {
      const text = m.text()
      const locUrl = m.location().url
      if (locUrl !== '' && shouldIgnoreTripwireHttpUrl(locUrl)) return
      if (/404 \(Not Found\)/.test(text) && /\/open-in-app\/apps/.test(locUrl)) return
      if (m.type() === 'error' || CLIENT_LOAD_TRIPWIRE_RE.test(text)) {
        loaderErrors.push(`console.${m.type()}: ${text.slice(0, 240)}`)
      }
    })
    page.on('pageerror', (e: Error) => {
      loaderErrors.push(`pageerror: ${String(e).slice(0, 240)}`)
    })

    await page.goto(`http://127.0.0.1:${String(port)}/?token=${token}`, { waitUntil: 'load', timeout: 60_000 })
    // 条件等待替代 4s 硬睡（BUG-406）：等品牌槽或插件失败横幅任一先挂载，再短 settle 捕获晚到 loader 错误。
    await page.locator('text=/DSH (梦之队|Dream Team)|Failed to load plugins/').first().waitFor({ timeout: 30_000 }).catch(() => {})
    await sleep(300)

    const bannerCount = await page.locator('text=Failed to load plugins').count()
    if (bannerCount > 0) fail('插件挂载零失败', `页面出现 Failed to load plugins banner（${String(bannerCount)} 处）`)
    else console.log('  PASS 插件挂载零失败（无 banner）')

    if (loaderErrors.length > 0) fail('console/pageerror 零异常与零 slot/wire 告警', loaderErrors.slice(0, 3).join(' | '))
    else console.log('  PASS console/pageerror 零异常与零 slot/wire 告警')

    const whaleCount = await page.locator('canvas[data-home-whale]').count()
    if (whaleCount > 0) fail('零上游首页蓝鲸画布泄漏(BUG-610)', `发现 ${String(whaleCount)} 个 canvas[data-home-whale]`)
    else console.log('  PASS 零上游首页蓝鲸画布泄漏（canvas[data-home-whale]=0）')

    try {
      await page.locator('text=/DSH (梦之队|Dream Team)/').first().waitFor({ timeout: 10_000 })
      console.log(`  PASS 品牌槽在场（${String(BRAND)}）`)
    } catch {
      fail('品牌槽在场', `${String(BRAND)} 未渲染——app 未完成渲染，或本包 client 入口未成功 apply（fiber PENDING？）`)
    }

    const globalStyleCount = await page.locator('style[data-plugin="dsh-company-pack"][data-company-pack="styles"]').count()
    const moduleStyleCount = await page.locator('style[data-plugin="dsh-company-pack"][data-path$=".module.css"]').count()
    if (globalStyleCount !== 1 || moduleStyleCount < 1) {
      fail('CSS 样式注入归属完整（data-plugin="dsh-company-pack"）', `global=${String(globalStyleCount)} module=${String(moduleStyleCount)}`)
    } else {
      console.log(
        '  PASS CSS 样式注入归属完整（data-plugin="dsh-company-pack"：'
        + `global=${String(globalStyleCount)} / module=${String(moduleStyleCount)}）`,
      )
    }

    try {
      const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
      const rpc = companyRpc({ fetch, base, cookie, prefix: 'client-load-', dumpBodyOnError: true })
      const inventory = (await rpc('pluginInventory/list', {}, { signal: AbortSignal.timeout(10_000) })) as {
        entries?: unknown[]
      }
      const invProblems = inventoryProblems(inventory, 'dsh-company-pack')
      if (invProblems.length > 0) fail('pluginInventory/list 零失败', invProblems.join(' | '))
      else console.log(`  PASS pluginInventory/list 零失败（${String(inventory.entries?.length ?? 0)} entries）`)
    } catch (error: unknown) {
      fail('pluginInventory/list 查询失败', errorMessage(error))
    }
  } finally {
    if (failures > 0 && page !== undefined) {
      const dir = diagnosisDir(ROOT, 'client-load-smoke')
      await page.screenshot({ path: join(dir, 'page.png'), fullPage: false }).catch(() => {})
      writeFileSync(join(dir, 'body.txt'), await page.locator('body').innerText().catch(() => ''), 'utf8')
      writeFileSync(join(dir, 'loader-errors.log'), loaderErrors.join('\n'), 'utf8')
      console.log(`  失败现场: ${dir}`)
    }
    await browser.close().catch(() => {})
  }
} catch (error: unknown) {
  fail('浏览器执行', errorMessage(error).slice(0, 300))
} finally {
  await terminateProcessGroup(webChild)
}

console.log(failures === 0
  ? '\nclient-load-smoke: ALL PASS（真浏览器加载，client 面健康）'
  : `\nclient-load-smoke: ${String(failures)} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)
