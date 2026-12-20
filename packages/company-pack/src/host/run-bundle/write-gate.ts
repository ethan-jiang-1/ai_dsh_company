/**
 * 公司盘写 gate（2026-11-13，BUG-115/119/121）。
 *
 * lease 只在 boot 取一次；之后是否还能写，需要进程级事实。这里给所有 `.dsh-company/` 写路径
 * 一个统一开关：runtime-guard 在 lease 被占时 block；持有者 heartbeat 发现 token 被换时 block。
 * 读路径不受影响；写入口调用 `assertCompanyWritesAllowed()`，把拒绝变成可读回执。
 */
let blockedReason: string | null = null
let blockedReasonEn: string | null = null
let blockedOwner: symbol | null = null

/** 公司盘写被拒绝的 typed error。 */
export class CompanyWriteBlockedError extends Error {
  /**
   * 英文原话：**不翻译 reason 本身**（那是运行前提的原话，可能是中文），
   * 只保证「停写」这句在 en 下说得对（BUG-326 的边界：不伪造翻译；若给了 reasonEn 则直出英文，BUG-405）。
   */
  readonly messageEn: string
  constructor(reason: string, reasonEn?: string) {
    super(reason)
    this.name = 'CompanyWriteBlockedError'
    this.messageEn = reasonEn ?? 'Company data writes are paused; resolve the runtime preconditions and retry.'
  }
}

/** 关闭公司盘写（重复调用保留第一条原因；带 `owner` 时仅在本次实际抢锁成功才返回 true，BUG-477）。 */
export function blockCompanyWrites(reason: string, reasonEn?: string, owner?: symbol): boolean {
  if (blockedReason === null) {
    blockedReason = reason
    blockedReasonEn = reasonEn ?? null
    blockedOwner = owner ?? null
    return true
  }
  return false
}

/** 恢复公司盘写（拿到 lease 时；带 `owner` 时仅清理自己持有的那把停写锁，BUG-477）。 */
export function unblockCompanyWrites(owner?: symbol): void {
  if (owner == null && blockedOwner != null) return
  if (owner !== undefined && blockedOwner !== null && blockedOwner !== owner) return
  blockedReason = null
  blockedReasonEn = null
  blockedOwner = null
}

/** 当前被 block 的原因；null = 可写。 */
export function companyWriteBlockReason(): string | null {
  return blockedReason
}

/** 当前被 block 的英文原因；null = 可写或未提供英文原话。 */
export function companyWriteBlockReasonEn(): string | null {
  return blockedReasonEn
}

/** 写前守卫；被 block 时抛 `CompanyWriteBlockedError`（lang='en' 时 error.message 直接给英文）。 */
export function assertCompanyWritesAllowed(lang: 'zh' | 'en' = 'zh'): void {
  if (blockedReason === null) return
  const messageEn = blockedReasonEn === null
    ? 'Company data writes are paused; resolve the runtime preconditions and retry.'
    : `Company data writes are paused: ${blockedReasonEn}`
  const message = lang === 'en' ? messageEn : `公司数据已停写：${blockedReason}`
  throw new CompanyWriteBlockedError(message, messageEn)
}
