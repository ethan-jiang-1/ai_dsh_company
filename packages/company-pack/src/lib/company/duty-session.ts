/**
 * 值班（duty）根会话的身份判据（BUG-756）。
 *
 * `duty-` 前缀是 host 创建值班会话时的固定内部约定，不是模型或用户可指定的路由字段；
 * 各守卫只消费这个判据，不让值班继承 owner 的读根、超时或 no-progress 语义。
 */

/** host 创建的值班根会话 id 前缀。 */
export const DUTY_SESSION_PREFIX = 'duty-'

/** Node-local duty projection directory name (outside the owner company disk). */
export const DUTY_WORKSPACE_DIRNAME = 'duty-workspace'

/** 是否为 host 创建的值班会话 id（仅匹配固定前缀）。 */
export function isDutySessionId(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(DUTY_SESSION_PREFIX)
}
