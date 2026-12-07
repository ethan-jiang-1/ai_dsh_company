// 观察窗「一条命令交付 URL」的机械合同（纯逻辑；2026-11-30 立）。
// 状态：常驻
//
// 为什么单独成模块：`pnpm window` 的价值全押在两句机械事实上——① 能从混杂的启动输出里认出
// 带 token 的环回 URL；② 交付行恰为 `READY <url>`（agent 只读这一行）。写进入口脚本就只能靠
// 真进程验证，vendor 一改横幅或 pnpm 一改输出就静默漂移；收在这里即可单测（tests/tools/window-contract.spec.ts）。
//
// 分层：本文件零 import（tools/lib 是 keyless 纯逻辑缝，禁 child_process/http），
//   进程与浏览器由 tools/dev/window.mjs 编排。

/** 启动横幅唯一要认的那段：`dsh web: http://127.0.0.1:<port>/?token=<token>`。 */
const BANNER_RE = /dsh web: (http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+))/

/**
 * 从启动输出里解析带 token 的环回 URL。
 *
 * 只认 `127.0.0.1` 与 `?token=`：交付给人之前必须可点、可换 cookie；缺 token 的 URL
 * （如 `--print-url` 关闭或代理改写）宁可认不出，也不要把一个打不开的地址当成功。
 *
 * @param {unknown} output 进程 stdout/stderr 的累计文本（缺失/非串按空处理）
 * @returns {{url: string, port: number, token: string}|undefined}
 */
export function parseBanner(output) {
  const match = BANNER_RE.exec(String(output ?? ''))
  if (match === null) return undefined
  return { url: match[1], port: Number(match[2]), token: match[3] }
}

/**
 * 交付行：`READY ` 前缀是给 agent 的唯一稳定锚点（`grep '^READY '` 即取 URL）。
 *
 * @param {string} url
 * @returns {string}
 */
export function readyLine(url) {
  return `READY ${String(url)}`
}

/**
 * roster 判据：公司角色与 support preset 全部在场且零 broken。
 *
 * 只判「列得出来且没被标坏」——preset 的 config 校验发生在会话创建时，那一步不在这里做
 * （开门不建会话；真挂载归 checks/lanes/preset.entry.mjs）。
 *
 * @param {unknown} presets `agentPresets/list` 的 presets（非数组按空处理）
 * @param {string[]} ids 期望在场的 preset id（顺序即报错顺序）
 * @returns {string[]} 问题列表；空 = 通过
 */
export function rosterProblems(presets, ids) {
  const byId = new Map()
  for (const row of Array.isArray(presets) ? presets : []) {
    if (typeof row?.id === 'string') byId.set(row.id, row)
  }
  const problems = []
  for (const id of ids) {
    const row = byId.get(id)
    if (row === undefined) {
      problems.push(`${id}: roster 里没有（共 ${byId.size} 条）`)
      continue
    }
    if (row.broken !== undefined) problems.push(`${id}: broken（${String(row.broken).slice(0, 160)}）`)
  }
  return problems
}

/**
 * 校验 `pluginInventory/list` 返回的 Host Loader 与 pack 启用状态：
 * - 非空 entries（防清单空白真空绿）；
 * - 零 `fiberPhase === 'failed'` 条目；
 * - 零 `meta.error` 条目；
 * - 若给出 `expectedPackageName`，至少一条且启用项均处于 `'active'`。
 *
 * @param {unknown} inventory `pluginInventory/list` 响应值
 * @param {string} [expectedPackageName]
 * @returns {string[]} 问题列表；空 = 通过
 */
export function inventoryProblems(inventory, expectedPackageName) {
  const entries = Array.isArray(inventory?.entries) ? inventory.entries : []
  if (entries.length === 0) return ['pluginInventory/list 返回空清单（fail-closed）']
  const problems = []
  for (const entry of entries) {
    const label = `${String(entry?.entryId ?? entry?.moduleName ?? 'unknown')}(${String(entry?.moduleName ?? 'unknown')})`
    if (entry?.fiberPhase === 'failed') {
      problems.push(`failed fiber: ${label}${entry?.diagnostic ? ` — ${String(entry.diagnostic).slice(0, 160)}` : ''}`)
    }
    if (entry?.meta?.error !== undefined) {
      problems.push(`meta.error: ${label} — ${String(entry.meta.error).slice(0, 160)}`)
    }
  }
  if (typeof expectedPackageName === 'string' && expectedPackageName !== '') {
    const owned = entries.filter(entry => entry?.moduleName === expectedPackageName)
    if (owned.length === 0) {
      problems.push(`清单里找不到本包 ${expectedPackageName}`)
    } else if (owned.some(entry => entry?.enabled && entry?.fiberPhase !== 'active')) {
      problems.push(
        `本包 ${expectedPackageName} 未 active：${owned.map(e => `${String(e?.entryId)}:${String(e?.fiberPhase)}`).join(', ')}`,
      )
    }
  }
  return problems
}

/** 观察窗自检的预算上限（入口脚本消费；写在这里便于测试与文档引用同一把尺）。 */
export const WINDOW_BUDGETS = Object.freeze({
  bootMs: 240_000,
  probeMs: 240_000,
  rosterMs: 15_000,
})
