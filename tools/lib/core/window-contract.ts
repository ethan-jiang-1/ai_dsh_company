// 观察窗「一条命令交付 URL」的机械合同（纯逻辑；2026-11-30 立）。
// 状态：常驻
//
// 为什么单独成模块：`pnpm window` 的价值全押在两句机械事实上——① 能从混杂的启动输出里认出
// 带 token 的环回 URL；② 交付行恰为 `READY <url>`（agent 只读这一行）。写进入口脚本就只能靠
// 真进程验证，vendor 一改横幅或 pnpm 一改输出就静默漂移；收在这里即可单测（tests/tools/window-contract.spec.ts）。
//
// 分层：本文件零 import（tools/lib 是 keyless 纯逻辑缝，禁 child_process/http），
//   进程与浏览器由 tools/dev/window.ts 编排。

/** 启动横幅唯一要认的那段：`dsh web: http://127.0.0.1:<port>/?token=<token>`。 */
const BANNER_RE = /dsh web: (http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+))/

export interface BannerInfo {
  url: string
  port: number
  token: string
}

/**
 * 从启动输出里解析带 token 的环回 URL。
 *
 * 只认 `127.0.0.1` 与 `?token=`：交付给人之前必须可点、可换 cookie；缺 token 的 URL
 * （如 `--print-url` 关闭或代理改写）宁可认不出，也不要把一个打不开的地址当成功。
 *
 * @param output 进程 stdout/stderr 的累计文本（缺失/非串按空处理）
 */
export function parseBanner(output: unknown): BannerInfo | undefined {
  const match = BANNER_RE.exec(typeof output === 'string' ? output : '')
  if (match === null) return undefined
  return { url: String(match[1]), port: Number(match[2]), token: String(match[3]) }
}

/**
 * 交付行：`READY ` 前缀是给 agent 的唯一稳定锚点（`grep '^READY '` 即取 URL）。
 */
export function readyLine(url: string): string {
  return `READY ${url}`
}

/**
 * 交付提醒（DSH 0.3.0 页面级来源准入）：聊天页与 READY URL 同 host 时直接给可点击链接；
 * host 不同才由用户复制到地址栏。从不同 host 的页面直接点链接会被
 * `Sec-Fetch-Site: cross-site` 拒为 403 `forbidden`；放在 READY 之前输出，
 * 最后一行仍是唯一的 READY 交付行。
 */
export const WINDOW_HANDOFF_NOTICE =
  'window: 交付提醒：聊天页与 READY URL 同 host（都 127.0.0.1 或都 localhost）时，'
  + '直接给可点击的 Markdown 链接（新标签页打开），别放代码块；host 不同才退回复制到地址栏打开。'
  + '从不同 host 的页面（如 localhost 聊天页点 127.0.0.1 链接）直接点击会被页面级来源校验拒为 403 forbidden。'
  + '首屏应是左侧「梦之队总部」仪表盘（不是要用户自己点的空对话+档案室台账）；不是本聊天所在的日用 GUI（端口另算）。'

/**
 * 交付输出：固定交付提醒 + 最后一行 READY 交付行。
 *
 * @param url 观察窗的带 token URL
 */
export function deliveryOutput(url: string): string {
  return `${WINDOW_HANDOFF_NOTICE}\n${readyLine(url)}`
}

export function unknownText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null || value === undefined) return fallback
  return JSON.stringify(value)
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : unknownText(error)
}

/** 将 unknown 窄化为非数组纯对象；其余返回 null。 */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** 安全解析 JSON 文本并返回对象记录；语法非法或非对象时返回 null。 */
export function parseJsonRecord(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return asRecord(parsed)
  } catch {
    return null
  }
}

/**
 * roster 判据：公司角色与 support preset 全部在场且零 broken。
 *
 * 只判「列得出来且没被标坏」——preset 的 config 校验发生在会话创建时，那一步不在这里做
 * （开门不建会话；真挂载归 checks/lanes/preset.entry.ts）。
 *
 * @param presets `agentPresets/list` 的 presets（非数组按空处理）
 * @param ids 期望在场的 preset id（顺序即报错顺序）
 * @returns 问题列表；空 = 通过
 */
export function rosterProblems(presets: unknown, ids: readonly string[]): string[] {
  const byId = new Map<string, { id: string; broken?: unknown }>()
  const rawList: unknown[] = Array.isArray(presets) ? presets : []
  for (const row of rawList) {
    const item = row as { id?: unknown; broken?: unknown } | null | undefined
    if (typeof item?.id === 'string') byId.set(item.id, { id: item.id, broken: item.broken })
  }
  const problems: string[] = []
  for (const id of ids) {
    const row = byId.get(id)
    if (row === undefined) {
      problems.push(`${id}: roster 里没有（共 ${byId.size} 条）`)
      continue
    }
    if (row.broken !== undefined) problems.push(`${id}: broken（${unknownText(row.broken).slice(0, 160)}）`)
  }
  return problems
}

interface InventoryEntryLike {
  entryId?: unknown
  moduleName?: unknown
  fiberPhase?: unknown
  diagnostic?: unknown
  enabled?: unknown
  meta?: { error?: unknown }
}

/**
 * 校验 `pluginInventory/list` 返回的 Host Loader 与 pack 启用状态：
 * - 非空 entries（防清单空白真空绿）；
 * - 零 `fiberPhase === 'failed'` 条目；
 * - 零 `meta.error` 条目；
 * - 若给出 `expectedPackageName`，至少一条且启用项均处于 `'active'`。
 */
export function inventoryProblems(inventory: unknown, expectedPackageName?: string): string[] {
  const rawEntries = inventory !== null && typeof inventory === 'object' && 'entries' in inventory
    ? inventory.entries
    : undefined
  const rawList: unknown[] = Array.isArray(rawEntries) ? rawEntries : []
  const entries = rawList.filter((e): e is InventoryEntryLike => e !== null && typeof e === 'object')
  if (entries.length === 0) return ['pluginInventory/list 返回空清单（fail-closed）']
  const problems: string[] = []
  for (const entry of entries) {
    const mod = unknownText(entry.moduleName, 'unknown')
    const idLabel = unknownText(entry.entryId, mod)
    const label = `${idLabel}(${mod})`
    if (entry.fiberPhase === 'failed') {
      const diag = typeof entry.diagnostic === 'string' && entry.diagnostic !== ''
        ? ` — ${entry.diagnostic.slice(0, 160)}`
        : ''
      problems.push(`failed fiber: ${label}${diag}`)
    }
    if (entry.meta?.error !== undefined) {
      problems.push(`meta.error: ${label} — ${unknownText(entry.meta.error).slice(0, 160)}`)
    }
  }
  if (typeof expectedPackageName === 'string' && expectedPackageName !== '') {
    const owned = entries.filter(entry => entry.moduleName === expectedPackageName)
    if (owned.length === 0) {
      problems.push(`清单里找不到本包 ${expectedPackageName}`)
    } else if (owned.some(entry => Boolean(entry.enabled) && entry.fiberPhase !== 'active')) {
      const phases = owned.map(e => `${unknownText(e.entryId, 'undefined')}:${unknownText(e.fiberPhase, 'undefined')}`).join(', ')
      problems.push(`本包 ${expectedPackageName} 未 active：${phases}`)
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
