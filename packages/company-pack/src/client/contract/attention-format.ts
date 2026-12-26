/** 待办条目类型与文案格式化（AttentionTab 与总部 HQ 共用）。 */
import type { AttentionItem } from '../../lib/presence/attention.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'

/** 待办类型到语言字典键的映射（AttentionTab 与总部 HQ 共用）。 */
export const ATTENTION_KEYS: Readonly<Record<AttentionItem['kind'], CompanyKey>> = {
  question: 'attention.kind.question',
  approval: 'attention.kind.approval',
  escalation: 'attention.kind.escalation',
  completion: 'attention.kind.completion',
}

/** 将 {@link AttentionItem.whatToken} 按当前语言字典展开为文案；旧条目/无 token 退回 `what`。 */
export function formatAttentionWhat(item: Pick<AttentionItem, 'what' | 'whatToken'>, t: CompanyT): string {
  const tok = item.whatToken
  if (tok === undefined) return item.what
  switch (tok.kind) {
    case 'escalation-empty': return t('attention.escalationEmpty')
    case 'completion': return t('attention.completionSummary', {
      label: tok.label ?? t('attention.deliverableFallback'),
    })
    case 'approval-missing-tool': return t('attention.toolMissing')
    case 'approval': {
      const toolLabel = tok.toolName === 'request_signoff' ? t('attention.tool.requestSignoff') : tok.toolName
      // BUG-1200：EN 界面用 displayReason.en 解析出的干净 reason（没有则回退 zh 的 reason）。
      const reason = t('meta.language') === 'en' && tok.reasonEn !== undefined ? tok.reasonEn : tok.reason
      return reason === undefined
        ? toolLabel
        : t('attention.approvalWithReason', { tool: toolLabel, reason })
    }
    case 'question-missing': return t('attention.questionMissing')
    case 'question-multi': return t('attention.questionMulti', { first: tok.first, count: tok.count })
  }
}
