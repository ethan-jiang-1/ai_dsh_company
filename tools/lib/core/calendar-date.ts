/**
 * `YYYY-MM-DD` 且是真实日历日期（与 `packages/company-pack/src/lib/docs/prd-check.ts` 同判据；
 * tools/ 分层不反引 pack/src/lib，故独立成 tools 侧纯原语供 meta 校验与笔记树共用；BUG-1140）。
 */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
