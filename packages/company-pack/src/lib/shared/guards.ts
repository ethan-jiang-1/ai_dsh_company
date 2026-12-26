/** 纯逻辑小守卫（2026-10-27 R3-22 收家：`isRecord` 此前在 cultivation-context / revoke-journal /
 *  cultivation-context-read 三处各一份）。可被 host 与 client 双面编译——只用语言内建。 */

export type UnknownRecord = Record<string, unknown>

/** 非 null、非数组的对象（JSON 形状判别的常用第一刀）。 */
export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 将未知载荷收窄为只读字典或 `undefined`（统一替代各处重复手写 `asRecord`）。 */
export function asRecord(value: unknown): Readonly<UnknownRecord> | undefined {
  return isRecord(value) ? value : undefined
}

/** 运行时数组守卫，避免 TypeScript 6 `Array.isArray(unknown)` 退化出 `any[]`。 */
export function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function isTypedArray<T>(value: readonly T[] | undefined): value is readonly T[] {
  return Array.isArray(value)
}

/** 保持元素静态类型地把可能缺失/非数组的运行时字段规整为只读数组。 */
export function safeTypedArray<T>(value: readonly T[] | undefined): readonly T[] {
  return isTypedArray(value) ? value : []
}

/** 将静态非空的类型以无断言形式放宽为 `T | undefined`，保留防御性运行时判空分支。 */
export function asOptional<T>(value: T | undefined): T | undefined {
  return value
}
