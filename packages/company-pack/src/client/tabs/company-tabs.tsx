/**
 * 公司页签共享表达层：canonical 角色名 → 当前语言标签。
 *
 * 旧五页签已随两页签汇流删除；这里只留仍被消费的 `boardRoleLabel` 与兼容 re-export。
 */
import type { CompanyT } from '../locales.ts'
import { roleTextForCanonical } from '../roles.ts'

export { isFloatingPaneInfo, PanelFrame, type PanelFrameProps } from '../contract/PanelFrame.tsx'
export type { PresenceMemberActionProps } from './hub-types.ts'

/** 看板 owner 名的表达层映射（BUG-358）：canonical → 当前语言；抽成具名函数便于单测覆盖。 */
export const boardRoleLabel = (t: CompanyT) => (label: string): string => roleTextForCanonical(label, t)
