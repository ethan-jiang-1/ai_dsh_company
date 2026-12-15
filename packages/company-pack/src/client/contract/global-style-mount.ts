/**
 * 浏览器插件全局样式挂载体：随 Cordis `ctx.effect` 注入并卸载唯一全局 `<style>`。
 * DSH 0.3.0 起模块样式由 renderer 以 `style[data-plugin][data-path]` 统一挂载；本模块
 * 显式注入的全局样式表沿用同一归属属性（`data-plugin` + `data-path`），
 * 由 `ctx.effect` 的 disposer 精确回收，
 * 标注 `data-company-pack="styles"` 保持全局样式表挂载身份可测。
 */

/** 插件包标识符（与 package.json / tsdown CSS 插件保持单一来源对齐）。 */
export const COMPANY_PLUGIN_ID = 'dsh-company-pack' as const
/** 全局宿主样式表在包内的路径（与 DSH 0.3.0 `meta.stylesheets` 键 / renderer `data-path` 同形）。 */
export const COMPANY_GLOBAL_STYLE_ID = 'src/client/ui/global.css' as const

/**
 * 注入全局宿主样式表；非浏览器环境返回空清理函数。
 * @param cssText - 编译期通过 `global.css?inline` 读入的 CSS 正文。
 * @returns 只移除本次注入节点的 disposer，交由 `ctx.effect` 管理。
 */
export function installGlobalStyles(cssText: string): () => void {
  if (typeof document === 'undefined') return () => {}
  const style = document.createElement('style')
  style.dataset.plugin = COMPANY_PLUGIN_ID
  style.dataset.path = COMPANY_GLOBAL_STYLE_ID
  style.dataset.companyPack = 'styles'
  style.textContent = cssText
  document.head.append(style)
  return () => { style.remove() }
}
