/**
 * Multi-node host command copy helpers (zh + en pairs).
 * Centralized outside legacy R2-ratcheted command modules.
 * Every `.en` string is asserted CJK-free in unit tests.
 */
export interface LocalizedPair {
  readonly zh: string
  readonly en: string
}

export function seatTableCorruptPair(): LocalizedPair {
  return {
    zh: '多节点席位配置 collaboration.json 损坏或不可安全读取，已拒绝修改培养方法。',
    en: 'The collaboration.json seat table is malformed or unsafe to read; method changes are refused (fail-closed).',
  }
}

export function remoteSeatGatePair(targetRoleLabel: string, targetRole: string, selfSeatLabel: string, selfSeat: string): LocalizedPair {
  return {
    zh: `多节点席位闸：${targetRoleLabel} 由独立节点持有（本节点 = ${selfSeatLabel}），只能由对方本人修改或采纳；跨席位请用 /cultivation suggest ${targetRole} <期望> :: <建议>。`,
    en: `Multi-node seat gate: ${targetRole} is owned by an independent node (this node = ${selfSeat}); only its owner may edit or adopt its methods. Use /cultivation suggest ${targetRole} <expected> :: <suggestion> instead.`,
  }
}

export function shareUsagePair(): LocalizedPair {
  return {
    zh: '用法：share <记录id> <on|off>（仅控制是否把本条已采纳规矩的标题公开到 interface.md）。',
    en: 'Usage: share <record-id> <on|off> (controls only whether this adopted rule title appears on interface.md).',
  }
}

export function shareOwnerOnlyPair(targetRoleLabel: string, targetRole: string): LocalizedPair {
  return {
    zh: `公开名片归 ${targetRoleLabel} 本人控制，请在该角色会话里设置。`,
    en: `The public interface card belongs to ${targetRole}; update it from that role's session.`,
  }
}

export function shareNotEligiblePair(id: string): LocalizedPair {
  return {
    zh: `只有仍在生效的已采纳规矩才能公开标题（${id} 当前不可公开）。`,
    en: `Only active adopted rules can publish a title (${id} is not eligible).`,
  }
}

export function shareCasConflictPair(id: string): LocalizedPair {
  return {
    zh: `记录 ${id} 在读取后被改过，公开状态未写；请重试。`,
    en: `Record ${id} changed after it was read; public visibility was not updated. Retry.`,
  }
}

export function shareUpdatedPair(id: string, publicTitle: boolean): LocalizedPair {
  return publicTitle
    ? {
      zh: `已将 ${id} 的标题公开到 interface.md（不含正文与验证成绩）。`,
      en: `Published title of ${id} to interface.md (no body or verification score).`,
    }
    : {
      zh: `已将 ${id} 的标题从 interface.md 隐藏（已采纳计数仍保留）。`,
      en: `Hid title of ${id} from interface.md (adopted count remains).`,
    }
}

export function dutyCorrectUsagePair(): LocalizedPair {
  return {
    zh: '用法：duty-correct <值班会话id> :: <更正说明>（不自动唤醒对方模型）。',
    en: 'Usage: duty-correct <duty-session-id> :: <correction note> (never wakes the requester model).',
  }
}

export function dutyCorrectMissingPair(dutySessionId: string): LocalizedPair {
  return {
    zh: `未找到值班会话 ${dutySessionId} 的代答记录，无法发送更正。`,
    en: `No duty-answered record found for ${dutySessionId}; cannot send correction.`,
  }
}

export function dutyCorrectAmbiguousPair(dutySessionId: string): LocalizedPair {
  return {
    zh: `值班会话 ${dutySessionId} 对应多条代答记录，无法确定要更正哪一条；请改用 consultId（待答桶行自带）。`,
    en: `Duty session ${dutySessionId} has multiple answered consults; specify the consultId instead.`,
  }
}

export function dutyCorrectHubMissingPair(): LocalizedPair {
  return {
    zh: '当前节点未配置 Hub 协作连接，无法跨节点发送更正。',
    en: 'Hub collaboration is not configured on this node; cannot send correction.',
  }
}

export function dutyCorrectSentPair(dutySessionId: string, toSeatLabel: string, toSeat: string): LocalizedPair {
  return {
    zh: `已向 ${toSeatLabel} 发送值班会话 ${dutySessionId} 的更正通知（不自动唤醒对方模型）。`,
    en: `Sent correction notice for ${dutySessionId} to ${toSeat} (does not wake requester model).`,
  }
}

export function dutyCorrectFailedPair(reason: string): LocalizedPair {
  return {
    zh: `发送更正通知失败：${reason}`,
    en: `Failed to send correction notice: ${reason}`,
  }
}

export function suggestForwardedSuffixPair(targetRoleLabel: string, targetRole: string): LocalizedPair {
  return {
    zh: `；已通过 Hub 送达 ${targetRoleLabel} 节点（桶 3）`,
    en: `; delivered to ${targetRole} node via Hub (bucket 3)`,
  }
}

export function suggestForwardFailedSuffixPair(reason: string): LocalizedPair {
  return {
    zh: `；跨节点通知发送失败：${reason}`,
    en: `; cross-node notice failed: ${reason}`,
  }
}

export function auditSeatGatePair(selfSeatLabel: string, selfSeat: string): LocalizedPair {
  return {
    zh: `多节点席位闸：final.md 归属 CEO 节点（当前 = ${selfSeatLabel}），非归属节点不能执行 /deliverables audit。`,
    en: `Multi-node seat gate: final.md belongs to ceo (this node = ${selfSeat}); non-owning nodes cannot run /deliverables audit.`,
  }
}

export function auditSeatTableCorruptPair(): LocalizedPair {
  return {
    zh: '多节点席位配置 collaboration.json 损坏或不可安全读取，已拒绝审计。',
    en: 'The collaboration.json seat table is malformed or unsafe to read; audit refused (fail-closed).',
  }
}

export function requestSignoffUsagePair(): LocalizedPair {
  return {
    zh: '用法：request-signoff <角色> <签字线> [--slug=<动议slug>] :: <摘要>。',
    en: 'Usage: request-signoff <role> <sign-line> [--slug=<deliverable-slug>] :: <summary>.',
  }
}

export function requestSignoffInvalidSlugPair(slug: string): LocalizedPair {
  return {
    zh: `非法动议 slug：${slug}（只允许字母、数字、点、下划线与连字符）。`,
    en: `Invalid deliverable slug: ${slug} (letters, digits, dots, underscores and hyphens only).`,
  }
}

export function requestSignoffAmbiguousPair(): LocalizedPair {
  return {
    zh: '无法唯一匹配开放的签字请求：同 slug/同签字线有多条开放请求。未写签字记录、未发送回执；请从待签清单重新打开对应请求（预填会带 [signoff-request: …]）。',
    en: 'Could not match exactly one open sign-off request: multiple requests share the slug/sign-line. No sign-off record or receipt was written; reopen the request from the waiting list (the prefill carries [signoff-request: …]).',
  }
}

export function requestSignoffStalePair(): LocalizedPair {
  return {
    zh: '请求携带的 requestId 已无对应的开放签字请求（可能已签或已过期）。未写签字记录、未发送回执；请从待签清单重新打开对应请求。',
    en: 'The requestId in this request has no matching open sign-off request (it may be decided or expired). No sign-off record or receipt was written; reopen the request from the waiting list.',
  }
}

export function requestSignoffSelfPair(): LocalizedPair {
  return {
    zh: '不能给自己发跨节点签字请求；请直接在本会话触发 request_signoff。',
    en: 'Cannot send a cross-node sign-off request to your own seat; call request_signoff directly in this session.',
  }
}

export function requestSignoffHubMissingPair(): LocalizedPair {
  return {
    zh: '当前节点未配置 Hub 协作连接，无法发送跨节点签字通知。',
    en: 'Hub collaboration is not configured on this node; cannot send cross-node sign-off notice.',
  }
}

export function requestSignoffSeatTableCorruptPair(): LocalizedPair {
  return {
    zh: '多节点席位配置 collaboration.json 损坏或不可安全读取，已拒绝签字请求。',
    en: 'The collaboration.json seat table is malformed or unsafe to read; the sign-off request is refused (fail-closed).',
  }
}

export function requestSignoffSentPair(roleLabel: string, role: string, line: string, slug?: string): LocalizedPair {
  const slugSuffixZh = slug ? `（动议 ${slug}）` : ''
  const slugSuffixEn = slug ? ` (deliverable ${slug})` : ''
  return {
    zh: `已向 ${roleLabel} 发送签字通知${slugSuffixZh}：${line}。`,
    en: `Sent sign-off notice to ${role}${slugSuffixEn}: ${line}.`,
  }
}

export function requestSignoffFailedPair(reason: string): LocalizedPair {
  return {
    zh: `发送签字通知失败：${reason}`,
    en: `Failed to send sign-off notice: ${reason}`,
  }
}

export function pulseUsagePair(): LocalizedPair {
  return {
    zh: '用法：/company-settings pulse <on|off>。',
    en: 'Usage: /company-settings pulse <on|off>.',
  }
}

export function pulseSingleHostPair(): LocalizedPair {
  return {
    zh: '公司脉搏仅在多节点协作模式下可用。',
    en: 'Company pulse is only available in multi-node collaboration mode.',
  }
}

export function pulseUpdatedPair(enabled: boolean): LocalizedPair {
  return enabled
    ? {
      zh: '已自愿开启公司脉搏（仅共享咨询/待办与终稿计数，不含任何正文）。',
      en: 'Enabled company pulse opt-in (metadata counts only; never message or draft text).',
    }
    : {
      zh: '已关闭公司脉搏（本节点不再共享或拉取脉搏元数据）。',
      en: 'Disabled company pulse opt-in (this node no longer shares or pulls pulse metadata).',
    }
}

export function pulseHubFailedPair(reason: string): LocalizedPair {
  return {
    zh: `关闭公司脉搏失败：Hub 未确认（${reason}），本地状态未改。`,
    en: `Failed to disable company pulse: Hub did not confirm (${reason}); local state is unchanged.`,
  }
}

export function pulseSyncWarnPair(reason: string): LocalizedPair {
  return {
    zh: `（本地已保存，但 Hub 同步暂失败：${reason}）`,
    en: ` (saved locally, but Hub sync failed: ${reason})`,
  }
}

export function pulseTableCorruptPair(): LocalizedPair {
  return {
    zh: 'collaboration.json 损坏或不可安全读取，无法更新公司脉搏开关。',
    en: 'collaboration.json is malformed or unsafe to read; cannot update company pulse opt-in.',
  }
}

export function signoffSubagentBlockedPair(): LocalizedPair {
  return {
    zh: '委派子代理不可发起或覆写签核，请由主会话发起。',
    en: 'Delegated subagents cannot request or overwrite sign-off; ask from the root session.',
  }
}

export function signoffPreservedApprovedPair(): LocalizedPair {
  return {
    zh: '已保留既有 allowed-once 签字记录。',
    en: 'Existing allowed-once signoff record preserved.',
  }
}

export function collaborationInboxWarningPair(detail: string): LocalizedPair {
  return {
    zh: `（注：协作收件箱回写失败：${detail}）`,
    en: `(note: collaboration inbox update failed: ${detail})`,
  }
}
