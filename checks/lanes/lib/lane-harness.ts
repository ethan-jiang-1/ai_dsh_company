import { type ChildProcess } from 'node:child_process'
import type { PlaywrightPage } from '../../../tools/lib/probe/playwright-types.d.ts'
import { startWeb } from '../../../tools/lib/probe/probe-web.ts'
import { spawnDetached, terminateProcessGroup } from '../../../tools/drivers/process-group.ts'

/** 异步等待指定毫秒数。 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** 车道检查结果记录器。 */
export interface LaneRecorder {
  readonly results: Array<{ readonly label: string; readonly ok: boolean }>
  readonly failures: string[]
  readonly check: (label: string, ok: boolean, detail?: string) => void
}

/**
 * 构造统一的车道检查记录器，同步输出 PASS/FAIL 日志并累积失败项。
 * @returns 带 results、failures 与 check 方法的记录器
 */
export function createLaneRecorder(): LaneRecorder {
  const results: Array<{ readonly label: string; readonly ok: boolean }> = []
  const failures: string[] = []
  const check = (label: string, ok: boolean, detail = ''): void => {
    results.push({ label, ok })
    if (!ok) failures.push(label)
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
  }
  return { results, failures, check }
}

/**
 * 以隔离 home 启动受管 Web 服务并捕获其子进程句柄。
 * @param options - 仓库根、dev home 与可选 profile 名（默认 company）
 * @returns Web 基址、会话 token 及派生子进程引用
 */
export async function startCompanyWeb(options: {
  readonly root: string
  readonly home: string
  readonly profile?: string
}): Promise<{ readonly base: string; readonly token: string; readonly child: ChildProcess | undefined }> {
  let child: ChildProcess | undefined
  try {
    const { base, token } = await startWeb({
      spawn: (cmd, args, spawnOpts) => {
        const proc = spawnDetached(cmd, args, spawnOpts)
        child = proc
        return proc
      },
      root: options.root,
      home: options.home,
      profile: options.profile ?? 'company',
    })
    return { base, token, child }
  } catch (error) {
    await terminateProcessGroup(child)
    throw error
  }
}

/**
 * 安全关闭浏览器实例并向 Web 子进程组发送 SIGTERM/SIGKILL 清理收尾。
 * @param browser - 已启动的浏览器句柄
 * @param webChild - Web 服务子进程句柄
 */
export async function stopWebAndBrowser(
  browser: { close(): Promise<void> } | undefined,
  webChild: ChildProcess | undefined,
): Promise<void> {
  if (browser !== undefined) await browser.close().catch(() => {})
  await terminateProcessGroup(webChild, { graceMs: 1_000 })
}

/**
 * 依次关闭首启通告弹窗、等待 composer 就绪并收起 onboarding 欢迎遮罩。
 * @param page - Playwright 页面句柄
 * @param noticeNames - 待关闭弹窗的标题串或正则列表
 * @param waitNoticeMs - 每个弹窗出现前的等待上限（毫秒，默认 0 不等待）
 */
export async function dismissOnboardingAndWaitComposer(
  page: PlaywrightPage,
  noticeNames: readonly (string | RegExp)[],
  waitNoticeMs = 0,
): Promise<void> {
  for (const name of noticeNames) {
    const notice = page.getByRole('dialog', { name })
    if (waitNoticeMs > 0) await notice.waitFor({ state: 'visible', timeout: waitNoticeMs }).catch(() => {})
    if (await notice.isVisible().catch(() => false)) {
      await notice.getByRole('button', { name: /^Continue$|^继续$/ }).click()
      await notice.waitFor({ state: 'detached', timeout: 10_000 })
    }
  }
  await page.locator('[data-composer-input][contenteditable="true"]').waitFor({ timeout: 20_000 })
  const welcome = page.locator('[class*="onboardingOverlay"]')
  if (await welcome.count() > 0 && await welcome.isVisible()) {
    await welcome.getByRole('button').click()
    await welcome.waitFor({ state: 'detached', timeout: 15_000 })
  }
}
