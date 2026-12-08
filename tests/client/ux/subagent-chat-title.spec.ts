/**
 * 子代理对话页签标题回退守卫（BUG-636）。
 *
 * 证明 `subagentChatTitle` 的四级回退顺序：子会话投影 label → 父会话 catalog label → 子会话行标题 →
 * 字典中性词；任何一级缺失都**不会**把裸 session id 当标题（上游原始实现是
 * `projectionValues.subagent.label ?? childSessionId`，冷启时页签标题会永久变成裸 id）。
 *
 * 不证明：真浏览器里页签最终渲染文本（`ui-scene --isolated --seeded --keep` 后由 `推门直聊` 实测）。
 */
import { describe, expect, it } from 'vitest'
import { defaultCompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { subagentChatChildId, subagentChatTitle } from '../../../packages/company-pack/src/client/ux/subagent-chat-title.ts'

const CHILD = 'child-1'
const PARENT = 'parent-1'
const ADDRESS = `dsh-resource://subagentchat/session/${CHILD}?parent=${PARENT}&mode=continuable`

/** 组一份最小会话列表快照（结构对得上 `getSnapshot()` 的实际形状）。 */
const snapshot = (options: {
  readonly ownLabel?: string
  readonly catalogLabel?: string
  readonly rowTitle?: string
}): { getSnapshot: () => unknown } => ({
  getSnapshot: () => ({
    byId: {
      [CHILD]: {
        ...(options.rowTitle === undefined ? {} : { title: options.rowTitle }),
        projectionValues: {
          ...(options.ownLabel === undefined ? {} : { subagent: { label: options.ownLabel } }),
        },
      },
    },
    projectionsBySession: {
      [PARENT]: {
        values: {
          subagentCatalog: options.catalogLabel === undefined ? [] : [{ id: CHILD, label: options.catalogLabel }],
        },
      },
    },
  }),
})

describe('subagentchat 页签标题回退（BUG-636）', () => {
  // 负例留证 2026-12-08：BUG-636。真树不注册标题接管时，种盘实例里 `推门直聊` 打开的页签标题是
  // `9bae5478-…`（裸 session id，等 10s 不收敛）；注册接管后同一步显示 `VP-Eng Follow-up Audit`。
  it('BUG-636：四级回退（投影 → catalog → 行标题 → 中性词）且永不返回裸 session id', () => {
    expect(subagentChatChildId(ADDRESS)).toBe(CHILD)
    expect(subagentChatChildId('dsh-resource://file/session/x/a.md')).toBeUndefined()

    expect(subagentChatTitle(ADDRESS, snapshot({ ownLabel: 'Own Label', catalogLabel: 'Cat Label', rowTitle: 'Row' }), defaultCompanyT)).toBe('Own Label')
    expect(subagentChatTitle(ADDRESS, snapshot({ catalogLabel: 'Cat Label', rowTitle: 'Row' }), defaultCompanyT)).toBe('Cat Label')
    expect(subagentChatTitle(ADDRESS, snapshot({ rowTitle: 'Row' }), defaultCompanyT)).toBe('Row')
    const neutral = subagentChatTitle(ADDRESS, snapshot({}), defaultCompanyT)
    expect(neutral).toBe('成员对话')
    expect(neutral).not.toContain(CHILD)

    // 畸形地址 / 空快照：中性词兜底，绝不回退到 id
    expect(subagentChatTitle('dsh-resource://file/nope', snapshot({}), defaultCompanyT)).toBe('成员对话')
    expect(subagentChatTitle(ADDRESS, { getSnapshot: () => null }, defaultCompanyT)).toBe('成员对话')
  })
})
