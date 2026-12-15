/**
 * 右栏页签条的几何响应（BUG-569，包内降级；vendor 边界见 docs/contracts/client-ui.md §3）。
 *
 * 上游 dockkit 的 `useActiveChipInView` 只在 `activeTabId` / 页签数组变化时把活动 chip 拉回
 * 可视区；**容器变窄**（分隔条拖拽 / 窗口 resize / 分屏）不改变这两个依赖，页签条保持
 * `scrollLeft=0`，活动 chip 被裁到右缘之外——用户看不见当前页签，也点不到它的关闭 X。
 *
 * 包内补的是「几何变化也是状态」这一半：监听每个页签滚动壳的尺寸变化，只在活动 chip 越界时
 * 调整 `scrollLeft`（与上游同一套 24px 渐隐带算法），其余情况一个像素都不动。
 */
import { elementsInDocument, UPSTREAM_DOM_ANCHORS } from '../contract/dom-anchors.ts'

/** 与 dockkit 样式表一致的渐隐带宽（读侧常量；上游 `STRIP_FADE`）。 */
export const TAB_STRIP_FADE = 24

/** 页签滚动壳的横向几何（client rect + 当前滚动量）。 */
export interface StripGeometry {
  readonly scrollLeft: number
  readonly stripLeft: number
  readonly stripRight: number
}

/** 活动 chip 的横向几何。 */
export interface ChipGeometry {
  readonly left: number
  readonly right: number
}

/**
 * 活动 chip 越出可视区时要落到的新 `scrollLeft`；已在可视区内返回 `undefined`。
 *
 * 判据与上游 `useActiveChipInView` 相同：左越界时把 chip 左边对齐到可视左缘并多让出渐隐带，
 * 右越界时对齐右缘并多让出渐隐带（`scrollLeft` 越界值由浏览器自行夹紧）。
 * @param strip - 滚动壳几何。
 * @param chip - 活动 chip 几何。
 * @param fade - 渐隐带宽（px）。
 * @returns 需要写入的 `scrollLeft`，或 `undefined`（不动）。
 */
export function activeChipScroll(strip: StripGeometry, chip: ChipGeometry, fade: number = TAB_STRIP_FADE): number | undefined {
  const stripWidth = strip.stripRight - strip.stripLeft
  const chipWidth = chip.right - chip.left
  // 窄分屏容器比活动页签更窄时（BUG-589）：只对齐左缘，绝不向右拉动把页签首字推出左界。
  if (chipWidth >= stripWidth) {
    if (Math.abs(chip.left - strip.stripLeft) < 0.5) return undefined
    return Math.max(0, strip.scrollLeft + (chip.left - strip.stripLeft))
  }
  if (chip.left < strip.stripLeft) {
    const raw = strip.scrollLeft + (chip.left - strip.stripLeft) - fade
    const minWithoutRightClip = strip.scrollLeft + (chip.right - strip.stripRight)
    return Math.max(raw, minWithoutRightClip)
  }
  if (chip.right > strip.stripRight) {
    const raw = strip.scrollLeft + (chip.right - strip.stripRight) + fade
    const maxWithoutLeftClip = strip.scrollLeft + (chip.left - strip.stripLeft)
    return Math.min(raw, maxWithoutLeftClip)
  }
  return undefined
}

/**
 * 把一个滚动壳里的活动 chip 拉回可视区（幂等；无需滚动时不动）。
 * @param strip - 页签滚动壳（`[data-dockkit-strip-tabs]`）。
 * @returns 是否写入了新的 `scrollLeft`。
 */
export function revealActiveChip(strip: HTMLElement): boolean {
  const chip = strip.querySelector('[role="tab"][aria-selected="true"]')
  if (chip === null) return false
  const stripBox = strip.getBoundingClientRect()
  const chipBox = chip.getBoundingClientRect()
  const next = activeChipScroll(
    { scrollLeft: strip.scrollLeft, stripLeft: stripBox.left, stripRight: stripBox.right },
    { left: chipBox.left, right: chipBox.right },
  )
  if (next === undefined) return false
  strip.scrollLeft = next
  return true
}

/** 本包注入的标记：只处理已接管的滚动壳，避免重复监听。 */
const BOUND = 'data-company-tab-strip-bound'

/**
 * 接管所有右栏页签滚动壳的尺寸变化：容器一变窄就把活动 chip 拉回可视区。
 *
 * 只使用 vendor 的公开字面属性（`data-dockkit-strip-tabs` / `role=tab` / `aria-selected`），
 * 不写 vendor 字节；返回的清理函数随 fiber dispose 调用。
 * @param doc - 浏览器 document（测试注入）。
 * @param win - 对应 window（测试注入；缺省用 doc.defaultView）。
 * @returns 清理函数。
 */
export function installDockTabStripInView(
  doc: Document,
  win: (Window & typeof globalThis) | undefined = doc.defaultView ?? undefined,
): () => void {
  const observed = new WeakSet<Element>()
  const observer = win === undefined ? undefined : new win.ResizeObserver((entries) => {
    for (const entry of entries) revealActiveChip(entry.target as HTMLElement)
  })
  const observeStrips = (): void => {
    for (const strip of elementsInDocument<HTMLElement>(doc, `[${UPSTREAM_DOM_ANCHORS.dockStripTabs}]`)) {
      if (observed.has(strip)) continue
      observed.add(strip)
      strip.setAttribute(BOUND, 'true')
      observer?.observe(strip)
      // 右栏刚打开时先按当前几何校正一次；尺寸稳定后由 ResizeObserver 再校。
      revealActiveChip(strip)
    }
  }
  // body 的每次 DOM 变更（对话流每个 token）都触发监听——只做一次延后的整类扫描。
  let scheduled = false
  let disposed = false
  let timer: number | undefined
  const schedule = (): void => {
    if (scheduled || disposed) return
    scheduled = true
    const run = (): void => { scheduled = false; timer = undefined; if (!disposed) observeStrips() }
    if (win === undefined) run()
    else timer = win.setTimeout(run, 0)
  }
  observeStrips()
  const mutations = win === undefined ? undefined : new win.MutationObserver(schedule)
  mutations?.observe(doc.body, { childList: true, subtree: true })
  win?.addEventListener('resize', schedule)
  return () => {
    disposed = true
    if (timer !== undefined) win?.clearTimeout(timer)
    observer?.disconnect()
    mutations?.disconnect()
    win?.removeEventListener('resize', schedule)
    for (const strip of elementsInDocument<HTMLElement>(doc, `[${BOUND}]`)) {
      strip.removeAttribute(BOUND)
    }
  }
}
