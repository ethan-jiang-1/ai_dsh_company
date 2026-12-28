/** 培养命令错误文本原语（W5 从 cultivation.ts 抽出，行为不变）。 */
import { WRITE_ERRNO_CODES, errnoCodeOf, redactHostPaths, writeFailureClause } from '../fs/write-failure.ts'
import { UnsafeCultivationPathError } from './cultivation-storage.ts'
import { UnsafeCompanyPathError } from '../run-bundle/company-root.ts'

export type CultivationText = (zh: string, en: string) => string

/**
 * 文件系统写入失败的 errno 归一（BUG-647）。
 *
 * 为什么单独成函数：命令边界原来只接三类 typed error，`EACCES`/`ENOSPC`/`EROFS` 这类写入失败会一路抛到
 * 命令面，把 **Node 原始错误串 + 绝对路径 + 临时文件名** 直接渲染进用户回执（zh 界面里夹英文 errno）。
 * 这里只认写入语义的 errno 码，给本地化的一句话建议；**不回显路径**（临时文件名含 UUID，属内部细节）。
 * 其它未知异常仍原样抛出——那是 bug，不该被"友好文案"盖住。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化回执；不是写入类 errno 时返回 `undefined`。
 */
/** 取 errno 码（共享实现住 `host/fs/write-failure.ts`；保留导出名以稳住既有单测）。 */
export function cultivationErrnoCodeOf(error: unknown): string | undefined {
  return errnoCodeOf(error)
}

/**
 * 失败原因的**无路径**短句（BUG-648）。
 *
 * 撤回等动作原来把 `(error as Error).message` 直接拼进回执，Node 的消息里带主机绝对路径
 * （`Permission denied: '<home>/…/methods/vp-eng/method-…'`）——产品面不该出现内部路径。
 * 这里只留 errno 码或错误类名，足够定位又不泄漏内部结构。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化短句（不含路径/原始消息）。
 */
export function cultivationFailureReason(error: unknown, t: CultivationText): string {
  return writeFailureClause(error, t)
}

/**
 * 命令边界的 errno 兜底回执（BUG-647/649/658）。
 *
 * 这层接住的是**任意** cultivation 数据访问的 errno——写（correct/adopt/revoke）与读（check/archive/purge 的扫描）
 * 都可能落进来，而边界拿不到"这次是读还是写"。因此措辞必须对两者都成立（BUG-658：早先说成"写入"，
 * 读失败时会把用户引到"磁盘满"这种无关方向）；只留 errno 码，不回显路径。
 * @param error - 捕获到的异常。
 * @param t - 本地化文本构造器。
 * @returns 本地化回执；非写入/读取类 errno 时返回 `undefined`（保持 fail-loud）。
 */
export function cultivationIoErrnoText(error: unknown, t: CultivationText): string | undefined {
  const code = cultivationErrnoCodeOf(error)
  if (code === undefined) return undefined
  if (!WRITE_ERRNO_CODES.includes(code)) return undefined
  return t(
    `读写培养数据失败（${code}）：工作区或方法层目录不可读或不可写、磁盘已满。修好权限/空间后重试。`,
    `Reading or writing cultivation data failed (${code}): the workspace or methods directory is unreadable or not writable, or the disk is full. Fix permissions or free space and retry.`,
  )
}

export function unsafeCultivationErrorText(error: unknown, t: CultivationText): string | undefined {
  if (error instanceof UnsafeCultivationPathError) {
    // BUG-663：message 里是 <home>/… 绝对路径，渲染前收敛成相对位置。
    return t(
      `培养记录目录不是安全目录（文件/symlink）：${redactHostPaths(error.message)}；请修复后重试。`,
      `The cultivation records directory is not a safe directory (file/symlink): ${redactHostPaths(error.messageEn)}; fix it and retry.`,
    )
  }
  if (error instanceof UnsafeCompanyPathError) {
    return t(
      `公司盘培养路径不安全（symlink/非目录/越界）：${redactHostPaths(error.message)}；请修复后重试。`,
      `Company cultivation path is unsafe (symlink/non-directory/out-of-bounds): ${redactHostPaths(error.messageEn)}; fix it and retry.`,
    )
  }
  return undefined
}

