/**
 * 观察窗探针的共享开场步骤（浏览器侧）。
 *
 * 为什么抽出来：三条台账/compact/open-in-app 探针各自抄了同一段「首启双模态关掉 + 选会话 + 开右栏」
 * ——同一形状四份拷贝（cdp-probe 也在内，它是驱动层的逐字拷贝契约、不动），改一次要点四处。
 * 这里只收**已在多处重复且语义稳定**的三步；探针各自的断言留在探针里。
 */

export interface ProbeWindowLocator {
  count(): Promise<number>
  first(): ProbeWindowLocator
  filter(options: { hasText: string | RegExp }): ProbeWindowLocator
  click(): Promise<void>
  fill(value: string): Promise<void>
  waitFor(options: { state: 'visible' | 'attached' | 'detached' | 'hidden'; timeout?: number }): Promise<void>
  getAttribute(name: string): Promise<string | null>
  getByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): ProbeWindowLocator
}

export interface ProbeWindowPage {
  locator(selector: string): ProbeWindowLocator
  getByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): ProbeWindowLocator
  getByText(text: string | RegExp, options?: { exact?: boolean }): ProbeWindowLocator
  getByPlaceholder(text: string | RegExp): ProbeWindowLocator
}

export type SleepFn = (ms: number) => Promise<unknown>

/** 首启双模态对话框（0.2.0 起两个，Continue 同名按钮）；每个新浏览器上下文都会再弹。 */
export const NOTICE_DIALOGS: readonly string[] = ['Internal Testing Notice', 'Preview Notice']

/** 关掉首启提示对话框（不在场时静默跳过）。 */
export async function dismissNotices(page: ProbeWindowPage, sleep: SleepFn): Promise<string[]> {
  const dismissed: string[] = []
  for (const name of NOTICE_DIALOGS) {
    const dialog = page.locator('[role=dialog]').filter({ hasText: name })
    if (await dialog.count() === 0) continue
    const button = dialog.getByRole('button', { name: /Continue/ })
    if (await button.count() === 0) continue
    await button.first().click()
    dismissed.push(name)
    await sleep(500)
  }
  return dismissed
}

/** 打开历史会话并在需要时展开右栏（会话选择必须在窄视口之前：折叠导航里选不中会话，390px 实测）。 */
export async function openSession(page: ProbeWindowPage, title: string, sleep: SleepFn): Promise<void> {
  await page.getByText(title, { exact: true }).first().click()
  await sleep(2000)
  const opener = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/ })
  if (await opener.count() > 0) await opener.click()
  await sleep(800)
}

/** 用会话搜索打开历史会话（侧栏标题被折叠/截断/虚拟化时，比按可见文字点更稳）。 */
export async function openSessionBySearch(page: ProbeWindowPage, title: string, sleep: SleepFn): Promise<void> {
  const searchButton = page.getByRole('button', { name: /Search sessions|搜索会话/ })
  if (await searchButton.count() > 0) {
    if (await searchButton.getAttribute('aria-expanded') !== 'true') await searchButton.click()
  }
  await page.getByPlaceholder(/Search session names|搜索会话名称/).fill(title)
  const result = page
    .getByRole('tree', { name: /Search results|搜索结果/ })
    .getByRole('treeitem')
    .filter({ hasText: title })
  await result.first().waitFor({ state: 'visible', timeout: 20_000 })
  await result.first().click()
  await sleep(2000)
  const opener = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/ })
  if (await opener.count() > 0) await opener.click()
  await sleep(800)
}

const SUBVIEW_TO_HUB: Readonly<Record<string, string>> = {
  待办: '团队',
  在场: '团队',
  用量: '团队',
  看板: '作战板',
  依赖图: '作战板',
  任务板: '作战板',
  策略: '作战板',
  成品: '档案',
  台账: '档案',
  培养: '档案',
}

/** 打开右栏的公司页签（先进入聚合页签，若传子视图名再点对应 SegmentedControl 分段）。 */
export async function openCompanyTab(page: ProbeWindowPage, label: string, sleep: SleepFn): Promise<void> {
  const hubLabel = SUBVIEW_TO_HUB[label] ?? label
  const guideEntry = page.locator('[class*="wk-guide-entry-label"]').filter({ hasText: hubLabel })
  if (await guideEntry.count() > 0) {
    await guideEntry.first().click()
    await sleep(600)
  }
  if (SUBVIEW_TO_HUB[label] !== undefined) {
    const seg = page.getByRole('tab', { name: label, exact: true })
    if (await seg.count() > 0) {
      await seg.first().click()
    }
  }
  await sleep(1000)
}
